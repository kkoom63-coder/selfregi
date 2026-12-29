/* 등기부 점검 탭(regcheck.js) — node tests/regcheck_test.js */
var R = require('../regparse.js'), C = require('./summary_cases.js'), K = require('../regcheck.js'), fail = 0;
function eq(n, a, b) { var x = JSON.stringify(a), y = JSON.stringify(b), ok = x === y; if (!ok) fail++; console.log((ok ? '  ok ' : '  NG ') + n + (ok ? '' : ' → ' + x + ' (기대 ' + y + ')')); }
function P(o) { return R.parseTokens(C.page(o), { ocr: false }); }
function T(a, g) { return a.groups[g].items.map(function (i) { return i.t; }); }
var L1 = ['5', '근저당권설정', '2021년6월1일', '제44444호', '채권최고액 금360,000,000원 근저당권자 예시은행', '김예시'],
  X = ['6', '주택임차권', '2026년3월2일', '제66666호', '임차보증금 금200,000,000원 임차권자 박예시', '김예시'];
console.log('[금액]');
eq('3억 6,000만원', K._krw(360000000), '3억 6,000만원'); eq('12억원', K._krw(1200000000), '12억원'); eq('끝수', K._krw(12345), '12,345원');
console.log('[매매]');
var c = K.analyze(P({ enc: [], liens: [] }), 'buy');
eq('깨끗한 등기부: 없음 목록', c.none, ['근저당권', '전세권', '임차권', '압류', '가압류', '가처분', '경매', '가등기', '신탁']);
eq('깨끗해도 잔금 전 다시 열람', T(c, 0), ['등기부 다시 열람']);
var m = K.analyze(P({ enc: [], liens: [L1, X] }), 'buy');
eq('근저당 금액', T(m, 0)[0], '근저당권 1건 · 채권최고액 3억 6,000만원');
eq('임차권을 따로', T(m, 0)[1], '주택임차권 등기');
eq('근저당이 있으면 없음 목록에 을구 권리를 넣지 않음', m.none.indexOf('임차권'), -1);
console.log('[전월세]');
var j = K.analyze(P({ enc: [], liens: [X] }), 'rent');
eq('소유자는 계약 전에', T(j, 0).some(function (t) { return /^소유자/.test(t); }), true);
eq('묶음 이름', j.groups.map(function (g) { return g.g; }), ['계약 전에', '잔금 전에']);
eq('임대인 문구', /임대인/.test(j.groups[0].items[0].s) && !/매도인/.test(JSON.stringify(j)), true);
console.log('[읽지 못함 · 제한]');
var B = { ok: true, owners: [{ name: '가상갑' }, { name: '가상을' }], liens: [], activeLiens: [], lienStatus: 'unread', blockers: [], blockerStatus: 'check' };
var u = K.analyze(B, 'buy');
eq('못 읽으면 「없음」이라 하지 않음', [u.none, u.groups[0].items.filter(function (i) { return i.level === 'unknown'; }).length], [[], 2]);
eq('소유자 2명 → 신청서 2부 안내', /신청서는 2부/.test(u.groups[1].items[0].s), true);
B.blockers = [{ rank: '4', purpose: '가압류' }]; B.blockerStatus = 'found'; B.isTrust = true;
eq('가압류 · 신탁', T(K.analyze(B, 'buy'), 0).slice(1, 3), ['가압류 · 갑구 4번', '신탁등기']);
var LM = function (rest, k, p) { return K.analyze({ ok: true, owners: [], blockerStatus: 'found', blockers: [{ rank: '1-1', purpose: p || '약정/금지사항/환매특약', rest: rest }] }, k).groups[0].items.filter(function (i) { return /갑구/.test(i.t); })[0]; };
var RT = '이 주택은 「민간임대 주택에 관한 특별법」에 따른 민간임대주택으로서';
eq('민간임대주택(요약표 분류 이름) · 매매', [LM(RT, 'buy').t, /제43조/.test(LM(RT, 'buy').s)], ['민간임대주택 등기 · 갑구 1-1번', true]);
eq('민간임대주택 · 전월세는 보증 가입 확인', /제49조/.test(LM(RT, 'rent').s) && !/매도인/.test(LM(RT, 'rent').s), true);
eq('분양 주택 금지사항', LM('이 주택은 입주예정자의 동의 없이는 양도하거나', 'buy').t, '분양 주택의 금지사항 등기 · 갑구 1-1번');
eq('환매특약', LM('환매기간 2027년 1월 1일까지', 'buy').t, '환매특약 · 갑구 1-1번');
eq('문장을 못 읽으면 분류 이름 그대로(환매로 단정하지 않음)', LM('', 'buy').t, '약정/금지사항/환매특약 · 갑구 1-1번');
var OW = function (n, k) { return JSON.stringify(K.analyze({ ok: true, blockers: [], blockerStatus: 'none', owners: [{ name: n, registryAddress: '가상시 가상로 1' }] }, k)); };
eq('법인 임대인은 신분증 대신 법인등기부 · 위임장', [/신분증/.test(OW('주식회사가상', 'rent')), /법인등기부에서 대표자/.test(OW('주식회사가상', 'rent'))], [false, true]);
eq('법인 매도인은 초본을 말하지 않음', [/초본/.test(OW('가상건설 주식회사', 'buy')), /법인등기부에 「가상시/.test(OW('가상건설 주식회사', 'buy'))], [false, true]);
eq('개인은 그대로', [/신분증/.test(OW('김예시', 'rent')), /매도인 초본에/.test(OW('김예시', 'buy'))], [true, true]);
eq('외화 근저당은 금액을 합치지 않음', T(K.analyze({ ok: true, activeLiens: [{ purpose: '근저당권설정', maxAmount: '미화 100,000' }], owners: [] }, 'buy'), 0)[0], '근저당권 1건');
eq('판독 실패', K.analyze({ ok: false }, 'buy').ok, false);
console.log(fail ? '\n실패 ' + fail + '건' : '\n전부 통과'); process.exit(fail ? 1 : 0);
