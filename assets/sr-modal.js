/* ==========================================================================
   셀프등기24 공용 화면 가이드 모달 · 외부 기관 사전 · 영수증 하이라이트 연동 (v2)
   assets/sr-modal.js
   사용법:
     SRModal.open('wetax')         // guide_shots.js 키로 열기
     SRModal.open('wetax', 6)      // 특정 단계(0-based)로 열기
     SRModal.openCustom({...})     // 등기부 안내 등 커스텀 2단 모달
     SRModal.openZoom(src, title)  // 고대비 확대 뷰어 단독 호출
     SRModal.portalHTML('wetax')   // 정형화된 외부 기관 런처 카드 HTML
     data-sr-guide="wetax"         // 선언형 클릭 트리거 자동 바인딩
   ========================================================================== */
(function (w, d) {
  if (w.SRModal) return;

  /* ── 공용 기관 사전 (URL·명칭 변경 시 여기 1곳만 수정) ── */
  var SITES = {
    gov24:   { name: '정부24', host: 'gov.kr', url: 'https://www.gov.kr', ic: '정', tone: 'blue' },
    efamily: { name: '전자가족관계등록시스템', host: 'efamily.scourt.go.kr', url: 'https://efamily.scourt.go.kr', ic: '법', tone: 'indigo' },
    wetax:   { name: '위택스', host: 'wetax.go.kr', url: 'https://www.wetax.go.kr', ic: '위', tone: 'teal' },
    etax:    { name: '서울 이택스', host: 'etax.seoul.go.kr', url: 'https://etax.seoul.go.kr', ic: '서', tone: 'teal', sub: '서울 소재 부동산이라면' },
    rtms:    { name: '부동산거래관리시스템', host: 'rtms.molit.go.kr', url: 'https://rtms.molit.go.kr', ic: '국', tone: 'slate', sub: '신고필증 번호를 모른다면' },
    nhuf:    { name: '주택도시기금', host: 'nhuf.molit.go.kr', url: 'https://nhuf.molit.go.kr', ic: '기', tone: 'green' },
    hana:    { name: '하나은행', host: 'kebhana.com', url: 'https://www.kebhana.com', ic: '하', tone: 'teal' },
    stamp:   { name: '전자수입인지', host: 'e-revenuestamp.or.kr', url: 'https://www.e-revenuestamp.or.kr', ic: '인', tone: 'indigo' },
    iros:    { name: '인터넷등기소', host: 'iros.go.kr', url: 'https://www.iros.go.kr', ic: '등', tone: 'indigo' }
  };

  /* ── 영수증 SVG 입력칸 ↔ 이미지 하이라이트 좌표 (% 기준) ── */
  var RECEIPT_HL = {
    'tax_8.svg': {
      tax:   { l: 24.36, t: 28.35, w: 35.90, h: 3.43, tag: '취득세액' },
      edu:   { l: 24.36, t: 31.78, w: 35.90, h: 3.43, tag: '지방교육세' },
      rural: { l: 24.36, t: 35.20, w: 35.90, h: 3.43, tag: '농어촌특별세' },
      siga:  { l: 74.36, t: 25.23, w: 23.33, h: 7.79, tag: '시가표준액' }
    },
    'gigum_10.svg': {
      bondamt: { l: 7.37, t: 43.11, w: 85.26, h: 6.22, tag: '채권매입금액' },
      bond:    { l: 7.11, t: 59.56, w: 85.79, h: 13.78, tag: '채권발행번호' }
    },
    'fee_receipt.svg': {
      fee: { l: 52.11, t: 32.86, w: 39.21, h: 7.86, tag: '수수료 납부번호' }
    }
  };

  var RMETA = {
    tax:     { label: '취득세액',       src: '위택스',       fmt: true  },
    edu:     { label: '지방교육세',     src: '위택스',       fmt: true  },
    rural:   { label: '농어촌특별세',   src: '위택스',       fmt: true  },
    siga:    { label: '시가표준액',     src: '위택스/구청',  fmt: true  },
    bondamt: { label: '채권매입금액',   src: '은행',         fmt: true  },
    bond:    { label: '채권발행번호',   src: '은행',         fmt: false },
    fee:     { label: '수수료 납부번호', src: '인터넷등기소', fmt: false }
  };
  var RELAY_KEY = 'selfregi_relay_v1', RELAY_TS_KEY = 'selfregi_relay_ts_v1';

  function esc(s) {
    return String(s || '').replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  /* 1줄 행동 명령(act): 화살표(→) 단위·[버튼명]이 중간에 쪼개지지 않고 화살표째 다음 줄로 넘어가도록 구조화 */
  function formatAct(str) {
    var s = String(str || ''), parts = [], buf = '', depth = 0;
    for (var i = 0; i < s.length; i++) {
      var ch = s[i];
      if (ch === '[') depth++;
      else if (ch === ']' && depth > 0) depth--;
      if (depth === 0 && s.slice(i, i + 3) === ' → ') {
        parts.push(buf.trim());
        buf = '';
        i += 2;
        continue;
      }
      buf += ch;
    }
    if (buf.trim()) parts.push(buf.trim());
    return '<span class="srm-act-tx">' + parts.map(function (seg, idx) {
      var h = esc(seg).replace(/\[([^\]]{1,16})\]/g, '<span class="srm-act-btn">[$1]</span>');
      return '<span class="srm-act-seg">' + (idx > 0 ? '<span class="srm-act-arr" aria-hidden="true">→</span>' : '') + '<span>' + h + '</span></span>';
    }).join('') + '</span>';
  }
  function parseCap(text) {
    var src = null, tip = null, body = String(text || '');
    var mRec = body.match(/\s*\(재현 이미지[^)]*\)\s*/);
    if (mRec) { src = 'rec'; body = body.replace(mRec[0], ' '); }
    if (body.indexOf('(실제 화면)') > -1) { src = 'real'; body = body.replace('(실제 화면)', ''); }
    var st = body.indexOf('★');
    if (st > -1) { tip = body.slice(st + 1).trim(); body = body.slice(0, st); }
    return { body: body.trim(), tip: tip, src: src };
  }
  function readRelay() {
    try { return JSON.parse(localStorage.getItem(RELAY_KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function writeRelayField(key, val) {
    var r = readRelay();
    r[key] = val;
    try {
      localStorage.setItem(RELAY_KEY, JSON.stringify(r));
      localStorage.setItem(RELAY_TS_KEY, String(Date.now()));
    } catch (e) {}
    if (w.RELAY && typeof w.RELAY === 'object') w.RELAY[key] = val;
    if (typeof w.renderRelay === 'function') { try { w.renderRelay(key); } catch (e) {} }
  }
  function notify(msg) {
    if (typeof w.toast === 'function') { w.toast(msg); return; }
    var t = d.getElementById('srmToast');
    if (!t) {
      t = d.createElement('div');
      t.id = 'srmToast';
      t.setAttribute('role', 'status');
      t.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#17171C;color:#fff;font-size:14px;font-weight:700;padding:11px 18px;border-radius:12px;z-index:1200;box-shadow:0 12px 32px rgba(0,0,0,.28);transition:opacity .2s';
      d.body.appendChild(t);
    }
    t.textContent = msg;
    t.style.opacity = '1';
    clearTimeout(t._tm);
    t._tm = setTimeout(function () { t.style.opacity = '0'; }, 2200);
  }
  function portalHTML(key, altKey) {
    var s = SITES[key];
    if (!s) return '';
    var h = '<div class="srm-portal-wrap">'
      + '<a class="sr-portal" data-tone="' + s.tone + '" href="' + s.url + '" target="_blank" rel="noopener" aria-label="' + esc(s.name) + ' 새 창으로 열기">'
      + '<span class="sr-portal-ic" aria-hidden="true">' + esc(s.ic) + '</span>'
      + '<span class="sr-portal-tx"><span class="sr-portal-name">' + esc(s.name) + ' 열기</span>'
      + '<span class="sr-portal-host">' + esc(s.host) + ' · 새 창</span></span>'
      + '<span class="sr-portal-arr" aria-hidden="true">↗</span></a>';
    if (altKey && SITES[altKey]) {
      var a = SITES[altKey];
      h += '<div class="sr-portal-sub"><span>' + esc(a.sub || '참고:') + '</span>'
        + '<a class="sr-ext" href="' + a.url + '" target="_blank" rel="noopener">' + esc(a.name) + '</a></div>';
    }
    return h + '</div>';
  }

  /* ── DOM 1회 자동 주입 ── */
  var els = null;
  function ensureDOM() {
    if (els) return els;
    var wrap = d.createElement('div');
    wrap.innerHTML =
      '<div class="srm-back" id="srmBack" role="dialog" aria-modal="true" aria-labelledby="srmTitle">'
      + '<div class="srm-dialog" id="srmDialog">'
      + '  <div class="srm-head" id="srmHead">'
      + '    <div class="srm-grab" aria-hidden="true"></div>'
      + '    <div class="srm-head-l">'
      + '      <h2 class="srm-title" id="srmTitle"></h2>'
      + '      <button type="button" class="srm-stepbtn" id="srmStepBtn" aria-expanded="false" aria-controls="srmMenu">'
      + '        <span class="srm-cnt" id="srmCnt"></span><span>목차</span>'
      + '        <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'
      + '      </button>'
      + '    </div>'
      + '    <div class="srm-head-r">'
      + '      <button type="button" class="srm-hbtn" id="srmZoomBtn" aria-label="화면 크게 확대"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5M11 8v6M8 11h6"/></svg><span>확대</span></button>'
      + '      <button type="button" class="srm-hbtn" id="srmCopyBtn" aria-label="이 가이드 링크 복사"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg><span>링크</span></button>'
      + '      <button type="button" class="srm-close" id="srmClose" aria-label="닫기">✕</button>'
      + '    </div>'
      + '  </div>'
      + '  <div class="srm-prog" id="srmProg"><i class="srm-prog-bar" id="srmProgBar"></i></div>'
      + '  <div class="srm-menu" id="srmMenu" role="listbox" aria-label="단계 목차"></div>'
      + '  <div class="srm-split" id="srmSplit">'
      + '    <div class="srm-canvas" id="srmCanvas">'
      + '      <div class="srm-canvas-meta"><span id="srmBadge"></span><span class="srm-zoomcue">이미지를 누르면 확대됩니다</span></div>'
      + '      <div class="srm-stage" id="srmStage"></div>'
      + '    </div>'
      + '    <div class="srm-panel">'
      + '      <div class="srm-body" id="srmBody"></div>'
      + '      <div class="srm-foot" id="srmFoot">'
      + '        <button type="button" class="srm-nav" id="srmPrev">← 이전</button>'
      + '        <button type="button" class="srm-nav next" id="srmNext">다음 →</button>'
      + '      </div>'
      + '    </div>'
      + '  </div>'
      + '</div></div>'
      + '<div class="srm-zback" id="srmZoom" role="dialog" aria-modal="true" aria-label="이미지 확대 보기">'
      + '  <div class="srm-ztop">'
      + '    <span class="srm-ztitle" id="srmZTitle"></span>'
      + '    <button type="button" class="srm-zbtn" id="srmZMinus" aria-label="축소">−</button>'
      + '    <span class="srm-zpct" id="srmZPct">100%</span>'
      + '    <button type="button" class="srm-zbtn" id="srmZPlus" aria-label="확대">＋</button>'
      + '    <button type="button" class="srm-zbtn" id="srmZX" aria-label="닫기">✕</button>'
      + '  </div>'
      + '  <div class="srm-zbody" id="srmZBody"></div>'
      + '  <div class="srm-zhint">휠·핀치로 확대 · 드래그로 이동 · 빈 곳을 누르면 닫힙니다</div>'
      + '</div>';
    while (wrap.firstChild) d.body.appendChild(wrap.firstChild);

    els = {
      back: d.getElementById('srmBack'),
      dialog: d.getElementById('srmDialog'),
      head: d.getElementById('srmHead'),
      title: d.getElementById('srmTitle'),
      stepBtn: d.getElementById('srmStepBtn'),
      cnt: d.getElementById('srmCnt'),
      zoomBtn: d.getElementById('srmZoomBtn'),
      copyBtn: d.getElementById('srmCopyBtn'),
      close: d.getElementById('srmClose'),
      prog: d.getElementById('srmProg'),
      progBar: d.getElementById('srmProgBar'),
      menu: d.getElementById('srmMenu'),
      split: d.getElementById('srmSplit'),
      badge: d.getElementById('srmBadge'),
      stage: d.getElementById('srmStage'),
      body: d.getElementById('srmBody'),
      foot: d.getElementById('srmFoot'),
      prev: d.getElementById('srmPrev'),
      next: d.getElementById('srmNext'),
      zback: d.getElementById('srmZoom'),
      ztitle: d.getElementById('srmZTitle'),
      zpct: d.getElementById('srmZPct'),
      zbody: d.getElementById('srmZBody'),
      zminus: d.getElementById('srmZMinus'),
      zplus: d.getElementById('srmZPlus'),
      zx: d.getElementById('srmZX')
    };
    bindEvents();
    return els;
  }

  /* ── 상태 ── */
  var state = { mode: null, cur: null, step: 0, dir: 0, lastFocus: null, zoomContent: null };
  var zScale = 1, zBaseW = 0;

  function findShot(key) {
    var list = w.SHOTS || (typeof SHOTS !== 'undefined' ? SHOTS : []);
    for (var i = 0; i < list.length; i++) if (list[i].key === key) return list[i];
    return null;
  }

  function closeMenu() {
    if (!els) return;
    els.menu.classList.remove('open');
    els.stepBtn.setAttribute('aria-expanded', 'false');
  }
  function toggleMenu() {
    var on = !els.menu.classList.contains('open');
    els.menu.classList.toggle('open', on);
    els.stepBtn.setAttribute('aria-expanded', String(on));
    if (on) {
      var act = els.menu.querySelector('.srm-mitem.on');
      if (act && act.scrollIntoView) act.scrollIntoView({ block: 'nearest' });
    }
  }

  function buildMenu(cur) {
    var chMap = {};
    if (cur.chapters) cur.chapters.forEach(function (c) { chMap[c.at] = c.t; });
    var h = '';
    for (var i = 0; i < cur.steps.length; i++) {
      if (chMap[i]) h += '<div class="srm-ch">' + esc(chMap[i]) + '</div>';
      var st = cur.steps[i];
      h += '<button type="button" class="srm-mitem" data-srm-step="' + i + '" role="option">'
        + '<span class="sn">' + (i + 1) + '</span><span>' + esc(st.t) + '</span>'
        + (st.warn ? '<span class="sw">주의</span>' : '')
        + '</button>';
    }
    els.menu.innerHTML = h;
    els.menu.querySelectorAll('[data-srm-step]').forEach(function (b) {
      b.addEventListener('click', function () {
        var idx = parseInt(b.getAttribute('data-srm-step'), 10);
        closeMenu();
        go(idx);
      });
    });
  }

  function showHighlight(imgSrc, key) {
    var frame = els.stage.querySelector('.srm-frame');
    if (!frame) return;
    var old = frame.querySelector('.srm-hl');
    if (old) old.remove();
    var map = RECEIPT_HL[imgSrc];
    if (!map || !key || !map[key]) return;
    var r = map[key];
    var box = d.createElement('div');
    box.className = 'srm-hl';
    box.style.left = r.l + '%';
    box.style.top = r.t + '%';
    box.style.width = r.w + '%';
    box.style.height = r.h + '%';
    box.innerHTML = '<span class="srm-hl-tag">' + esc(r.tag) + '</span>';
    frame.appendChild(box);
  }
  function clearHighlight() {
    var old = els && els.stage.querySelector('.srm-hl');
    if (old) old.remove();
  }

  function loadReceiptParser(cb) {
    if (w.SRReceipt) { cb(w.SRReceipt); return; }
    var sc = d.createElement('script');
    sc.src = 'receiptpdf.js';
    sc.onload = function () { cb(w.SRReceipt || null); };
    sc.onerror = function () { cb(null); };
    d.head.appendChild(sc);
  }

  function buildRelayHTML(cur) {
    var stored = readRelay();
    var isWetax = cur.key === 'wetax';
    var h = '<div class="srm-relay">'
      + '<div><div class="srm-relay-h">방금 확인한 번호 저장하기</div>'
      + '<div class="srm-relay-sub">입력칸을 누르면 왼쪽 영수증에서 해당 위치가 표시됩니다.</div></div>';
    if (isWetax) {
      h += '<label class="srm-pdfbtn"><input type="file" id="srmPdfIn" accept=".pdf,application/pdf" hidden><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M12 18v-6M9 15l3-3 3 3"/></svg>납부확인서 PDF 올리면 4칸 자동 입력</label>'
        + '<div class="srm-pdfmsg" id="srmPdfMsg" role="status"></div>';
    }
    cur.relays.forEach(function (k) {
      var m = RMETA[k]; if (!m) return;
      var val = stored[k] || '';
      h += '<div class="srm-rrow' + (val ? ' saved' : '') + '" data-srm-r="' + k + '">'
        + '<div class="srm-rlab"><span>' + esc(m.label) + '</span><span class="srm-rok">✓ 저장됨</span></div>'
        + '<div class="srm-rin">'
        + '<input type="text" inputmode="' + (m.fmt ? 'numeric' : 'text') + '" value="' + esc(val) + '" placeholder="' + (m.fmt ? '숫자만 입력' : '번호 입력') + '" aria-label="' + esc(m.label) + '">'
        + '<button type="button" data-srm-save="' + k + '">' + (val ? '수정' : '저장') + '</button>'
        + '</div></div>';
    });
    return h + '</div>';
  }

  function wireRelay(cur, imgSrc) {
    els.body.querySelectorAll('[data-srm-r]').forEach(function (row) {
      var k = row.getAttribute('data-srm-r');
      var inp = row.querySelector('input');
      var btn = row.querySelector('button');
      function save() {
        var v = (inp.value || '').trim();
        if (!v) { notify('값을 입력해 주세요'); inp.focus(); return; }
        writeRelayField(k, v);
        row.classList.add('saved');
        btn.textContent = '수정';
        notify('보관함에 저장했습니다 — 서류 작성 시 자동 반영됩니다');
        try { w.SR && w.SR.track('relay_save', { key: k, from: 'guide_modal' }); } catch (e) {}
      }
      btn.addEventListener('click', save);
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); save(); } });
      inp.addEventListener('focus', function () { showHighlight(imgSrc, k); });
      inp.addEventListener('blur', function () { setTimeout(function () { if (!els.body.contains(d.activeElement)) clearHighlight(); }, 120); });
    });

    var pdfIn = d.getElementById('srmPdfIn');
    var pdfMsg = d.getElementById('srmPdfMsg');
    if (pdfIn) {
      pdfIn.addEventListener('change', function () {
        var file = pdfIn.files && pdfIn.files[0];
        if (!file) return;
        pdfMsg.style.display = 'block';
        pdfMsg.classList.remove('err');
        pdfMsg.textContent = '납부확인서 PDF를 읽고 있습니다...';
        loadReceiptParser(function (parser) {
          if (!parser) { pdfMsg.classList.add('err'); pdfMsg.textContent = 'PDF 판독 도구를 불러오지 못했습니다. 아래 칸에 직접 입력해 주세요.'; return; }
          parser.parse(file).then(function (r) {
            if (r.kind !== 'receipt') {
              pdfMsg.classList.add('err');
              pdfMsg.textContent = r.msg || '납부확인서 PDF를 확인해 주세요.';
              return;
            }
            var filled = 0;
            ['tax', 'edu', 'rural', 'siga'].forEach(function (k) {
              if (r[k]) {
                writeRelayField(k, r[k]);
                var row = els.body.querySelector('[data-srm-r="' + k + '"]');
                if (row) {
                  row.querySelector('input').value = r[k];
                  row.classList.add('saved');
                  row.querySelector('button').textContent = '수정';
                }
                filled++;
              }
            });
            pdfMsg.classList.remove('err');
            pdfMsg.textContent = filled + '개 항목을 자동으로 채워 저장했습니다.';
            notify('납부확인서에서 ' + filled + '개 값을 저장했습니다');
          }).catch(function () {
            pdfMsg.classList.add('err');
            pdfMsg.textContent = '파일을 읽지 못했습니다. 아래 칸에 직접 입력해 주세요.';
          });
        });
      });
    }
  }

  function renderGuide() {
    var cur = state.cur, idx = state.step, n = cur.steps.length, st = cur.steps[idx];
    if (typeof w.saveGpos === 'function') { try { w.saveGpos(cur.key, idx, n); } catch (e) {} }
    try { history.replaceState(null, '', '#g=' + cur.key + '&s=' + (idx + 1)); } catch (e) {}

    els.title.textContent = cur.title;
    els.cnt.textContent = (idx + 1) + ' / ' + n;
    els.stepBtn.hidden = (n <= 1);
    els.copyBtn.hidden = false;
    els.prog.hidden = (n <= 1);
    els.progBar.style.transform = 'scaleX(' + ((idx + 1) / n) + ')';

    /* 이미지 캔버스 */
    var cap = parseCap(st.d);
    if (cap.src) {
      els.badge.className = 'srm-srcbadge ' + cap.src;
      els.badge.textContent = cap.src === 'real' ? '실제 화면' : '재현 이미지';
      els.badge.hidden = false;
    } else {
      els.badge.hidden = true;
    }

    var dirCls = state.dir > 0 ? 'srm-dir-next' : (state.dir < 0 ? 'srm-dir-prev' : '');
    els.stage.innerHTML = '';
    var frame = d.createElement('div');
    frame.className = 'srm-frame' + (dirCls ? ' ' + dirCls : '');
    frame.style.width = '100%';
    var im = new Image();
    im.src = st.img;
    im.alt = st.t + ' — 누르면 크게 확대됩니다';
    function fitFrame() {
      if (!frame.isConnected) return;
      var nw = im.naturalWidth || 780, nh = im.naturalHeight || 560;
      var ar = nw / nh;
      var isMob = w.innerWidth <= 959;
      var maxW = Math.max(els.stage.clientWidth || (isMob ? w.innerWidth - 28 : 680), 220);
      var maxH = isMob ? Math.round(w.innerHeight * 0.42) : Math.max(els.stage.clientHeight || 580, 260);
      var fitW = Math.min(maxW, Math.round(maxH * ar));
      frame.style.width = Math.max(fitW, 140) + 'px';
    }
    im.onload = fitFrame;
    im.onerror = function () {
      els.stage.innerHTML = '<div style="padding:40px 20px;text-align:center;color:#6B7280;font-size:14px">이미지를 불러오지 못했습니다. 오른쪽 설명을 참고해 주세요.</div>';
    };
    frame.appendChild(im);
    frame.addEventListener('click', function () { openZoom({ img: st.img }, (idx + 1) + '. ' + st.t); });
    els.stage.appendChild(frame);
    if (im.complete && im.naturalWidth) requestAnimationFrame(fitFrame);
    state.fitFrame = fitFrame;
    state.zoomContent = { img: st.img, title: (idx + 1) + '. ' + st.t };

    /* 다음 2장 프리로드 */
    for (var p = 1; p <= 2; p++) {
      if (cur.steps[idx + p]) { var pi = new Image(); pi.src = cur.steps[idx + p].img; }
    }

    /* 우측 액션 패널 */
    var bh = '<div class="' + dirCls + '" style="display:flex;flex-direction:column;gap:13px">'
      + '<div class="srm-eyebrow"><span class="srm-stepno">STEP ' + (idx + 1 < 10 ? '0' : '') + (idx + 1) + '</span>'
      + (st.warn ? '<span class="srm-warnpill">실수·반려 주의</span>' : '') + '</div>'
      + '<h3 class="srm-h">' + esc(st.t) + '</h3>'
      + (st.act ? '<div class="srm-act"><span class="srm-act-dot" aria-hidden="true">▸</span>' + formatAct(st.act) + '</div>' : '')
      + '<p class="srm-desc">' + esc(cap.body) + '</p>'
      + (cap.tip ? '<div class="srm-tip' + (st.warn ? ' warn' : '') + '"><b>' + (st.warn ? '주의' : 'TIP') + '</b>' + esc(cap.tip) + '</div>' : '')
      + (st.extra ? '<details class="srm-extra"><summary>예외 상황 · 자세히 보기</summary><p>' + esc(st.extra) + '</p></details>' : '')
      + (st.site ? portalHTML(st.site, st.altSite) : '')
      + (cur.relays && cur.relays.length && idx === n - 1 ? buildRelayHTML(cur) : '')
      + '</div>';
    els.body.innerHTML = bh;
    els.body.scrollTop = 0;
    els.split.scrollTop = 0;
    if (cur.relays && cur.relays.length && idx === n - 1) wireRelay(cur, st.img);

    /* 목차 활성화 */
    els.menu.querySelectorAll('.srm-mitem').forEach(function (el, i) { el.classList.toggle('on', i === idx); });

    /* 하단 버튼 (1단계 모달은 '이전' 숨김) */
    els.prev.hidden = (n <= 1);
    els.prev.disabled = (idx === 0);
    els.next.textContent = (n <= 1) ? '확인 · 닫기' : (idx === n - 1 ? '완료 · 닫기' : '다음 →');
  }

  function go(nextIdx) {
    if (state.mode !== 'guide' || !state.cur) return;
    var n = state.cur.steps.length;
    if (nextIdx < 0 || nextIdx >= n) return;
    state.dir = nextIdx > state.step ? 1 : (nextIdx < state.step ? -1 : 0);
    state.step = nextIdx;
    renderGuide();
  }

  function openGuide(key, startStep) {
    var cur = findShot(key);
    if (!cur || !cur.steps || !cur.steps.length) return;
    ensureDOM();
    state.mode = 'guide';
    state.cur = cur;
    state.dir = 0;
    state.lastFocus = d.activeElement;
    if (typeof startStep === 'number' && startStep >= 0 && startStep < cur.steps.length) {
      state.step = startStep;
    } else {
      var gp = w.GPOS && w.GPOS[key];
      state.step = (gp && !gp.done && gp.step > 0 && gp.step < cur.steps.length) ? gp.step : 0;
    }
    try { w.SR && w.SR.track('guide_open', { key: key }); } catch (e) {}
    buildMenu(cur);
    closeMenu();
    els.back.classList.add('open');
    d.body.style.overflow = 'hidden';
    renderGuide();
    els.dialog.setAttribute('tabindex', '-1');
    els.dialog.focus({ preventScroll: true });
  }

  /* ── 커스텀 2단 모달 (cancel_guide 등기부 안내 등) ── */
  function openCustom(opts) {
    ensureDOM();
    state.mode = 'custom';
    state.cur = null;
    state.lastFocus = d.activeElement;
    closeMenu();
    els.title.textContent = opts.title || '안내';
    els.stepBtn.hidden = true;
    els.copyBtn.hidden = true;
    els.prog.hidden = true;

    if (opts.badge) {
      els.badge.className = 'srm-srcbadge ' + (opts.badgeType || 'rec');
      els.badge.textContent = opts.badge;
      els.badge.hidden = false;
    } else {
      els.badge.hidden = true;
    }

    els.stage.innerHTML = '';
    var frame = d.createElement('div');
    frame.className = 'srm-frame';
    if (opts.svgHTML) {
      frame.style.width = '100%';
      frame.innerHTML = opts.svgHTML;
      var svgEl = frame.querySelector('svg');
      if (svgEl) { svgEl.style.width = '100%'; svgEl.style.height = 'auto'; svgEl.style.maxHeight = 'calc(min(820px, 100dvh - 40px) - 128px)'; }
      state.zoomContent = { svgHTML: opts.svgHTML, title: opts.title };
    } else if (opts.img) {
      var im = new Image(); im.src = opts.img; im.alt = opts.title || '';
      frame.appendChild(im);
      state.zoomContent = { img: opts.img, title: opts.title };
    }
    frame.addEventListener('click', function () { openZoom(state.zoomContent, opts.title); });
    els.stage.appendChild(frame);

    els.body.innerHTML = opts.bodyHTML || '';
    els.body.scrollTop = 0;
    els.split.scrollTop = 0;
    els.prev.hidden = true;
    els.next.textContent = opts.closeText || '확인 · 닫기';

    els.back.classList.add('open');
    d.body.style.overflow = 'hidden';
    els.dialog.setAttribute('tabindex', '-1');
    els.dialog.focus({ preventScroll: true });
  }

  function close() {
    if (!els || !els.back.classList.contains('open')) return;
    closeMenu();
    els.back.classList.remove('open');
    d.body.style.overflow = '';
    var wasGuide = state.mode === 'guide';
    state.mode = null;
    state.cur = null;
    if (wasGuide && /^#g=/.test(location.hash)) {
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
    }
    if (wasGuide && typeof w.renderShots === 'function') { try { w.renderShots(); } catch (e) {} }
    if (state.lastFocus && state.lastFocus.focus) { try { state.lastFocus.focus({ preventScroll: true }); } catch (e) {} }
  }

  /* ── 고대비 확대 뷰어 ── */
  function applyZoom() {
    var target = els.zbody.firstElementChild;
    if (!target) return;
    target.style.width = Math.round(zBaseW * zScale) + 'px';
    els.zpct.textContent = Math.round(zScale * 100) + '%';
  }
  function setZoom(v) { zScale = Math.min(4, Math.max(0.6, v)); applyZoom(); }
  function openZoom(content, title) {
    ensureDOM();
    if (!content) return;
    els.ztitle.textContent = title || content.title || '';
    els.zbody.innerHTML = '';
    els.zback.classList.add('open');
    if (content.svgHTML) {
      els.zbody.innerHTML = content.svgHTML;
      var s = els.zbody.firstElementChild;
      if (s) {
        s.style.height = 'auto';
        s.style.maxHeight = 'none';
        zBaseW = Math.max(Math.min(els.zbody.clientWidth - 24, 1100), 680);
        zScale = els.zbody.clientWidth < 760 ? 1.15 : 1;
        applyZoom();
      }
    } else if (content.img) {
      var im = new Image();
      im.src = content.img;
      im.alt = title || '확대한 화면';
      els.zbody.appendChild(im);
      im.onload = function () {
        zBaseW = Math.min(els.zbody.clientWidth - 28, Math.max(im.naturalWidth, 900));
        zScale = 1;
        applyZoom();
      };
      if (im.complete && im.naturalWidth) im.onload();
    }
  }
  function closeZoom() {
    if (!els) return;
    els.zback.classList.remove('open');
    els.zbody.innerHTML = '';
  }

  function copyCurrentLink() {
    if (state.mode !== 'guide' || !state.cur) return;
    var url = location.origin + location.pathname + '#g=' + state.cur.key + '&s=' + (state.step + 1);
    function ok() {
      els.copyBtn.classList.add('ok');
      els.copyBtn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg><span>복사됨</span>';
      notify('현재 단계 링크를 복사했습니다');
      clearTimeout(els.copyBtn._tm);
      els.copyBtn._tm = setTimeout(function () {
        els.copyBtn.classList.remove('ok');
        els.copyBtn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg><span>링크</span>';
      }, 1600);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(ok, function () { notify(url); });
    } else {
      var ta = d.createElement('textarea'); ta.value = url; d.body.appendChild(ta); ta.select();
      try { d.execCommand('copy'); ok(); } catch (e) { notify(url); }
      d.body.removeChild(ta);
    }
  }

  function bindEvents() {
    els.close.addEventListener('click', close);
    w.addEventListener('resize', function () { if (state.fitFrame) state.fitFrame(); });
    els.stepBtn.addEventListener('click', function (e) { e.stopPropagation(); toggleMenu(); });
    els.zoomBtn.addEventListener('click', function () { if (state.zoomContent) openZoom(state.zoomContent, state.zoomContent.title); });
    els.copyBtn.addEventListener('click', copyCurrentLink);
    els.prev.addEventListener('click', function () { go(state.step - 1); });
    els.next.addEventListener('click', function () {
      if (state.mode === 'guide' && state.cur && state.step < state.cur.steps.length - 1) go(state.step + 1);
      else close();
    });
    els.back.addEventListener('click', function (e) {
      if (e.target === els.back) { close(); return; }
      if (!els.menu.contains(e.target) && !els.stepBtn.contains(e.target)) closeMenu();
    });

    /* 키보드 제어 */
    d.addEventListener('keydown', function (e) {
      if (els.zback.classList.contains('open')) {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeZoom(); }
        return;
      }
      if (!els.back.classList.contains('open')) return;
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      if (state.mode === 'guide' && d.activeElement && d.activeElement.tagName !== 'INPUT') {
        if (e.key === 'ArrowLeft') go(state.step - 1);
        if (e.key === 'ArrowRight') go(state.step + 1);
      }
    }, true);

    /* 모바일 스와이프: 캔버스 좌우 단계 이동 + 헤더 아래로 끌기 닫기 */
    var sx = null, sy = null;
    els.stage.addEventListener('touchstart', function (e) {
      if (e.touches.length === 1) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }
    }, { passive: true });
    els.stage.addEventListener('touchend', function (e) {
      if (sx == null || state.mode !== 'guide') return;
      var dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
      sx = sy = null;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.3) go(state.step + (dx < 0 ? 1 : -1));
    }, { passive: true });

    var hy = null;
    els.head.addEventListener('touchstart', function (e) {
      if (e.touches.length === 1) hy = e.touches[0].clientY;
    }, { passive: true });
    els.head.addEventListener('touchend', function (e) {
      if (hy == null) return;
      var dy = e.changedTouches[0].clientY - hy; hy = null;
      if (dy > 70) close();
    }, { passive: true });

    /* 확대 뷰어 제어 */
    els.zplus.addEventListener('click', function () { setZoom(zScale * 1.28); });
    els.zminus.addEventListener('click', function () { setZoom(zScale / 1.28); });
    els.zx.addEventListener('click', closeZoom);
    els.zback.addEventListener('click', function (e) { if (e.target === els.zback || e.target === els.zbody) closeZoom(); });
    els.zbody.addEventListener('wheel', function (e) {
      e.preventDefault();
      setZoom(zScale * (e.deltaY < 0 ? 1.12 : 0.89));
    }, { passive: false });
    var drag = false, dx0 = 0, dy0 = 0, sl0 = 0, st0 = 0;
    els.zbody.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'touch') return;
      drag = true; dx0 = e.clientX; dy0 = e.clientY; sl0 = els.zbody.scrollLeft; st0 = els.zbody.scrollTop;
      els.zbody.classList.add('drag'); els.zbody.setPointerCapture(e.pointerId);
    });
    els.zbody.addEventListener('pointermove', function (e) {
      if (!drag) return;
      els.zbody.scrollLeft = sl0 - (e.clientX - dx0);
      els.zbody.scrollTop = st0 - (e.clientY - dy0);
    });
    ['pointerup', 'pointercancel'].forEach(function (ev) {
      els.zbody.addEventListener(ev, function () { drag = false; els.zbody.classList.remove('drag'); });
    });
    var pd0 = 0, ps0 = 1;
    els.zbody.addEventListener('touchstart', function (e) {
      if (e.touches.length === 2) {
        pd0 = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
        ps0 = zScale;
      }
    }, { passive: true });
    els.zbody.addEventListener('touchmove', function (e) {
      if (e.touches.length === 2 && pd0) {
        e.preventDefault();
        var dist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
        setZoom(ps0 * dist / pd0);
      }
    }, { passive: false });
    els.zbody.addEventListener('touchend', function () { pd0 = 0; });
  }

  /* 선언형 트리거 자동 바인딩 (data-sr-guide="wetax") */
  d.addEventListener('click', function (e) {
    var btn = e.target.closest && e.target.closest('[data-sr-guide]');
    if (!btn) return;
    e.preventDefault();
    var k = btn.getAttribute('data-sr-guide');
    var s = btn.getAttribute('data-sr-step');
    openGuide(k, s ? parseInt(s, 10) - 1 : undefined);
  });

  w.SRModal = {
    SITES: SITES,
    open: openGuide,
    openCustom: openCustom,
    openZoom: openZoom,
    close: close,
    portalHTML: portalHTML
  };
})(window, document);
