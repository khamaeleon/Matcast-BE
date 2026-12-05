// 도구마스터 TV맛집지도(https://www.dogumaster.com/map/tv) 목록 → 가져오기 입력(episodes.json, candidates.json) (순수 함수)
// 사이트는 프로그램별 가게 목록을 JS 번들 안에 JSON.parse('[...]') 로 넣어 둔다. 채널 코드:
//   sg 백반기행 · tg 맛있는녀석들 · sd 생활의달인 · three 3대천왕 · wd 수요미식회
// 가져오는 것은 회차·가게 이름·메뉴·시군구뿐. 주소·좌표는 카카오 검색(run.js)으로 채운다.

/** 작은따옴표 JS 문자열 리터럴 안의 이스케이프를 푼다 (\' \\ \xHH \uHHHH \n 등) */
export function unescapeJsString(s) {
  const simple = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', v: '\v', 0: '\0' };
  return s.replace(/\\(x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|[\s\S])/g, (_, e) => {
    if (e[0] === 'x' || e[0] === 'u') return e.length > 1 ? String.fromCharCode(parseInt(e.slice(1), 16)) : e;
    return simple[e] ?? e;
  });
}

/** 번들 JS 에서 channel_code 가 code 인 배열. 없으면 null */
export function findChannelRows(js, code) {
  const re = /JSON\.parse\('(\[\{(?:[^'\\]|\\[\s\S])*\}\])'\)/g;
  for (const m of js.matchAll(re)) {
    if (!m[1].includes(`"channel_code":"${code}"`)) continue;
    const rows = JSON.parse(unescapeJsString(m[1]));
    if (rows[0]?.channel_code === code) return rows;
  }
  return null;
}

// 서울 중구·부산 중구처럼 겹치는 구 이름이 있는 광역시는 '시 구'로, 나머지는 시·군 이름으로 카카오 주소를 확인한다
const METRO = new Set(['서울', '부산', '대구', '인천', '광주', '대전', '울산']);
const clean = (s) => String(s ?? '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
// 사이트 날짜에 '20160024' 같은 잘못된 값이 섞여 있다 — 실제로 있는 날짜만 쓰고 나머지는 비운다
const toDate = (s) => {
  const d = String(s ?? '').replace(/\D/g, '');
  if (d.length !== 8) return null;
  const [y, m, day] = [Number(d.slice(0, 4)), Number(d.slice(4, 6)), Number(d.slice(6))];
  const date = new Date(Date.UTC(y, m - 1, day));
  const real = date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === day;
  return real ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}` : null;
};

/**
 * @param rows 사이트의 한 프로그램 목록
 * @param opts.programName 회차 제목에 쓰는 이름 ('생활의 달인 101회')
 * @param opts.source 후보 sources 에 남길 주소
 * @param opts.titleFromDesc desc 가 회차 제목인 프로그램(백반기행)
 */
export function toProgramData(rows, { programName, source, titleFromDesc = false }) {
  const items = rows.map((r) => {
    const l1 = clean(r.address_level1);
    const l2 = clean(r.address_level2);
    return {
      episodeNo: Number(r.air_no || r.youtube_episode) || 0,
      date: toDate(r.youtube_date),
      videoId: clean(r.youtube_id) || null,
      desc: clean(r.desc),
      name: clean(clean(r.shop_kor).replace(/\([^)]*\)/g, '')),
      menu: clean(r.menu) || null,
      region: `${l1} ${l2}`.trim(),
      regionKeywords: [METRO.has(l1) ? `${l1} ${l2}` : l2],
    };
  }).filter((x) => x.name && x.region);

  // 같은 회차의 같은 가게는 하나로, 회차를 아는 가게가 0회(회차 미상)에도 있으면 0회 쪽은 버린다
  const key = (x) => `${x.name.replace(/\s/g, '')}|${x.region}`;
  const known = new Set(items.filter((x) => x.episodeNo > 0).map(key));
  const seen = new Set();
  const kept = items.filter((x) => {
    const k = `${x.episodeNo}|${key(x)}`;
    if (seen.has(k) || (x.episodeNo === 0 && known.has(key(x)))) return false;
    seen.add(k);
    return true;
  });

  const byEp = new Map();
  for (const x of kept) {
    if (!byEp.has(x.episodeNo)) byEp.set(x.episodeNo, []);
    byEp.get(x.episodeNo).push(x);
  }
  const episodes = [...byEp.entries()].sort((a, b) => a[0] - b[0]).map(([no, xs]) => {
    const regions = [...new Set(xs.map((x) => x.region))];
    const cities = [...new Set(xs.map((x) => x.region.split(' ')[0]))];
    const desc = titleFromDesc ? xs.find((x) => x.desc)?.desc : null;
    return {
      episodeNo: no,
      title: no === 0 ? '회차 정보 없음' : desc ? `${no}회 ${desc.replace(/^\d+회\s*/, '')}` : `${programName} ${no}회`,
      videoId: xs.find((x) => x.videoId)?.videoId ?? null,
      region: no === 0 ? '회차 미확인' : regions.length === 1 ? regions[0] : cities.length <= 3 ? cities.join('·') : '여러 지역',
      regionKeywords: [],
      publishedAt: xs.find((x) => x.date)?.date ?? null,
      isOverseas: false,
    };
  });

  const candidates = kept.map(({ episodeNo, name, menu, region, regionKeywords }) => ({
    episodeNo, name, menu, region, regionKeywords, sources: [source],
  }));
  return { episodes, candidates, dropped: items.length - kept.length };
}
