// 테스트용 Android APK 보관소 (MHz-BE src/download/store.js 와 같은 방식).
// 파일은 dir(기본 APK_DIR=/app/downloads — docker-compose 의 apk 볼륨)에 matcast.apk + meta.json 으로 둔다.
// 어드민 'APK 배포' 탭이 조각으로 올리고(routes/admin.js), 공개 페이지 GET /download 가 내려준다.
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const DEFAULT_APK_DIR = process.env.APK_DIR || '/app/downloads';
/** 조각 하나의 최대 크기. nginx 기본 요청 크기 제한(1MB)보다 작게 */
export const CHUNK_MAX = 768 * 1024;
export const APK_MAX = 300 * 1024 * 1024;
const VERSION_RE = /^[0-9A-Za-z][0-9A-Za-z.\-_ ()]{0,39}$/;

export function createApkStore(dir = DEFAULT_APK_DIR) {
  const apkPath = join(dir, 'matcast.apk');
  const metaPath = join(dir, 'meta.json');
  let upload = null; // 한 번에 하나: { id, version, size, received, path, hash }

  async function current() {
    try {
      const meta = JSON.parse(await readFile(metaPath, 'utf8'));
      await stat(apkPath);
      return meta;
    } catch {
      return null;
    }
  }

  async function cancel() {
    if (!upload) return;
    await rm(upload.path, { force: true });
    upload = null;
  }

  async function start({ size, version }) {
    if (!Number.isInteger(size) || size <= 0 || size > APK_MAX) return { error: `파일 크기가 올바르지 않아요 (최대 ${APK_MAX / 1024 / 1024}MB)` };
    if (typeof version !== 'string' || !VERSION_RE.test(version.trim())) return { error: '버전을 1.0.0 처럼 넣어 주세요' };
    await cancel(); // 끝나지 않은 이전 업로드는 버린다
    await mkdir(dir, { recursive: true });
    const id = createHash('sha256').update(`${Date.now()}:${Math.random()}`).digest('hex').slice(0, 16);
    const path = join(dir, `.upload-${id}`);
    await writeFile(path, '');
    upload = { id, version: version.trim(), size, received: 0, path, hash: createHash('sha256') };
    return { id, chunkSize: CHUNK_MAX };
  }

  async function append(id, offset, buf) {
    if (!upload || upload.id !== id) return { error: '업로드가 없어요. 처음부터 다시 올려 주세요' };
    if (offset !== upload.received) return { error: `조각 순서가 맞지 않아요 (받은 크기 ${upload.received})` };
    if (!Buffer.isBuffer(buf) || buf.length === 0 || buf.length > CHUNK_MAX) return { error: '조각 크기가 올바르지 않아요' };
    if (upload.received + buf.length > upload.size) return { error: '파일 크기보다 많이 받았어요' };
    if (offset === 0 && !(buf[0] === 0x50 && buf[1] === 0x4b)) {
      await cancel();
      return { error: 'APK(zip) 파일이 아니에요' };
    }
    const fh = await open(upload.path, 'a');
    try {
      await fh.write(buf);
    } finally {
      await fh.close();
    }
    upload.hash.update(buf);
    upload.received += buf.length;
    return { received: upload.received };
  }

  async function finish(id) {
    if (!upload || upload.id !== id) return { error: '업로드가 없어요. 처음부터 다시 올려 주세요' };
    if (upload.received !== upload.size) return { error: `아직 다 받지 못했어요 (${upload.received}/${upload.size})` };
    const meta = { version: upload.version, size: upload.size, sha256: upload.hash.digest('hex'), uploadedAt: new Date().toISOString() };
    await rename(upload.path, apkPath);
    await writeFile(metaPath, JSON.stringify(meta));
    upload = null;
    return { meta };
  }

  return { current, start, append, finish, stream: () => createReadStream(apkPath) };
}
