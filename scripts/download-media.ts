/**
 * Copies every database-stored image into MEDIA_DIR, so it does not have to
 * wait for a first visit. Safe to rerun: files already there are skipped.
 *
 *   pnpm db:media:download
 */
import "dotenv/config";
import { prisma } from "../lib/server/prisma";
import { readDiskMedia, writeDiskMedia } from "../lib/server/media/disk-store";
import { ERROR_MESSAGES } from "../lib/constants/error-messages";

async function main() {
  if (!process.env.MEDIA_DIR) throw new Error(ERROR_MESSAGES.config.mediaDirMissing);
  const rows = await prisma.mediaBlob.findMany({ select: { mediaId: true } });
  let saved = 0;

  for (const { mediaId } of rows) {
    if (await readDiskMedia(mediaId, "original.webp")) continue;
    const blob = await prisma.mediaBlob.findUniqueOrThrow({ where: { mediaId }, select: { data: true } });
    await writeDiskMedia(mediaId, "original.webp", blob.data);
    saved += 1;
  }
  console.log(`${rows.length} image(s) in the database, ${saved} downloaded to ${process.env.MEDIA_DIR}`);
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
