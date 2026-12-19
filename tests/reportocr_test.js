// 신고필증 판독 — 1:1 · 2:2 · 구역 이름 없는 경우 (합성 토큰, 2026-12-02)
// 실제 서식처럼 「① 매도인」「② 매수인」은 그 구역 세로 가운데, 「③ 개업 / 공인중개사」는 두 줄로 둔다.
global.window = global;
require(process.argv[2] || require('path').join(__dirname, '..', 'reportocr.js'));
const R = window.SRReport;
const T = (rows) => { const t = []; rows.forEach(([y, items]) => items.forEach(([x, s]) => t.push({ str: s, x, y: -y }))); return t; };
const head = [[10, [[200, '부동산거래계약 신고필증']]]];
// 한 사람 = 3줄(성명 · 주소+지분 · 전화), 높이 70
const person = (y, name, addr, share) => [
  [y, [[100, '성명(법인명)'], [260, '생년월일']]], [y + 12, [[100, name], [260, '1970-01-01']]],
  [y + 26, [[100, '주소(법인소재지)'], [400, '거래지분 비율']]], [y + 38, [[100, addr], [400, share]]],
  [y + 54, [[100, '전화번호 02-000-0000']]]];
const label = (y, s) => [[y, [[30, s]]]];
const agent = (y) => [[y, [[30, '③ 개업']]], [y + 14, [[30, '공인중개사']]], [y - 8, [[100, '성명(법인명)']]], [y + 4, [[100, '박중개']]]];
const one = T([...head,
  ...person(60, '홍길동', '서울특별시 강남구 역삼동 1', '1분의 1'), ...label(88, '① 매도인'),
  ...person(130, '김철수', '대전광역시 유성구 봉명동 2', '1분의 1'), ...label(175, '② 매수인'), [195, [[100, '위탁관리인']]],
  ...agent(240)]);
const two = T([...head,
  ...person(60, '홍길동', '서울특별시 강남구 역삼동 1', '2분의 1'), ...person(130, '홍길순', '서울특별시 강남구 역삼동 1', '2분의 1'), ...label(130, '① 매도인'),
  ...person(200, '김철수', '대전광역시 유성구 봉명동 2', '2분의 1'), ...person(270, '김영희', '대전광역시 유성구 봉명동 2', '2분의 1'), ...label(285, '② 매수인'), [345, [[100, '위탁관리인']]],
  ...agent(390)]);
const nolab = T([...head,
  ...person(60, '홍길동', '서울특별시 강남구 역삼동 1', '2분의 1'), ...person(130, '홍길순', '서울특별시 강남구 역삼동 1', '2분의 1'),
  ...person(200, '김철수', '대전광역시 유성구 봉명동 2', '2분의 1'), ...person(270, '김영희', '대전광역시 유성구 봉명동 2', '2분의 1')]);
// 실물 공동명의 신고필증(12/2 사용자 제공 블로그 캡처): 첫 쪽은 매도인 · 매수인 1명씩, 나머지는 별지 쪽 「▣ 매도인 / ▣ 매수인」(없으면 「이 하 여 백」)
const page1 = [...head,
  ...person(60, '홍길동', '서울특별시 강남구 역삼동 1', '1분의 1'), ...label(88, '매도인'),
  ...person(130, '김철수', '대전광역시 유성구 봉명동 2', '2분의 1'), ...label(158, '매수인'),
  [230, [[300, '계약체결일 2026년 11월 01일']]]];
const bj = (y, sellers, buyers) => [[y, [[200, '부동산거래계약신고필증 별지']]], [y + 30, [[15, '▣ 매도인']]],
  ...(sellers.length ? sellers.flatMap((pr, i) => person(y + 50 + i * 70, ...pr)) : [[y + 50, [[300, '이 하 여 백']]]]),
  [y + 200, [[15, '▣ 매수인']]], ...buyers.flatMap((pr, i) => person(y + 220 + i * 70, ...pr))];
const one2 = T([...page1, ...bj(1000, [], [['김영희', '대전광역시 유성구 봉명동 2', '2분의 1']])]);
const two2 = T([...page1.map((r) => r), ...bj(1000, [['홍길순', '서울특별시 강남구 역삼동 1', '2분의 1']], [['김영희', '대전광역시 유성구 봉명동 2', '2분의 1']])]);
const r4 = R.fromTokens(one2), r5 = R.fromTokens(two2);
// 사진 판독처럼 굵은 「▣ 매도인 / ▣ 매수인」 머리를 못 읽은 별지 — 「이 하 여 백」 다음 사람은 매수인
const noHead = (rows) => rows.filter((r) => !(r[1] && r[1][0] && /▣/.test(r[1][0][1])));
const r6 = R.fromTokens(T(noHead([...page1, ...bj(1000, [], [['김영희', '대전광역시 유성구 봉명동 2', '2분의 1']])])));
const r7 = R.fromTokens(T(noHead([...page1, ...bj(1000, [['홍길순', '서울특별시 강남구 역삼동 1', '2분의 1']], [['김영희', '대전광역시 유성구 봉명동 2', '2분의 1']])])));
const r1 = R.fromTokens(one), r2 = R.fromTokens(two), r3 = R.fromTokens(nolab);
// 12/3 회귀 테스트: ① 라벨 상단 정렬 2:1 서식 ② 법인 매도인(주식회사/신탁사) ③ 3인 공동명의 overflow 감지 ④ receiptpdf 스캔 PDF 안내
const topAligned21 = T([...head,
  ...label(60, '① 매도인'), ...person(60, '홍길동', '서울특별시 강남구 역삼동 1', '2분의 1'), ...person(130, '홍길순', '서울특별시 강남구 역삼동 1', '2분의 1'),
  ...label(200, '② 매수인'), ...person(200, '김철수', '대전광역시 유성구 봉명동 2', '1분의 1'),
  ...agent(280)]);
const corpSeller = T([...head,
  ...person(60, '한국자산신탁 주식회사', '서울특별시 강남구 역삼동 1', '1분의 1'), ...label(88, '① 매도인'),
  ...person(130, '김철수', '대전광역시 유성구 봉명동 2', '1분의 1'), ...label(175, '② 매수인')]);
const threeBuyers = T([...page1, ...bj(1000, [], [
  ['김영희', '대전광역시 유성구 봉명동 2', '3분의 1'],
  ['김민수', '대전광역시 유성구 봉명동 2', '3분의 1']
])]);
const r8 = R.fromTokens(topAligned21), r9 = R.fromTokens(corpSeller), r10 = R.fromTokens(threeBuyers);
require(require('path').join(__dirname, '..', 'receiptpdf.js'));
const rcptScan = window.SRReceipt.parseItems([]);
// P1-6b(12/20): 마이너스피 분양권 — 분양가격(650,000,000)이 총 실제 거래가격(620,000,000)보다 크다. 가장 큰 금액이 아니라 라벨 옆 금액
const mapi = T([...head,
  ...person(60, '예시디앤씨주식회사', '서울특별시 강남구 역삼동 1', '1분의 1'), ...label(88, '① 매도인'),
  ...person(130, '김철수', '대전광역시 유성구 봉명동 2', '1분의 1'), ...label(175, '② 매수인'),
  [300, [[30, '분양가격'], [300, '650,000,000원']]], [314, [[30, '추가 지급액 등'], [300, '-30,000,000원']]],
  [330, [[30, '총 실제 거래가격(전체)'], [300, '620,000,000원']]],
  [350, [[30, '계약금'], [200, '65,000,000원'], [300, '잔금'], [400, '555,000,000원']]]]);
// 라벨을 못 읽은 경우는 종전처럼 가장 큰 금액(priceSrc=max)
const nolabelPrice = T([...head,
  ...person(60, '홍길동', '서울특별시 강남구 역삼동 1', '1분의 1'), ...label(88, '① 매도인'),
  ...person(130, '김철수', '대전광역시 유성구 봉명동 2', '1분의 1'), ...label(175, '② 매수인'),
  [300, [[300, '480,000,000원']]], [320, [[300, '48,000,000원']]]]);
const rM = R.fromTokens(mapi), rN = R.fromTokens(nolabelPrice);
// P1-6c(12/20): 납부확인서 합계 대조 — 일치 true · 불일치 false · 합계 칸 못 읽음 null
const rc = (rows) => window.SRReceipt.parseItems([{ x: 10, y: 10, t: '취득세 납부확인서' }].concat(rows.map(([y, l, v]) => [{ x: 10, y, t: l }, { x: 200, y, t: v }]).flat()));
const rcOk = rc([[50, '취득세', '3,300,000'], [60, '지방교육세', '330,000'], [70, '농어촌특별세', '-'], [80, '계', '3,630,000']]);
const rcBad = rc([[50, '취득세', '3,300,000'], [60, '지방교육세', '330,000'], [70, '농어촌특별세', '165,000'], [80, '계', '3,630,000']]);
const rcNoSum = rc([[50, '취득세', '3,300,000'], [60, '지방교육세', '330,000']]);
const names = (a) => (a || []).map((p) => p.name).join(',');
const checks = [
  ['1:1 매도인', r1.seller === '홍길동'], ['1:1 매수인', r1.buyer === '김철수'], ['1:1 매수인 주소', /봉명동/.test(r1.buyerAddr)], ['1:1 공동명의 아님', !r1.multi],
  ['2:2 매도인 2명', names(r2.sellers) === '홍길동,홍길순'], ['2:2 매수인 2명', names(r2.buyers) === '김철수,김영희'],
  ['2:2 매수인 주소', r2.buyers.every((p) => /봉명동/.test(p.addr))], ['2:2 매도인 주소', r2.sellers.every((p) => /역삼동/.test(p.addr))],
  ['2:2 지분', r2.buyers.every((p) => p.share && p.share.d === '2' && p.share.n === '1')], ['2:2 공동명의', r2.multi],
  ['구역 이름 없음 → 넣지 않음', !r3.seller && !r3.buyer && r3.unsorted],
  ['별지 1:2 매도인 1명', names(r4.sellers) === '홍길동'], ['별지 1:2 매수인 2명', names(r4.buyers) === '김철수,김영희'], ['별지 1:2 계약일', r4.cause === '2026-11-01'],
  ['별지 2:2 매도인 2명', names(r5.sellers) === '홍길동,홍길순'], ['별지 2:2 매수인 2명', names(r5.buyers) === '김철수,김영희'],
  ['머리 없는 별지 1:2', names(r6.buyers) === '김철수,김영희' && names(r6.sellers) === '홍길동'],
  ['머리 · 이하여백 없는 별지 → 넣지 않고 알림', r7.unsorted],
  ['별지 매수인 주소', r5.buyers.every((p) => /봉명동/.test(p.addr))], ['별지 지분', r5.buyers[1] && r5.buyers[1].share && r5.buyers[1].share.d === '2'],
  ['상단 정렬 2:1 매도인 2명', names(r8.sellers) === '홍길동,홍길순'], ['상단 정렬 2:1 매수인 1명', names(r8.buyers) === '김철수'],
  ['법인 매도인 인식', r9.seller === '한국자산신탁 주식회사' && r9.buyer === '김철수'],
  ['3인 공동명의 overflow 감지', r10.overflow === true && r10.buyers.length === 2],
  ['납부확인서 스캔 PDF 판별', rcptScan.kind === 'scan' && /스캔/.test(rcptScan.msg)],
  ['마피 분양권 → 총 실제 거래가격(분양가 아님)', rM.price === '620000000' && rM.priceSrc === 'label'],
  ['마피 분양권 계약금+잔금 확인', rM.priceOk === true],
  ['라벨 없음 → 가장 큰 금액 폴백', rN.price === '480000000' && rN.priceSrc === 'max'],
  ['납부확인서 합계 일치', rcOk.kind === 'receipt' && rcOk.sumOk === true && rcOk.tax === '3300000'],
  ['납부확인서 합계 불일치 → sumOk false', rcBad.kind === 'receipt' && rcBad.sumOk === false && rcBad.sumMismatch === true],
  ['납부확인서 합계 칸 없음 → sumOk null', rcNoSum.kind === 'receipt' && rcNoSum.sumOk === null],
];
checks.forEach(([n, ok]) => { if (!ok) console.log('실패:', n); });
const fail = checks.filter((c) => !c[1]).length;
console.log(fail ? `실패 ${fail}건` : '전부 통과'); process.exit(fail ? 1 : 0);
