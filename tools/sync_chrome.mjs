// 전 페이지 공통 크롬(모바일 햄버거 드로어 + 네이버식 통합 푸터) 단일 원본 동기화 스크립트
// 사용: node tools/sync_chrome.mjs
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();

const UNIFIED_FOOTER = `<footer class="sr-foot"><div class="sf-in">
  <div class="sf-links">
    <a href="guide.html">셀프등기 가이드</a><span class="sf-dot" aria-hidden="true">·</span>
    <a href="cost.html">등기비용 비교</a><span class="sf-dot" aria-hidden="true">·</span>
    <a href="calculator.html">취득세 계산기</a><span class="sf-dot" aria-hidden="true">·</span>
    <a href="https://selfregi.tistory.com" target="_blank" rel="noopener">블로그</a>
  </div>
  <div class="sf-links">
    <a href="terms.html">이용약관</a><span class="sf-dot" aria-hidden="true">·</span>
    <a href="privacy.html"><b>개인정보처리방침</b></a>
  </div>
  <details class="sf-biz">
    <summary>사업자 정보 <svg viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></summary>
    <div class="sf-biz-card"><dl>
      <div><dt>상호</dt><dd>원더빗스튜디오 (셀프등기24)</dd></div>
      <div><dt>대표자</dt><dd>허민</dd></div>
      <div><dt>사업자등록번호</dt><dd>164-20-02315</dd></div>
      <div><dt>주소</dt><dd>서울특별시 중구 동호로 173</dd></div>
      <div><dt>이메일</dt><dd><a href="mailto:selfregi999@gmail.com">selfregi999@gmail.com</a></dd></div>
      <div><dt>전화</dt><dd><span class="sf-tel">070-8019-0609</span></dd></div>
    </dl></div>
  </details>
  <p class="sf-disc">개인정보를 별도로 저장하지 않으며, 법률 자문이나 등기 신청 대행을 제공하지 않습니다. 최종 확인은 관할 등기소 안내를 따라 주세요.</p>
  <p class="sf-copy">© 2026 셀프등기24</p>
</div></footer>`;

const UNIFIED_MNAV_SCRIPT = `<script>
/* 모바일 햄버거 메뉴(2026-12-08 단일화): 자체 상단 헤더+닫기 버튼 포함 전체 덮개 — 어떤 스크롤 위치에서도 닫기 버튼 유지 */
(function(){
  var nav=document.querySelector('nav'),inner=nav&&nav.querySelector('.nav-inner'),sc=inner&&inner.querySelector('.nav-scroll'); if(!sc) return;
  document.documentElement.classList.add('js-mnav');
  var btn=document.createElement('button'); btn.type='button'; btn.className='nav-burger';
  btn.setAttribute('aria-label','메뉴 열기'); btn.setAttribute('aria-expanded','false'); btn.setAttribute('aria-controls','mnav');
  btn.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path class="b1" d="M4 7h16"/><path class="b2" d="M4 12h16"/><path class="b3" d="M4 17h16"/></svg>';
  inner.appendChild(btn);
  var p=document.createElement('div'); p.id='mnav'; p.className='mnav'; p.hidden=true; p.setAttribute('role','dialog'); p.setAttribute('aria-modal','true'); p.setAttribute('aria-label','전체 메뉴');
  var head=document.createElement('div'); head.className='mnav-head';
  head.innerHTML='<a href="index.html" class="mnav-brand"><svg viewBox="0 0 64 64" aria-hidden="true" focusable="false"><g fill="#17171C"><rect x="9" y="41" width="14" height="14" rx="1.5"/><rect x="25" y="41" width="14" height="14" rx="1.5"/><rect x="25" y="25" width="14" height="14" rx="1.5"/><rect x="41" y="41" width="14" height="14" rx="1.5"/><rect x="41" y="25" width="14" height="14" rx="1.5"/></g><rect x="41" y="9" width="14" height="14" rx="1.5" fill="#2A62F0"/></svg><span>셀프등기<b>24</b></span></a>'
    +'<button type="button" class="mnav-x" aria-label="메뉴 닫기"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18"/></svg></button>';
  p.appendChild(head);
  var xbtn=head.querySelector('.mnav-x');
  var list=document.createElement('div'); list.className='mnav-list'; p.appendChild(list);
  [].forEach.call(sc.children,function(el){
    if(el.tagName==='A'&&el.classList.contains('nav-a')){ var a=el.cloneNode(true); a.removeAttribute('id'); a.className='mnav-a'; list.appendChild(a); }
    else if(el.classList.contains('nav-dd')){
      var ob=el.querySelector('.nav-dd-btn'),menu=ob&&document.getElementById(ob.getAttribute('aria-controls')); if(!menu) return;
      var on=ob.classList.contains('active');
      var ab=document.createElement('button'); ab.type='button'; ab.className='mnav-a mnav-acc';
      ab.setAttribute('aria-expanded',on?'true':'false'); ab.setAttribute('aria-controls','mnav-sub-'+menu.id);
      ab.innerHTML=ob.childNodes[0].textContent+'<svg viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      var sub=document.createElement('div'); sub.id='mnav-sub-'+menu.id; sub.className='mnav-sub'; sub.hidden=!on;
      [].forEach.call(menu.querySelectorAll('a'),function(x){ sub.appendChild(x.cloneNode(true)); });
      ab.addEventListener('click',function(){ var o=ab.getAttribute('aria-expanded')==='true'; ab.setAttribute('aria-expanded',String(!o)); sub.hidden=o; });
      list.appendChild(ab); list.appendChild(sub);
    }
  });
  var cta=null; [].forEach.call(inner.children,function(el){ if(el.classList.contains('cta')) cta=el; });
  if(cta){ var f=document.createElement('div'); f.className='mnav-cta'; var c=cta.cloneNode(true); c.removeAttribute('class'); c.removeAttribute('id'); f.appendChild(c); p.appendChild(f); }
  document.body.appendChild(p);
  function lock(on){ [].forEach.call(document.body.children,function(el){ if(el===p||el.tagName==='SCRIPT') return; el.inert=on; }); }
  function open(){ p.hidden=false; btn.setAttribute('aria-expanded','true'); btn.setAttribute('aria-label','메뉴 닫기'); document.documentElement.classList.add('mnav-open'); lock(true); xbtn.focus(); }
  function close(){ p.hidden=true; btn.setAttribute('aria-expanded','false'); btn.setAttribute('aria-label','메뉴 열기'); document.documentElement.classList.remove('mnav-open'); lock(false); btn.focus(); }
  btn.addEventListener('click',function(){ p.hidden?open():close(); });
  xbtn.addEventListener('click',close);
  p.addEventListener('click',function(e){ if(e.target.closest&&e.target.closest('a')) close(); });
  document.addEventListener('keydown',function(e){ if(e.key==='Escape'&&!p.hidden) close(); });
  window.addEventListener('resize',function(){ if(window.innerWidth>768&&!p.hidden) close(); });
})();
</script>`;

const MNAV_RE = /<script>(?:(?!<\/script>)[\s\S])*?js-mnav(?:(?!<\/script>)[\s\S])*?<\/script>/;
const FOOT_RE = /<footer(?:\s+[^>]*)?>(?:(?!<\/footer>)[\s\S])*?<\/footer>/;

const files = readdirSync(ROOT).filter((f) => f.endsWith('.html')).sort();
let footCnt = 0, mnavCnt = 0, noCss = [], missingFoot = [], missingMnav = [];

for (const fn of files) {
  if (['guide_flow.html', 'my.html', 'pay_return.html', 'roadmap.html', 'land_form.html', 'ppocr_test.html', 'regparse-test.html'].includes(fn)) continue;
  const fp = join(ROOT, fn);
  const raw = readFileSync(fp, 'utf8');
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const orig = raw.replace(/\r\n/g, '\n');
  const origLines = orig.split('\n').length;
  let txt = orig;
  let changed = false;

  if (!txt.includes('assets/sr-v2.css') && !txt.includes('assets/sr-v2-skin.css')) {
    noCss.push(fn);
  }
  if (FOOT_RE.test(txt)) {
    const next = txt.replace(FOOT_RE, UNIFIED_FOOTER);
    if (next !== txt) { txt = next; changed = true; }
    footCnt++;
  } else {
    missingFoot.push(fn);
  }
  if (MNAV_RE.test(txt)) {
    const next = txt.replace(MNAV_RE, UNIFIED_MNAV_SCRIPT);
    if (next !== txt) { txt = next; changed = true; }
    mnavCnt++;
  } else {
    missingMnav.push(fn);
  }
  // Desktop dropdown handler guard: any page with .nav-dd-btn must include the dropdown listener
  if (txt.includes('nav-dd-btn') && !txt.includes("querySelectorAll('.nav-dd-btn')")) {
    throw new Error(`MISSING .nav-dd-btn handler script on ${fn}`);
  }
  // Cache-bust shared CSS/JS so browsers pick up unified chrome & v2 rules immediately
  const busted = txt
    .replace(/assets\/sr-v2\.css(?:\?v=\d+)?/g, 'assets/sr-v2.css?v=1212')
    .replace(/assets\/sr-v2-skin\.css(?:\?v=\d+)?/g, 'assets/sr-v2-skin.css?v=1212')
    .replace(/assets\/sr-page\.css(?:\?v=\d+)?/g, 'assets/sr-page.css?v=1212')
    .replace(/assets\/sr-v2\.js(?:\?v=\d+)?/g, 'assets/sr-v2.js?v=1212')
    .replace(/assets\/sr-modal\.css(?:\?v=\d+)?/g, 'assets/sr-modal.css?v=1212')
    .replace(/assets\/sr-modal\.js(?:\?v=\d+)?/g, 'assets/sr-modal.js?v=1212')
    .replace(/assets\/sr-calc\.css(?:\?v=\d+)?/g, 'assets/sr-calc.css?v=1212')
    .replace(/assets\/sr-aff\.css(?:\?v=\d+)?/g, 'assets/sr-aff.css?v=1212')
    .replace(/assets\/jeonse-gu\.css(?:\?v=\d+)?/g, 'assets/jeonse-gu.css?v=1212');
  if (busted !== txt) { txt = busted; changed = true; }

  if (changed) {
    const newLines = txt.split('\n').length;
    const delta = Math.abs(newLines - origLines);
    if (delta > 60 || !txt.includes('</body>') || !txt.includes('</html>')) {
      throw new Error(`SAFETY ABORT on ${fn}: line delta=${delta} (orig=${origLines}, new=${newLines})`);
    }
    writeFileSync(fp, eol === '\r\n' ? txt.replace(/\n/g, '\r\n') : txt, 'utf8');
  }
}

console.log(`Synced footer: ${footCnt} files, mnav: ${mnavCnt} files`);
if (missingFoot.length) console.log('Missing footer:', missingFoot);
if (missingMnav.length) console.log('Missing mnav:', missingMnav);
if (noCss.length) console.log('Pages without sr-v2/skin CSS:', noCss);
