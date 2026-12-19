/* 결제·보안 회귀 시험 (P0-1 bind · P0-2 confirm · P1-1 payapp_notify · P1-11 card) — node tests/pay_security_test.mjs */
import { signPass, verifyPass, makeOrderNo, productOfOrder, PAYAPP_USERID, LAND_MARK, GIFT_MARK } from '../lib/paycore.js';
import { onRequestPost as bindPost } from '../worker/pay/bind.js';
import { onRequestPost as confirmPost } from '../worker/pay/confirm.js';
import { onRequestPost as notifyPost } from '../worker/pay/payapp_notify.js';
import { onRequestPost as paCreatePost } from '../worker/pay/payapp_create.js';
import { onRequestPost as paConfirmPost } from '../worker/pay/payapp_confirm.js';

let fail = 0;
function ok(tag, cond, got) {
  if (!cond) {
    fail++;
    console.log('  ✗ ' + tag + (got !== undefined ? '\n      got ' + JSON.stringify(got) : ''));
  } else {
    console.log('  ✓ ' + tag);
  }
}

const SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef';
const HEX = (c) => c.repeat(64);

function makeMemStore() {
  const m = new Map();
  return {
    _m: m,
    async create(k, v) { m.set(k, { ...v }); },
    async get(k) { return m.has(k) ? { ...m.get(k) } : null; },
    async set(k, patch) { m.set(k, { ...(m.get(k) || {}), ...patch }); },
    async update(k, patch) { m.set(k, { ...(m.get(k) || {}), ...patch }); },
  };
}

function reqJson(url, body) {
  return new Request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

(async function () {
  console.log('[P0-1 bind.js — 신축 대단지 단톡방 공유 & 공란 우회 차단]');
  const bindStore = makeMemStore();
  const env = { PAY_TOKEN_SECRET: SECRET, bindStore };
  const orderNo = makeOrderNo('sale');
  const pass = await signPass(env, orderNo, Date.now(), 'sale', '');

  // 1) 첫 귀속 (101동 1001호)
  let r = await bindPost({ request: reqJson('https://www.selfregi24.com/api/pay/bind', { token: pass.token, u: HEX('1'), a: HEX('a') }), env });
  ok('첫 귀속 200', r.status === 200);

  // 2) 동일 14자리 고유번호로 주소 오타 정정 -> swap 소비 없이 200 허용
  r = await bindPost({ request: reqJson('https://www.selfregi24.com/api/pay/bind', { token: pass.token, u: HEX('1'), a: HEX('b') }), env });
  ok('동일 고유번호 오타 정정 200 (swaps=0)', r.status === 200 && (await bindStore.get(orderNo)).swaps === 0);

  // 3) 같은 지번 신축 단지 다른 세대(고유번호 u2, 주소 a 그대로) -> 1회 swap 허용
  r = await bindPost({ request: reqJson('https://www.selfregi24.com/api/pay/bind', { token: pass.token, u: HEX('2'), a: HEX('a') }), env });
  ok('타 세대 1회차 swap 허용', r.status === 200 && (await r.json()).swapped === true);

  // 4) 같은 지번 신축 단지 3번째 세대(고유번호 u3, 주소 a 그대로) -> 403 차단!
  r = await bindPost({ request: reqJson('https://www.selfregi24.com/api/pay/bind', { token: pass.token, u: HEX('3'), a: HEX('a') }), env });
  ok('같은 지번 타 세대 403 차단', r.status === 403);

  // 5) 고유번호 공란('') + 다른 주소(a='c') 우회 시도 -> 403 차단!
  r = await bindPost({ request: reqJson('https://www.selfregi24.com/api/pay/bind', { token: pass.token, u: '', a: HEX('c') }), env });
  ok('고유번호 공란 우회 403 차단', r.status === 403);

  // 6) 귀속 완료 후 둘 다 공란('', '') -> 400 차단!
  r = await bindPost({ request: reqJson('https://www.selfregi24.com/api/pay/bind', { token: pass.token, u: '', a: '' }), env });
  ok('귀속 후 빈 값 우회 400 차단', r.status === 400);

  console.log('[P0-2 confirm.js — 만료 주문 영구 재발급 차단]');
  const cStore = makeMemStore();
  const oldOrder = makeOrderNo('sale');
  const fortyDaysAgo = Date.now() - 40 * 86400 * 1000;
  await cStore.set(oldOrder, { paidAt: fortyDaysAgo, bal: '', first: fortyDaysAgo, at: fortyDaysAgo });
  const origFetch = global.fetch;
  global.fetch = async () => new Response(JSON.stringify({ code: 0, payStatus: 'SETTLEMENT_COMPLETE', amount: 9900, mode: 'LIVE' }));
  try {
    const cEnv = { TOSSPAY_API_KEY: 'sk_live_dummy', PAY_TOKEN_SECRET: SECRET, bindStore: cStore };
    const cr = await confirmPost({ request: reqJson('https://www.selfregi24.com/api/pay/confirm', { orderNo: oldOrder, bal: '2099-12-31' }), env: cEnv });
    ok('만료 주문 + 미래 bal 연장 시도 -> 410 차단', cr.status === 410, cr.status);

    const freshOrder = makeOrderNo('sale');
    const cr2 = await confirmPost({ request: reqJson('https://www.selfregi24.com/api/pay/confirm', { orderNo: freshOrder, bal: '' }), env: cEnv });
    const d2 = await cr2.json();
    ok('신규 주문 정상 발급 + paidAt 기록', cr2.status === 200 && d2.ok && (await cStore.get(freshOrder)).paidAt > 1e12);
    // 재호출 시 bal을 미래로 늘려도 기존 exp보다 늘어나지 않음
    const cr3 = await confirmPost({ request: reqJson('https://www.selfregi24.com/api/pay/confirm', { orderNo: freshOrder, bal: '2099-12-31' }), env: cEnv });
    const d3 = await cr3.json();
    ok('재호출 시 bal 변조로 exp 연장 불가', cr3.status === 200 && d3.exp === d2.exp, { exp1: d2.exp, exp2: d3.exp });
  } finally {
    global.fetch = origFetch;
  }

  console.log('[P1-1 payapp_notify.js — 취소 주문 웹훅 역순 부활 차단]');
  const paStore = makeMemStore();
  const paEnv = { PAY_TOKEN_SECRET: SECRET, PAYAPP_LINKKEY: 'testkey12345678', PAYAPP_LINKVAL: 'testval12345678', paStore };
  const paOrder = makeOrderNo('sale');
  await paStore.create(paOrder, { st: 'created', price: 9900, product: 'sale', at: Date.now() });
  function notifyReq(state) {
    const p = new URLSearchParams({
      userid: PAYAPP_USERID, linkkey: 'testkey12345678', linkval: 'testval12345678',
      var1: paOrder, price: '9900', pay_state: state, mul_no: '999', pay_type: '1',
    });
    return new Request('https://www.selfregi24.com/api/pay/payapp-notify', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: p.toString(),
    });
  }
  await notifyPost({ request: notifyReq('8'), env: paEnv });
  ok('취소 통보 -> st=cancel', (await paStore.get(paOrder)).st === 'cancel');
  await notifyPost({ request: notifyReq('4'), env: paEnv });
  ok('지연된 paid(4) 통보가 cancel을 부활시키지 못함', (await paStore.get(paOrder)).st === 'cancel', (await paStore.get(paOrder)).st);

  console.log('[P1-11 payapp_create.js — 카드/네이버페이 분기]');
  const prCard = await paCreatePost({ request: reqJson('https://www.selfregi24.com/api/pay/payapp-create', { product: 'sale', paytype: 'card' }), env: paEnv });
  const jCard = await prCard.json();
  ok('card 선택 -> openpaytype=card', prCard.status === 200 && jCard.param.openpaytype === 'card', jCard.param && jCard.param.openpaytype);
  const prBad = await paCreatePost({ request: reqJson('https://www.selfregi24.com/api/pay/payapp-create', { product: 'sale', paytype: 'hack' }), env: paEnv });
  const jBad = await prBad.json();
  ok('비허용 paytype -> card,naverpay 폴백', prBad.status === 200 && jBad.param.openpaytype === 'card,naverpay');

  console.log('[대지권 사후등기 상품(land 9,900원 · LAND_MARK=0) 분리 검증]');
  const oSale = makeOrderNo('sale'), oGift = makeOrderNo('gift'), oLand = makeOrderNo('land');
  ok('주문번호 끝자리 표식 무충돌', !oSale.endsWith(GIFT_MARK) && !oSale.endsWith(LAND_MARK) && oGift.endsWith(GIFT_MARK) && oLand.endsWith(LAND_MARK), { oSale, oGift, oLand });
  ok('productOfOrder 3종 정확 판별', productOfOrder(oSale, 9900) === 'sale' && productOfOrder(oGift, 9900) === 'gift' && productOfOrder(oLand, 9900) === 'land');
  const pLand = await signPass(env, oLand, Date.now(), 'land', '2099-12-31');
  const vLand = await verifyPass(env, pLand.token);
  ok('land 이용권 서명/검증 + p=land + 잔금일 연장 미적용(30일)', vLand && vLand.p === 'land' && (vLand.exp - vLand.iat) === 30 * 86400 * 1000);
  const prLand = await paCreatePost({ request: reqJson('https://www.selfregi24.com/api/pay/payapp-create', { product: 'land', paytype: 'card' }), env: paEnv });
  const jLand = await prLand.json();
  ok('payapp_create land 9,900원 생성', prLand.status === 200 && jLand.product === 'land' && jLand.amount === 9900);

  console.log('[payapp_confirm.js — land 발급 및 만료 주문 410 차단]');
  await paStore.update(jLand.orderNo, { st: 'paid', paidAt: Date.now() });
  const pcOk = await paConfirmPost({ request: reqJson('https://www.selfregi24.com/api/pay/payapp-confirm', { orderNo: jLand.orderNo, bal: '' }), env: paEnv });
  const pcOkJ = await pcOk.json();
  ok('payapp_confirm land 정상 200 + product=land', pcOk.status === 200 && pcOkJ.ok && pcOkJ.product === 'land');
  const oldPa = makeOrderNo('land');
  await paStore.create(oldPa, { st: 'paid', price: 9900, product: 'land', paidAt: Date.now() - 45 * 86400 * 1000, at: Date.now() });
  const pcExp = await paConfirmPost({ request: reqJson('https://www.selfregi24.com/api/pay/payapp-confirm', { orderNo: oldPa, bal: '2099-12-31' }), env: paEnv });
  ok('payapp_confirm 만료 주문 410 차단', pcExp.status === 410, pcExp.status);

  console.log(fail ? fail + '건 실패' : '전부 통과');
  process.exit(fail ? 1 : 0);
})();
