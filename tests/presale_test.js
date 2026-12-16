/* 신축 신탁 단지 토지 서류 ③④⑤ 시험 — node tests/presale_test.js (2026-12-16). 값은 합성 */
var fail = 0;
function ok(tag, cond, got) { if (!cond) { fail++; console.log('  ✗ ' + tag + (got !== undefined ? '\n      got ' + JSON.stringify(got) : '')); } else console.log('  ✓ ' + tag); }
// JSZip 대역: document.xml 을 글자로 돌려준다
var LAST = {};
global.JSZip = function () { var files = LAST = {}; var self = {
  file: function (n, c) { files[n] = c; return self; },
  folder: function (d) { return { file: function (n, c) { files[d + '/' + n] = c; return this; }, folder: function (e) { return self.folder(d + '/' + e); } }; },
  generateAsync: function () { return Promise.resolve(files['word/document.xml']); } }; return self; };
global.window = global;
require('../docgen.js');
var D = global.SRDoc;
function text(xml) { return String(xml).replace(/<[^>]+>/g, ''); }

var f = {
  presale: { on: true, trust: true, landTrustDate: '2024년 3월 5일', landTrustNo: '제12345호', landTrustBook: '제2024-100호' },
  sellers: [{ name: '예시자산신탁 주식회사', addr: '서울특별시 예시로 1' }], sellerCeo: '홍길동',
  buyers: [{ name: '김예시', addr: '경기도 예시시 예시로 2' }], agentIdx: 0,
  jibun: '경기도 예시시 예시동 100', aptName: '예시아파트', dong: '101', ho: '1001',
  total: '30000', unit: '45.5', causeYr: '2023', causeMo: '8', causeDy: '17', settleYear: '2026', settleMonth: '11'
};
(async function () {
  console.log('[신탁 단지 토지 서류]');
  var files = await D.presaleTrustFiles(f, { court: '예시지방법원 예시등기소' });
  ok('3종 생성', files.length === 3, files.map(function (x) { return x.name; }));
  ok('⑤ 파일 이름', /^신청서\(토지신탁등기변경\)_101동1001호\.docx$/.test(files[2].name), files[2].name);
  var t3 = text(files[0].blob), t4 = text(files[1].blob), t5 = text(files[2].blob);
  ok('③ 제목 = 신탁재산 처분', t3.indexOf('신탁재산 처분에 따른 포기증서') >= 0);
  ok('③ 날짜 = 계약일', t3.indexOf('2023년  8월  17일') >= 0 && t3.indexOf('2026년') < 0);
  [['④', t4], ['⑤', t5]].forEach(function (p) {
    ok(p[0] + ' 원인 = 계약일 + 신탁재산의 처분(기록례 7)', p[1].indexOf('2023년  8월  17일  신탁재산의 처분') >= 0);
    ok(p[0] + ' 목적 = 신탁등기변경(괄호 없음)', p[1].indexOf('신탁등기변경') >= 0 && p[1].indexOf('(일부말소)') < 0 && p[1].indexOf('일부처분') < 0 && p[1].indexOf('(일부)') < 0);
    ok(p[0] + ' 변경할 사항', p[1].indexOf('2024년 3월 5일 접수 제12345호로 등기된 신탁등기(신탁원부 제2024-100호) 중 지분 30000분의 45.5(제101동 제1001호) 일부말소(포기)') >= 0);
    ok(p[0] + ' 잔금 연월 안 씀', p[1].indexOf('2026년') < 0);
  });
  ok('⑤ 신청인 = 신탁사', t5.indexOf('상호 : 예시자산신탁 주식회사') >= 0);
  ok('⑤ 대리인 = 수분양자', t5.indexOf('성  명 : 김예시') >= 0 && t5.indexOf('위 대리인   김예시') >= 0);
  ok('⑤ 필지당 금액 안내', t5.indexOf('필지당 6,000원') >= 0 && t5.indexOf('필지당 1,200원') >= 0 && t5.indexOf('필지당 4,000원') >= 0);
  ok('⑤ 등기소', t5.indexOf('예시지방법원 예시등기소   귀중') >= 0);
  ok('⑤ 매수인을 등기권리자로 적지 않음', t5.indexOf('등기권리자') < 0);
  ok('⑤ 잔여 지분 계산 문구 없음', t5.indexOf('제외한 나머지') < 0);
  ok('⑤ 토지 등기필정보 칸 없음(단독신청)', t5.indexOf('등기필정보') < 0);
  ok('⑤ 법인등기사항증명서 원용', t5.indexOf('법인등기사항증명서 1통 (동시 접수 소유권이전등기 첨부본 원용)') >= 0);
  ok('Word가 여는 패키지 — .rels 네임스페이스', /xmlns="http:\/\/schemas\.openxmlformats\.org\/package\/2006\/relationships"/.test(LAST['_rels/.rels'] || ''), LAST['_rels/.rels']);
  // 토지 신탁원부를 모를 때 건물 신탁원부(trustBook)로 채우지 않는다(12/16 샘플 — 토지 신탁은 원부 번호가 따로)
  var f2 = Object.assign({}, f, { presale: { on: true, trust: true, trustBook: '제2025-999호' } });
  var w = await D.presaleTrustFiles(f2, {});
  ok('건물 신탁원부를 토지 서류에 쓰지 않음', w.every(function (x) { return text(x.blob).indexOf('제2025-999호') < 0; }));
  var f3 = Object.assign({}, f, { presale: Object.assign({}, f.presale, { landTrustRank: '1' }) });
  var r3 = await D.presaleTrustFiles(f3, {});
  ok('갑구 순위를 알면 목적 「갑구 1번 신탁등기변경」', text(r3[2].blob).indexOf('갑구 1번 신탁등기변경') >= 0);
  var none = await D.presaleTrustFiles({ presale: { on: true, trust: false } });
  ok('신탁 아님 → 0종', none.length === 0);
  console.log(fail ? fail + '건 실패' : '모두 통과'); process.exit(fail ? 1 : 0);
})();
