// 조사한 가게 후보와 카카오 검색 결과를 비교해 같은 가게인지 판정한다 (순수 함수).

/**
 * 이름 비교용 정규화: 여러 단어로 된 이름의 마지막 단어가 'OO점'(지점명)이면 빼고,
 * 공백·특수문자를 없애고 소문자로. 예) '목포회관 곱창 신당점' → '목포회관곱창'
 */
export function normalizeName(s) {
  const words = s.normalize('NFC').trim().split(/\s+/);
  if (words.length > 1 && /점$/.test(words.at(-1))) words.pop();
  return words.join('').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

/** 지점명을 빼지 않은 정규화 — '정확히 같은 이름' 판정용 */
const plain = (s) => s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

export const docToPlace = (d) => ({
  kakaoPlaceId: d.id,
  name: d.place_name,
  address: d.road_address_name || d.address_name,
  lat: Number(d.y),
  lng: Number(d.x),
  phone: d.phone || null,
});

/**
 * @returns {{ status: 'active'|'needs_review'|'not_found', place?: object, reason: string, docs: object[] }}
 * 이름 일치 = 카카오 이름(정규화)이 후보 이름(정규화)으로 시작. 지역 일치 = 주소에 regionKeywords 중 하나.
 */
export function matchPlace(candidate, docs) {
  const want = normalizeName(candidate.name);
  const named = docs.filter((d) => normalizeName(d.place_name).startsWith(want));
  const inRegion = named.filter((d) => {
    const addr = `${d.address_name ?? ''} ${d.road_address_name ?? ''}`;
    return candidate.regionKeywords.some((k) => addr.includes(k));
  });

  if (inRegion.length === 1) return { status: 'active', place: docToPlace(inRegion[0]), reason: '일치', docs };
  if (inRegion.length > 1) {
    const exact = inRegion.filter((d) => plain(d.place_name) === plain(candidate.name));
    if (exact.length === 1) return { status: 'active', place: docToPlace(exact[0]), reason: '이름 정확히 일치', docs };
    return { status: 'needs_review', reason: '여러 곳 일치', docs };
  }
  if (named.length > 0) return { status: 'needs_review', reason: '지역 불일치', docs };
  return { status: 'not_found', reason: '검색 결과 없음', docs };
}
