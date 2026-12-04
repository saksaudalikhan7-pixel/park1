import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, waitFor } from "@testing-library/react";
import { MetaPixel } from "../MetaPixel";

let mockPathname = "/";
let mockSearch = "";

vi.mock("next/navigation", () => ({
    usePathname: () => mockPathname,
    useSearchParams: () => new URLSearchParams(mockSearch),
}));

vi.mock("next/script", () => ({
    default: ({ id, children }: { id?: string; children?: React.ReactNode }) => (
        <script data-testid={id}>{children}</script>
    ),
}));

describe("MetaPixel component", () => {
    beforeEach(() => {
        mockPathname = "/";
        mockSearch = "";
        delete window.fbq;
        vi.restoreAllMocks();
    });

    afterEach(() => {
        delete window.fbq;
    });

    it("renders nothing and does not track when no pixel ID is configured", async () => {
        const fetchMock = vi.fn().mockResolvedValue({
            ok: true,
            json: async () => ({ pixelId: null }),
        });
        vi.stubGlobal("fetch", fetchMock);

        const { container, queryByTestId } = render(<MetaPixel />);

        await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/pixel-config", { cache: "no-store" }));
        expect(queryByTestId("meta-pixel")).toBeNull();
        expect(container.querySelector("noscript")).toBeNull();
    });

    it("renders the Meta Pixel script and noscript tag when initialPixelId is valid", () => {
        const { container, getByTestId } = render(<MetaPixel initialPixelId="123456789012345" />);

        const scriptEl = getByTestId("meta-pixel");
        expect(scriptEl.textContent).toContain("fbq('init', '123456789012345')");
        expect(scriptEl.textContent).toContain("fbq('track', 'PageView')");

        const noscriptEl = container.querySelector("noscript");
        expect(noscriptEl).not.toBeNull();

        const ssrHtml = renderToStaticMarkup(<MetaPixel initialPixelId="123456789012345" />);
        expect(ssrHtml).toContain("https://www.facebook.com/tr?id=123456789012345");
        expect(ssrHtml).toContain("ev=PageView");
        expect(ssrHtml).toContain("noscript=1");
    });

    it("activates at runtime via /api/pixel-config when build-time ID is missing", async () => {
        const fetchMock = vi.fn().mockResolvedValue({
            ok: true,
            json: async () => ({ pixelId: "999888777666" }),
        });
        vi.stubGlobal("fetch", fetchMock);

        const { findByTestId } = render(<MetaPixel />);
        const scriptEl = await findByTestId("meta-pixel");

        expect(scriptEl.textContent).toContain("fbq('init', '999888777666')");
    });

    it("does not render script on /admin routes", () => {
        mockPathname = "/admin/bookings";
        const { queryByTestId, container } = render(<MetaPixel initialPixelId="123456789012345" />);

        expect(queryByTestId("meta-pixel")).toBeNull();
        expect(container.querySelector("noscript")).toBeNull();
    });

    it("tracks subsequent client-side route changes without double-firing initial PageView", () => {
        const fbq = vi.fn();
        window.fbq = fbq;

        const { rerender } = render(<MetaPixel initialPixelId="123456789012345" />);
        expect(fbq).not.toHaveBeenCalled();

        mockPathname = "/book";
        rerender(<MetaPixel initialPixelId="123456789012345" />);
        expect(fbq).toHaveBeenCalledTimes(1);
        expect(fbq).toHaveBeenCalledWith("track", "PageView");

        mockPathname = "/pricing";
        mockSearch = "plan=weekend";
        rerender(<MetaPixel initialPixelId="123456789012345" />);
        expect(fbq).toHaveBeenCalledTimes(2);
    });
});

