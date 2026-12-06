// 유튜브 플레이스(https://youtubeplace.co.kr)의 유튜브 맛집 채널 목록을 받아 data/<program>/episodes.json, candidates.json 을 만든다.
//
//   npm run fetch:youtubeplace              (아래 CHANNELS 전부)
//   npm run fetch:youtubeplace -- ttoganjip meogeultende
//   그다음 프로그램마다: npm run import -- <program id>
//
// 직접 조사해 둔 회차·후보(예: 또간집 EP.105~)는 그대로 두고 합친다. overrides.json 은 이미 있으면 건드리지 않는다.
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { mergeProgramData, SOURCE, toChannelData } from '../../src/import/youtubeplace.js';
import { root } from '../sqlFiles.js';

/** 사이트 채널 번호 → 우리 프로그램 id (db/seed.sql 의 programs 와 같아야 한다) */
export const CHANNELS = {
  ttoganjip: 2,
  meogeultende: 1,
  bimiliya: 3,
  dudley: 4,
  kimsawon: 5,
  hoontae: 6,
  yummy: 7,
  tteokbokqueen: 8,
  jeongyukwang: 9,
  chureupkyeon: 10,
  hoesarang: 11,
};

const asked = process.argv.slice(2);
const ids = asked.length ? asked : Object.keys(CHANNELS);
const unknown = ids.filter((id) => !(id in CHANNELS));
if (unknown.length) {
  console.error(`모르는 프로그램: ${unknown.join(', ')}\n가능: ${Object.keys(CHANNELS).join(', ')}`);
  process.exit(1);
}

const res = await fetch(`${SOURCE}/youtubeData.json`, { headers: { 'user-agent': 'Mozilla/5.0 (matcast import)' } });
if (!res.ok) throw new Error(`youtubeData.json → HTTP ${res.status}`);
const data = await res.json();
if (!Array.isArray(data.contentList) || !Array.isArray(data.restaurantList)) throw new Error('사이트 데이터 형식이 바뀌었어요(contentList/restaurantList 없음)');
console.log(`유튜브 플레이스: 채널 ${data.channelList?.length} · 영상 ${data.contentList.length} · 가게 ${data.restaurantList.length} (생성 ${data.generatedAt})`);

const readJson = async (dir, name) => JSON.parse(await readFile(join(dir, name), 'utf8').catch(() => '[]'));
for (const programId of ids) {
  const dir = join(root, 'data', programId);
  await mkdir(dir, { recursive: true });
  const fresh = toChannelData(data, CHANNELS[programId]);
  const merged = mergeProgramData({ episodes: await readJson(dir, 'episodes.json'), candidates: await readJson(dir, 'candidates.json') }, fresh);
  await writeFile(join(dir, 'episodes.json'), `${JSON.stringify(merged.episodes, null, 2)}\n`);
  await writeFile(join(dir, 'candidates.json'), `${JSON.stringify(merged.candidates, null, 2)}\n`);
  await access(join(dir, 'overrides.json')).catch(() => writeFile(join(dir, 'overrides.json'), '{}\n'));
  const label = data.channelList?.find((c) => c.keyName === CHANNELS[programId])?.label ?? programId;
  console.log(`${label}(${programId}): 영상 ${fresh.episodes.length}개 · 후보 ${fresh.candidates.length}곳 → 합쳐서 회차 ${merged.episodes.length}개 · 후보 ${merged.candidates.length}곳`);
}
console.log(`다음: 프로그램마다 npm run import -- <id>, 그다음 node scripts/migrate.js`);
