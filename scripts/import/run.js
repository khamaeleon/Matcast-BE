// 조사한 후보를 카카오 로컬 API로 검증해 db/seeds/<program>.sql 을 만든다.
//
//   node --env-file=.env scripts/import/run.js ttoganjip
//
// 입력: data/<program>/episodes.json, candidates.json, overrides.json (형식은 계획 문서 Task 4)
// 카카오 응답은 data/<program>/.cache/ 에 저장해 다시 돌릴 때 재사용한다(키·호출량 절약).
// 끝나면 상태별 개수와 '숨김(확인 필요)' 목록을 출력한다 → overrides.json 에 approve/reject/manual 을 적고 다시 실행.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { buildSeedSql, resolveCandidate } from '../../src/import/seedSql.js';
import { searchTarget } from '../../src/import/target.js';
import { matchPlace } from '../../src/kakao/match.js';
import { searchKakao } from '../../src/kakao/search.js';
import { root } from '../sqlFiles.js';

const programId = process.argv[2];
if (!programId) {
  console.error('사용법: node --env-file=.env scripts/import/run.js <program id>');
  process.exit(1);
}
const dir = join(root, 'data', programId);
const cacheDir = join(dir, '.cache');
const readJson = async (name) => JSON.parse(await readFile(join(dir, name), 'utf8'));

const episodes = await readJson('episodes.json');
const candidates = await readJson('candidates.json');
const overrides = await readJson('overrides.json');
const key = process.env.KAKAO_REST_KEY;

await mkdir(cacheDir, { recursive: true });
async function cachedSearch(q) {
  const file = join(cacheDir, `${createHash('sha1').update(q).digest('hex').slice(0, 16)}.json`);
  try {
    return JSON.parse(await readFile(file, 'utf8')).docs;
  } catch {
    if (!key) throw new Error(`KAKAO_REST_KEY 가 없고 캐시에도 없는 검색어: ${q}`);
    const docs = await searchKakao(q, { key });
    await writeFile(file, JSON.stringify({ q, docs }, null, 1));
    return docs;
  }
}

const byNo = new Map(episodes.map((e) => [e.episodeNo, e]));
const resolved = [];
const report = [];
for (const c of candidates) {
  const ep = byNo.get(c.episodeNo);
  if (!ep) throw new Error(`episodes.json 에 없는 회차: EP.${c.episodeNo} (${c.name})`);
  if (ep.isOverseas) continue; // 해외 회차 가게는 넣지 않는다
  const target = searchTarget(c, ep);
  let match = matchPlace(target, await cachedSearch(`${c.name} ${target.region}`));
  if (match.status === 'not_found') match = matchPlace(target, await cachedSearch(c.name));
  const r = resolveCandidate(c, match, overrides[`${c.episodeNo}:${c.name}`]);
  resolved.push(r);
  report.push({ r, match });
}

await writeFile(join(root, 'db', 'seeds', `${programId}.sql`), buildSeedSql(programId, episodes, resolved));

const count = (s) => resolved.filter((r) => r.status === s).length;
console.log(`회차 ${episodes.length} · 가게 ${resolved.length} → active ${count('active')} / hidden ${count('hidden')} / closed ${count('closed')}`);
for (const { r, match } of report.filter((x) => x.r.status !== 'active')) {
  console.log(`\n[${r.status}] EP.${r.episodeNo} ${r.name} — ${r.note}`);
  for (const d of match.docs.slice(0, 3)) console.log(`   후보 ${d.id} ${d.place_name} · ${d.road_address_name || d.address_name}`);
}
console.log(`\n작성: db/seeds/${programId}.sql`);
