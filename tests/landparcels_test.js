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

// 5. [토지] 등기부 갑구 신탁등기 파싱 (P2-3, 2026-12-20)
var LT = R._internal.parseLandTrust;
var gapBase = [
  '【 표 제 부 】 ( 토지의 표시 )',
  '1 2020년1월10일 경기도 화성시 반월동 974 대 63066.9㎡',
  '【 갑 구 】 ( 소유권에 관한 사항 )',
  '순위번호 등기목적 접수 등기원인 권리자 및 기타사항',
  '1 소유권보존 2020년1월10일 제1000호 소유자 ○○시행사',
  '5 소유권이전 2021년3월15일 제45678호 2021년3월10일 신탁',
  '수탁자 주식회사 하나자산신탁 110111-1714818',
  '신탁원부 제2021-1234호',
  '【 을 구 】 ( 소유권 이외의 권리에 관한 사항 )'
];
eq('토지 신탁등기 기본 추출', LT(gapBase, [{ name: '주식회사 하나자산신탁', role: '수탁자', regNo: '110111-1714818', registryAddress: '서울특별시 강남구 테헤란로 127' }]), {
  rank: '5', date: '2021년 3월 15일', no: '제45678호', book: '제2021-1234호',
  trustee: '주식회사 하나자산신탁', corpReg: '110111-1714818', addr: '서울특별시 강남구 테헤란로 127'
});

// 6. 일부말소(신탁등기변경)가 뒤에 여러 건 있어도 원 신탁등기(5번) 유효
var gapWithPartial = gapBase.slice(0, -1).concat([
  '6 5번신탁등기변경 2024년8월1일 제99999호 2021년6월1일 신탁재산의 처분',
  '지분 63066.9분의 45.12 일부말소',
  '【 을 구 】 ( 소유권 이외의 권리에 관한 사항 )'
]);
eq('일부말소(신탁등기변경) 뒤 원 신탁등기 유지', LT(gapWithPartial, []), {
  rank: '5', date: '2021년 3월 15일', no: '제45678호', book: '제2021-1234호',
  trustee: '주식회사 하나자산신탁', corpReg: '110111-1714818', addr: null
});

// 7. 전부 말소(5번신탁등기말소) 후 7번 새 신탁 설정 → 7번 선택
var gapReTrust = gapBase.slice(0, -1).concat([
  '6 5번신탁등기말소 2022년5월2일 제22222호 2022년5월1일 신탁해지',
  '7 소유권이전 2022년6월3일 제33333호 2022년6월1일 신탁',
  '수탁자 대한토지신탁 주식회사 110111-1492513',
  '신탁원부 제2022-777호',
  '【 주요 등기사항 요약 】'
]);
eq('전부 말소 후 재설정된 최신 신탁(7번) 추출', LT(gapReTrust, []), {
  rank: '7', date: '2022년 6월 3일', no: '제33333호', book: '제2022-777호',
  trustee: '대한토지신탁 주식회사', corpReg: '110111-1492513', addr: null
});

// 8. 전부 말소 후 신탁 없음 → null
var gapAllCancelled = gapBase.slice(0, -1).concat([
  '6 5번신탁등기말소 2022년5월2일 제22222호 2022년5월1일 신탁해지',
  '【 을 구 】 ( 소유권 이외의 권리에 관한 사항 )'
]);
eq('전부 말소 후 신탁 없음 → null', LT(gapAllCancelled, []), null);

// 9. 비신탁(LH·SH 등) 토지 → null
eq('비신탁 토지 → null', LT([
  '【 갑 구 】 ( 소유권에 관한 사항 )',
  '1 소유권보존 2020년1월10일 제1000호 소유자 한국토지주택공사',
  '【 을 구 】 ( 소유권 이외의 권리에 관한 사항 )'
], []), null);

if (fail) { console.log('\n실패 ' + fail); process.exit(1); }
console.log('\n전부 통과');
