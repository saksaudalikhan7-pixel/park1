import { NextResponse } from "next/server";
import { getConfiguredPixelId } from "@/lib/meta-pixel";

export const dynamic = "force-dynamic";

/**
 * Exposes the runtime Meta Pixel ID from server environment variables
 * so Azure App Service Application Settings work even without a rebuild.
 */
export async function GET() {
    const pixelId = getConfiguredPixelId();
    return NextResponse.json(
        { pixelId: pixelId || null },
        {
            headers: {
                "Cache-Control": "no-store, max-age=0",
            },
        }
    );
}

