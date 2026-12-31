// 구글 로그인(OpenID Connect). 계정 번호(sub)만 받는다 — 이름·이메일 권한은 요청하지 않는다.
const TIMEOUT_MS = 6000;
const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

/** redirectUri: 구글 클라우드의 '웹 애플리케이션' 클라이언트에 등록한 주소와 글자까지 같아야 한다 */
export function createGoogleLogin({ clientId, clientSecret, redirectUri, fetch: f = fetch }) {
  return {
    authorizeUrl: (state) =>
      `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: redirectUri, scope: 'openid', prompt: 'select_account', state })}`,
    /** 구글이 준 code → 계정 번호(문자열) */
    async userId(code) {
      const res = await f('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'authorization_code', client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, code }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const token = await res.json().catch(() => ({}));
      if (!res.ok || !token.id_token) throw new Error(`구글 토큰 실패 (HTTP ${res.status} ${token.error ?? ''})`);
      // 구글 서버에서 https 로 바로 받은 것이라 서명 대신 받는 곳·보낸 곳·기한만 확인한다(OpenID Connect Core 3.1.3.7)
      let me = {};
      try { me = JSON.parse(Buffer.from(token.id_token.split('.')[1], 'base64url').toString()); } catch { /* 아래에서 거른다 */ }
      if (me.aud !== clientId || !ISSUERS.includes(me.iss) || !(me.exp * 1000 > Date.now()) || !me.sub) throw new Error('구글 회원 확인 실패');
      return String(me.sub);
    },
  };
}
