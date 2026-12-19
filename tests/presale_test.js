/* 신축 신탁 단지 토지 서류 ③④⑤ 시험 — node tests/presale_test.js (2026-12-16). 값은 합성 */
var fail = 0;
function ok(tag, cond, got) { if (!cond) { fail++; console.log('  ✗ ' + tag + (got !== undefined ? '\n      got ' + JSON.stringify(got) : '')); } else console.log('  ✓ ' + tag); }
// JSZip 대역: document.xml 을 글자로 돌려준다. loadAsync 는 템플릿(base64 docx)을 zlib 로 실제로 푼다(12/17 ④⑤ 템플릿화)
var zlib = require('zlib'), fs = require('fs'), path = require('path');
function unzip(buf) {
  var out = {}, eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  var n = buf.readUInt16LE(eocd + 10), p = buf.readUInt32LE(eocd + 16);
  for (var i = 0; i < n; i++) {
    var method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28);
    var el = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), lo = buf.readUInt32LE(p + 42);
    var name = buf.slice(p + 46, p + 46 + nl).toString('utf8');
    var ds = lo + 30 + buf.readUInt16LE(lo + 26) + buf.readUInt16LE(lo + 28), raw = buf.slice(ds, ds + csize);
    out[name] = (method === 8 ? zlib.inflateRawSync(raw) : raw).toString('utf8');
    p += 46 + nl + el + cl;
  }
  return out;
}
var LAST = {};
function fakeZip(files) { LAST = files; var self = {
  file: function (n, c) { if (c === undefined) return files[n] == null ? null : { async: function () { return Promise.resolve(files[n]); } }; files[n] = c; return self; },
  folder: function (d) { return { file: function (n, c) { files[d + '/' + n] = c; return this; }, folder: function (e) { return self.folder(d + '/' + e); } }; },
  generateAsync: function () { return Promise.resolve(files['word/document.xml']); } }; return self; }
global.JSZip = function () { return fakeZip({}); };
global.JSZip.loadAsync = function (bytes) { return Promise.resolve(fakeZip(unzip(Buffer.from(bytes)))); };
global.window = global;
global.atob = global.atob || function (s) { return Buffer.from(s, 'base64').toString('binary'); };
['tpl_wimi.js', 'tpl_apply.js'].forEach(function (fn) {
  var src = fs.readFileSync(path.join(__dirname, '..', fn), 'utf8'), re = /const (\w+_B64) = "([^"]+)"/g, m;
  while ((m = re.exec(src))) global[m[1]] = m[2];
});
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
  ok('③ 작성일 공란(신탁사 날인 시 기재)', t3.indexOf('년     월     일') >= 0 && t3.indexOf('2023년') < 0 && t3.indexOf('2026년') < 0);
  [['④', t4], ['⑤', t5]].forEach(function (p) {
    ok(p[0] + ' 원인 = 계약일 + 신탁재산의 처분(기록례 7)', /2023년\s+8월\s+17일\s*신탁재산의 처분/.test(p[1]), p[1].slice(0, 400));
    ok(p[0] + ' 목적 = 신탁등기변경(괄호 없음)', p[1].indexOf('신탁등기변경') >= 0 && p[1].indexOf('(일부말소)') < 0 && p[1].indexOf('일부처분') < 0 && p[1].indexOf('(일부)') < 0);
    ok(p[0] + ' 변경할 사항', p[1].indexOf('2024년 3월 5일 접수 제12345호로 등기된 신탁등기(신탁원부 제2024-100호) 중 지분 30000분의 45.5(제101동 제1001호) 일부말소(포기)') >= 0);
    ok(p[0] + ' 잔금 연월 안 씀', p[1].indexOf('2026년') < 0);
  });
  ok('⑤ 신청인 = 신탁사', t5.indexOf('예시자산신탁 주식회사 (대표이사 홍길동)') >= 0 && t5.indexOf('위 신청인     예시자산신탁 주식회사') >= 0);
  ok('⑤ 대리인 = 수분양자', t5.indexOf('위 대리인   김예시') >= 0);
  ok('④ 위임인 = 신탁사 · 대리인 = 수분양자', t4.indexOf('신청인겸수탁자') >= 0 && t4.indexOf('예시자산신탁 주식회사 (대표이사 홍길동)') >= 0 && t4.indexOf('김예시') >= 0);
  ok('④⑤ 기존 양식 틀(매매 · 건물 문구 남지 않음)', ['1동의 건물', '소유권이전', '이 전 할 지 분', '{{'].every(function (k) { return t4.indexOf(k) < 0 && t5.replace('소유권이전등기 첨부본', '').indexOf(k) < 0; }));
  ok('④ 칸 이름 = 변경할 사항', t4.indexOf('변 경 할 사 항') >= 0);
  ok('⑤ 양식 제목 · 접수 칸', t5.indexOf('신탁등기변경등기신청') >= 0 && t5.indexOf('즉시접수') >= 0);
  ok('④⑤ 토지 표시', t4.indexOf('1. 경기도 예시시 예시동 100') >= 0 && t5.indexOf('1. 경기도 예시시 예시동 100') >= 0);
  ok('⑤ 등기소', t5.indexOf('예시지방법원 예시등기소    귀중') >= 0);
  ok('⑤ 매수인을 등기권리자로 적지 않음', t5.indexOf('등기권리자') < 0);
  ok('⑤ 잔여 지분 계산 문구 없음', t5.indexOf('제외한 나머지') < 0);
  ok('⑤ 토지 등기필정보 칸 없음(단독신청)', t5.indexOf('등기필정보') < 0);
  ok('⑤ 법인등기사항증명서 원용', t5.indexOf('법인등기사항증명서   1통') >= 0 && t5.indexOf('(동시 접수 소유권이전등기 첨부본 원용)') >= 0);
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

  // P0-5: 신축 신탁 일괄신청 건물 신청서 수수료 22,000원(18,000+4,000), 비신탁 18,000원
  var bTrust = await D.applyFiles(f, {}, { court: '예시지방법원 예시등기소' });
  ok('P0-5 신탁 건물 신청서 수수료 22,000원', text(bTrust.files[0].blob).indexOf('22,000') >= 0);
  var fPlain = Object.assign({}, f, { presale: { on: true, trust: false } });
  var bPlain = await D.applyFiles(fPlain, {}, { court: '예시지방법원 예시등기소' });
  ok('P0-5 비신탁 건물 신청서 수수료 18,000원', text(bPlain.files[0].blob).indexOf('18,000') >= 0);

  // P0-6: SRResume.scrub이 법인등록번호(110111-XXXXXXX)를 보존하고 개인 주민번호만 삭제
  global.self = global;
  require('../resume.js');
  var sc = global.SRResume.scrub({
    sellerCorpReg: '110111-1348237',
    sellers: [{ name: '한국토지신탁', corpReg: '110111-1348237', rrn: '800101-1234567' }],
    buyerRrn: '900101-2345678',
    memo: '참고 900101-1234567'
  });
  ok('P0-6 법인등록번호 보존', sc.sellerCorpReg === '110111-1348237' && sc.sellers[0].corpReg === '110111-1348237', sc);
  ok('P0-6 개인 주민번호 삭제', !sc.buyerRrn && !sc.sellers[0].rrn && !sc.memo, sc);

  // P0-4: 다필지(2필지 이상 · 비-대 지목) landParcels 원문 출력 검증
  var fMulti = Object.assign({}, f, {
    landParcels: [
      { no: 1, jibun: '경기도 예시시 예시동 산 12-3', category: '잡종지', area: '1234.5' },
      { no: 2, jibun: '경기도 예시시 예시동 100', category: '대', area: '28765.5' }
    ]
  });
  var apMulti = await D.applyFiles(fMulti, {}, { court: '예시지방법원 예시등기소' });
  var apTxt = text(apMulti.files[0].blob);
  ok('P0-4 신청서 다필지 1번(잡종지) 원문 출력', apTxt.indexOf('1. 경기도 예시시 예시동 산 12-3 잡종지 1234.5㎡') >= 0);
  ok('P0-4 신청서 다필지 2번(대) 원문 출력', apTxt.indexOf('2. 경기도 예시시 예시동 100 대 28765.5㎡') >= 0);
  ok('P0-4 허위 합성(대 30000㎡) 미출력', apTxt.indexOf('대 30000㎡') < 0);
  var psMulti = await D.presaleTrustFiles(fMulti, { court: '예시지방법원 예시등기소' });
  ok('P0-4 ③④⑤ 토지 신탁 서류도 다필지 원문 출력', psMulti.every(function (x) {
    var t = text(x.blob);
    return t.indexOf('1. 경기도 예시시 예시동 산 12-3 잡종지 1234.5㎡') >= 0 && t.indexOf('2. 경기도 예시시 예시동 100 대 28765.5㎡') >= 0;
  }));

  console.log(fail ? fail + '건 실패' : '모두 통과'); process.exit(fail ? 1 : 0);
})();
