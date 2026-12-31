// 카카오 로그인(REST). 회원번호만 받는다 — 동의 항목(이름·이메일)은 요청하지 않는다.
const AUTH = 'https://kauth.kakao.com/oauth';
const API = 'https://kapi.kakao.com';
const TIMEOUT_MS = 6000;

/**
 * restKey: REST API 키 · clientSecret: 새 키는 기본으로 켜져 있어 필요하다 · adminKey: 있으면 탈퇴할 때 카카오 연결도 끊는다
 * redirectUri: 카카오 디벨로퍼스에 등록한 주소와 글자까지 같아야 한다
 */
export function createKakaoLogin({ restKey, clientSecret = '', adminKey = '', redirectUri, fetch: f = fetch }) {
  const form = (url, body, headers = {}) =>
    f(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded;charset=utf-8', ...headers }, body: new URLSearchParams(body), signal: AbortSignal.timeout(TIMEOUT_MS) });
  return {
    authorizeUrl: (state) =>
      `${AUTH}/authorize?${new URLSearchParams({ response_type: 'code', client_id: restKey, redirect_uri: redirectUri, state })}`,
    /** 카카오가 준 code → 회원번호(문자열) */
    async userId(code) {
      const res = await form(`${AUTH}/token`, { grant_type: 'authorization_code', client_id: restKey, redirect_uri: redirectUri, code, ...(clientSecret ? { client_secret: clientSecret } : {}) });
      const token = await res.json().catch(() => ({}));
      if (!res.ok || !token.access_token) throw new Error(`카카오 토큰 실패 (HTTP ${res.status} ${token.error_code ?? token.error ?? ''})`);
      const me = await f(`${API}/v2/user/me`, { headers: { authorization: `Bearer ${token.access_token}` }, signal: AbortSignal.timeout(TIMEOUT_MS) });
      const user = await me.json().catch(() => ({}));
      if (!me.ok || !user.id) throw new Error(`카카오 회원 확인 실패 (HTTP ${me.status})`);
      return String(user.id);
    },
    async unlink(kakaoId) {
      if (!adminKey) return;
      const res = await form(`${API}/v1/user/unlink`, { target_id_type: 'user_id', target_id: kakaoId }, { authorization: `KakaoAK ${adminKey}` });
      if (!res.ok) throw new Error(`카카오 연결 끊기 실패 (HTTP ${res.status})`);
    },
  };
}
