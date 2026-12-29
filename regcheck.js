/* 등기부 점검(매매 · 전세 · 월세) — reject.html 두 번째 탭 (2026-12-29)
   regparse.js 판독 결과를 「확인할 것」으로 바꾼다. 안전 · 위험은 판단하지 않고 등기부에 적힌 사실과 할 일만 말한다.
   「기재 없음」은 요약표가 「기록사항 없음」일 때만 쓴다. 브라우저 전용 — 서버로 보내는 값 없음. */
(function (root) {
  'use strict';
  function num(v) { var s = String(v == null ? '' : v); return /[^\d,.금원\s정]/.test(s) ? 0 : Number(s.replace(/[^\d]/g, '')) || 0; }
  function krw(n) {
    if (n % 10000) return n.toLocaleString('ko-KR') + '원';
    var e = Math.floor(n / 1e8), m = (n % 1e8) / 1e4;
    return [e ? e.toLocaleString('ko-KR') + '억' : '', m ? m.toLocaleString('ko-KR') + '만' : ''].filter(Boolean).join(' ') + '원';
  }
  function uniq(a) { return a.filter(function (x, i) { return x && a.indexOf(x) === i; }); }

  /* 법인은 신분증 · 초본이 없다. 등록번호는 주민등록번호와 자릿수가 같아 이름으로만 가른다 */
  function isCorp(o) { return /주식회사|유한회사|합자회사|합명회사|유한책임회사|재단법인|사단법인|의료법인|학교법인|농업회사법인|영농조합법인|협동조합|㈜|\(주\)|\(유\)|공사$|공단$/.test(String(o.name || '').replace(/\s+/g, '')); }

  /* 갑구 제한 등기 하나 → [이름, 할 일]. 요약표는 아래 세 가지를 모두 「약정/금지사항/환매특약」으로 찍어서 문장(rest)까지 본다(서류 작성 화면 blkInfo 와 같은 구분) */
  function limit(b, buy) {
    var p = b.purpose || '', t = (p + (b.rest || '')).replace(/\s+/g, '');
    if (/민간임대주택/.test(t)) return ['민간임대주택 등기', buy ? '임대의무기간이 지나지 않았으면 양도가 제한됩니다(민간임대주택법 제43조). 기간이 끝났는지 매도인과 관할 지자체에 확인하세요.' : '임대사업자가 등록한 임대주택에 하는 등기입니다. 임대보증금 보증에 가입했는지 임대인에게 확인하세요(민간임대주택법 제49조).'];
    if (/입주예정자/.test(t)) return ['분양 주택의 금지사항 등기', '입주예정자 동의 없이 ' + (buy ? '양도할' : '전세권 등을 설정할') + ' 수 없다는 등기입니다(주택법 제61조). ' + (buy ? '잔금을 보내기' : '계약') + ' 전에 말소됐는지 확인하세요.'];
    if (/^환매/.test(p) || /환매/.test(b.rest || '')) return ['환매특약', '예전에 판 사람이 정해진 기간 안에 되살 수 있는 권리입니다. ' + (buy ? '잔금을 보내기' : '계약') + ' 전에 환매 기간과 말소 여부를 확인하세요.'];
    return [p || '소유권 제한 등기', buy ? '남은 채로 이전하면 그 부담이 매수인에게 넘어올 수 있습니다. 잔금을 보내기 전에 말소됐는지 확인하세요.' : '소유권에 제한이 걸려 있습니다. 계약 전에 말소 여부와 경위를 확인하세요.'];
  }

  /* kind: buy(매매) · rent(전세 · 월세). level: check(등기부에 남은 것) · unknown(못 읽음) · todo(누구나 할 일) */
  function analyze(r, kind) {
    if (!r || !r.ok) return { ok: false, n: 0, groups: [], none: [] };
    var buy = kind !== 'rent', first = [], last = [], none = [];
    function add(a, level, t, s) { a.push({ level: level, t: t, s: s }); }

    /* 을구 — 본문 판독은 (근)저당 · 전세권만 남기므로 임차권 · 지상권은 요약표(summaryLiens)에서 찾는다 */
    var all = r.activeLiens && r.activeLiens.length ? r.activeLiens : (r.liens || []).filter(function (L) { return !L.cancelled; });
    var real = all.filter(function (L) { return !/(이전|변경|경정)$|질권/.test(L.purpose || ''); });
    var jeon = real.filter(function (L) { return /전세권/.test(L.purpose || ''); });
    var mort = real.filter(function (L) { return /저당권/.test(L.purpose || ''); });
    var etc = uniq((r.summaryLiens || []).concat(all).map(function (L) { return L.purpose || ''; }).filter(function (p) { return !/저당권|전세권/.test(p); }));
    if (mort.length) {
      var amt = mort.map(function (L) { return num(L.maxAmount); }), sum = amt.reduce(function (a, b) { return a + b; }, 0),
        who = uniq(mort.map(function (L) { return L.creditor; })).join(', ');
      add(first, 'check', '근저당권 ' + mort.length + '건' + (sum && amt.every(Boolean) ? ' · 채권최고액 ' + (mort.length > 1 ? '합계 ' : '') + krw(sum) : ''),
        (who ? '근저당권자는 ' + who + '입니다. ' : '근저당권자는 을구 원본에서 확인하세요. ') +
        (buy ? '누가 언제 갚고 말소하는지 매도인과 정하세요.' : '새로 계약하면 일반적으로 내 보증금보다 순위가 앞섭니다. 채권최고액과 보증금을 더해 집값과 비교하세요.'));
    }
    if (jeon.length) add(first, 'check', '전세권 ' + jeon.length + '건',
      buy ? '전세금을 언제 돌려주고 말소하는지 매도인에게 확인하세요.' : '먼저 등기된 전세권입니다. 말소하는 조건인지 임대인에게 확인하세요.');
    etc.forEach(function (p) {
      add(first, 'check', p + ' 등기', /임차권/.test(p)
        ? '임차인이 보증금을 돌려받지 못해 남긴 등기일 수 있습니다. 보증금 반환과 말소 여부를 ' + (buy ? '매도인' : '임대인') + '에게 확인하세요.'
        : buy ? '말소하는지 그대로 넘겨받는지 매도인에게 확인하세요.' : '을구 원본에서 내용을 확인하세요.');
    });
    if (!mort.length && !jeon.length && !etc.length) {
      if (r.lienStatus === 'none') none.push('근저당권', '전세권', '임차권');
      else add(first, 'unknown', '근저당권 · 임차권을 읽지 못했습니다', '등기부 을구와 「주요 등기사항 요약」 3번을 직접 확인하세요.');
    }

    /* 갑구 — 신탁은 따로 말한다 */
    var owners = (r.owners || []).filter(function (o) { return o && o.name; });
    var trust = !!r.isTrust || (r.blockers || []).some(function (b) { return /신탁/.test(b.purpose || ''); }) || owners.some(function (o) { return o.role === '수탁자'; });
    var bl = (r.blockers || []).filter(function (b) { return !/신탁/.test(b.purpose || ''); });
    bl.forEach(function (b) {
      var L = limit(b, buy);
      add(first, 'check', L[0] + (b.rank ? ' · 갑구 ' + b.rank + '번' : ''), L[1]);
    });
    if (!bl.length) {
      if (r.blockerStatus === 'none' || (r.blockerStatus === 'found' && trust)) none.push('압류', '가압류', '가처분', '경매', '가등기');
      else add(first, 'unknown', '압류 · 가압류 등을 읽지 못했습니다', '등기부 갑구와 「주요 등기사항 요약」 2번을 직접 확인하세요.');
    }
    if (trust) add(first, 'check', '신탁등기', '신탁원부를 발급받아 ' + (buy ? '매도할' : '임대할') + ' 권한이 누구에게 있는지 확인하세요.');
    else if (r.blockerStatus === 'none') none.push('신탁');
    var P = r.property || {};
    if (P.separateReg && P.separateReg.value) add(first, 'check', '토지 별도등기', '토지 등기부도 열람해 무엇이 남아 있는지 확인하세요.');

    /* 소유자 */
    var own = buy ? last : first, names = owners.map(function (o) { return o.name; });
    if (!owners.length) add(own, 'unknown', '소유자를 읽지 못했습니다', '「주요 등기사항 요약」 1번에서 직접 확인하세요.');
    else if (owners.length === 1) add(own, 'todo', '소유자 ' + names[0], isCorp(owners[0])
      ? (buy ? '계약서의 매도인과 같은 법인인지 대조하세요.' : '법인등기부에서 대표자를 확인하세요. 대표자가 아닌 사람이 계약하러 오면 위임장과 법인인감증명서도 확인하세요.')
      : (buy ? '계약서의 매도인과 같은 사람인지 대조하세요.' : '계약하는 임대인이 이 사람인지 신분증으로 확인하세요.'));
    else add(own, 'check', '소유자 ' + owners.length + '명 · ' + names.join(', '),
      buy ? '모두 매도인으로 적혔는지 계약서와 대조하세요.' + (owners.length === 2 ? ' 매수인도 2명이면 신청서는 2부입니다.' : '') : '계약하러 나온 사람이 소유자인지, 나머지 소유자도 동의했는지 확인하세요.');
    if (buy) {
      var ad = uniq(owners.map(function (o) { return o.registryAddress; }));
      if (ad.length) add(last, 'todo', '매도인 등기부 주소', (owners.every(isCorp) ? '매도인 법인등기부에 ' : owners.some(isCorp) ? '매도인 초본(법인은 법인등기부)에 ' : '매도인 초본에 ') + ad.map(function (x) { return '「' + x + '」'; }).join(', ') + ' 주소가 나오는지 대조하세요.');
    }
    var again = ['todo', '등기부 다시 열람', buy ? '잔금을 보내기 직전, 새로 생긴 등기가 없는지 확인하세요.' : '계약 뒤 새로 생긴 근저당권이나 압류가 없는지 확인하세요.'];
    if (buy) add(first, again[0], again[1], again[2]); else add(last, again[0], again[1], again[2]);

    return { ok: true, n: first.length + last.length, none: none, address: uniq([P.jibunAddress || P.roadAddress, P.exclusiveNo]).join(' '),
      groups: buy ? [{ g: '잔금 전에', items: first }, { g: '접수 전에', items: last }] : [{ g: '계약 전에', items: first }, { g: '잔금 전에', items: last }] };
  }
  var api = { analyze: analyze, _krw: krw };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.RegCheck = api;
})(typeof window !== 'undefined' ? window : null);
