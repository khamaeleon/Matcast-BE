// 도구마스터 TV맛집지도에서 프로그램 목록을 받아 data/<program>/episodes.json, candidates.json 을 만든다.
//
//   npm run fetch:dogumaster -- baekban        (프로그램 id 는 아래 PROGRAMS)
//   npm run import -- baekban                  (카카오 검색 → db/seeds/baekban.sql)
//
// 사이트 구조가 바뀌면(번들 위치·필드 이름) 여기서 멈춘다. overrides.json 은 이미 있으면 건드리지 않는다.
import { access, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { findChannelRows, toProgramData } from '../../src/import/dogumaster.js';
import { root } from '../sqlFiles.js';

const SITE = 'https://www.dogumaster.com';
export const PROGRAMS = {
  baekban: { code: 'sg', name: '백반기행', titleFromDesc: true },
  tasty_guys: { code: 'tg', name: '맛있는 녀석들' },
  life_master: { code: 'sd', name: '생활의 달인' },
  three_kings: { code: 'three', name: '3대천왕' },
  wednesday_food: { code: 'wd', name: '수요미식회' },
};

const programId = process.argv[2];
const p = PROGRAMS[programId];
if (!p) {
  console.error(`사용법: node scripts/import/dogumaster.js <${Object.keys(PROGRAMS).join('|')}>`);
  process.exit(1);
}

const get = async (path) => {
  const res = await fetch(`${SITE}${path}`, { headers: { 'user-agent': 'Mozilla/5.0 (matcast import)' } });
  if (!res.ok) throw new Error(`${path} → HTTP ${res.status}`);
  return res.text();
};

const html = await get(`/map/tv?channel=${p.code}`);
const chunks = [...new Set([...html.matchAll(/\/_next\/static\/chunks\/[^"'\s]+?\.js/g)].map((m) => m[0]))];
let rows = null;
for (const c of chunks) {
  rows = findChannelRows(await get(c), p.code);
  if (rows) break;
}
if (!rows) throw new Error(`번들 ${chunks.length}개에서 '${p.code}' 목록을 찾지 못함 — 사이트 구조가 바뀌었을 수 있음`);

const { episodes, candidates, dropped } = toProgramData(rows, {
  programName: p.name,
  source: `${SITE}/map/tv?channel=${p.code}`,
  titleFromDesc: p.titleFromDesc,
});
const dir = join(root, 'data', programId);
await mkdir(dir, { recursive: true });
await writeFile(join(dir, 'episodes.json'), `${JSON.stringify(episodes, null, 2)}\n`);
await writeFile(join(dir, 'candidates.json'), `${JSON.stringify(candidates, null, 2)}\n`);
await access(join(dir, 'overrides.json')).catch(() => writeFile(join(dir, 'overrides.json'), '{}\n'));

const ep0 = candidates.filter((c) => c.episodeNo === 0).length;
console.log(`${p.name}: 사이트 ${rows.length}건 → 후보 ${candidates.length}곳(중복 ${dropped} 정리) · 회차 ${episodes.length}개${ep0 ? ` · 회차 미확인 ${ep0}곳` : ''}`);
console.log(`다음: npm run import -- ${programId}`);
