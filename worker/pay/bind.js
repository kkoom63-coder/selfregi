// POST /api/pay/bind { token, u, a } — 이용권을 처음 서류를 받은 부동산에 묶는다(약관 「동일 부동산」 재발급).
// u = 부동산 고유번호, a = 소재지번. 브라우저가 표기를 정리해 SHA-256 한 값만 보낸다(원문은 받지 않는다).
// 서버는 비밀키로 한 번 더 HMAC 해 저장한다 — 저장값만으로는 원래 번호·주소를 알 수 없다.
// 동·호, 매수인 이름은 비교하지 않는다(판독·오타로 자주 바뀌고, 같은 집이면 악용 이득이 없다).
//
// 규칙 (2026-12-18 보안 강화 — P0-1 신축 대단지 단톡방 공유 차단)
//   · 아직 귀속 전(!doc)이고 빈 값이면 허용(빈 양식 테스트)
//   · 이미 귀속된 주문(doc.u 또는 doc.a 존재)에서 둘 다 비워 보내면 400 거절(고유번호 공란 우회 차단)
//   · 14자리 고유번호가 일치(u === doc.u)하면 동일 호수 확실 → 주소/동·호 오타 정정 허용
//   · 고유번호가 다르거나(uDiff), 고유번호 일치 없이 소재지·동·호 해시가 다르면(aDiff && !uSame) 「다른 부동산」 → SWAP_LIMIT(1회) 초과 시 403 거절
import { json, secret, verifyPass, readJson, hmacHex } from '../../lib/paycore.js';

const HEX = /^[0-9a-f]{64}$/;
const SWAP_LIMIT = 1;

export async function onRequestPost({ request, env }) {
  if (!secret(env) || !env.bindStore) return json(503, { ok: false, msg: '확인 설정이 아직 완료되지 않았습니다.' });

  const b = await readJson(request);
  const p = await verifyPass(env, b.token);
  if (!p) return json(400, { ok: false, msg: '이용권이 만료되었거나 올바르지 않습니다.' });

  const u = HEX.test(String(b.u || '')) ? await hmacHex(env, 'u:' + b.u) : '';
  const a = HEX.test(String(b.a || '')) ? await hmacHex(env, 'a:' + b.a) : '';

  let doc;
  try { doc = await env.bindStore.get(p.o); } catch (e) {
    console.error('bind store read fail', p.o, e && e.message);
    return json(200, { ok: true, bound: false }); // 저장소 장애로 결제한 이용자를 막지 않는다
  }
  const hasBound = !!(doc && (doc.u || doc.a));
  if (!u && !a) {
    if (hasBound) {
      return json(400, { ok: false, code: 'PROPERTY_REQUIRED', msg: '부동산 고유번호 또는 소재지·동·호를 입력해 주세요.' });
    }
    return json(200, { ok: true, bound: false });
  }
  const now = Date.now();
  try {
    if (!hasBound) {
      await env.bindStore.set(p.o, { u, a, swaps: 0, first: (doc && doc.first) || now, at: now });
      return json(200, { ok: true, bound: true });
    }
    const uSame = !!(u && doc.u && u === doc.u);
    const uDiff = !!(u && doc.u && u !== doc.u);
    const aDiff = !!(a && doc.a && a !== doc.a);
    if (uDiff || (aDiff && !uSame)) {
      const swaps = Number(doc.swaps || 0);
      if (swaps >= SWAP_LIMIT) {
        console.warn('bind other property', p.o);
        return json(403, { ok: false, code: 'OTHER_PROPERTY',
          msg: '이 결제는 처음 서류를 받은 부동산용입니다. 다른 부동산은 새로 결제해 주세요. 정정이 필요하면 주문번호와 함께 selfregi999@gmail.com으로 문의해 주세요.' });
      }
      await env.bindStore.set(p.o, { u: u || doc.u || '', a: a || doc.a || '', swaps: swaps + 1, at: now });
      return json(200, { ok: true, bound: true, swapped: true });
    }
    // 동일 부동산 확인됨 — 비어 있던 칸만 채운다.
    const patch = { at: now };
    if (u && !doc.u) patch.u = u;
    if (a && !doc.a) patch.a = a;
    await env.bindStore.set(p.o, patch);
    return json(200, { ok: true, bound: true });
  } catch (e) {
    console.error('bind store write fail', p.o, e && e.message);
    return json(200, { ok: true, bound: false });
  }
}

export function onRequest() {
  return json(405, { ok: false, msg: 'POST only' });
}
