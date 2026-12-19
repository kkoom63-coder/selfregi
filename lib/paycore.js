// 토스페이 결제 공통 로직 — Cloudflare Pages Functions용 (Web 표준 API만 사용).
// functions/api/pay/*.js 가 import 한다. 배포 산출물(dist)에는 포함하지 않는다(build_cf.sh).
// 근거 문서: docs-pay.toss.im (결제 생성 /api/v2/payments · 승인 /api/v2/execute · 상태 /api/v2/status)
//
// 환경변수 (Cloudflare Pages → Settings → Variables and Secrets. 코드·브라우저에 절대 넣지 않는다)
//   TOSSPAY_API_KEY   sk_test_… 또는 sk_live_…
//   PAY_TOKEN_SECRET  이용권 서명용 임의 문자열(32자 이상)
//   PAY_ALLOW_TEST    '1'이면 테스트 결제(mode TEST)로도 이용권을 발급한다. 운영에서는 두지 않는다.

export const PRICE = 9900; // VAT 포함. 금액은 서버만 정한다. (매매 — 옛 코드 호환용)
export const PRODUCT = '셀프등기24 서류 자동완성 (부동산 1건)';
// 상품별 금액(2026-10-11 증여 추가). 이용권에는 상품을 적어 매매 이용권으로 증여 서류가 열리지 않게 한다.
// 상품 표시가 없는 옛 이용권 = 매매.
export const PRODUCTS = {
  sale: { price: 9900, name: '셀프등기24 서류 자동완성 (부동산 1건)' },
  gift: { price: 9900, name: '셀프등기24 증여 서류 자동완성 (부동산 1건)' }, // 2026-11-14 사용자 결정: 14,900 → 9,900
  land: { price: 9900, name: '셀프등기24 대지권 사후등기 서류 자동완성 (부동산 1건)' }, // 2026-12-19 대지권 사후등기 유료화
};
export function productKey(v) { return v === 'gift' ? 'gift' : v === 'land' ? 'land' : 'sale'; }
export function productByPrice(n) { return Object.keys(PRODUCTS).find((k) => PRODUCTS[k].price === Number(n)) || null; }
// 2026-11-14: 매매·증여·대지권이 같은 9,900원이 되어 토스 주문은 주문번호 끝 글자로 상품을 가른다.
// makeOrderNo 글자표(A)에 0·1이 없어 옛 매매 주문과 절대 겹치지 않는다: 증여='1', 대지권='0'.
export const GIFT_MARK = '1';
export const LAND_MARK = '0';
const LEGACY_PRICE = { 14900: 'gift' }; // 2026-11-14 전 증여 가격(그 전 주문의 이용권 재발급용)
export function productOfOrder(orderNo, amount) {
  const n = Number(amount);
  const s = String(orderNo || '');
  if (s.endsWith(GIFT_MARK)) return n === PRODUCTS.gift.price ? 'gift' : null;
  if (s.endsWith(LAND_MARK)) return n === PRODUCTS.land.price ? 'land' : null;
  if (LEGACY_PRICE[n]) return LEGACY_PRICE[n];
  return n === PRODUCTS.sale.price ? 'sale' : null;
}
const PASS_DAYS = 30; // 약관 제5조: 결제일부터 30일 재발급
const BAL_DAYS = 14;  // 2026-10-26 사용자 결정: 매매는 「잔금일부터 14일」까지도 재발급(둘 중 늦은 날) — 잔금일 보정 대비
const BAL_CAP_DAYS = 180; // 잔금일을 먼 미래로 적어 기한을 늘리는 것 방지
const DAY = 86400 * 1000;

// 이용권 만료 = max(결제일+30일, 잔금일+14일의 끝(한국시각 23:59:59)). 잔금일은 결제 직전 이용자가 입력한 값(YYYY-MM-DD) — 결제일+180일까지만 인정
export function passExp(paidAtMs, bal) {
  const base = paidAtMs + PASS_DAYS * DAY;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof bal === 'string' ? bal : '');
  if (!m) return base;
  const endKst = Date.UTC(+m[1], +m[2] - 1, +m[3] + BAL_DAYS + 1) - 9 * 3600 * 1000 - 1; // 잔금일+14일 24시(KST) 직전
  if (!(endKst > base)) return base;
  return Math.min(endKst, paidAtMs + BAL_CAP_DAYS * DAY);
}
const TOSS = 'https://pay.toss.im';
export const ORDER_RE = /^SR\d{14}-[A-Z0-9]{6}$/;
export const DONE = ['PAY_COMPLETE', 'SETTLEMENT_COMPLETE'];

export function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

export function apiKey(env) {
  const k = (env && env.TOSSPAY_API_KEY) || '';
  return /^sk_(test|live)_/.test(k) ? k : null;
}

export function secret(env) {
  const s = (env && env.PAY_TOKEN_SECRET) || '';
  return s.length >= 32 ? s : null;
}

export function modeAllowed(env, mode) {
  return mode === 'LIVE' || (mode === 'TEST' && env && env.PAY_ALLOW_TEST === '1');
}

export async function readJson(request) {
  try { return await request.json(); } catch (e) { return {}; }
}

export async function tossPost(path, body) {
  const r = await fetch(TOSS + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const text = await r.text();
  try { return JSON.parse(text); } catch (e) { return { code: -1, msg: 'invalid response' }; }
}

export function makeOrderNo(product) {
  const d = new Date(Date.now() + 9 * 3600 * 1000); // KST
  const ts = d.toISOString().replace(/\D/g, '').slice(0, 14);
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const rnd = crypto.getRandomValues(new Uint8Array(6));
  let s = '';
  for (const b of rnd) s += A[b % A.length];
  const pk = productKey(product);
  if (pk === 'gift') s = s.slice(0, 5) + GIFT_MARK;
  else if (pk === 'land') s = s.slice(0, 5) + LAND_MARK;
  return 'SR' + ts + '-' + s;
}

const enc = new TextEncoder();
function b64u(bytes) {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function unb64u(s) {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
async function hmac(key, data) {
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(data)));
}

// 부동산 확인(bind)용: 브라우저가 보낸 SHA-256 값을 비밀키로 한 번 더 HMAC 해 저장한다(원문 복원 불가).
export async function hmacHex(env, data) {
  return Array.from(await hmac(secret(env), data), (b) => b.toString(16).padStart(2, '0')).join('');
}

// 이용권: 결제 완료 주문번호에 서명한 값. DB 없이 주문번호·만료만 검증한다.
export async function signPass(env, orderNo, paidAtMs, product, bal) {
  const pk = productKey(product);
  const payload = { o: orderNo, iat: paidAtMs, exp: passExp(paidAtMs, pk === 'sale' ? bal : '') };
  if (pk !== 'sale') payload.p = pk; // 매매는 옛 이용권과 같은 모양 그대로, 증여('gift')·대지권('land') 구분
  const p = b64u(enc.encode(JSON.stringify(payload)));
  const sig = b64u(await hmac(secret(env), p));
  return { token: p + '.' + sig, exp: payload.exp };
}

export async function verifyPass(env, token) {
  if (typeof token !== 'string' || token.length > 400) return null;
  const [p, sig] = token.split('.');
  if (!p || !sig) return null;
  const want = b64u(await hmac(secret(env), p));
  if (want.length !== sig.length) return null;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ sig.charCodeAt(i);
  if (diff !== 0) return null;
  let payload;
  try { payload = JSON.parse(new TextDecoder().decode(unb64u(p))); } catch (e) { return null; }
  if (!payload || !ORDER_RE.test(payload.o) || !(payload.exp > Date.now())) return null;
  return payload;
}

// ── 페이앱(네이버페이 — 카카오페이는 페이앱 미지원, 2026-10-17 확인) — 2026-10-10 ──────────────────────────────
// 근거 문서: docs.payapp.kr/dev_center01.html (JS 결제창 · 결제통보 feedbackurl)
// 페이앱에는 결제 조회 API가 없다 → 결제통보(notify)가 유일한 결제 증거다.
// 통보 내용은 env.paStore(Firestore payapp/{주문번호})에 저장하고, confirm 이 그 기록으로 이용권을 발급한다.
// 환경변수(비밀값): PAYAPP_LINKKEY · PAYAPP_LINKVAL — 페이앱 판매자 관리자의 연동KEY·연동VALUE.
export const PAYAPP_USERID = 'kkoom63';          // 판매자 아이디(결제창에 노출되는 공개값)
export const PAYAPP_SHOP = '셀프등기24';
export const PAYAPP_TYPES = 'card,naverpay';     // 결제창에 보일 수단(2026-12-18 신용·체크카드 + 네이버페이 개통)
export const PA_PAID = '4';                        // pay_state 4 = 결제완료
export const PA_CANCEL = ['8', '9', '16', '31', '32', '64', '70', '71']; // 요청취소·승인취소·부분취소(문서 표·예제 코드 값 합집합)

export function payappKeys(env) {
  // 비밀값 끝에 붙여넣기 줄바꿈·공백이 들어가는 경우가 있어 양끝을 다듬는다(2026-10-10 실결제 테스트에서 인증 실패).
  // 보이지 않는 입력칸에 두 번 붙여넣어 같은 값이 두 번 이어진 경우(2026-10-10 실제 발생)는 한 번으로 본다.
  const once = (x) => { const h = x.length / 2; return x.length >= 8 && x.length % 2 === 0 && x.slice(0, h) === x.slice(h) ? x.slice(0, h) : x; };
  const k = once(String((env && env.PAYAPP_LINKKEY) || '').trim()), v = once(String((env && env.PAYAPP_LINKVAL) || '').trim());
  return k && v ? { linkkey: k, linkval: v } : null;
}

// 길이가 같을 때만 비교하고, 문자마다 XOR — 응답 시간으로 키를 추측하지 못하게.
export function sameStr(a, b) {
  a = String(a || ''); b = String(b || '');
  if (!a || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
