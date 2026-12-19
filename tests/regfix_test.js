/* 리포트 D2·D4 회귀 시험 — node tests/regfix_test.js (2026-10-25). 값은 리포트에 적힌 사례를 옮긴 것 */
var R = require('../regparse.js'), I = R._internal, fail = 0;
function eq(tag, got, want) { var ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) { fail++; console.log('  ✗ ' + tag + '\n      got  ' + JSON.stringify(got) + '\n      want ' + JSON.stringify(want)); } else console.log('  ✓ ' + tag); }
function ratio(s) { var r = I.parseRatio(I.ratioText(s)); return r && [r.denom, r.num]; }
console.log('[D4 대지권 비율 — 구형 등기부]');
eq('분자 자리에 등기원인 날짜', ratio('150184.6분의 1996년6월19일 (전 1) 73.593'), ['150184.6', '73.593']);
eq('최신 형식 그대로', ratio('28855.8분의 40.8844'), ['28855.8', '40.8844']);
eq('정수 비율 그대로', ratio('55분의 1'), ['55', '1']);
console.log('[D4 구조 — 등기원인 칸이 붙은 경우]');
eq('도면편철장 제거', I.structFrom('철근콘크리트조도면편철장 제2책382장'), '철근콘크리트조');
eq('콩크리트 오인식', I.structFrom('철근콩크리트구조'), '철근콘크리트구조');
eq('구조 아님', I.structFrom('도면편철장 제2책'), null);
console.log('[D4 머리 줄 — 소재지번·동·호]');
var hd = I.headerIdent(['[집합건물] 경기도 고양시 덕양구 화정동 870 은빛마을아파트 제553동 제14층 제1404호']);
eq('주소', hd && hd.address, '경기도 고양시 덕양구 화정동 870');
eq('동·호', hd && [hd.dong, hd.exclusiveNo], ['553', '제14층 제1404호']);
console.log('[D2 요약표 3번이 「기록사항 없음」 → 본문 근저당은 모두 말소]');
function eul() { return { liens: [{ rank: '18', receiptNo: '111', cancelled: false }, { rank: '3', receiptNo: '222', cancelled: false }], cancelledRanks: [] }; }
eq('기록사항 없음', I.markCancelled(eul(), [], 'none').liens.map(function (L) { return L.cancelled; }), [true, true]);
eq('요약표에 18번만', I.markCancelled(eul(), [{ receiptNo: '111' }], 'rows').liens.map(function (L) { return L.cancelled; }), [false, true]);
eq('요약표 없음 → 판단 보류(유효로 둠)', I.markCancelled(eul(), [], 'absent').liens.map(function (L) { return [L.cancelled, L.inSummary]; }), [[false, null], [false, null]]);
var C = require('./summary_cases.js');
var s = I.parseSummary(I.tokensToLines(C.page({ enc: [], liens: [], merged: true }), { ocr: false }));
eq('합성 요약표 3번 상태', s.lienStatus, 'none');
console.log('[신축 판별 — 2026-11-27, 값은 합성]');
var PS_TRUST = ['【 갑 구 】 ( 소유권에 관한 사항 )', '순위번호 등 기 목 적 접 수 등 기 원 인 권리자 및 기타사항',
  '1 소유권보존 2026년1월2일 소유자 주식회사예시자산신탁 110111-0000000', '제12345호 서울특별시 예시로 1',
  '신탁재산처분에의한 신탁원부 제2026-1234호', '신탁', '1-2 신탁주의사항 이 부동산에 관하여 임대차 등의 법률행위를',
  '【 을 구 】 ( 소유권 이외의 권리에 관한 사항 )'];
var psLand = ['( 대지권의 표시 )', '2 별도등기 있음', '1토지(갑구 1번 신탁등기)'].concat(PS_TRUST);
eq('신탁 보존 → trust', I.detectPresale(psLand), { trust: true, preserveDate: '2026년1월2일', preserveNo: '제12345호', trustBook: '제2026-1234호', landTrustRank: '1' });
eq('신탁 없는 보존 → 시공사 자체', I.detectPresale(['【 갑 구 】 ( 소유권에 관한 사항 )', '1 소유권보존 2026년1월2일 소유자 예시건설주식회사', '제222호', '【 을 구 】']),
  { trust: false, preserveDate: '2026년1월2일', preserveNo: '제222호', trustBook: null, landTrustRank: null });
eq('이전 있으면 신축 아님', I.detectPresale(['【 갑 구 】 ( 소유권에 관한 사항 )', '1 소유권보존 2020년1월2일', '2 소유권이전 2021년3월4일 제9호 매매', '【 을 구 】']), null);
eq('시행사 보존 후 신탁사 신탁이전 → 신축 trust', I.detectPresale(['【 갑 구 】 ( 소유권에 관한 사항 )', '1 소유권보존 2026년2월1일 소유자 주식회사예시디앤씨', '제100호', '2 소유권이전 2026년2월1일 수탁자 한국자산신탁주식회사', '제101호 신탁 신탁원부 제2026-555호', '【 을 구 】']),
  { trust: true, preserveDate: '2026년2월1일', preserveNo: '제101호', trustBook: '제2026-555호', landTrustRank: null });
eq('소유자명 신탁사 자동 감지', I.detectPresaleFromOwners([{ name: '주식회사하나자산신탁', role: '수탁자' }], true, ''),
  { trust: true, preserveDate: null, preserveNo: null, trustBook: null, landTrustRank: null });
eq('소유자명 시공사 자동 감지', I.detectPresaleFromOwners([{ name: '현대건설주식회사', regNo: '110111-0000000' }], false, ''),
  { trust: false, preserveDate: null, preserveNo: null, trustBook: null, landTrustRank: null });
eq('개인 소유자는 신축 아님', I.detectPresaleFromOwners([{ name: '홍길동', regNo: '800101-*******' }], false, ''), null);
eq('시행사·시공사 2개 법인 공동소유 보조 감지', I.detectPresaleFromOwners([{ name: '예시개발주식회사', regNo: '110111-0000001' }, { name: '예시건설주식회사', regNo: '110111-0000002' }], false, ''),
  { trust: false, preserveDate: null, preserveNo: null, trustBook: null, landTrustRank: null });
eq('법인+개인 혼재는 신축 아님', I.detectPresaleFromOwners([{ name: '예시개발주식회사', regNo: '110111-0000001' }, { name: '홍길동', regNo: '800101-*******' }], false, ''), null);
eq('갑구 못 찾으면 null', I.detectPresale(['아무 글자']), null);
/* 갑구 본문에 매매 이력이 있으면 법인 소유자라도 구축(오탐 방지) */
var OLD_CORP_TOKS = [
  { str: '[집합건물] 서울특별시 강남구 역삼동 123 예시빌딩 제1동 제3층 제301호', x: 40, y: 780 },
  { str: '【 갑 구 】 ( 소유권에 관한 사항 )', x: 40, y: 700 },
  { str: '1 소유권보존 2015년1월2일 제100호 소유자 홍길동', x: 40, y: 660 },
  { str: '2 소유권이전 2022년5월10일 제200호 매매 소유자 주식회사예시자산관리 110111-0000000', x: 40, y: 620 },
  { str: '【 을 구 】 ( 소유권 이외의 권리에 관한 사항 )', x: 40, y: 560 },
  { str: '주요 등기사항 요약 (참고용)', x: 40, y: 500 },
  { str: '1. 소유지분현황 (갑구)', x: 40, y: 470 },
  { str: '주식회사예시자산관리 (소유자) 110111-0000000 단독소유 2', x: 40, y: 440 }
];
var oldCorpRes = R.parseTokens(OLD_CORP_TOKS);
eq('구축 법인 매도 등기부는 신축 오탐 안 됨', oldCorpRes.presale, null);
console.log('[P1-6a 사진 판독 소유자 — 수탁자 · 뒤에 붙는 법인격 (12/20, 값은 합성)]');
var RF = require('../regfields.js')._internal;
function own(lines) { return RF.extractOwners(null, lines, { confidence: {}, warnings: [] }).map(function (o) { return o.name; }); }
eq('요약표 ○○신탁주식회사(수탁자)', own(['케이비부동산신탁주식회사(수탁자) 110111-0000000 단독소유 서울특별시 강남구 테헤란로 1']), ['케이비부동산신탁주식회사']);
eq('요약표 7자 신탁사가 잘리지 않음', own(['코람코자산신탁(수탁자) 110111-0000000 단독소유 서울특별시 강남구 삼성로 1']), ['코람코자산신탁']);
eq('요약표 정비사업조합(소유자)', own(['반포주공1단지주택재건축정비사업조합(소유자) 114171-0000000 단독소유 서울특별시 서초구 반포동 1']), ['반포주공1단지주택재건축정비사업조합']);
eq('요약표 주식회사○○ (수탁자) · 빈칸', own(['주식회사예시자산신탁 (수탁자) 110111-0000000 단독소유 서울특별시 예시로 1']), ['주식회사예시자산신탁']);
eq('요약표 순위번호가 붙어도 이름만', own(['1케이비부동산신탁주식회사(수탁자) 단독소유']), ['케이비부동산신탁주식회사']);
eq('요약표 개인 공유자 2명 그대로', own(['홍길동(공유자) 750101-******* 2분의 1 서울특별시 강남구 역삼동 1', '김영희(공유자) 760101-******* 2분의 1 서울특별시 강남구 역삼동 1']), ['홍길동', '김영희']);
eq('갑구 본문 수탁자 ○○주식회사', own(['1 소유권보존 2026년1월2일', '수탁자 한국자산신탁주식회사 110111-0000000', '서울특별시 강남구 1']), ['한국자산신탁주식회사']);
eq('갑구 본문 개인 소유자 그대로', own(['1 소유권이전 2026년1월2일', '소유자 홍길동 750101-*******', '서울특별시 강남구 1']), ['홍길동']);
console.log(fail ? '\n실패 ' + fail + '건' : '\n전부 통과'); process.exit(fail ? 1 : 0);
