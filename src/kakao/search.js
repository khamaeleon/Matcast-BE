// 카카오 로컬 API 키워드 검색 — https://developers.kakao.com/docs/latest/ko/local/dev-guide#search-by-keyword
const ENDPOINT = 'https://dapi.kakao.com/v2/local/search/keyword.json';

/** 카카오 응답 documents[] 를 그대로 돌려준다 (id, place_name, address_name, road_address_name, x, y, phone …) */
export async function searchKakao(query, { key, fetchImpl = fetch }) {
  const url = `${ENDPOINT}?${new URLSearchParams({ query, size: '15' })}`;
  const res = await fetchImpl(url, { headers: { Authorization: `KakaoAK ${key}` } });
  if (!res.ok) throw new Error(`카카오 검색 실패 (HTTP ${res.status})`);
  const body = await res.json();
  return body.documents ?? [];
}
