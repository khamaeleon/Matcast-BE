// 여러 앱 어드민을 한 화면에 모은 허브(admin-hub)만 이 어드민을 iframe 으로 띄울 수 있다.
// .env 의 ADMIN_HUB_ORIGINS(공백·쉼표 구분 https 주소)로 바꿀 수 있다. MHz-BE src/admin/preview.js 와 같은 규칙.
export const DEFAULT_HUB_ORIGINS = ['https://admin.adpilot.co.kr'];

/** 허브 주소 목록: https(로컬 확인용 localhost 포함) origin 만 남긴다. 없거나 모두 잘못되면 기본 주소 */
export function hubOrigins(value) {
  const list = String(value ?? '').split(/[\s,]+/).flatMap((v) => {
    try {
      const url = new URL(v);
      return url.protocol === 'https:' || url.hostname === 'localhost' || url.hostname === '127.0.0.1' ? [url.origin] : [];
    } catch { return []; }
  });
  return list.length ? [...new Set(list)] : DEFAULT_HUB_ORIGINS;
}

/** 어드민 페이지를 넣을 수 있는 곳: 자기 자신과 허브만 */
export const frameAncestors = (hubs) => `frame-ancestors 'self' ${hubs.join(' ')}`;
