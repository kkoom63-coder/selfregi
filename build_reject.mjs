// reject.html 본문 생성기 — rejectkb.js(반려·각하 지식베이스)를 정적 HTML(원형 C)로 굳힌다.
// 왜 정적인가: AI 크롤러·검색 수집기는 스크립트를 실행하지 않는 경우가 많아, 화면에서 kb를 읽어 그리면 본문이 비어 보인다.
// 사용: node build_reject.mjs   (rejectkb.js를 고친 뒤 다시 실행하고 reject.html을 함께 커밋)
// reject.html의 <!-- KB:BEGIN -->~<!-- KB:END --> 와 <!-- KBLD:BEGIN -->~<!-- KBLD:END --> 사이만 바꾼다.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const KB = require('./rejectkb.js');
const CASE = 'A';
const SEV = { high: '각하 위험', mid: '보정 주의', low: '지연 요인' };

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const checks = KB.byCase(CASE);

function tagsOf(c) {
  const txt = `${c.title} ${c.symptom} ${c.why} ${c.fix}`;
  const tags = [c.ground];
  if (c.severity === 'high') tags.push('high');
  if (/공동명의|2인|수인|공유자|2:2|두 번째/.test(txt)) tags.push('joint');
  if (/취득세|수수료|채권|수입인지/.test(txt)) tags.push('tax');
  if (/인감|초본|등본|위임장|등기필정보|3개월|출석/.test(txt)) tags.push('docs');
  if (/분양|농지|대장|부동산 표시/.test(txt)) tags.push('prop');
  return [...new Set(tags)].join(' ');
}

/* 화면 FAQ = JSON-LD. 답은 kb의 why·fix와 같은 사실만 쓴다(kb를 고치면 여기도 확인). */
const FAQ = [
  ['소유권이전등기 각하 사유는 몇 가지인가요?',
   '부동산등기법 제29조에 11가지로 정해져 있습니다.',
   '관할이 아닌 경우, 등기할 것이 아닌 경우, 신청 권한이 없는 경우, 출석하지 않은 경우, 신청정보 방식 위반, 부동산·권리 표시 불일치, 등기의무자 표시 불일치, 등기원인 불일치, 첨부정보 누락, 세금·수수료 미납, 대장과의 불일치입니다.'],
  ['보정명령을 받으면 언제까지 고쳐야 하나요?',
   '등기관이 보정을 명한 날의 다음 날까지 보정하면 각하하지 않습니다(부동산등기법 제29조 단서).',
   '기한이 짧아 먼 등기소라면 다시 가기 어려울 수 있으니, 접수 전에 서류를 대조해 두는 것이 좋습니다.'],
  ['매도인 주소가 등기부와 다르면 각하되나요?',
   '주민등록번호가 등기기록과 같고, 주민등록초본으로 등기부상 주소가 현재 주소로 바뀐 사실이 확인되면 각하하지 않습니다(부동산등기규칙 제52조의2).',
   '초본은 최근 5년이 아니라 주소 변동 사항 전체가 나오도록 발급받으세요.'],
  ['초본·등본의 주민등록번호 뒷자리가 가려져 있어도 되나요?',
   '가려져 있으면 등기기록·신청정보와 대조할 수 없어 첨부정보로 쓰기 어렵습니다.',
   '정부24에서 발급할 때 주민등록번호 뒷자리 포함을 선택하세요. 매도인 초본과 매수인 등본 모두 해당합니다.'],
  ['등기원인일자는 잔금일인가요, 계약일인가요?',
   '매매를 원인으로 하는 소유권이전등기의 등기원인일자는 매매계약 체결일입니다.',
   '잔금일은 취득세의 취득일 기준이라 혼동하기 쉬우니 계약서와 대조하세요.'],
];

const highCnt = checks.filter(c => c.severity === 'high').length;
const jointCnt = checks.filter(c => tagsOf(c).includes('joint')).length;
const taxCnt = checks.filter(c => tagsOf(c).includes('tax')).length;
const docsCnt = checks.filter(c => tagsOf(c).includes('docs')).length;
const propCnt = checks.filter(c => tagsOf(c).includes('prop')).length;
const groundsUsed = KB.GROUNDS.map(g => ({ g, items: checks.filter(c => c.ground === g.id) }));

const itemsHtml = checks.map(c => {
  const gObj = KB.GROUNDS.find(g => g.id === c.ground);
  const gNo = gObj ? `제${gObj.no}호` : '';
  const tags = tagsOf(c);
  const isHigh = c.severity === 'high';
  return `      <div class="rj-item" data-id="${esc(c.id)}" data-tags="${esc(tags)}">
        <label class="rj-ck" aria-label="${esc(c.title)} 확인 완료">
          <input type="checkbox" data-rjck="${esc(c.id)}">
        </label>
        <details class="rj-det">
          <summary>
            <div class="rj-sum">
              <div class="rj-meta">
                <span class="rj-badge ${isHigh ? 'warn' : 'info'}">${SEV[c.severity]}</span>
                <span class="rj-gno">${gNo}</span>
              </div>
              <span class="rj-t">${esc(c.title)}</span>
              <span class="rj-sym">${esc(c.symptom)}</span>
            </div>
            <i aria-hidden="true"></i>
          </summary>
          <dl class="rj-dl">
            <div><dt>왜 문제인가</dt><dd>${esc(c.why)}</dd></div>
            <div><dt>확인할 점</dt><dd>${esc(c.fix)}</dd></div>
            <div><dt>근거</dt><dd class="rj-law">${c.basis.map(esc).join(' · ')}</dd></div>
          </dl>
        </details>
      </div>`;
}).join('\n');

const groundsHtml = groundsUsed.map(({ g, items }) => {
  const btn = items.length
    ? `<button type="button" class="rj-jump" data-filter-jump="${esc(g.id)}">점검항목 ${items.length}개 보기 →</button>`
    : `<span class="rj-none">일반 매매 해당 없음</span>`;
  return `      <li>
        <span class="sr-num">${g.no}</span>
        <div>
          <strong class="sr-nt">제${g.no}호 · ${esc(g.text.split('. 다만')[0])}</strong>
          ${g.text.includes('. 다만') ? `<p>${esc(g.text)}</p>` : ''}
          <div class="rj-gact">${btn}</div>
        </div>
      </li>`;
}).join('\n');

const faqHtml = FAQ.map(([q, lead, rest]) =>
  `      <details><summary>${esc(q)}<i aria-hidden="true"></i></summary><div class="ans"><b>${esc(lead)}</b> ${esc(rest)}</div></details>`
).join('\n');

const h = `<main id="main">
<!-- 장면 1: 첫 화면 자가 점검기 (원형 C: 흰 바탕 + 떠 있는 주인공 카드 1개) -->
<section class="sr-hero" id="checks"><div class="wrap">
  <div class="sr-hero-head">
    <div class="sr-kicker">부동산등기법 제29조 · ${esc(KB.UPDATED)} 기준</div>
    <h1>소유권이전등기 반려·각하,<br><em>접수 전 ${checks.length}개 항목</em>만 확인하세요</h1>
    <p class="sub">등기관이 신청을 각하하는 사유는 법에 11가지로 정해져 있습니다. 내 거래에 해당하는 항목을 골라 체크하고, 항목을 눌러 <b>왜 문제인지와 확인 방법</b>을 바로 대조하세요.</p>
  </div>

  <div class="sr-stage" id="rjStage">
    <dl class="sr-kpis compact">
      <div class="sr-kpi">
        <dt>각하 사유</dt>
        <dd>11가지<small>대부분 서류 간 표시 불일치</small></dd>
      </div>
      <div class="sr-kpi warn">
        <dt>보정 기한</dt>
        <dd>다음 날까지<small>기한 내 고치면 각하 안 됨</small></dd>
      </div>
      <div class="sr-kpi em">
        <dt>점검 완료</dt>
        <dd><span id="rjDone">0</span> / ${checks.length}<small id="rjSub">체크 내역은 이 기기에 자동 저장됩니다</small></dd>
      </div>
    </dl>

    <div class="rj-bar">
      <div class="sr-chips" role="group" aria-label="점검 항목 분류" id="rjFilters">
        <button type="button" class="sr-chip" data-f="all" aria-pressed="true">전체 <b>${checks.length}</b></button>
        <button type="button" class="sr-chip" data-f="high" aria-pressed="false">각하 위험 <b>${highCnt}</b></button>
        <button type="button" class="sr-chip" data-f="docs" aria-pressed="false">매도인·서류 <b>${docsCnt}</b></button>
        <button type="button" class="sr-chip" data-f="joint" aria-pressed="false">공동명의 <b>${jointCnt}</b></button>
        <button type="button" class="sr-chip" data-f="tax" aria-pressed="false">세금·채권 <b>${taxCnt}</b></button>
        <button type="button" class="sr-chip" data-f="prop" aria-pressed="false">분양·대장 <b>${propCnt}</b></button>
      </div>
    </div>

    <div class="sr-prog rj-prog">
      <span class="sr-prog-lbl"><b id="rjShown">${checks.length}개</b> · <b id="rjPct">0%</b></span>
      <div class="sr-prog-bar" aria-hidden="true"><i id="rjBar" style="--p:0"></i></div>
      <div class="rj-tools">
        <button type="button" class="sr-util" id="rjToggleAll">모두 펼치기</button>
        <button type="button" class="sr-util" id="rjReset">초기화</button>
      </div>
    </div>

    <div class="rj-list" id="rjList">
${itemsHtml}
    </div>

    <div class="sr-stage-foot">
      <div class="sr-stage-note"><b>부동산 1건 9,900원</b> · 등기부를 읽어 부동산 표시와 공동명의 부수를 규정에 맞게 자동완성합니다.</div>
      <div class="sr-stage-acts">
        <a href="guide.html" class="link">전체 준비 절차 보기 →</a>
        <a href="normal_form.html" class="btn" data-cta="reject_top">서류 작성 시작하기</a>
      </div>
    </div>
  </div>
</div></section>

<!-- 장면 2: 보정명령과 법정 각하 사유 11가지 (연회색 바탕 + 흰 패널) -->
<section class="sr-sec gray" id="grounds"><div class="wrap">
  <div class="sr-sec-head" data-rv>
    <h2>보정명령 기한과 각하 사유 11가지</h2>
    <p>부동산등기법 제29조 각 호 원문입니다. 항목을 누르면 위 점검기에서 해당 사유만 바로 모아 봅니다.</p>
  </div>

  <div class="sr-callout warn" data-rv style="margin-top:0;margin-bottom:20px" id="cure">
    <b>보정을 명한 날의 다음 날까지 보정하면 각하하지 않습니다.</b> ${esc(KB.CURE.text)} ${esc(KB.CURE.caution)}
    <span class="sr-src" style="display:block;margin-top:6px">근거: ${esc(KB.CURE.basis)}</span>
  </div>

  <div class="sr-panel flush" data-rv>
    <ol class="sr-numlist">
${groundsHtml}
    </ol>
  </div>
  <p class="sr-src">근거: 부동산등기법 제29조. 등기관은 신청정보·첨부정보·등기기록만으로 판단하므로(형식적 심사, 대법원 2017마6419), 각하는 대개 서류끼리 서로 맞지 않을 때 생깁니다.</p>
</div></section>

<!-- 장면 3: 자주 묻는 질문 + 통일 마무리 바 (흰 바탕) -->
<section class="sr-sec" id="faq"><div class="wrap">
  <div class="sr-sec-head" data-rv>
    <h2>자주 묻는 질문</h2>
    <p>반려·각하 점검에서 가장 많이 확인하는 다섯 가지입니다.</p>
  </div>
  <div class="sr-faq" data-rv>
${faqHtml}
  </div>

  <div class="sr-rel">
    <a href="guide.html" class="link">소유권이전등기 가이드 →</a>
    <a href="joint.html" class="link">공동명의 셀프등기 →</a>
    <a href="cost.html" class="link">등기비용 비교 →</a>
  </div>

  <div class="sr-endbar" data-rv>
    <div class="sr-endbar-txt">
      <h3>접수 전에 서류끼리 맞는지 대조하세요</h3>
      <p>셀프등기24는 등기사항전부증명서를 읽어 부동산의 표시를 그대로 옮기고, 공동명의면 신청서·위임장을 규정에 맞게 나눠 Word 파일로 만듭니다. 최종 확인은 관할 등기소 안내를 따라 주세요.</p>
    </div>
    <div class="sr-endbar-acts">
      <a href="guide.html" class="link">셀프등기 가이드 →</a>
      <a href="normal_form.html" class="btn" data-cta="reject">서류 작성하기</a>
    </div>
  </div>
</div></section>
</main>`;

const ld = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: FAQ.map(([q, lead, rest]) => ({
    '@type': 'Question',
    name: q,
    acceptedAnswer: { '@type': 'Answer', text: `${lead} ${rest}` },
  })),
};

const P = new URL('./reject.html', import.meta.url);
let s = readFileSync(P, 'utf8');
const put = (b, e, body) => {
  const i = s.indexOf(b), j = s.indexOf(e);
  if (i < 0 || j < i) throw new Error('marker missing: ' + b);
  s = s.slice(0, i + b.length) + '\n' + body + '\n' + s.slice(j);
};
put('<!-- KB:BEGIN -->', '<!-- KB:END -->', h);
put('<!-- KBLD:BEGIN -->', '<!-- KBLD:END -->', '<script type="application/ld+json">\n' + JSON.stringify(ld, null, 1) + '\n</script>');
writeFileSync(P, s);
console.log('reject.html:', checks.length, 'checks,', FAQ.length, 'faq');
