/* 셀프등기24 결제 · 이용권 (토스페이 · 페이앱 네이버페이 — 2026-10-10 추가)
 *
 * 흐름: 결제 버튼 → /api/pay/create → 토스페이 결제창(새 창) → pay_return.html
 *       → /api/pay/confirm(서버가 상태·금액 확인 후 승인) → 이용권을 localStorage에 저장
 * 이용권 1건 = 부동산 1건의 서류 전체(위임장·신청서·매매목록 / 증여는 증여계약서 포함). 결제일부터 30일(매매는 입력한 잔금일+14일이 더 늦으면 그날 — 서버 passExp). 상품(매매·증여)마다 따로 보관.
 * 새 창을 쓰는 이유: 입력 중인 서류 폼을 그대로 두기 위해서다(토스 문서도 iframe 대신 새 창 권장).
 * 새 창이 막히면 같은 창으로 이동하고, 입력값은 이 기기의 sessionStorage에 잠시(1시간 이내) 보관했다가 복원한다.
 * 주민등록번호 칸(id에 rrn)은 보관하지 않는다.
 *
 * 페이앱: 결제 버튼 → /api/pay/payapp-create(주문번호) → 페이앱 결제창(PayAppWindow 새 창) → pay_return.html?pa=1
 *         → /api/pay/payapp-confirm(페이앱 결제통보가 남긴 「결제완료」 기록 확인) → 같은 이용권.
 *
 * 한계: 서류는 브라우저에서 생성되므로 이 잠금은 우회가 가능하다. 첫 유료화 단계에서는 감수한다.
 */
(function () {
  'use strict';
  var PASS_KEY = 'selfregi_pass_v1';
  var PENDING_KEY = 'selfregi_pay_pending';
  var SNAP_KEY = 'selfregi_form_snapshot';
  /* 상품(2026-10-11 증여 추가). 이용권은 상품마다 따로 보관한다 — 매매 이용권으로 증여 서류가 열리지 않는다.
     페이지가 setProduct('gift')로 지금 작성 중인 상품을 알려 준다(기본 매매). */
  var PRODUCTS = {
    sale: { key: 'selfregi_pass_v1', price: 9900, label: '9,900원', name: '서류 자동완성' },
    gift: { key: 'selfregi_pass_gift_v1', price: 9900, label: '9,900원', name: '증여 서류 자동완성' },
    land: { key: 'selfregi_pass_land_v1', price: 9900, label: '9,900원', name: '대지권 사후등기 서류 자동완성' }
  };
  var cur = 'sale';
  function prodOf(v) { return v === 'gift' ? 'gift' : v === 'land' ? 'land' : 'sale'; }
  function P() { return PRODUCTS[cur]; }
  var PRICE_LABEL = PRODUCTS.sale.label;

  function ls(k, v) {
    try {
      if (v === undefined) return JSON.parse(localStorage.getItem(k) || 'null');
      if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v));
    } catch (e) { return null; }
  }
  function track(n, d) { try { window.SR && SR.track(n, d || {}); } catch (e) {} }

  function pass(prod) {
    var p = ls(PRODUCTS[prod ? prodOf(prod) : cur].key);
    return p && p.token && p.exp > Date.now() ? p : null;
  }
  function has(prod) { return !!pass(prod); }
  function setProduct(v) { var n = prodOf(v); if (n === cur) return; cur = n; fire(); }
  function product() { return cur; }
  function savePass(prod, d) { ls(PRODUCTS[prodOf(prod)].key, { token: d.token, orderNo: d.orderNo, exp: d.exp }); }

  function reissueUrl(p) {
    p = p || pass();
    if (!p) return '';
    if (cur === 'land') return location.origin + '/land_form.html?pass=' + encodeURIComponent(p.token);
    return location.origin + '/normal_form.html?pass=' + encodeURIComponent(p.token) + (cur === 'gift' ? '&type=gift' : '');
  }

  function fire() {
    try { window.dispatchEvent(new CustomEvent('srpay:change', { detail: pass() })); } catch (e) {}
  }

  /* ── 입력값 임시 보관(같은 창 이동 시에만) ── */
  function snapshot() {
    var out = {};
    document.querySelectorAll('input[id],select[id],textarea[id]').forEach(function (el) {
      if (el.type === 'file' || el.type === 'password') return;
      if (/rrn/i.test(el.id)) return; // 주민등록번호는 보관하지 않는다 — 복원 후 다시 입력
      out[el.id] = (el.type === 'checkbox' || el.type === 'radio') ? { c: el.checked } : { v: el.value };
    });
    try { sessionStorage.setItem(SNAP_KEY, JSON.stringify({ path: location.pathname, at: Date.now(), f: out })); } catch (e) {}
  }
  function restore() {
    var s;
    try { s = JSON.parse(sessionStorage.getItem(SNAP_KEY) || 'null'); } catch (e) { s = null; }
    if (!s || s.path !== location.pathname || Date.now() - s.at > 3600 * 1000) return;
    try { sessionStorage.removeItem(SNAP_KEY); } catch (e) {}
    // 체크박스(공동명의 등 구획 토글)를 먼저 복원해야 숨은 칸이 열린다.
    var ids = Object.keys(s.f);
    ids.sort(function (a, b) { return ('c' in s.f[b]) - ('c' in s.f[a]); });
    ids.forEach(function (id) {
      var el = document.getElementById(id); if (!el) return;
      var x = s.f[id];
      if ('c' in x) { if (el.checked !== x.c) { el.checked = x.c; el.dispatchEvent(new Event('change', { bubbles: true })); } }
      else if (el.value !== x.v) { el.value = x.v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }
    });
  }

  /* 서버가 JSON 이 아닌 응답(점검 페이지·404)을 주면 기술 문구 대신 안내 문장을 보인다 */
  function asJson(r) {
    return r.json().catch(function () { throw new Error('결제 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.'); });
  }

  /* ── 결제 시작 ── */
  var busy = false;
  /* 결제 직전 관문. 페이지가 setGuard 로 등록한다(normal_form 의 결제 전 점검).
     guard 가 false 를 돌려주면 결제창을 열지 않는다 — guard 쪽 안내창이 { skipGuard:true } 로 다시 부른다.
     클릭 제스처가 살아 있을 때 창을 열어야 팝업이 막히지 않으므로, 확인은 브라우저 confirm 이 아니라
     페이지 안의 안내창 버튼(새 클릭)으로 받는다. */
  var guardFn = null;
  function setGuard(fn) { guardFn = typeof fn === 'function' ? fn : null; }
  function start(opts) {
    if (busy) return;
    if (has()) { fire(); return; }
    if (guardFn && !(opts && opts.skipGuard)) { try { if (!guardFn()) return; } catch (e) {} }
    /* 링크로 이어서 하기(2026-10-12): 결제 완료 화면(pay_return)이 재발급 링크에 담을 입력 내용을 맡겨 둔다.
       주민등록번호는 빠진 상태(SRResumeDraft)이고, 결제 완료 화면이 읽은 뒤 바로 지운다. */
    try { var dr = window.SRResumeDraft && window.SRResumeDraft(); if (dr) localStorage.setItem('sr_resume_draft', JSON.stringify({ at: Date.now(), p: dr })); } catch (e) {}
    var m = opts && opts.method;
    if (!m) { openSheet('choose'); return; }   // 결제수단 선택(새 클릭에서 창을 열어야 팝업이 막히지 않는다)
    if (m === 'payapp' || m === 'card' || m === 'naverpay') { startPayapp(m === 'payapp' ? 'card,naverpay' : m); return; }
    busy = true;
    track('begin_checkout', { value: P().price, currency: 'KRW', product: cur });
    // 팝업 차단을 피하려면 클릭 직후 동기적으로 창을 먼저 연다.
    var w = null;
    try { w = window.open('', 'srpay', 'width=480,height=780'); } catch (e) { w = null; }
    if (w) { try { w.document.title = '토스페이 결제'; w.document.body.innerHTML = '<p style="font:16px sans-serif;padding:24px;color:#3D4350">토스페이 결제창을 여는 중입니다…</p>'; } catch (e) {} }

    fetch('/api/pay/create', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ product: cur }) })
      .then(asJson)
      .then(function (d) {
        busy = false;
        if (!d || !d.ok) throw new Error((d && d.msg) || '결제를 시작하지 못했습니다.');
        ls(PENDING_KEY, { orderNo: d.orderNo, product: cur, from: location.pathname, at: Date.now() });
        if (w && !w.closed) { w.location.href = d.checkoutPage; watchPopup(w); }
        else { snapshot(); location.href = d.checkoutPage; }
      })
      .catch(function (e) {
        busy = false;
        try { if (w && !w.closed) w.close(); } catch (x) {}
        track('pay_error', { mode: 'create' });
        notify(e.message || '결제를 시작하지 못했습니다.', true);
      });
  }

  /* ── 페이앱(네이버페이) ──
     페이앱 스크립트는 이름이 'PayAppWindow'인 창에 form 을 보낸다(window.open('', 'PayAppWindow')).
     클릭 직후 같은 이름으로 창을 먼저 열어 두면 그 창을 재사용해 팝업 차단을 피한다. */
  var PA_JS = 'https://lite.payapp.kr/public/api/v2/payapp-lite.js', paJs = null;
  function loadPa() {
    if (window.PayApp) return Promise.resolve();
    if (paJs) return paJs;
    paJs = new Promise(function (ok, no) {
      var sc = document.createElement('script'); sc.src = PA_JS; sc.async = true;
      sc.onload = function () { window.PayApp ? ok() : no(new Error('결제 모듈을 불러오지 못했습니다.')); };
      sc.onerror = function () { paJs = null; no(new Error('결제 모듈을 불러오지 못했습니다.')); };
      document.head.appendChild(sc);
    });
    return paJs;
  }
  function startPayapp(paytype) {
    busy = true;
    var pt = paytype || 'card,naverpay';
    track('begin_checkout', { value: P().price, currency: 'KRW', payment_type: pt === 'card' ? 'payapp_card' : 'payapp', product: cur });
    var w = null;
    try { w = window.open('', 'PayAppWindow', 'width=480,height=780'); } catch (e) { w = null; }
    if (w) { try { w.document.title = pt === 'card' ? '신용·체크카드 결제' : '네이버페이 결제'; w.document.body.innerHTML = '<p style="font:16px sans-serif;padding:24px;color:#3D4350">결제창을 여는 중입니다…</p>'; } catch (e) {} }
    Promise.all([
      fetch('/api/pay/payapp-create', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ product: cur, paytype: pt }) }).then(asJson),
      loadPa(),
    ]).then(function (res) {
      var d = res[0];
      busy = false;
      if (!d || !d.ok || !d.param) throw new Error((d && d.msg) || '결제를 시작하지 못했습니다.');
      ls(PENDING_KEY, { orderNo: d.orderNo, m: 'payapp', product: cur, from: location.pathname, at: Date.now() });
      var P = window.PayApp;
      P.setDefault({ userid: d.param.userid, shopname: d.param.shopname });
      if (w && !w.closed) { P.setTarget('PayAppWindow'); P.setParam(d.param); P.call(); watchPopup(w); }
      else { snapshot(); P.setTarget('_self'); P.setParam(d.param); P.call(); }
    }).catch(function (e) {
      busy = false;
      try { if (w && !w.closed) w.close(); } catch (x) {}
      track('pay_error', { mode: 'payapp_create' });
      notify(e.message || '결제를 시작하지 못했습니다.', true);
    });
  }

  function watchPopup(w) {
    var t = setInterval(function () {
      if (has()) { clearInterval(t); fire(); return; }
      if (w.closed) { clearInterval(t); setTimeout(function () { if (has()) fire(); }, 500); }
    }, 800);
  }

  /* ── 부동산 확인(2026-10-10) ──
     서류를 내려받기 전에 고유번호·소재지번을 서버에 확인한다. 원문은 보내지 않는다 —
     표기를 정리한 뒤 SHA-256 한 값만 보내고, 서버는 비밀키로 한 번 더 변환해 저장한다(worker/pay/bind.js).
     동·호, 매수인 이름은 확인하지 않는다. 네트워크 오류면 막지 않는다(결제한 이용자 우선). */
  function normUid(v) { var d = String(v || '').replace(/\D/g, ''); return d.length >= 10 ? d : ''; }
  function normAddr(v) {
    return String(v || '').replace(/특별자치시|특별자치도|특별시|광역시/g, '').replace(/[\s,.\-·()（）]|제(?=\d)/g, '');
  }
  function normUnit(v) { return String(v || '').replace(/제|동|호|\s/g, '').toLowerCase(); }
  function addrKey(vals) {
    var base = normAddr(vals && vals.addr);
    if (!base) return '';
    var d = normUnit(vals && vals.dong), h = normUnit(vals && vals.ho);
    return (d || h) ? (base + '|' + d + '|' + h) : base;
  }
  async function sha(v) {
    if (!v || !(window.crypto && crypto.subtle)) return '';
    var b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v));
    return Array.from(new Uint8Array(b), function (x) { return x.toString(16).padStart(2, '0'); }).join('');
  }
  async function bind(vals) {
    var p = pass(); if (!p) return true;
    var u = '', a = '';
    try { u = await sha(normUid(vals && vals.uid)); a = await sha(addrKey(vals)); } catch (e) {}
    try {
      var r = await fetch('/api/pay/bind', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: p.token, u: u, a: a }) });
      if (r.status === 400 || r.status === 403) {
        var d = await r.json().catch(function () { return {}; });
        notify(d.msg || '이 결제는 처음 서류를 받은 부동산용입니다.', true);
        track('bind_block', { mode: r.status === 400 ? 'empty' : 'other' });
        return false;
      }
      var j = await r.json().catch(function () { return {}; });
      if (j && j.swapped) track('bind_swap', {});
    } catch (e) { track('bind_error', {}); }
    return true;
  }

  /* 위임장 파일에 담긴 이용권으로 결제를 이어받는다(다른 기기). 이미 이 기기에 이용권이 있으면 그대로 둔다. */
  function redeemToken(tok) {
    if (!tok || has()) return Promise.resolve(has());
    return fetch('/api/pay/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: tok }) })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (d && d.ok) { savePass(d.product, { token: tok, orderNo: d.orderNo, exp: d.exp }); fire(); track('pass_redeem', { mode: 'docx', product: prodOf(d.product) }); return true; }
        return false;
      })
      .catch(function () { return false; });
  }

  /* ── 재발급 링크(?pass=) ── */
  function redeem() {
    var q = new URLSearchParams(location.search);
    var tok = q.get('pass');
    if (!tok) return;
    q.delete('pass');
    history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash);
    fetch('/api/pay/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: tok }) })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (d && d.ok) {
          savePass(d.product, { token: tok, orderNo: d.orderNo, exp: d.exp });
          if (window.SRSetDeal && prodOf(d.product) !== cur) { try { window.SRSetDeal(prodOf(d.product)); } catch (e) {} }
          fire();
          /* 이 기기에 입력값이 없으면(다른 기기) 페이지가 「위임장 파일로 이어서 하기」를 안내한다. */
          var m = '';
          try { if (typeof window.SRRedeemMsg === 'function') m = window.SRRedeemMsg(); } catch (e) {}
          notify(m || '재발급 링크가 확인되었습니다. 다시 결제하지 않고 서류를 받으실 수 있습니다.');
          track('pass_redeem', { mode: /입력 내용이 없습니다/.test(m) ? 'empty' : 'filled' });
        }
        else notify((d && d.msg) || '재발급 링크를 확인하지 못했습니다.', true);
      })
      .catch(function () { notify('재발급 링크를 확인하지 못했습니다.', true); });
  }

  /* ── 안내 ── */
  function notify(msg, isErr) {
    if (typeof window.showToast === 'function') window.showToast(msg, isErr ? '#DC2626' : '#047857');
    else alert(msg);
  }

  // 결제 전 다운로드를 누르면 결제 안내창을 띄운다. 다운로드 함수 첫 줄에서 호출.
  function requirePaid() {
    if (has()) return true;
    if (guardFn) { try { if (!guardFn()) return false; } catch (e) {} }
    openSheet();
    return false;
  }

  function openSheet(from) {
    var el = document.getElementById('srpay-sheet');
    if (!el) {
      el = document.createElement('div');
      el.id = 'srpay-sheet';
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-modal', 'true');
      el.setAttribute('aria-labelledby', 'srpay-h');
      el.innerHTML =
        '<div class="srp-bg" data-close></div>' +
        '<div class="srp-card">' +
        '<div id="srpay-h" class="srp-h"></div>' +
        '<p class="srp-d" id="srpay-d"></p>' +
        '<ul class="srp-l">' +
        '<li id="srpay-r"></li>' +
        '<li>등기소 보정 요구에 따른 재작성도 재발급으로 처리</li>' +
        '<li>문서 오류 등 회사 귀책은 전액 환불 (<a href="terms.html#a6" target="_blank" rel="noopener">이용약관 제6조</a>)</li></ul>' +
        '<div class="srp-k">결제 수단을 고르세요</div>' +
        '<button type="button" class="srp-go" data-m="card">신용·체크카드 <small>앱카드 · 간편결제</small></button>' +
        '<button type="button" class="srp-go srp-toss" data-m="toss">토스페이 <small>토스 앱 · PC는 QR</small></button>' +
        '<button type="button" class="srp-go srp-pa" data-m="naverpay">네이버페이</button>' +
        '<button type="button" class="srp-x" data-close>닫기</button>' +
        '</div>';
      var css = document.createElement('style');
      css.textContent =
        '#srpay-sheet{position:fixed;inset:0;z-index:9999;display:none;align-items:flex-end;justify-content:center}' +
        '#srpay-sheet.open{display:flex}' +
        '#srpay-sheet .srp-bg{position:absolute;inset:0;background:rgba(15,23,42,.45)}' +
        '#srpay-sheet .srp-card{position:relative;background:#fff;width:100%;max-width:440px;border-radius:16px 16px 0 0;padding:22px 20px calc(18px + env(safe-area-inset-bottom));font-family:inherit;color:#17171C;box-shadow:0 -8px 30px rgba(0,0,0,.18)}' +
        '@media(min-width:600px){#srpay-sheet{align-items:center}#srpay-sheet .srp-card{border-radius:16px}}' +
        '#srpay-sheet .srp-h{font-size:18px;font-weight:800;margin-bottom:8px}' +
        '#srpay-sheet .srp-d{font-size:14px;line-height:1.6;color:#3D4350;margin:0 0 10px;word-break:keep-all}' +
        '#srpay-sheet .srp-l{font-size:14px;line-height:1.7;color:#3D4350;margin:0 0 16px;padding-left:18px;word-break:keep-all}' +
        '#srpay-sheet .srp-k{font-size:14px;font-weight:700;color:#17171C;margin:0 0 8px}' +
        '#srpay-sheet .srp-go{width:100%;min-height:50px;border:0;border-radius:12px;background:#0064FF;color:#fff;font-size:16px;font-weight:800;cursor:pointer;font-family:inherit;display:flex;align-items:center;justify-content:center;gap:8px}' +
        '#srpay-sheet .srp-go small{font-size:14px;font-weight:600;opacity:.85}' +
        '#srpay-sheet .srp-toss{margin-top:8px;background:#1B64DA}' +
        '#srpay-sheet .srp-pa{margin-top:8px;background:#17171C}' +
        '#srpay-sheet .srp-x{width:100%;min-height:44px;border:0;background:none;color:#667085;font-size:14px;margin-top:6px;cursor:pointer;font-family:inherit}';
      document.head.appendChild(css);
      document.body.appendChild(el);
      el.addEventListener('click', function (e) {
        if (e.target.hasAttribute('data-close')) closeSheet();
        var go = e.target.closest && e.target.closest('.srp-go');
        if (go) { closeSheet(); start({ method: go.getAttribute('data-m'), skipGuard: true }); }
      });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeSheet(); });
    }
    var gift = cur === 'gift', land = cur === 'land';
    el.querySelector('#srpay-h').textContent = P().name + ' · 부동산 1건 ' + P().label;
    el.querySelector('#srpay-d').innerHTML = land
      ? '결제 직후 <b>대지지분 소유권일부이전 위임장·신청서</b>와 <b>대지권표시 변경등기 신청서</b>(신탁사 단지는 토지 신탁서류 3종 포함 총 6종)를 Word 파일로 바로 내려받습니다. 한 번 결제로 모든 서류가 포함되며, 부가세 포함·추가 요금은 없습니다.'
      : gift
      ? '결제 후 서류는 두 번에 나눠 받습니다. <b>증여계약서·위임장</b>은 결제 직후 바로, <b>소유권이전등기신청서(증여)</b>는 구청 검인과 취득세 등 제세공과금을 납부한 뒤 번호를 입력하면 완성됩니다. 한 번 결제로 세 서류가 모두 포함되며, 부가세 포함·추가 요금은 없습니다.'
      : '결제 후 서류는 두 번에 나눠 받습니다. <b>위임장</b>은 결제 직후 바로, <b>소유권이전등기신청서</b>는 취득세·국민주택채권·등기신청수수료 등 제세공과금을 납부한 뒤 납부하면서 받은 번호를 입력하면 완성됩니다. 한 번 결제로 두 서류가 모두 포함되며, 부가세 포함·추가 요금은 없습니다.';
    el.querySelector('#srpay-r').textContent = (gift || land ? '결제일부터 30일' : '결제일부터 30일 또는 잔금일부터 14일 중 늦은 날까지') + ', 동일 부동산·동일 ' + (gift ? '수증인' : land ? '소유자' : '매수인') + '은 횟수 제한 없이 재발급';
    el.classList.add('open');
    track('pay_sheet', { mode: from === 'choose' ? 'choose' : 'download' }); // choose = 결제 버튼, download = 결제 전 다운로드
    var go = el.querySelector('.srp-go'); if (go) go.focus();
  }
  function closeSheet() { var el = document.getElementById('srpay-sheet'); if (el) el.classList.remove('open'); }

  /* ── 다른 창(결제 완료 창)에서 이용권이 저장되면 이 창도 즉시 반영 ── */
  window.addEventListener('storage', function (e) { if (e.key === PRODUCTS.sale.key || e.key === PRODUCTS.gift.key || e.key === PRODUCTS.land.key) fire(); });
  window.addEventListener('message', function (e) {
    if (e.origin === location.origin && e.data && e.data.type === 'srpay:paid') fire();
  });

  window.SRPay = { has: has, pass: pass, start: start, setGuard: setGuard, requirePaid: requirePaid, reissueUrl: reissueUrl, bind: bind, redeemToken: redeemToken,
    setProduct: setProduct, product: product, PRODUCTS: PRODUCTS, PRICE_LABEL: PRICE_LABEL, PASS_KEY: PASS_KEY, PENDING_KEY: PENDING_KEY };

  function init() { restore(); redeem(); fire(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
