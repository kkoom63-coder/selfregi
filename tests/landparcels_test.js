// 대지권의 목적인 토지의 표시 — 필지 전부 보존(landParcels) 시험 (2026-12-18, 감사 P0-4)
// 실행: node tests/landparcels_test.js
var R = require('../regparse.js'), P = R._internal.parcelsOf, fail = 0;
function eq(name, got, want) {
  var g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) console.log('ok  ' + name);
  else { fail++; console.log('FAIL ' + name + '\n  got  ' + g + '\n  want ' + w); }
}
function rec(no, jibun, cat, area) { return { no: no, cells: [String(no), jibun, cat, area, ''] }; }

// 1. 실물 PDF와 같은 1필지
eq('1필지', P({ recs: [rec(1, '1. 광주광역시 서구 쌍촌동 1393', '대', '63527.1㎡')] }),
  { parcels: [{ no: 1, jibun: '광주광역시 서구 쌍촌동 1393', category: '대', area: '63527.1' }], multiRec: false });

// 2. 2필지 · 지목이 다른 필지 · 지번이 두 줄로 접힌 경우
eq('2필지 · 지목 혼합 · 줄 접힘', P({ recs: [rec(1,
  '1. 경기도 평택시 장안동\n산 12-3\n2. 경기도 평택시 장안동 100', '잡종지\n대', '1,234.5㎡\n20000㎡')] }),
  { parcels: [
    { no: 1, jibun: '경기도 평택시 장안동 산 12-3', category: '잡종지', area: '1234.5' },
    { no: 2, jibun: '경기도 평택시 장안동 100', category: '대', area: '20000' }], multiRec: false });

// 3. 뒤 표시번호가 같은 필지를 고쳐 적으면 뒤의 것
eq('변경 기록', P({ recs: [
  rec(1, '1. 서울특별시 강동구 상일동 1\n2. 서울특별시 강동구 상일동 2', '대\n대', '100㎡\n200㎡'),
  rec(2, '2. 서울특별시 강동구 상일동 2', '대', '250㎡')] }),
  { parcels: [
    { no: 1, jibun: '서울특별시 강동구 상일동 1', category: '대', area: '100' },
    { no: 2, jibun: '서울특별시 강동구 상일동 2', category: '대', area: '250' }], multiRec: true });

// 4. 번호 줄이 없으면 만들지 않는다(종전 landJibun 경로만)
eq('번호 없음', P({ recs: [rec(1, '서울특별시 강동구 상일동 1', '대', '100㎡')] }), null);
eq('빈 섹션', P(null), null);

if (fail) { console.log('\n실패 ' + fail); process.exit(1); }
console.log('\n전부 통과');
