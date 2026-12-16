import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Local copy of served images (`<MEDIA_DIR>/<id>/<name>`), for hosts with a
 * persistent disk. Postgres stays the source of truth, so the folder can be
 * deleted at any time; it refills on demand. Unset MEDIA_DIR = no disk copy.
 */
function mediaFolder(id: string): string | null {
  const root = process.env.MEDIA_DIR;
  return root ? path.join(/* turbopackIgnore: true */ root, id) : null;
}

export async function readDiskMedia(id: string, name: string): Promise<Uint8Array<ArrayBuffer> | null> {
  const folder = mediaFolder(id);
  if (!folder) return null;
  try {
    return new Uint8Array(await readFile(path.join(/* turbopackIgnore: true */ folder, name)));
  } catch {
    return null;
  }
}

/** Best effort: a full or read-only disk must not break the response. */
export async function writeDiskMedia(id: string, name: string, data: Uint8Array): Promise<void> {
  const folder = mediaFolder(id);
  if (!folder) return;
  const target = path.join(/* turbopackIgnore: true */ folder, name);
  const temporary = `${target}.${randomUUID()}`;
  try {
    await mkdir(folder, { recursive: true });
    // Write then rename, so a concurrent request never reads half a file.
    await writeFile(temporary, data);
    await rename(temporary, target);
  } catch {
    await rm(temporary, { force: true }).catch(() => undefined);
  }
}

export async function removeDiskMedia(id: string): Promise<void> {
  const folder = mediaFolder(id);
  if (folder) await rm(folder, { recursive: true, force: true }).catch(() => undefined);
}
