import { NextResponse } from "next/server";
import { route } from "@/lib/server/http";
import { readDiskMedia, writeDiskMedia } from "@/lib/server/media/disk-store";
import { getMediaForServing } from "@/lib/server/media/queries";
import { resizeMedia } from "@/lib/server/media/resize";
import { watermarkMedia } from "@/lib/server/media/watermark";
import { MEDIA_CACHE_CONTROL, MEDIA_URL_VERSION, STORED_IMAGE_MIME } from "@/lib/constants/media";
import { etagFor, etagMatches, parseMediaWidth } from "@/utils/media-url";

/**
 * GET /api/v1/media/:id[?w=640] — public. Streams a database-stored image
 * (scaled down to `w` for srcset entries) with a one-year immutable cache and
 * a checksum ETag (304 on If-None-Match). Product photos carry the logo watermark.
 * Vercel's CDN keys on the full URL,
 * so each width is resized once. With MEDIA_DIR set, originals and variants
 * are also kept on local disk. EXTERNAL media redirect to their URL.
 */
export const GET = route<{ id: string }>(async (request, { params }) => {
  const media = await getMediaForServing(params.id);

  if (media.provider === "EXTERNAL" && media.externalUrl) {
    return NextResponse.redirect(media.externalUrl, 302);
  }

  const width = parseMediaWidth(request.nextUrl.searchParams.get("w"));
  const variant = `${width ? `-w${width}` : ""}${media.isProductPhoto ? `-wm${MEDIA_URL_VERSION}` : ""}`;
  const etag = media.checksum ? etagFor(`${media.checksum}${variant}`) : null;
  const cacheHeaders: Record<string, string> = { "Cache-Control": MEDIA_CACHE_CONTROL };
  if (etag) cacheHeaders.ETag = etag;

  if (etag && etagMatches(request.headers.get("if-none-match"), etag)) {
    return new NextResponse(null, { status: 304, headers: cacheHeaders });
  }

  // Resized / watermarked variants are built once, then read from disk.
  let body = media.data;
  if (variant) {
    const name = variant.slice(1);
    const local = await readDiskMedia(params.id, name);
    body = local ?? (media.isProductPhoto ? await watermarkMedia(media.data, width) : await resizeMedia(media.data, width!));
    if (!local) await writeDiskMedia(params.id, name, body);
  }
  return new NextResponse(body, {
    status: 200,
    headers: {
      ...cacheHeaders,
      "Content-Type": body !== media.data ? STORED_IMAGE_MIME : media.mimeType,
      "Content-Length": String(body.byteLength),
      "X-Content-Type-Options": "nosniff",
    },
  });
});
