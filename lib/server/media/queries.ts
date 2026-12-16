import "server-only";
import { z } from "zod";
import { ERROR_MESSAGES } from "@/lib/constants/error-messages";
import { prisma } from "../prisma";
import { notFound } from "../http-error";
import { readDiskMedia, writeDiskMedia } from "./disk-store";
import { readMediaCache, writeMediaCache } from "./memory-cache";

export type ServableMedia = {
  mimeType: string;
  checksum: string | null;
  provider: "DATABASE" | "EXTERNAL";
  externalUrl: string | null;
  /** Product photos are served with the logo watermark. */
  isProductPhoto: boolean;
  data: Uint8Array<ArrayBuffer>;
};

type MediaRow = {
  mime_type: string;
  checksum: string | null;
  provider: "DATABASE" | "EXTERNAL";
  external_url: string | null;
  is_product_photo: boolean;
};

const uuid = z.uuid();

/** The only read of media bytes: from local disk when there, else from Postgres. */
async function readBytes(id: string): Promise<Uint8Array<ArrayBuffer>> {
  const local = await readDiskMedia(id, "original.webp");
  if (local) return local;

  const blob = await prisma.mediaBlob.findUnique({ where: { mediaId: id }, select: { data: true } });
  if (!blob) throw notFound(ERROR_MESSAGES.media.notFound);
  // Copy into a plain ArrayBuffer-backed view (Response bodies reject SharedArrayBuffer views).
  const data = new Uint8Array(blob.data.byteLength);
  data.set(blob.data);
  await writeDiskMedia(id, "original.webp", data);
  return data;
}

/**
 * Media row plus bytes, with a per-instance memory cache in front of both.
 * 404s on bad ids and missing rows.
 */
export async function getMediaForServing(id: string): Promise<ServableMedia> {
  if (!uuid.safeParse(id).success) throw notFound(ERROR_MESSAGES.media.notFound);
  const cached = readMediaCache(id);
  if (cached) return cached;

  const [row] = await prisma.$queryRaw<MediaRow[]>`
    SELECT m.mime_type, m.checksum, m.provider::text AS provider, m.external_url,
      EXISTS (SELECT 1 FROM product_media p WHERE p.media_id = m.id) AS is_product_photo
    FROM media m
    WHERE m.id = ${id}
    LIMIT 1`;
  if (!row) throw notFound(ERROR_MESSAGES.media.notFound);

  const base = { mimeType: row.mime_type, checksum: row.checksum, provider: row.provider, isProductPhoto: row.is_product_photo };
  if (row.provider === "EXTERNAL") {
    return { ...base, externalUrl: row.external_url, data: new Uint8Array(new ArrayBuffer(0)) };
  }
  return writeMediaCache(id, { ...base, externalUrl: null, data: await readBytes(id) });
}
