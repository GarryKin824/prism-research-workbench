// Original bytes live next to the current and previous manifests. A paper
// title, file name or browser path is never used to select a host file.
import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, open, readFile, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { recoveryFingerprint, recoveryVolume } from '../src/workspace-recovery-core.mjs';

const isHeader = bytes => bytes.length >= 5 && bytes.subarray(0, 5).equals(Buffer.from('%PDF-'));
const keyOf = stat => [stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs].join(':');

export function createWorkspaceOriginals(directory) {
  const root = path.join(directory, 'originals');
  const checked = new Map();
  const pending = new Map();
  const filename = id => {
    if (!recoveryFingerprint(id)) throw Error('RECOVERY_INVENTORY');
    return path.join(root, id + '.pdf');
  };
  const ensureDirectory = async (create = false) => {
    if (create) await mkdir(root, { recursive: true, mode: 0o700 });
    if (!(await lstat(root)).isDirectory()) throw Error('RECOVERY_PDF_READ');
  };

  async function check(file, withBytes = false) {
    try {
      await ensureDirectory();
      const name = filename(file.id);
      const stat = await lstat(name);
      if (!stat.isFile() || stat.size !== file.size || stat.size > recoveryVolume.maxFile) throw Error('RECOVERY_PDF_READ');
      const key = keyOf(stat);
      if (!withBytes && checked.get(file.id) === key) return true;
      const bytes = await readFile(name);
      if (bytes.length !== file.size || !isHeader(bytes) || createHash('sha256').update(bytes).digest('hex') !== file.id
          || keyOf(await lstat(name)) !== key) throw Error('RECOVERY_PDF_READ');
      checked.set(file.id, key);
      return withBytes ? bytes : true;
    } catch (error) {
      checked.delete(file.id);
      if (error.code === 'ENOENT' && !withBytes) return false;
      throw Error('RECOVERY_PDF_READ', { cause: error });
    }
  }

  async function missing(files) {
    const ids = [];
    for (const file of files ?? []) if (!await check(file)) ids.push(file.id);
    return ids;
  }

  // Only accept files for a recent, validated manifest and its exact base.
  // A restart, changed base or expired intent requires a fresh inventory.
  async function inventory(fingerprint, base, files) {
    const ids = await missing(files);
    const todo = new Map(files.filter(file => ids.includes(file.id)).map(file => [file.id, file]));
    if (pending.size >= 4) pending.delete(pending.keys().next().value);
    pending.set(fingerprint, { base, todo, expires: Date.now() + 10 * 60 * 1000 });
    return { fingerprint, missing: ids };
  }

  async function receive(request, fingerprint, base, id, stillOwner) {
    const intent = pending.get(fingerprint);
    const file = intent?.todo.get(id);
    if (!file || intent.base !== base || intent.expires < Date.now()) throw Error('RECOVERY_INVENTORY_EXPIRED');
    if (await check(file)) return;
    await ensureDirectory(true);
    const stage = path.join(root, randomUUID() + '.part');
    const hash = createHash('sha256');
    const header = Buffer.alloc(5);
    let size = 0;
    try {
      const handle = await open(stage, 'wx', 0o600);
      try {
        for await (const chunk of request.body) {
          if (request.signal.aborted || !stillOwner()) throw Error('RECOVERY_OWNER_REQUIRED');
          if (size + chunk.byteLength > file.size) throw Error('RECOVERY_PDF_READ');
          if (size < 5) header.set(chunk.subarray(0, 5 - size), size);
          size += chunk.byteLength;
          hash.update(chunk);
          let written = 0;
          while (written < chunk.byteLength) {
            const result = await handle.write(chunk, written, chunk.byteLength - written);
            if (!result.bytesWritten) throw Error('RECOVERY_PDF_READ');
            written += result.bytesWritten;
          }
        }
        if (size !== file.size || !isHeader(header) || hash.digest('hex') !== id) throw Error('RECOVERY_PDF_READ');
        await handle.sync();
      } finally { await handle.close(); }
      if (request.signal.aborted || !stillOwner()) throw Error('RECOVERY_OWNER_REQUIRED');
      if (!await check(file)) await rename(stage, filename(id));
      if (!await check(file)) throw Error('RECOVERY_PDF_READ');
      intent.todo.delete(id);
    } finally { await rm(stage, { force: true }); }
  }

  return { inventory, receive, missing, read: file => check(file, true), finish: fingerprint => pending.delete(fingerprint) };
}
