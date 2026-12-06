// 유튜브 플레이스(https://youtubeplace.co.kr) 데이터 → 가져오기 입력(episodes.json, candidates.json) (순수 함수)
// 사이트는 /youtubeData.json 하나에 채널(channelList)·영상(contentList)·가게(restaurantList)를 다 담아 둔다.
// 가져오는 것은 영상(회차)·가게 이름·시군구뿐. 주소·좌표·전화·업종은 카카오 검색(run.js)으로 채운다.
// (사이트의 소개 글·메뉴·가격·사진은 가져오지 않는다)

export const SOURCE = 'https://youtubeplace.co.kr';
const METRO = new Set(['서울', '부산', '대구', '인천', '광주', '대전', '울산']);
const clean = (s) => String(s ?? '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();

/** 주소 앞 두 마디 → 카카오 검색용 지역. '전남광주'(통합 시도명)는 카카오 주소가 예전 이름일 수 있어 둘 다 */
function regionOf(address) {
  const [l1, l2] = address.split(' ');
  if (!l1 || !l2) return { region: l1 ?? '', regionKeywords: [] };
  if (l1 === '전남광주') {
    return /구$/.test(l2)
      ? { region: `광주 ${l2}`, regionKeywords: [`광주 ${l2}`, `전남광주 ${l2}`] }
      : { region: `전남 ${l2}`, regionKeywords: [l2] };
  }
  return { region: `${l1} ${l2}`, regionKeywords: [METRO.has(l1) ? `${l1} ${l2}` : l2] };
}

/** 채널 하나의 회차·후보. 또간집처럼 제목에 'EP.73' 이 있으면 그 번호, 없으면 올린 날짜 순서(1부터) */
export function toChannelData(data, channelKey) {
  const byId = new Map(data.restaurantList.map((r) => [r.id, r]));
  const videos = data.contentList
    .filter((v) => v.fk_channelId === channelKey)
    .sort((a, b) => String(a.publishedAt).localeCompare(String(b.publishedAt)));
  const epNos = videos.map((v) => v.title.match(/EP\.?\s*(\d+)/i)?.[1]);
  const useTitleNo = epNos.length > 0 && epNos.every(Boolean) && new Set(epNos).size === epNos.length;

  const episodes = [];
  const candidates = [];
  videos.forEach((v, i) => {
    const episodeNo = useTitleNo ? Number(epNos[i]) : i + 1;
    const places = (v.restaurantIds ?? []).map((id) => byId.get(id)).filter(Boolean);
    const items = places.map((r) => {
      const { region, regionKeywords } = regionOf(clean(r.roadAddress || r.address));
      return {
        episodeNo,
        name: clean(clean(r.name).replace(/\([^)]*\)/g, '')),
        menu: null,
        region,
        regionKeywords,
        sources: [SOURCE, `https://www.youtube.com/watch?v=${v.ytbVideoId}`],
      };
    }).filter((c) => c.name && c.region);
    const regions = [...new Set(items.map((c) => c.region))];
    const cities = [...new Set(items.map((c) => c.region.split(' ')[0]))];
    episodes.push({
      episodeNo,
      title: clean(v.title),
      videoId: v.ytbVideoId || null,
      region: regions.length === 1 ? regions[0] : cities.length && cities.length <= 3 ? cities.join('·') : '여러 지역',
      regionKeywords: [],
      publishedAt: v.publishedAt ? String(v.publishedAt).slice(0, 10) : null,
      isOverseas: false,
      source: 'youtubeplace',
    });
    candidates.push(...items);
  });
  return { episodes, candidates };
}

/**
 * 이미 있는 data/<program> 과 합치기: 직접 조사한 회차·후보(유튜브 플레이스에서 온 게 아닌 것)는 그대로 두고,
 * 예전에 유튜브 플레이스에서 가져온 것만 새 것으로 바꾼다. 같은 회차 번호면 직접 조사한 회차가 이긴다.
 */
export function mergeProgramData(existing, fresh) {
  const ownEpisodes = (existing.episodes ?? []).filter((e) => e.source !== 'youtubeplace');
  const ownCandidates = (existing.candidates ?? []).filter((c) => !(c.sources ?? []).includes(SOURCE));
  const taken = new Set(ownEpisodes.map((e) => e.episodeNo));
  const episodes = [...ownEpisodes, ...fresh.episodes.filter((e) => !taken.has(e.episodeNo))].sort((a, b) => a.episodeNo - b.episodeNo);
  return { episodes, candidates: [...fresh.candidates.filter((c) => !taken.has(c.episodeNo)), ...ownCandidates] };
}
