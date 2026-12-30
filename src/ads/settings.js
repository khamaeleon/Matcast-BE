// 앱 광고(AdMob 네이티브) 설정. app_config 의 key 'ads' 한 행.
// test 가 켜져 있으면 앱은 구글 테스트 광고만 띄운다. 실제 광고는 어드민에서 끄고 광고 단위 ID 를 넣어야 나온다.

/** 광고 위치: 목록 탭 사이, 가게 상세 */
export const AD_AREAS = { list: '목록', detail: '가게 상세' };
const UNIT_RE = /^ca-app-pub-\d{16}\/\d{10}$/;
const isObj = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

/** 저장한 적이 없을 때: 테스트 광고. 단위 ID 는 애드몹 'matcast' 앱의 matcast-list·matcast-detail(비밀값 아님) */
export const DEFAULT_ADS = {
  test: true,
  list: { enabled: true, androidUnit: 'ca-app-pub-9915958496688455/7985558221' },
  detail: { enabled: true, androidUnit: 'ca-app-pub-9915958496688455/7793986539' },
};

/** 어드민이 보낸 값 확인 → { ads } 또는 { error } */
export function parseAds(raw) {
  if (!isObj(raw) || typeof raw.test !== 'boolean') return { error: '광고 설정 형식이 맞지 않아요' };
  const ads = { test: raw.test };
  for (const [area, label] of Object.entries(AD_AREAS)) {
    const v = raw[area];
    if (!isObj(v) || typeof v.enabled !== 'boolean' || typeof v.androidUnit !== 'string') return { error: `${label} 광고 설정 형식이 맞지 않아요` };
    const androidUnit = v.androidUnit.trim();
    if (androidUnit && !UNIT_RE.test(androidUnit)) return { error: `${label} 광고 단위 ID 를 확인해 주세요. ca-app-pub-숫자 16자리/숫자 10자리 모양이에요` };
    if (!raw.test && v.enabled && !androidUnit) return { error: `실제 광고를 켜려면 ${label} 광고 단위 ID 가 필요해요` };
    ads[area] = { enabled: v.enabled, androidUnit };
  }
  return { ads };
}

export async function getAds(query) {
  const [row] = await query("select value from app_config where key = 'ads'");
  return row ? (parseAds(row.value).ads ?? DEFAULT_ADS) : DEFAULT_ADS;
}

export async function saveAds(query, ads) {
  await query(
    `insert into app_config (key, value) values ('ads', $1::jsonb)
     on conflict (key) do update set value = excluded.value, updated_at = now()`,
    [JSON.stringify(ads)],
  );
}
