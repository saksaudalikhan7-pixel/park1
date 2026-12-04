import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
    getConfiguredPixelId,
    isExcludedPixelRoute,
    sanitizePixelId,
    trackAddPaymentInfo,
    trackInitiateCheckout,
    trackMetaCustomEvent,
    trackMetaEvent,
    trackPageView,
    trackPurchaseOnce,
} from "../meta-pixel";

describe("meta-pixel helpers", () => {
    const originalEnv = process.env;

    beforeEach(() => {
        process.env = { ...originalEnv };
        delete process.env.NEXT_PUBLIC_FACEBOOK_PIXEL_ID;
        delete process.env.META_PIXEL_ID;
        delete process.env.FACEBOOK_PIXEL_ID;
    });

    afterEach(() => {
        process.env = originalEnv;
        delete window.fbq;
    });

    describe("sanitizePixelId", () => {
        it("returns trimmed numeric pixel IDs", () => {
            expect(sanitizePixelId("123456789012345")).toBe("123456789012345");
            expect(sanitizePixelId("  9876543210  ")).toBe("9876543210");
        });

        it("rejects empty, placeholder, or non-numeric values", () => {
            expect(sanitizePixelId("")).toBe("");
            expect(sanitizePixelId(null)).toBe("");
            expect(sanitizePixelId(undefined)).toBe("");
            expect(sanitizePixelId("{your-pixel-id-goes-here}")).toBe("");
            expect(sanitizePixelId("abc123")).toBe("");
            expect(sanitizePixelId("12345'; alert(1); //")).toBe("");
        });
    });

    describe("getConfiguredPixelId", () => {
        it("prefers NEXT_PUBLIC_FACEBOOK_PIXEL_ID and falls back to server env vars", () => {
            process.env.META_PIXEL_ID = "2222222222";
            expect(getConfiguredPixelId()).toBe("2222222222");

            process.env.NEXT_PUBLIC_FACEBOOK_PIXEL_ID = "1111111111";
            expect(getConfiguredPixelId()).toBe("1111111111");
        });

        it("returns empty string when unset or invalid", () => {
            process.env.NEXT_PUBLIC_FACEBOOK_PIXEL_ID = "{your-pixel-id-goes-here}";
            expect(getConfiguredPixelId()).toBe("");
        });
    });

    describe("isExcludedPixelRoute", () => {
        it("excludes /admin and nested admin routes", () => {
            expect(isExcludedPixelRoute("/admin")).toBe(true);
            expect(isExcludedPixelRoute("/admin/bookings")).toBe(true);
        });

        it("allows public routes", () => {
            expect(isExcludedPixelRoute("/")).toBe(false);
            expect(isExcludedPixelRoute("/book")).toBe(false);
            expect(isExcludedPixelRoute("/party-booking")).toBe(false);
            expect(isExcludedPixelRoute("/admin-info")).toBe(false);
        });
    });

    describe("tracking calls", () => {
        it("safely no-ops when window.fbq is unavailable", () => {
            expect(() => trackPageView()).not.toThrow();
            expect(() => trackMetaEvent("Lead")).not.toThrow();
            expect(() => trackMetaCustomEvent("WaiverSigned")).not.toThrow();
        });

        it("forwards standard and custom events to window.fbq", () => {
            const fbq = vi.fn();
            window.fbq = fbq;

            trackPageView();
            trackMetaEvent("Purchase", { value: 1500, currency: "INR" });
            trackMetaEvent("InitiateCheckout");
            trackMetaCustomEvent("WaiverCompleted", { minors: 2 });

            expect(fbq).toHaveBeenNthCalledWith(1, "track", "PageView");
            expect(fbq).toHaveBeenNthCalledWith(2, "track", "Purchase", {
                value: 1500,
                currency: "INR",
            });
            expect(fbq).toHaveBeenNthCalledWith(3, "track", "InitiateCheckout");
            expect(fbq).toHaveBeenNthCalledWith(4, "trackCustom", "WaiverCompleted", {
                minors: 2,
            });
        });

        it("tracks checkout flow and deduplicates Purchase per booking", () => {
            const fbq = vi.fn();
            window.fbq = fbq;
            window.sessionStorage.clear();

            trackInitiateCheckout({ bookingType: "session", bookingId: 42, amount: 1899.4 });
            trackAddPaymentInfo({ bookingType: "session", bookingId: 42, amount: 1899.4 });
            trackPurchaseOnce({ bookingType: "session", bookingId: 42, amount: 1899.4 });
            trackPurchaseOnce({ bookingType: "session", bookingId: 42, amount: 1899.4 });

            expect(fbq).toHaveBeenCalledTimes(3);
            expect(fbq).toHaveBeenNthCalledWith(1, "track", "InitiateCheckout", {
                value: 1899,
                currency: "INR",
                content_type: "product",
                content_ids: ["session-42"],
                content_name: "Session Booking",
                content_category: "session",
                num_items: 1,
            });
            expect(fbq).toHaveBeenNthCalledWith(2, "track", "AddPaymentInfo", {
                value: 1899,
                currency: "INR",
                content_type: "product",
                content_ids: ["session-42"],
                content_name: "Session Booking",
                content_category: "session",
                num_items: 1,
            });
            expect(fbq).toHaveBeenNthCalledWith(3, "track", "Purchase", {
                value: 1899,
                currency: "INR",
                content_type: "product",
                content_ids: ["session-42"],
                content_name: "Session Booking",
                content_category: "session",
                num_items: 1,
            });
        });
    });
});

