/* 부동산거래계약 신고필증 판독(2026-10-24) — 이용자 브라우저 안에서만 읽는다(서버 전송 없음).
   매도인·매수인 성명, 총 실제거래가격, 신고관리번호, 계약체결일, 잔금지급일을 뽑는다.
   신고필증은 인쇄체라 기존 판독기로 읽힌다. 손글씨 계약서는 읽지 않는다(직접 입력 안내).
   시험: docs/ops/research/contract_samples/synthetic (실제 서류의 당사자 칸을 지어낸 값으로 바꾼 합성본)
   입력 토큰 계약은 regocr·regocr_pp와 같다: { str, x, y }, x·y는 A4 폭 595pt 기준, y는 아래에서 잰 값.
   사용: SRReport.fromTokens(tokens) / SRReport.parsePdf(file) → { kind:'report', seller, buyer, price, … } | { kind:'none' } */
(function(){
  var NAME = /^[가-힣]{2,6}$/;
  var CORP = /(주식회사|\(주\)|㈜|유한회사|합자회사|합명회사|신탁|건설|개발|공사|조합|재단|법인|은행|산업|홀딩스|디앤씨|디벨로퍼|자산관리)/;
  var NOT_NAME = /^(성명|법인명|법인소재지|법인등록|생년월일|국적|주소|전화|번호|휴대|대한민국|거래|지분|비율|위탁|관리인|상호|등록|사무소|소재지|매도인|매수인|개업|공인|중개사|대표|외국인)/;
  var LINE_TOL = 5;

  function norm(s){ return String(s || '').replace(/\s+/g, ''); }
  function isName(raw){
    var w = norm(raw).replace(/[()·]/g, '');
    if (!w || NOT_NAME.test(w)) return '';
    if (NAME.test(w)) return w;
    var c = String(raw || '').replace(/\s+/g, ' ').trim();
    if (c.length >= 2 && c.length <= 30 && CORP.test(c) && !NOT_NAME.test(norm(c)) && !/^\d{4}[-.]\d{2}|^\d{6}-/.test(norm(c))) return c;
    return '';
  }

  /* 토큰을 위에서 아래로 줄로 묶는다(같은 높이 ±5pt). 각 줄 안은 왼쪽부터. */
  function toLines(tokens){
    var t = tokens.filter(function(k){ return k && k.str && String(k.str).trim(); })
      .map(function(k){ return { s: String(k.str).trim(), x: +k.x || 0, top: -(+k.y || 0) }; })
      .sort(function(a, b){ return a.top - b.top || a.x - b.x; });
    var lines = [];
    t.forEach(function(k){
      var L = lines[lines.length - 1];
      if (L && Math.abs(k.top - L.top) <= LINE_TOL) L.items.push(k);
      else lines.push({ top: k.top, items: [k] });
    });
    lines.forEach(function(L){
      L.items.sort(function(a, b){ return a.x - b.x; });
      L.text = L.items.map(function(k){ return k.s; }).join(' ');
    });
    return lines;
  }

  /* 「성명(법인명)」 라벨 바로 아래 줄(또는 같은 줄 오른쪽)에서 이름·법인명 하나 */
  function nameNear(lines, li, lab){
    var cands = [];
    function scan(L, sameLine){
      var inCol = L.items.filter(function(k){
        return sameLine ? (k.x > lab.x && k.x - lab.x < 150) : (k.x >= lab.x - 20 && k.x - lab.x < 150);
      });
      inCol.forEach(function(k){
        var hit = isName(k.s);
        if (hit && (sameLine || Math.abs(k.x - lab.x) < 70)) cands.push(hit);
      });
      if (!cands.length && inCol.length > 1) {
        var joined = inCol.filter(function(k){ return !/^\d{4}[-.]\d{2}|^\d{6}-|^(생년월일|국적|대한민국)$/.test(norm(k.s)); })
          .map(function(k){ return k.s; }).join(' ');
        var hit2 = isName(joined);
        if (hit2) cands.push(hit2);
      }
    }
    scan(lines[li], true);
    for (var j = li + 1; j < lines.length && lines[j].top - lines[li].top < 40 && !cands.length; j++) scan(lines[j], false);
    return cands[0] || '';
  }

  /* 「주소(법인소재지)」 라벨 아래 줄(또는 같은 줄 오른쪽)의 주소 — 오른쪽 「거래지분」 칸 앞까지 */
  var ADDR = /[가-힣]+(특별시|광역시|특별자치시|특별자치도|도)\s|[가-힣]+(시|군|구)\s[가-힣]/;
  function addrNear(lines, li, lab){
    function pick(L, sameLine){
      var t = L.items.filter(function(k){
        return sameLine ? (k.x > lab.x + 10 && k.x - lab.x < 280) : (k.x > lab.x - 20 && k.x - lab.x < 280);
      }).map(function(k){ return k.s; }).join(' ').replace(/^주소\S*\s*/, '').trim();
      return ADDR.test(t + ' ') ? t : '';
    }
    var v = pick(lines[li], true);
    for (var j = li + 1; !v && j < lines.length && lines[j].top - lines[li].top < 40; j++) v = pick(lines[j], false);
    return v ? spaceAddr(v) : '';
  }
  /* 판독기가 글자 사이에 빈칸을 끼운다(「대 전광 역시」) → 빈칸을 모두 지우고 주소 단위마다 다시 띄운다 */
  function spaceAddr(a){
    return a.replace(/\s+/g, '')
      .replace(/(특별시|광역시|특별자치시|특별자치도)/g, '$1 ')
      .replace(/^([가-힣]{2,4}도)(?=[가-힣]+[시군])/, '$1 ')
      .replace(/([가-힣]시)(?=[가-힣]+구)/g, '$1 ')
      .replace(/([가-힣][구군])(?=[가-힣]+(동|읍|면|로|길|가))/g, '$1 ')
      .replace(/([가-힣])(?=\d)(?!\d+가(?:\d|$))/g, '$1 ')
      .replace(/(\d)(?=[가-힣])(?![동호층번차단])(?!가(?:\d|\s|$))/g, '$1 ')
      .replace(/(\d[동가])(?=\d)/g, '$1 ')
      .replace(/,(?=\S)/g, ', ')
      .replace(/(\S)\(/g, '$1 (')
      .replace(/\s+/g, ' ').trim();
  }

  function ymd(m){ return m ? m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2) : ''; }
  function dateAfter(text, label){
    var re = new RegExp(label + '[^0-9]{0,12}(\\d{4})\\s*[년.\\-/]\\s*(\\d{1,2})\\s*[월.\\-/]\\s*(\\d{1,2})');
    return ymd(text.match(re));
  }
  function amount(s){ return +String(s).replace(/[^\d]/g, ''); }

  /* 성명 라벨 하나 → 이름 · 주소 · 거래지분 · 가운데 높이(주소 줄) */
  function personAt(ls, li, k){
    var L = ls[li], pr = { name: nameNear(ls, li, k), addr: '', share: null, top: L.top, mid: L.top + 30 };
    for (var j = li + 1; j < ls.length && ls[j].top - L.top < 120; j++) {
      if (ls[j].items.some(function(q){ return /^성명/.test(norm(q.s)); })) break;
      var ak = ls[j].items.filter(function(q){ return /^주소/.test(norm(q.s)); })[0];
      if (ak && !pr.addr) { pr.addr = addrNear(ls, j, ak); pr.mid = ls[j].top; }
      var sk = ls[j].items.filter(function(q){ return /거래지분/.test(norm(q.s)); })[0];
      if (sk) pr.sx = sk.x;
      /* 지분은 「거래지분 비율」 칸 아래에서만 — 주소 끝 번지와 붙어 「22분의1」로 읽히지 않게 */
      var sm = pr.sx != null ? norm(ls[j].items.filter(function(q){ return q.x >= pr.sx - 10; }).map(function(q){ return q.s; }).join('')).match(/^(\d{1,4})분의(\d{1,4})/) : null;
      if (sm && !pr.share) pr.share = { d: sm[1], n: sm[2] };
    }
    return pr;
  }

  function fromTokens(tokens){
    var lines = toLines(tokens || []);
    var flat = lines.map(function(L){ return L.text; }).join('\n');
    /* 12/2: 「신고필증」 낱말만으로는 판단하지 않는다 — 신청서 첨부서면 목록에도 나온다(여러 쪽을 읽으면서 생긴 오판). 제목 또는 신고필증에만 있는 칸이 있어야 한다 */
    var nf = norm(flat);
    if (!(/신고필증/.test(nf) && /(총실제거래가격|거래지분비율)/.test(nf))) return { kind: 'none' }; /* 제목 · 「거래신고관리번호」는 신청서에도 있다 — 신고필증 서식에만 있는 칸으로 */
    var extra = [], bj = -1;
    lines.forEach(function(L, i){ if (bj < 0 && i > 0 && /신고필증별지/.test(norm(L.text))) bj = i; });
    if (bj > 0) { extra = lines.slice(bj + 1); lines = lines.slice(0, bj); }

    /* 사람(성명 라벨)마다: 이름 · 주소 · 거래지분, 가운데 높이(주소 줄) — 위탁관리인 줄은 뺀다 */
    var people = [];
    lines.forEach(function(L, li){
      if (/위탁관리인/.test(L.text)) return;
      L.items.forEach(function(k){
        if (!/^성명/.test(norm(k.s))) return;
        people.push(personAt(lines, li, k));
      });
    });
    /* 구역 이름 — 왼쪽 칸(x < 110pt)의 「매도인」「매수인」「개업」「공인중개사」 */
    var sec = {};
    lines.forEach(function(L){ L.items.forEach(function(k){
      if (k.x > 110) return; var n = norm(k.s);
      if (/매도인/.test(n) && sec.s == null) sec.s = L.top;
      else if (/매수인/.test(n) && sec.b == null) sec.b = L.top;
      else if (/개업|공인중개사/.test(n) && sec.a == null) sec.a = L.top;
    }); });
    var sellers = [], buyers = [], sorted = sec.s != null && sec.b != null;
    if (sorted) {
      /* 12/3: 「① 매도인」 라벨이 구역 위쪽 정렬인 서식(2:1·2:2)에서 매도인 2번이 매수인 라벨에 가까워 오분류되던 문제 방지 */
      var topAligned = people.length > 0 && sec.s <= people[0].top + 12 && sec.b > sec.s + 30;
      people.forEach(function(pr){
        if (topAligned) {
          if (pr.top < sec.b - 12) sellers.push(pr);
          else if (sec.a == null || pr.top < sec.a - 12) buyers.push(pr);
          return;
        }
        var best = null, bd = 1e9;
        ['s', 'b', 'a'].forEach(function(key){ if (sec[key] == null) return; var d = Math.abs(pr.mid - sec[key]); if (d < bd) { bd = d; best = key; } });
        if (best === 's') sellers.push(pr); else if (best === 'b') buyers.push(pr);
      });
      if (!sellers.length || !buyers.length) sorted = false;
    }
    if (!sorted) {
      /* 구역 이름을 못 읽음 — 두 사람(1:1)일 때만 종전처럼 순서로, 그 이상은 넣지 않는다 */
      var pp = people.filter(function(pr){ return pr.name; });
      if (sec.a == null && pp.length === 3) pp = pp.slice(0, 2);
      if (pp.length === 2) { sellers = [pp[0]]; buyers = [pp[1]]; }
      else { sellers = []; buyers = []; }
    }
    /* 판독기가 라벨·숫자 사이에 빈칸을 끼운다(「계약 체 결 일」「38, 733,000」) → 줄마다 빈칸을 지운 글로 찾는다 */
    var tight = lines.map(function(L){ return norm(L.text); }).join('\n');
    /* 금액: 「(총) 실제 거래가격」·「거래금액」 라벨 옆 금액이 1순위(P1-6b — 마이너스피 분양권은 분양가격이 실제 거래가격보다 커서
       가장 큰 금액을 고르면 틀린다). 라벨을 못 읽었을 때만 표의 가장 큰 금액. 계약금+중도금+잔금과 맞으면 확인됨 */
    var price = 0, priceSrc = '';
    ['총실제거래가격', '실제거래가격', '실제거래가액', '거래금액'].some(function(lb){
      var re = new RegExp(lb + '(?:\\(전체\\))?[^0-9]{0,20}?(\\d{1,3}(?:[,.:]\\d{3}){2,3})', 'g'), m;
      while ((m = re.exec(tight))) { var v = amount(m[1]); if (v >= 1e6) { price = v; priceSrc = 'label'; return true; } }
      return false;
    });
    if (!price) {
      var amts = (tight.match(/\d{1,3}(?:[,.:]\d{3}){2,3}/g) || []).map(amount).filter(function(v){ return v >= 1e6; });
      price = amts.length ? Math.max.apply(null, amts) : 0;
      if (price) priceSrc = 'max';
    }
    function part(label){ var m = tight.match(new RegExp(label + '[^0-9\\n]{0,6}(\\d{1,3}(?:[,.:]\\d{3}){1,3})')); return m ? amount(m[1]) : 0; }
    var dep = part('계약금'), mid = part('중도금'), bal = part('잔금');
    var no = (tight.match(/\d{5}-\d{4}-\d{1,2}-\d{5,8}/) || [])[0] || '';

    /* 별지: 「▣ 매도인」「▣ 매수인」 머리 아래의 사람(「이하여백」이면 없음) */
    if (extra.length) {
      /* 사진 판독은 굵은 「▣ 매도인」「▣ 매수인」 머리를 자주 놓친다 → 「이하여백」(그 구역이 비었다는 뜻)도 단서로 쓴다.
         머리도 이하여백도 없으면 어느 쪽인지 알 수 없으니 넣지 않고 unsorted 로 알린다 */
      var cur = null, lost = false;
      extra.forEach(function(L, li){
        var n = norm(L.text).replace(/^[▣■□◼]/, '');
        if (/^매도인/.test(n)) { cur = 's'; return; }
        if (/^매수인/.test(n)) { cur = 'b'; return; }
        if (/이하여백/.test(n)) { cur = cur === 'b' ? 'x' : 'b'; return; }
        L.items.forEach(function(k){
          if (!/^성명/.test(norm(k.s))) return;
          var pr = personAt(extra, li, k); if (!pr.name) return;
          if (cur === 's') sellers.push(pr); else if (cur === 'b') buyers.push(pr); else lost = true;
        });
      });
      if (lost) sorted = false;
    }
    var clean = function(arr){ return arr.slice(0, 2).map(function(pr){ return { name: pr.name || '', addr: pr.addr || '', share: pr.share }; }); };
    return {
      kind: 'report',
      multi: sellers.length > 1 || buyers.length > 1,
      overflow: sellers.length > 2 || buyers.length > 2,
      unsorted: !sorted && (people.length > 2 || extra.length > 0),
      sellers: clean(sellers),
      buyers: clean(buyers),
      seller: (sellers[0] && sellers[0].name) || '',
      buyer: (buyers[0] && buyers[0].name) || '',
      sellerAddr: (sellers[0] && sellers[0].addr) || '',
      buyerAddr: (buyers[0] && buyers[0].addr) || '',
      price: price ? String(price) : '',
      priceOk: !!(price && dep && bal && dep + mid + bal === price),
      priceSrc: priceSrc, /* label = 실제 거래가격 라벨 옆 금액 · max = 라벨을 못 읽어 가장 큰 금액(확인 필요) */
      no: no,
      cause: dateAfter(tight, '계약체결일'),
      balance: dateAfter(tight, '잔금지급일')
    };
  }

  /* 글자 들어 있는 PDF(부동산거래관리시스템에서 받은 원본) — 첫 쪽만. 글자가 없으면 none(사진 판독으로 넘김) */
  function parsePdf(file){
    var lib = window.pdfjsLib;
    if (!lib || !file) return Promise.resolve({ kind: 'none' });
    return file.arrayBuffer().then(function(buf){ return lib.getDocument({ data: buf }).promise; })
      .then(function(doc){
        var n = Math.min(doc.numPages, 4), jobs = [];
        for (var i = 1; i <= n; i++) jobs.push(doc.getPage(i).then(function(page){
          var w = page.getViewport({ scale: 1 }).width, s = 595.28 / w;
          return page.getTextContent().then(function(tc){ return tc.items.map(function(it){ return { str: it.str, x: it.transform[4] * s, y: it.transform[5] * s }; }); });
        }));
        return Promise.all(jobs);
      })
      .then(function(pages){
        var all = [];
        pages.forEach(function(toks, i){ toks.forEach(function(t){ all.push({ str: t.str, x: t.x, y: t.y - i * 1000 }); }); });
        return fromTokens(all);
      }).catch(function(){ return { kind: 'none' }; });
  }

  window.SRReport = { fromTokens: fromTokens, parsePdf: parsePdf, _lines: toLines };
})();
