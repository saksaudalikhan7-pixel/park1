declare global {
    interface Window {
        fbq?: (...args: unknown[]) => void;
        _fbq?: unknown;
    }
}

/**
 * Validates and normalizes a Meta (Facebook) Pixel ID.
 * Returns the trimmed numeric ID string, or "" if missing/invalid/placeholder.
 */
export function sanitizePixelId(raw?: string | null): string {
    if (!raw) return "";
    const trimmed = raw.trim();
    return /^\d+$/.test(trimmed) ? trimmed : "";
}

/**
 * Reads the Meta Pixel ID from supported environment variables.
 * Client-side bundles receive NEXT_PUBLIC_FACEBOOK_PIXEL_ID at build time;
 * server-side callers can also read META_PIXEL_ID or FACEBOOK_PIXEL_ID at runtime.
 */
export function getConfiguredPixelId(): string {
    return sanitizePixelId(
        process.env.NEXT_PUBLIC_FACEBOOK_PIXEL_ID ||
            process.env.META_PIXEL_ID ||
            process.env.FACEBOOK_PIXEL_ID
    );
}

/**
 * Returns true for internal routes (such as the admin portal) that should not fire Meta Pixel events.
 */
export function isExcludedPixelRoute(pathname?: string | null): boolean {
    if (!pathname) return false;
    return pathname === "/admin" || pathname.startsWith("/admin/");
}

/**
 * Fires a Meta Pixel PageView event if fbq is initialized in the browser.
 */
export function trackPageView(): void {
    if (typeof window !== "undefined" && typeof window.fbq === "function") {
        window.fbq("track", "PageView");
    }
}

/**
 * Fires a Meta Pixel standard event (e.g. Lead, InitiateCheckout, Purchase).
 */
export function trackMetaEvent(eventName: string, params?: Record<string, unknown>): void {
    if (typeof window === "undefined" || typeof window.fbq !== "function") return;
    if (params) {
        window.fbq("track", eventName, params);
    } else {
        window.fbq("track", eventName);
    }
}

/**
 * Fires a Meta Pixel custom event.
 */
export function trackMetaCustomEvent(eventName: string, params?: Record<string, unknown>): void {
    if (typeof window === "undefined" || typeof window.fbq !== "function") return;
    if (params) {
        window.fbq("trackCustom", eventName, params);
    } else {
        window.fbq("trackCustom", eventName);
    }
}

export interface BookingCheckoutPixelParams {
    bookingType: "session" | "party";
    bookingId: number | string;
    amount: number;
}

function buildBookingEventParams({ bookingType, bookingId, amount }: BookingCheckoutPixelParams) {
    return {
        value: Math.round(amount),
        currency: "INR",
        content_type: "product",
        content_ids: [`${bookingType}-${bookingId}`],
        content_name: bookingType === "session" ? "Session Booking" : "Party Booking",
        content_category: bookingType,
        num_items: 1,
    };
}

/**
 * Tracks when a customer reaches the checkout/payment step.
 */
export function trackInitiateCheckout(params: BookingCheckoutPixelParams): void {
    trackMetaEvent("InitiateCheckout", buildBookingEventParams(params));
}

/**
 * Tracks when a customer initiates payment (opens Razorpay / submits payment).
 */
export function trackAddPaymentInfo(params: BookingCheckoutPixelParams): void {
    trackMetaEvent("AddPaymentInfo", buildBookingEventParams(params));
}

/**
 * Tracks checkout confirmation (Purchase) at most once per booking in this browser session.
 */
export function trackPurchaseOnce(params: BookingCheckoutPixelParams): void {
    const storageKey = `meta_pixel_purchase_${params.bookingType}_${params.bookingId}`;

    try {
        if (typeof window !== "undefined" && window.sessionStorage?.getItem(storageKey)) {
            return;
        }
    } catch {
        // Ignore sessionStorage restrictions
    }

    if (typeof window !== "undefined" && typeof window.fbq === "function") {
        trackMetaEvent("Purchase", buildBookingEventParams(params));
        try {
            window.sessionStorage?.setItem(storageKey, "1");
        } catch {
            // Ignore sessionStorage restrictions
        }
    }
}

