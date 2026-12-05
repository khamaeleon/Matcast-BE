// 조사한 가게 후보와 카카오 검색 결과를 비교해 같은 가게인지 판정한다 (순수 함수).

/**
 * 이름 비교용 정규화: 여러 단어로 된 이름의 마지막 단어가 'OO점'(지점명)이면 빼고,
 * 공백·특수문자를 없애고 소문자로. 예) '목포회관 곱창 신당점' → '목포회관곱창'
 */
// 'OO점'이지만 지점명이 아니라 업종 이름인 단어 — 지우면 '신흥 반점' → '신흥' 처럼 엉뚱한 가게와 맞는다
const NOT_BRANCH = new Set(['반점', '정육점', '주점', '상점', '매점', '편의점', '할인점', '전문점', '면옥점']);

export function normalizeName(s) {
  const words = s.normalize('NFC').trim().split(/\s+/);
  const last = words.at(-1);
  if (words.length > 1 && /점$/.test(last) && !NOT_BRANCH.has(last)) words.pop();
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
  category: d.category_name || null,
  // 카카오는 http 로 주지만 https 로도 열린다(앱 링크·공유용)
  kakaoUrl: d.place_url ? d.place_url.replace(/^http:/, 'https:') : null,
});

/**
 * @returns {{ status: 'active'|'needs_review'|'not_found', place?: object, reason: string, docs: object[] }}
 * 이름 일치 = 지점명을 뺀 이름이 같음. 앞부분만 같으면(할매국수 ↔ 할매국수집) 다른 가게일 수 있어 needs_review.
 * 지역 일치 = 주소에 regionKeywords 중 하나.
 */
export function matchPlace(candidate, docs) {
  const want = normalizeName(candidate.name);
  const regionOk = (d) => {
    const addr = `${d.address_name ?? ''} ${d.road_address_name ?? ''}`;
    return candidate.regionKeywords.some((k) => addr.includes(k));
  };
  const named = docs.filter((d) => normalizeName(d.place_name) === want);
  const inRegion = named.filter(regionOk);

  if (inRegion.length === 1) return { status: 'active', place: docToPlace(inRegion[0]), reason: '일치', docs };
  if (inRegion.length > 1) {
    const exact = inRegion.filter((d) => plain(d.place_name) === plain(candidate.name));
    if (exact.length === 1) return { status: 'active', place: docToPlace(exact[0]), reason: '이름 정확히 일치', docs };
    return { status: 'needs_review', reason: '여러 곳 일치', docs };
  }
  if (named.length > 0) return { status: 'needs_review', reason: '지역 불일치', docs };
  // 한쪽 이름이 다른 쪽의 앞부분(할매국수 ↔ 할매국수집, 목포회관곱창 ↔ 목포회관) — 같은 가게일 수도, 아닐 수도 있어 사람이 확인
  const partial = (d) => {
    const got = normalizeName(d.place_name);
    return got.length >= 2 && (got.startsWith(want) || want.startsWith(got));
  };
  if (docs.some((d) => regionOk(d) && partial(d))) {
    return { status: 'needs_review', reason: '이름 일부만 일치', docs };
  }
  return { status: 'not_found', reason: '검색 결과 없음', docs };
}
