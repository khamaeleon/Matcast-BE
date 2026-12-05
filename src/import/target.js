// 카카오에서 찾을 대상: 이름 + 지역. 후보에 지역이 있으면 그것을, 없으면 회차 지역을 쓴다.
// (또간집은 회차 = 한 지역, 맛있는 녀석들은 한 회차에 여러 도시가 나와서 가게마다 지역을 적는다)
export function searchTarget(candidate, episode) {
  const own = candidate.region && candidate.regionKeywords?.length;
  return {
    name: candidate.name,
    region: own ? candidate.region : episode.region,
    regionKeywords: own ? candidate.regionKeywords : episode.regionKeywords,
  };
}
