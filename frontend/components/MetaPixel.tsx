"use client";

import { Suspense, useEffect, useRef, useState, type MutableRefObject } from "react";
import Script from "next/script";
import { usePathname, useSearchParams } from "next/navigation";
import { isExcludedPixelRoute, sanitizePixelId, trackPageView } from "@/lib/meta-pixel";

interface MetaPixelProps {
    initialPixelId?: string;
}

function MetaPixelRouteTracker({
    pixelId,
    pathname,
    isExcluded,
    initializedPixelRef,
    lastTrackedUrlRef,
}: {
    pixelId: string;
    pathname: string | null;
    isExcluded: boolean;
    initializedPixelRef: MutableRefObject<string | null>;
    lastTrackedUrlRef: MutableRefObject<string | null>;
}) {
    const searchParams = useSearchParams();
    const search = searchParams?.toString() || "";

    useEffect(() => {
        if (!pixelId || isExcluded || !pathname) return;

        const currentUrl = search ? `${pathname}?${search}` : pathname;

        if (initializedPixelRef.current !== pixelId) {
            // The base <Script> runs fbq('init') and the initial fbq('track', 'PageView').
            initializedPixelRef.current = pixelId;
            lastTrackedUrlRef.current = currentUrl;
            return;
        }

        if (lastTrackedUrlRef.current !== currentUrl) {
            lastTrackedUrlRef.current = currentUrl;
            trackPageView();
        }
    }, [pixelId, pathname, search, isExcluded, initializedPixelRef, lastTrackedUrlRef]);

    return null;
}

export function MetaPixel({ initialPixelId }: MetaPixelProps) {
    const pathname = usePathname();
    const isExcluded = isExcludedPixelRoute(pathname);

    const [pixelId, setPixelId] = useState<string>(
        () =>
            sanitizePixelId(initialPixelId) ||
            sanitizePixelId(process.env.NEXT_PUBLIC_FACEBOOK_PIXEL_ID)
    );

    const initializedPixelRef = useRef<string | null>(null);
    const lastTrackedUrlRef = useRef<string | null>(null);

    useEffect(() => {
        if (pixelId || isExcluded) return;

        let cancelled = false;
        fetch("/api/pixel-config", { cache: "no-store" })
            .then((res) => (res.ok ? res.json() : null))
            .then((data) => {
                if (cancelled || !data?.pixelId) return;
                const safeId = sanitizePixelId(data.pixelId);
                if (safeId) {
                    setPixelId(safeId);
                }
            })
            .catch(() => {
                // Fail silently if runtime config endpoint is unreachable
            });

        return () => {
            cancelled = true;
        };
    }, [pixelId, isExcluded]);

    if (!pixelId) {
        return null;
    }

    return (
        <>
            {!isExcluded && (
                <>
                    <Script id="meta-pixel" strategy="afterInteractive">
                        {`
                            !function(f,b,e,v,n,t,s)
                            {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
                            n.callMethod.apply(n,arguments):n.queue.push(arguments)};
                            if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
                            n.queue=[];t=b.createElement(e);t.async=!0;
                            t.src=v;s=b.getElementsByTagName(e)[0];
                            s.parentNode.insertBefore(t,s)}(window, document,'script',
                            'https://connect.facebook.net/en_US/fbevents.js');
                            fbq('init', '${pixelId}');
                            fbq('track', 'PageView');
                        `}
                    </Script>
                    <noscript>
                        <img
                            height="1"
                            width="1"
                            style={{ display: "none" }}
                            src={`https://www.facebook.com/tr?id=${pixelId}&ev=PageView&noscript=1`}
                            alt=""
                        />
                    </noscript>
                </>
            )}
            <Suspense fallback={null}>
                <MetaPixelRouteTracker
                    pixelId={pixelId}
                    pathname={pathname}
                    isExcluded={isExcluded}
                    initializedPixelRef={initializedPixelRef}
                    lastTrackedUrlRef={lastTrackedUrlRef}
                />
            </Suspense>
        </>
    );
}

