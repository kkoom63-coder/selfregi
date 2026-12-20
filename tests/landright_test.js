/* 대지권 사후등기 3~6종 서류 엔진 시험 — node tests/landright_test.js (2026-12-19). 값은 합성 */
var zlib = require('zlib'), fs = require('fs'), path = require('path');
var fail = 0;
function ok(tag, cond, got) {
  if (!cond) { fail++; console.log('  ✗ ' + tag + (got !== undefined ? '\n      got ' + JSON.stringify(got) : '')); }
  else console.log('  ✓ ' + tag);
}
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
function fakeZip(files) {
  var self = {
    file: function (n, c) { if (c === undefined) return files[n] == null ? null : { async: function () { return Promise.resolve(files[n]); } }; files[n] = c; return self; },
    folder: function (d) { return { file: function (n, c) { files[d + '/' + n] = c; return this; }, folder: function (e) { return self.folder(d + '/' + e); } }; },
    generateAsync: function () { return Promise.resolve(files['word/document.xml']); }
  };
  return self;
}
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

(async function () {
  var base = {
    sellerKind: 'public',
    sellers: [{ name: '서울주택도시공사', addr: '서울특별시 강남구 개포로 621' }],
    sellerCeo: '김예시', sellerCorpReg: '110111-0000001',
    buyers: [{ name: '이수분양', addr: '서울특별시 강동구 고덕로 100', rrn: '' }],
    jibun: '서울특별시 강동구 강일동 100', aptName: '고덕강일예시단지', dong: '801', floor: '10', ho: '1002',
    propStruct: '철근콘크리트구조', propArea: '59.98', propertyUid: '1101-2023-000001',
    total: '35000.5', unit: '34.21',
    causeYr: '2024', causeMo: '5', causeDy: '20',
    landParcels: [
      { no: 1, jibun: '서울특별시 강동구 강일동 100', category: '대', area: '20000.5' },
      { no: 2, jibun: '서울특별시 강동구 강일동 101', category: '대', area: '15000' }
    ]
  };

  console.log('[대지권 사후등기 — SH/LH/시행사 기본 3종]');
  var pub = await D.landRightFiles(base, { court: '서울동부지방법원 등기국' });
  ok('비신탁 3종 생성', pub.length === 3, pub.map(function (x) { return x.name; }));
  var t1 = text(pub[0].blob), t2 = text(pub[1].blob), t3 = text(pub[2].blob);
  ok('① 위임장 목적=소유권일부이전 · 원인=전유부분의 취득', t1.indexOf('소유권일부이전') >= 0 && t1.indexOf('전유부분(제801동 제1002호)의 취득') >= 0);
  ok('① 위임장 다필지 원문 보존', t1.indexOf('1. 서울특별시 강동구 강일동 100 대 20000.5㎡') >= 0 && t1.indexOf('2. 서울특별시 강동구 강일동 101 대 15000㎡') >= 0);
  ok('② 소유권일부이전 신청서 수수료 2필지 36,000원 + 법인등록번호', t2.indexOf('소유권일부이전등기신청(대지사용권 사후취득)') >= 0 && t2.indexOf('36,000') >= 0 && t2.indexOf('110111-0000001') >= 0);
  var one = await D.landRightFiles(Object.assign({}, base, { landParcels: [] }), {});
  ok('② 필지 정보 없으면 1필지 18,000원', text(one[1].blob).indexOf('18,000') >= 0 && text(one[1].blob).indexOf('36,000') < 0);
  ok('③ 대지권표시 변경등기 신청서 단독·7,200원·4,000원·동시신청', t3.indexOf('부동산표시변경등기신청 (대지권표시)') >= 0 && t3.indexOf('합계 금 7,200원') >= 0 && t3.indexOf('금 4,000원') >= 0 && t3.indexOf('소유권대지권') >= 0 && t3.indexOf('35000.5분의 34.21') >= 0);
  ok('③ 대지권표시 신청서 관할등기소', t3.indexOf('서울동부지방법원 등기국    귀중') >= 0);

  console.log('[대지권 사후등기 — 신탁사 매도 6종]');
  var tr = await D.landRightFiles(Object.assign({}, base, {
    sellerKind: 'trust',
    sellers: [{ name: '예시자산신탁 주식회사', addr: '서울특별시 강남구 테헤란로 1' }],
    landTrustRank: '2', landTrustDate: '2022년 4월 1일', landTrustNo: '제11111호', landTrustBook: '제2022-55호'
  }), { court: '수원지방법원 화성등기소' });
  ok('신탁사 6종 생성', tr.length === 6, tr.map(function (x) { return x.name; }));
  var t4 = text(tr[3].blob), t5 = text(tr[4].blob), t6 = text(tr[5].blob);
  ok('④ 포기증서 작성일 공란 + 다필지 원문', t4.indexOf('년     월     일') >= 0 && t4.indexOf('1. 서울특별시 강동구 강일동 100 대 20000.5㎡') >= 0);
  ok('⑤⑥ 토지신탁변경 갑구 2번 + 신탁원부', t5.indexOf('갑구 2번 신탁등기변경') >= 0 && t6.indexOf('제2022-55호') >= 0);

  console.log('[대지권 사후등기 — 공동명의 3인(대리인 2번째) 위임장 누락·자기위임 방지]');
  var jt = await D.landRightFiles(Object.assign({}, base, {
    buyers: [
      { name: '김철수', addr: '서울시 송파구 1', shareDenom: '3', shareNum: '1' },
      { name: '이영희', addr: '서울시 송파구 1', shareDenom: '3', shareNum: '1' },
      { name: '박민수', addr: '서울시 송파구 1', shareDenom: '3', shareNum: '1' }
    ],
    agentIdx: 1
  }), { court: '서울동부지방법원 등기국' });
  var jt1 = text(jt[0].blob), jt2 = text(jt[1].blob), jt3 = text(jt[2].blob);
  ok('① 위임장 대리인=이영희, 비방문 김철수·박민수 모두 포함', jt1.indexOf('이영희') >= 0 && jt1.indexOf('김철수') >= 0 && jt1.indexOf('박민수') >= 0);
  ok('②③ 신청서 3인 지분·성명 모두 반영', jt2.indexOf('3분의 1') >= 0 && jt2.indexOf('박민수') >= 0 && jt3.indexOf('박민수') >= 0);

  console.log(fail ? fail + '건 실패' : '전부 통과');
  process.exit(fail ? 1 : 0);
})();
