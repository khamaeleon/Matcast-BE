// 사진 보관소. 어드민이 등록한 음식 사진은 FOOD_PHOTO_DIR(기본 /app/food-photos), 후기 사진은 REVIEW_PHOTO_DIR(기본 /app/review-photos) — 둘 다 docker-compose 볼륨.
// <키>.jpg(긴 변 1200px)·<키>-s.jpg(400px 정사각형)로 둔다. 음식 사진의 키는 내용 해시라 사진이 바뀌면 주소도 바뀐다(오래 캐시해도 된다). 후기 사진의 키는 임의 값이다.
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const DEFAULT_FOOD_PHOTO_DIR = process.env.FOOD_PHOTO_DIR || '/app/food-photos';
export const DEFAULT_REVIEW_PHOTO_DIR = process.env.REVIEW_PHOTO_DIR || '/app/review-photos';
/** 둘을 base64 로 한 요청에 담아도 nginx 기본 요청 제한(1MB)을 넘지 않는 크기 */
export const LARGE_MAX = 600 * 1024;
export const THUMB_MAX = 100 * 1024;

const FILE_RE = /^[0-9a-f]{32}(-s)?\.jpg$/;
const isJpeg = (b) => b.length > 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

/** DB 열 → API 모양. 사진이 없으면 null */
export const foodPhotoOf = (key, credit) => (key ? { url: `/food-photos/${key}.jpg`, thumbUrl: `/food-photos/${key}-s.jpg`, credit: credit ?? null } : null);

export function createFoodPhotoStore(dir = DEFAULT_FOOD_PHOTO_DIR) {
  // 다 쓴 뒤 이름을 바꿔, 쓰다 만 파일이 보이지 않게
  const write = async (name, buf) => {
    const tmp = join(dir, `.${randomUUID()}`);
    await writeFile(tmp, buf);
    await rename(tmp, join(dir, name));
  };
  return {
    /** @returns {string | null} 문제가 있으면 이유 */
    check(large, thumb) {
      if (!isJpeg(large) || !isJpeg(thumb)) return '사진 파일(JPG)이 아니에요';
      if (large.length > LARGE_MAX || thumb.length > THUMB_MAX) return '사진 파일이 너무 커요';
      return null;
    },
    async save(large, thumb, key = createHash('sha256').update(large).update(thumb).digest('hex').slice(0, 32)) {
      await mkdir(dir, { recursive: true });
      await write(`${key}.jpg`, large);
      await write(`${key}-s.jpg`, thumb);
      return key;
    },
    async remove(key) {
      await Promise.all([`${key}.jpg`, `${key}-s.jpg`].map((f) => rm(join(dir, f), { force: true })));
    },
    /** 파일 내용. 이름 모양이 다르거나 없으면 null */
    async read(file) {
      if (!FILE_RE.test(file)) return null;
      return readFile(join(dir, file)).catch((e) => {
        if (e.code === 'ENOENT') return null;
        throw e;
      });
    },
  };
}
