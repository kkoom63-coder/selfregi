/* 셀프등기24 · 서류 생성 공용 모듈 (2026-10-20 분리)
 *
 * 위임장 · 소유권이전등기신청서 · 매매목록(.docx)을 만든다.
 * 쓰는 곳: normal_form(위임장), roadmap(신청서·매매목록), my.html(허브 — 셋 다).
 * 템플릿: tpl_wimi.js(WIMI_B64), tpl_apply.js(SINCHUNGSEO_B64 · GIFT_APPLY_B64), tpl_gift.js(GIFT_CONTRACT_B64 — 증여계약서). 의존: JSZip(전역).
 *
 * ⚠ 산출물이 바뀌면 안 된다. 분리 전 두 페이지의 코드를 그대로 옮겼고, 페이지 전역값(dealType·RELAY·
 *   SELFREGI_COURT_NAME)만 인자로 바꿨다. 같은 입력의 word/document.xml 해시를 분리 전후로 대조했다.
 *   fill()은 두 페이지 fillTemplate의 합집합이다 — 「동 없는 건물」 처리는 DONG 키가 있을 때만(위임장),
 *   줄바꿈 센티널은 값에 U+0001이 있을 때만(신청서) 작동해 서로의 산출물에 영향이 없다.
 */
(function (root) {
  'use strict';

  /* 한 칸에 여러 사람을 적기 위한 줄바꿈 센티널(신청서 등기의무자·등기권리자 칸). U+0001은 이용자 입력에 나올 수 없다. */
  var NL = '\u0001';
  function joinLines(arr) { return (arr || []).filter(function (v) { return String(v || '').trim(); }).join(NL); }

  function b64ToBytes(b64) {
    var bin = atob(b64), arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  }
  function xe(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  }
  function fmtWon(v) {
    var n = Number(String(v || '').replace(/[^\d]/g, ''));
    return n ? n.toLocaleString('ko-KR') : '';
  }

  /* Word run-split 대응: 토큰이 여러 run으로 쪼개진 경우 하나로 병합.
     (?!<w:t) 가드로 run 경계를 딱 한 번만 넘게 제한한다 — 없으면 멀리 떨어진 중괄호끼리 오매칭된다. */
  var RUN_GAP = '(?:</w:t>(?:(?!<w:t)[\\s\\S])*?<w:t(?:\\s[^>]*)?>)?';
  var TOKEN_DEFRAG = new RegExp(
    '\\{' + RUN_GAP + '\\{([A-Z0-9_]{2,30})' + RUN_GAP + '\\}' + RUN_GAP + '\\}', 'g');
  var DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

  /* base64 템플릿 + 치환 dict → Blob. beforeSave(zip)은 저장 직전 훅(이어서 하기 데이터 심기·문단 삭제). */
  async function fill(b64, replacements, beforeSave) {
    var zip = await JSZip.loadAsync(b64ToBytes(b64));
    var xml = await zip.file('word/document.xml').async('string');
    xml = xml.replace(TOKEN_DEFRAG, '{{$1}}');
    /* 동이 없는 건물(2026-10-11): 「{{DONG}}동」이 「 동」으로 남지 않게 통째로 지운다 — 없는 동이 찍히면 등기부 표시와 달라진다 */
    if ('DONG' in replacements && !String(replacements.DONG || '').trim()) xml = xml.replace(/ ?\{\{DONG\}\}동/g, '');
    for (var k in replacements) {
      xml = xml.replace(new RegExp('\\{\\{' + k + '\\}\\}', 'g'), xe(replacements[k]));
    }
    // 센티널 → Word 줄바꿈. 치환이 모두 끝난 뒤 한 번만 처리한다.
    xml = xml.split(NL).join('</w:t><w:br/><w:t xml:space="preserve">');
    zip.file('word/document.xml', xml);
    if (beforeSave) await beforeSave(zip);
    return await zip.generateAsync({ type: 'blob', mimeType: DOCX_MIME, compression: 'DEFLATE' });
  }

  /* =========================================================
     위임장 인원 계획 (2026.8.16 확정 · 2026.9.18 건별)
       대리인(수임인) = 매수인 중 등기소에 가는 1인 = buyers[agentIdx]
       위임인          = 매도인 전원 + 등기소에 가지 않는 매수인
     매도인·매수인이 모두 2인이면 신청서가 2건(등기예규 제1363호)이고 위임장도 그 건수만큼 나온다.
     onlyBuyerIdx 가 주어지면 '그 매수인 명의의 신청서 1건'에 붙는 위임장을 만든다.
     d.dealType: 'sale' | 'gift' | (신탁) — 위임인 표기와 등기원인 문구를 가른다.
     ========================================================= */
  var SLOT_MAX = 3;
  function wimiPlan(d, onlyBuyerIdx) {
    var sellers = (d.sellers || []).filter(function (p) { return p && p.name; });
    var buyers = (d.buyers || []).filter(function (p) { return p && p.name; });
    var ai = Math.min(Math.max(+d.agentIdx || 0, 0), Math.max(buyers.length - 1, 0));
    var scoped = (typeof onlyBuyerIdx === 'number')
      ? buyers.filter(function (p, i) { return i === onlyBuyerIdx; })
      : buyers;
    var scopedAgentIdx = (typeof onlyBuyerIdx === 'number') ? (onlyBuyerIdx === ai ? 0 : -1) : ai;
    var _g = d.dealType === 'gift';
    var _ps = !!(d.presale && d.presale.on);
    var _psTrust = !!(_ps && d.presale.trust !== false);
    var slots = sellers.map(function (p, idx) {
      var nm = p.name || '';
      if (_ps && idx === 0 && d.sellerCeo) nm = nm + (nm ? ' (대표이사 ' + d.sellerCeo + ')' : d.sellerCeo);
      return { role: _g ? '증여인' : (_psTrust ? '매도인겸수탁자' : '매도인'), name: nm, addr: p.addr };
    }).concat(scoped.filter(function (p, i) { return i !== scopedAgentIdx; })
      .map(function (p) { return { role: _g ? '수증인' : '매수인', name: p.name, addr: p.addr }; }));
    var n = slots.length;
    var tpl = (typeof WIMI_B64 !== 'undefined') ? WIMI_B64 : null;
    var overflow = slots.slice(SLOT_MAX);
    var agent = buyers[ai] || buyers[0] || {};
    var tokens = {
      CAUSE: _g ? '증여' : (_psTrust ? '매매 및 신탁재산의 처분' : ((d.dealType === 'sale') ? '매매' : '전유부분의 취득')),
      TRANSFER_SHARE: d.transferShare || '',
      AGENT_NAME: agent.name || '',
      AGENT_ADDR: agent.addr || ''
    };
    for (var i = 0; i < SLOT_MAX; i++) {
      var p = slots[i] || {};
      tokens['P' + (i + 1) + '_ROLE'] = p.role || '';
      tokens['P' + (i + 1) + '_NAME'] = p.name || '';
      tokens['P' + (i + 1) + '_ADDR'] = p.addr || '';
    }
    return { tpl: tpl, count: n, tokens: tokens, overflow: overflow };
  }

  /* 위임장 공통 치환값(부동산 표시·등기원인일·작성 연월). 빈 날짜는 손으로 적을 자리만큼 공백. */
  function wimiReps(d) {
    var t = function (v) { return String(v == null ? '' : v).trim(); };
    return {
      PROPERTY_UID: d.propertyUid,
      JIBUN_ADDR: d.jibun,
      APT_NAME: d.aptName,
      DONG: d.dong,
      ROAD_ADDR: d.propRoadAddr,
      FLOOR: d.floor,
      HO: d.ho,
      STRUCT: d.propStruct,
      AREA: d.propArea,
      TOTAL: d.total,
      UNIT: d.unit,
      YEAR: t(d.yr) ? d.yr : '    ',
      MONTH: t(d.mo) ? d.mo : '  ',
      DAY: t(d.dy) ? d.dy : '  ',
      TRANSFER_SHARE: d.transferShare,
      SETTLE_YEAR: t(d.settleYear) ? d.settleYear : '    ',
      SETTLE_MONTH: t(d.settleMonth) ? d.settleMonth : '  '
    };
  }

  /* 위임장 파일을 만든다(저장하지 않음). beforeSave(zip)로 이어서 하기 데이터를 심는다.
     반환: { files:[{blob,name}], filings, jointBoth, overflow:[이름…] } */
  /* plan(선택): applyFiles 가 돌려준 신청서별 { purpose, share } — 위임장의 등기의 목적 · 이전할 지분을 그 신청서와 같게(12/2 2:2 위임장이 「소유권이전 · 전부」로 찍히던 문제) */
  async function wimiFiles(d, beforeSave, plan) {
    var _sN = (d.sellers || []).filter(function (p) { return p && p.name; }).length;
    var _bN = (d.buyers || []).filter(function (p) { return p && p.name; }).length;
    var jointBoth = (_sN > 1 && _bN > 1);
    var filings = jointBoth ? _bN : 1;
    var files = [], overflow = [];
    var dh = (d.dong ? d.dong + '동' : '') + d.ho + '호';
    for (var k = 0; k < filings; k++) {
      var _wimi = wimiPlan(d, jointBoth ? k : undefined);
      if (!_wimi.tpl || _wimi.tpl === 'PLACEHOLDER') throw new Error('위임장 템플릿이 아직 등록되지 않았습니다');
      _wimi.overflow.forEach(function (p) { if (overflow.indexOf(p.name) < 0) overflow.push(p.name); });
      var pl = plan && plan[jointBoth ? k : 0];
      if (pl) _wimi.tokens.TRANSFER_SHARE = pl.share || '';
      var isTrustWimi = !!(d.presale && d.presale.on && d.presale.trust !== false);
      var wimiHook = function (zip) {
        var p = Promise.resolve();
        if (pl || isTrustWimi) {
          p = zip.file('word/document.xml').async('string').then(function (xml) {
            var purp = pl ? (pl.purpose || '') : '소유권이전 및 신탁등기의 말소';
            xml = xml.replace('<w:t>소유권이전</w:t>', '<w:t>' + xe(purp) + '</w:t>');
            if (isTrustWimi) {
              var ps = d.presale || {};
              var dt = String(ps.preserveDate || '').trim(), no = String(ps.preserveNo || '').trim(), bk = String(ps.trustBook || '').trim();
              var mTxt = (dt || '      년   월   일') + ' 접수 ' + (no || '제        호') + (bk ? ' 신탁원부 ' + bk : '') + '로 경료한 신탁등기말소';
              var mRow = '<w:tr><w:trPr><w:trHeight w:val="460"/></w:trPr>'
                + '<w:tc><w:tcPr><w:tcW w:w="3268" w:type="dxa"/><w:gridSpan w:val="2"/>'
                + '<w:tcBorders><w:top w:val="single" w:sz="3" w:space="0" w:color="000000"/><w:left w:val="single" w:sz="9" w:space="0" w:color="000000"/><w:bottom w:val="single" w:sz="3" w:space="0" w:color="000000"/><w:right w:val="single" w:sz="3" w:space="0" w:color="000000"/></w:tcBorders>'
                + '<w:vAlign w:val="center"/></w:tcPr><w:p><w:pPr><w:pStyle w:val="a3"/><w:spacing w:line="240" w:lineRule="auto"/><w:ind w:rightChars="116" w:right="232"/><w:jc w:val="distribute"/><w:rPr><w:rFonts w:ascii="굴림" w:eastAsia="굴림" w:hAnsi="굴림"/><w:sz w:val="22"/></w:rPr></w:pPr>'
                + '<w:r><w:rPr><w:rFonts w:ascii="굴림" w:eastAsia="굴림" w:hAnsi="굴림"/><w:sz w:val="22"/></w:rPr><w:t xml:space="preserve">  말 소 할 사 항</w:t></w:r></w:p></w:tc>'
                + '<w:tc><w:tcPr><w:tcW w:w="5878" w:type="dxa"/><w:gridSpan w:val="2"/>'
                + '<w:tcBorders><w:top w:val="single" w:sz="3" w:space="0" w:color="000000"/><w:left w:val="single" w:sz="3" w:space="0" w:color="000000"/><w:bottom w:val="single" w:sz="3" w:space="0" w:color="000000"/><w:right w:val="single" w:sz="9" w:space="0" w:color="000000"/></w:tcBorders>'
                + '<w:vAlign w:val="center"/></w:tcPr><w:p><w:pPr><w:pStyle w:val="a3"/><w:spacing w:line="240" w:lineRule="auto"/><w:ind w:firstLineChars="50" w:firstLine="110"/><w:jc w:val="left"/><w:rPr><w:rFonts w:ascii="굴림" w:eastAsia="굴림" w:hAnsi="굴림"/><w:sz w:val="22"/></w:rPr></w:pPr>'
                + '<w:r><w:rPr><w:rFonts w:ascii="굴림" w:eastAsia="굴림" w:hAnsi="굴림"/><w:sz w:val="22"/></w:rPr><w:t xml:space="preserve">' + xe(mTxt) + '</w:t></w:r></w:p></w:tc></w:tr>';
              xml = xml.replace(/(w14:paraId="309BF780"[\s\S]*?<\/w:tc><\/w:tr>)/, '$1' + mRow);
            }
            zip.file('word/document.xml', xml);
          });
        }
        return p.then(function () { return beforeSave ? beforeSave(zip) : null; });
      };
      var blob = await fill(_wimi.tpl, Object.assign(wimiReps(d), _wimi.tokens), (beforeSave || pl || isTrustWimi) ? wimiHook : null);
      var name;
      if (jointBoth) {
        var bn = (d.buyers[k] && d.buyers[k].name) || ('매수인' + (k + 1));
        name = '위임장_' + (k + 1) + 'of' + filings + '_' + bn + '_' + dh + '.docx';
      } else {
        name = '위임장_' + d.ownerName + '_' + dh + '.docx';
      }
      files.push({ blob: blob, name: name });
    }
    return { files: files, filings: filings, jointBoth: jointBoth, overflow: overflow };
  }

  /* selfregi_form_v1(relayForm 스키마 v3) → 위임장 생성용 값(서류 작성 화면 getData()와 같은 모양). 허브가 쓴다. */
  function formData(f) {
    f = f || {};
    var s = function (v) { return v == null ? '' : String(v); };
    var buyers = (f.buyerJoint && Array.isArray(f.buyers) && f.buyers.length > 1) ? f.buyers
      : [{ name: s(f.buyerName), addr: s(f.buyerAddr), rrn: s(f.buyerRrn) }];
    var sellers = (f.sellerJoint && Array.isArray(f.sellers) && f.sellers.length > 1) ? f.sellers
      : [{ name: s(f.sellerName), addr: s(f.sellerAddr), rrn: '' }];
    return {
      ownerName: s(f.buyerName), ownerAddr: s(f.buyerAddr), ownerRrn: s(f.buyerRrn),
      jibun: s(f.jibun), dong: s(f.dong), ho: s(f.ho),
      yr: s(f.causeYr), mo: s(f.causeMo), dy: s(f.causeDy),
      total: s(f.total), unit: s(f.unit), aptName: s(f.aptName), propKind: s(f.propKind),
      propStruct: s(f.propStruct), propArea: s(f.propArea), floor: s(f.floor), propRoadAddr: s(f.propRoadAddr),
      propertyUid: s(f.propertyUid), dealReportNo: s(f.dealReportNo), dealPrice: s(f.dealPrice),
      transferShare: s(f.transferShare) || '전부', transferMode: f.transferMode === 'part' ? 'part' : 'all',
      settleYear: s(f.settleYear), settleMonth: s(f.settleMonth),
      dealType: f.dealType === 'gift' ? 'gift' : 'sale',
      presale: f.presale || null, sellerCeo: s(f.sellerCeo), sellerCorpReg: s(f.sellerCorpReg),
      buyerJoint: buyers.length > 1, sellerJoint: sellers.length > 1,
      buyers: buyers, sellers: sellers, agentIdx: +f.agentIdx || 0
    };
  }

  /* 신청서 당사자 — 매도인·매수인이 모두 2인일 때만 2건(등기예규 제1363호). 1:2도 2:1도 1건. */
  function partiesOf(f) {
    var buyerArr = (f.buyerJoint && Array.isArray(f.buyers) && f.buyers.length > 1)
      ? f.buyers.slice(0, 2)
      : [{ name: f.buyerName || '', addr: f.buyerAddr || '', rrn: f.buyerRrn || '' }];
    var sellerArr = (f.sellerJoint && Array.isArray(f.sellers) && f.sellers.length > 1)
      ? f.sellers.slice(0, 2)
      : [{ name: f.sellerName || '', addr: f.sellerAddr || '', rrn: '' }];
    return { buyerArr: buyerArr, sellerArr: sellerArr, jointBoth: sellerArr.length > 1 && buyerArr.length > 1 };
  }

  /* =========================================================
     소유권이전등기신청서 — f = selfregi_form_v1, relay = 번호 보관함
       relay: { siga:[], bondamt:[], bond:[], fee:[], tax, edu, rural } (로드맵 RELAY와 같은 모양)
       opt:   { gift: 증여 신청서 템플릿, court: 관할 등기소 이름 }
     반환: { files:[{blob,name}], jointBoth, purposeGap, coOwnerGap }
     ========================================================= */
  async function applyFiles(f, relay, opt) {
    opt = opt || {};
    var RELAY = relay || {};
    var _arr = function (k) { return Array.isArray(RELAY[k]) ? RELAY[k] : [RELAY[k] || '']; };
    var relayNum = function (v) { return Number(String(v == null ? '' : v).replace(/[^\d]/g, '')) || 0; };
    var relaySum = function (key) {
      var a = RELAY[key];
      return Array.isArray(a) ? a.reduce(function (s, v) { return s + relayNum(v); }, 0) : relayNum(a);
    };
    var n = function (v) { return Number(String(v || '0').replace(/[^\d]/g, '')) || 0; };
    var total = n(RELAY.tax) + n(RELAY.edu) + n(RELAY.rural);
    var sigaArr = _arr('siga'), bondAmtArr = _arr('bondamt'), bondNoArr = _arr('bond');

    // ── 부동산의 표시(집합건물) 조립 — 등기부 표제부 구조에 맞춰 한 줄씩 완성 ──
    var _jibun = f.jibun || '', _apt = f.aptName || '', _dong = f.dong || '', _ho = f.ho || '';
    var _floor = f.floor || '', _struct = f.propStruct || '', _area = f.propArea || '';
    var _total = f.total || '', _unit = f.unit || '', _road = f.propRoadAddr || '', _kind = f.propKind || '';
    var bldgTitle = _jibun;
    if (_apt) bldgTitle += ' ' + _apt;
    if (_dong) bldgTitle += ' 제' + _dong + '동';
    var exclNo = '';
    if (_floor) exclNo += '제' + _floor + '층 ';
    if (_ho) exclNo += '제' + _ho + '호';
    var landDesc = formatLandParcels(f, false).join(NL);
    var landRatio = (_total && _unit) ? (_total + '분의 ' + _unit) : '';

    // ── 공동명의 당사자 조립 (selfregi_form_v1 v3 스키마) ──
    var _shareOf = function (p) { return (p && p.shareDenom && p.shareNum) ? (p.shareDenom + '분의 ' + p.shareNum) : ''; };
    var pt = partiesOf(f), buyerArr = pt.buyerArr, sellerArr = pt.sellerArr;

    /* 1:1, 1:2 → 1건 · '소유권이전' / 2:1 → 1건 · '공유자전원지분전부이전' / 2:2 → 2건 · 예규 제1363호 문구(매수인별 분해) */
    var jointBoth = pt.jointBoth;
    var filings = jointBoth ? 2 : 1;

    // 지분 분수 유틸 — '이전할 지분 = 매도인 지분 × 매수인 지분'을 기약분수로 만든다.
    var _gcd = function (a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { var t = b; b = a % b; a = t; } return a || 1; };
    var _frac = function (p) {
      var d = Number(String((p && p.shareDenom) || '').replace(/[^\d]/g, ''));
      var nn = Number(String((p && p.shareNum) || '').replace(/[^\d]/g, ''));
      return (d > 0 && nn > 0) ? { n: nn, d: d } : null;
    };
    var _mulFrac = function (a, b) { var nn = a.n * b.n, d = a.d * b.d, g = _gcd(nn, d); return { n: nn / g, d: d / g }; };
    var _fracTxt = function (fr) { return fr.d + '분의 ' + fr.n; };

    /* 2:2 등기권리자별 신청서 1건의 등기의 목적. 지분이 하나라도 비어 있으면 빈 문자열 — 추정해서 찍으면 안 되는 칸이다. */
    function purposeForBuyer(bi) {
      var fb = _frac(buyerArr[bi]);
      if (!fb) return '';
      var parts = [];
      for (var i = 0; i < sellerArr.length; i++) {
        var fs = _frac(sellerArr[i]);
        if (!fs) return '';
        var nm = sellerArr[i].name || '';
        parts.push(nm + ' 지분 ' + _fracTxt(fs) + ' 중 일부(' + _fracTxt(_mulFrac(fs, fb)) + ')');
      }
      return parts.join(' 및 ') + ' 이전';
    }
    /* 일부 이전(1건짜리) — 인터넷등기소 신청서 양식 「작성방법」 ③④(docs/ops/research/forms/gift_apply_gubun_iros.docx):
       단독소유자 지분 일부 → 등기의 목적 「소유권 일부이전」, 이전할 지분은 부동산 전체 기준 「공유자 지분 ○분의 ○」.
       공유자 지분 이전(「갑구 ○번 □□□지분 …이전」)은 갑구 순위번호가 필요해 자동으로 쓰지 않는다. */
    var partShare = (f.transferMode === 'part' && /분의/.test(f.transferShare || '')) ? f.transferShare : '';
    var purposeGap = false, partialGap = false;
    /* 공유자 1인의 지분 이전(등기부 소유자 2명↑, 매도인 1명 — 허브 coOwnerSale): 「소유권이전」을 찍으면 틀린다.
       등기의 목적은 공란, 이전할 지분은 그 공유자의 등기부 지분(일부만 넘기면 이용자가 적은 지분). */
    var co = (!jointBoth && sellerArr.length === 1 && f.coOwnerSale) ? f.coOwnerSale : null;
    var coShare = co ? (partShare || ((co.sd && co.sn) ? co.sd + '분의 ' + co.sn : '')) : '';
    var isPresale = !!(f.presale && f.presale.on && !opt.gift);
    var isTrustPresale = !!(isPresale && f.presale.trust !== false);
    function regPurposeFor(bi) {
      if (isTrustPresale) return '소유권이전 및 신탁등기의 말소';
      if (co) return '';
      if (!jointBoth && partShare && sellerArr.length === 1) return '소유권 일부이전';
      /* D3(2026-10-25): 등기부 공유자가 매도인보다 많으면 「공유자전원」이 아니다 — 갑구 순위번호가 필요한 문구라 공란으로 둔다 */
      if (!jointBoth && sellerArr.length > 1 && +f.regOwnerCount > sellerArr.length) { partialGap = true; return ''; }
      if (!jointBoth) return (sellerArr.length > 1) ? '공유자전원지분전부이전' : '소유권이전';
      var s = purposeForBuyer(bi);
      if (!s) purposeGap = true;
      return s;
    }

    // 국민주택채권 발행번호: 종이 신청서의 단일 칸 구조상 병합 표기
    var bondNoAll = bondNoArr.filter(Boolean).join(' / ');
    var feeArr = _arr('fee');

    var sellerNames = sellerArr.map(function (p, idx) {
      var nm = p.name || '';
      if (isPresale && idx === 0 && f.sellerCeo) nm = nm + (nm ? NL + '대표이사 ' + f.sellerCeo : f.sellerCeo);
      return nm;
    });
    function presaleCancelText() {
      var ps = f.presale || {};
      var dt = String(ps.preserveDate || '').trim(), no = String(ps.preserveNo || '').trim(), bk = String(ps.trustBook || '').trim();
      var head = (dt || '      년   월   일') + ' 접수 ' + (no || '제        호') + '로 등기된 소유권보존신탁등기';
      if (bk) head += '(신탁원부 ' + bk + ')';
      return head + ' · 신탁주의사항 및 별도등기 말소';
    }
    function applyPresaleHook(zip) {
      if (!isPresale) return null;
      return zip.file('word/document.xml').async('string').then(function (xml) {
        if (f.sellerCorpReg) {
          xml = xml.replace(/(w14:paraId="5DEA4555"[\s\S]*?<\/w:pPr>)(<\/w:p>)/,
            '$1<w:r><w:rPr><w:sz w:val="22"/></w:rPr><w:t>' + xe(f.sellerCorpReg) + '</w:t></w:r>$2');
        }
        if (isTrustPresale) {
          xml = xml.replace('소유권이전등기신청(매매)', '소유권이전 및 신탁등기말소 신청');
          xml = xml.replace('일 매매</w:t>', '일 매매 및 신탁재산의 처분</w:t>');
          var cancelTxt = xe(presaleCancelText());
          var cancelRow = '<w:tr><w:trPr><w:trHeight w:val="45"/><w:jc w:val="center"/></w:trPr>'
            + '<w:tc><w:tcPr><w:tcW w:w="2939" w:type="dxa"/><w:gridSpan w:val="6"/>'
            + '<w:tcBorders><w:top w:val="single" w:sz="3" w:space="0" w:color="000000"/><w:left w:val="single" w:sz="9" w:space="0" w:color="000000"/><w:bottom w:val="single" w:sz="3" w:space="0" w:color="000000"/><w:right w:val="single" w:sz="3" w:space="0" w:color="000000"/></w:tcBorders>'
            + '<w:vAlign w:val="center"/></w:tcPr><w:p><w:pPr><w:pStyle w:val="a3"/><w:spacing w:line="240" w:lineRule="auto"/></w:pPr><w:r><w:rPr><w:sz w:val="22"/></w:rPr><w:t xml:space="preserve"> 말 소 할 사 항</w:t></w:r></w:p></w:tc>'
            + '<w:tc><w:tcPr><w:tcW w:w="6146" w:type="dxa"/><w:gridSpan w:val="12"/>'
            + '<w:tcBorders><w:top w:val="single" w:sz="3" w:space="0" w:color="000000"/><w:left w:val="single" w:sz="3" w:space="0" w:color="000000"/><w:bottom w:val="single" w:sz="3" w:space="0" w:color="000000"/><w:right w:val="single" w:sz="9" w:space="0" w:color="000000"/></w:tcBorders>'
            + '<w:vAlign w:val="center"/></w:tcPr><w:p><w:pPr><w:pStyle w:val="a3"/><w:spacing w:line="240" w:lineRule="auto"/></w:pPr><w:r><w:rPr><w:sz w:val="22"/></w:rPr><w:t xml:space="preserve">' + cancelTxt + '</w:t></w:r></w:p></w:tc></w:tr>';
          xml = xml.replace(/(소유권이전 및 신탁등기의 말소<\/w:t><\/w:r><\/w:p><\/w:tc><\/w:tr>)/, '$1' + cancelRow);
        }
        zip.file('word/document.xml', xml);
      });
    }

    /* 신청서 건수와 무관하게 동일한 값 (부동산·계약·매도인·취득세) */
    var common = {
      DEAL_REPORT_NO: f.dealReportNo || '',
      DEAL_PRICE: fmtWon(f.dealPrice),
      CAUSE_Y: f.causeYr || '', CAUSE_M: f.causeMo || '', CAUSE_D: f.causeDy || '',
      CAUSE_DATE: '', // 등기소 접수(신청)일자 — 방문 당일 확정되므로 의도적으로 공란
      SELLER_NAME: joinLines(sellerNames),
      SELLER_ADDR: joinLines(sellerArr.map(function (p) { return p.addr; })),
      APPL_SELLER: sellerArr.map(function (p) { return p.name; }).filter(Boolean).join(', '),
      SELLER_SHARE: joinLines(sellerArr.map(function (p) { return _shareOf(p); })),
      /* 취득세는 공동명의라도 신고 1건·고지서 1장이므로 양쪽 신청서에 같은 금액을 적는다. */
      TAX: fmtWon(RELAY.tax), EDU_TAX: fmtWon(RELAY.edu), RURAL_TAX: fmtWon(RELAY.rural), TAX_TOTAL: fmtWon(total),
      FEE_AMT: isTrustPresale ? '22,000' : '18,000',
      PROPERTY_UID: f.propertyUid || '',
      COURT_NAME: opt.court || '',
      PROP_BLDG_TITLE: bldgTitle,
      PROP_ROAD_ADDR: _road,
      PROP_EXCL_NO: exclNo,
      PROP_STRUCT: _struct,
      PROP_AREA: _area,
      PROP_LAND_DESC: landDesc,
      LAND_RATIO: landRatio,
      PROP_KIND: _kind
    };

    var suffix = (f.dong ? f.dong + '동' : '') + (f.ho || '') + '호';
    var files = [], plan = [];
    for (var k = 0; k < filings; k++) {
      var perFiling = jointBoth ? {
        // 2:2 — 이 신청서의 등기권리자는 1명뿐이다.
        BUYER_NAME: buyerArr[k].name || '', BUYER_RRN: buyerArr[k].rrn || '',
        BUYER_ADDR: buyerArr[k].addr || '', BUYER_SHARE: _shareOf(buyerArr[k]),
        REG_PURPOSE: regPurposeFor(k),
        TRANSFER_SHARE: _shareOf(buyerArr[k]) ? '공유자 지분 ' + _shareOf(buyerArr[k]) : '',
        SIGA: fmtWon(sigaArr[k]), BOND_AMT: fmtWon(bondAmtArr[k]),
        BOND_TOTAL: fmtWon(bondAmtArr[k]), BOND_NO: bondNoArr[k] || '',
        FEE_NO: feeArr[k] || ''   // 수수료도 신청서 단위(등기예규 제1861호 2.나)
      } : {
        // 1건짜리(1:1 / 1:2 / 2:1) — 매수인 전원이 한 신청서에 들어간다.
        BUYER_NAME: joinLines(buyerArr.map(function (p) { return p.name; })),
        BUYER_RRN: joinLines(buyerArr.map(function (p) { return p.rrn; })),
        BUYER_ADDR: joinLines(buyerArr.map(function (p) { return p.addr; })),
        BUYER_SHARE: joinLines(buyerArr.map(function (p) { return _shareOf(p); })),
        REG_PURPOSE: regPurposeFor(0),
        TRANSFER_SHARE: co ? (coShare ? '공유자 지분 ' + coShare : '') : (partShare ? '공유자 지분 ' + partShare : '전 부'),
        /* 신청서가 1건이면 이 부동산 전체가 대상 — 지분별로 나눠 적은 시가표준액·채권은 합계가 된다. */
        SIGA: fmtWon(relaySum('siga')), BOND_AMT: fmtWon(relaySum('bondamt')),
        BOND_TOTAL: fmtWon(relaySum('bondamt')),
        BOND_NO: bondNoAll,
        FEE_NO: feeArr[0] || ''
      };
      plan.push({ purpose: perFiling.REG_PURPOSE, share: perFiling.TRANSFER_SHARE });
      var blob = await fill(opt.gift ? GIFT_APPLY_B64 : SINCHUNGSEO_B64, Object.assign({}, common, perFiling), isPresale ? applyPresaleHook : null);
      var nm = jointBoth ? (buyerArr[k].name || ('매수인' + (k + 1))) : (f.buyerName || '');
      var seq = jointBoth ? '_' + (k + 1) + 'of2' : '';
      var docTitle = opt.gift ? '소유권이전등기신청서(증여)' : (isTrustPresale ? '소유권이전및신탁등기말소신청서' : '소유권이전등기신청서');
      files.push({ blob: blob, name: docTitle + seq + '_' + nm + '_' + suffix + '.docx' });
    }
    return { files: files, plan: plan, jointBoth: jointBoth, purposeGap: purposeGap, coOwnerGap: !!co, partialGap: partialGap };
  }

  /* =========================================================
     매매목록 — 템플릿 없이 JSZip으로 최소 docx를 조립한다.
     근거: 등기예규 제1804호 2.나. (1)② 수인과 수인 사이의 매매 / (2) 매수인별로 신청하면 같은 부동산 표시를 매수인 수만큼 순번 반복.
     ========================================================= */
  function mmPara(text, opts) {
    var o = opts || {};
    var jc = o.align ? '<w:jc w:val="' + o.align + '"/>' : '';
    var sz = o.size ? '<w:sz w:val="' + o.size + '"/><w:szCs w:val="' + o.size + '"/>' : '';
    var b = o.bold ? '<w:b/>' : '';
    var sp = '<w:spacing w:before="' + (o.before || 0) + '" w:after="' + (o.after || 60) + '"/>';
    return '<w:p><w:pPr>' + sp + jc + '<w:rPr>' + b + sz + '</w:rPr></w:pPr>'
      + '<w:r><w:rPr>' + b + sz + '</w:rPr><w:t xml:space="preserve">' + xe(text) + '</w:t></w:r></w:p>';
  }
  function mmCell(text, widthDxa, opts) {
    var o = opts || {};
    return '<w:tc><w:tcPr><w:tcW w:w="' + widthDxa + '" w:type="dxa"/>'
      + '<w:vAlign w:val="center"/></w:tcPr>'
      + mmPara(text, Object.assign({ after: 0, size: 20 }, o))
      + '</w:tc>';
  }
  function mmRow(cells) { return '<w:tr>' + cells + '</w:tr>'; }

  /* items = [{ no: 1, desc: '부동산의 표시 여러 줄' }, ...] */
  async function buildMaemaeMokrok(dealPrice, items) {
    var W1 = 1100, W2 = 7900;
    var header = mmRow(mmCell('일련번호', W1, { align: 'center', bold: true }) + mmCell('부동산의 표시', W2, { bold: true }));
    var body = items.map(function (it) {
      var lines = String(it.desc || '').split('\n').filter(function (s) { return s.trim(); });
      var cellXml = '<w:tc><w:tcPr><w:tcW w:w="' + W2 + '" w:type="dxa"/></w:tcPr>'
        + (lines.length ? lines.map(function (l) { return mmPara(l, { after: 0, size: 20 }); }).join('') : mmPara('', { after: 0, size: 20 }))
        + '</w:tc>';
      return mmRow(mmCell(String(it.no), W1, { align: 'center' }) + cellXml);
    }).join('');
    var tbl = '<w:tbl><w:tblPr><w:tblW w:w="9000" w:type="dxa"/>'
      + '<w:jc w:val="center"/>'
      + '<w:tblBorders>'
      + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']
        .map(function (s) { return '<w:' + s + ' w:val="single" w:sz="6" w:space="0" w:color="000000"/>'; }).join('')
      + '</w:tblBorders></w:tblPr>'
      + '<w:tblGrid><w:gridCol w:w="' + W1 + '"/><w:gridCol w:w="' + W2 + '"/></w:tblGrid>'
      + header + body + '</w:tbl>';
    var bodyXml =
      mmPara('매 매 목 록', { align: 'center', bold: true, size: 32, after: 240 })
      + mmPara('거래가액   ' + (dealPrice ? dealPrice + '원' : ''), { after: 160 })
      + tbl
      + mmPara('', { before: 200 });
    var documentXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
      + '<w:body>' + bodyXml
      + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/>'
      + '<w:pgMar w:top="1418" w:right="1134" w:bottom="1418" w:left="1134" w:header="851" w:footer="992" w:gutter="0"/>'
      + '</w:sectPr></w:body></w:document>';
    var zip = new JSZip();
    zip.file('[Content_Types].xml',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      + '<Default Extension="xml" ContentType="application/xml"/>'
      + '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
      + '</Types>');
    zip.folder('_rels').file('.rels',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
      + '</Relationships>');
    zip.folder('word').file('document.xml', documentXml);
    /* 일부 Word 버전이 이 파트의 부재를 문제 삼아 빈 Relationships 를 넣는다. */
    zip.folder('word').folder('_rels').file('document.xml.rels',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>');
    return await zip.generateAsync({ type: 'blob', mimeType: DOCX_MIME, compression: 'DEFLATE' });
  }

  /* 매매목록이 필요한가 — 매도인·매수인이 모두 2인 이상일 때만. 반환: 반복할 매수인 수(불요면 0) */
  function mokrokNeeded(f) {
    var sellersN = (f.sellerJoint && Array.isArray(f.sellers)) ? f.sellers.filter(function (s) { return s && s.name; }).length : 1;
    var buyersN = (f.buyerJoint && Array.isArray(f.buyers)) ? f.buyers.filter(function (b) { return b && b.name; }).length : 1;
    return (sellersN > 1 && buyersN > 1) ? buyersN : 0;
  }
  /* 매매목록 파일. 필요 없는 구성이면 null */
  async function mokrokFile(f) {
    var buyersN = mokrokNeeded(f);
    if (!buyersN) return null;
    // 부동산의 표시 — 신청서와 같은 조립 규칙(등기부 표제부 순서)
    var lines = [];
    var t1 = f.jibun || '';
    if (f.aptName) t1 += ' ' + f.aptName;
    if (f.dong) t1 += ' 제' + f.dong + '동';
    if (t1.trim()) lines.push('1동의 건물의 표시: ' + t1.trim());
    var t2 = '';
    if (f.floor) t2 += '제' + f.floor + '층 ';
    if (f.ho) t2 += '제' + f.ho + '호';
    if (t2.trim()) lines.push('전유부분의 건물의 표시: ' + t2.trim()
      + (f.propStruct ? ' / ' + f.propStruct : '') + (f.propArea ? ' / ' + f.propArea + '㎡' : ''));
    var _lp = formatLandParcels(f, false);
    if (_lp.length) lines.push('토지의 표시: ' + _lp.join('\n  '));
    if (f.total && f.unit) lines.push('대지권의 비율: ' + f.total + '분의 ' + f.unit);
    var desc = lines.join('\n');
    var items = [];
    for (var i = 0; i < buyersN; i++) items.push({ no: i + 1, desc: desc });
    var blob = await buildMaemaeMokrok(fmtWon(f.dealPrice), items);
    return { blob: blob, name: '매매목록_' + (f.dong ? f.dong + '동' : '') + (f.ho || '') + '호.docx' };
  }

  /* 증여계약서(2026-10-22, form_classic buildGiftContract 이식) — selfregi_form_v1(v3) 값으로 채운다.
     증여인 1명 · 수증인 최대 2명(단순 증여만). 금액·주민번호(증여인)·연락처는 비워 둔다. 템플릿: tpl_gift.js */
  function _m2(v) { v = String(v || '').trim(); return v && /^[\d.,]+$/.test(v) ? v + '㎡' : v; }
  /* P0-4: 대지권의 목적인 토지의 표시 — 다필지(landParcels)가 있으면 지번·지목·면적 원문 그대로 출력(허위 '대' 합성 차단) */
  function formatLandParcels(f, numbered) {
    var ps = Array.isArray(f && f.landParcels) ? f.landParcels.filter(function (p) { return p && p.jibun; }) : [];
    if (ps.length) {
      return ps.map(function (p, i) {
        var n = p.no != null ? p.no : (i + 1);
        var cat = p.category ? ' ' + p.category : '';
        var ar = p.area ? ' ' + _m2(p.area) : '';
        return (numbered || ps.length > 1 ? (n + '. ') : '') + p.jibun + cat + ar;
      });
    }
    if (f && f.jibun) {
      var fb = f.jibun + (f.total ? (numbered ? '  ' + _m2(f.total) : ' 대 ' + f.total + '㎡') : '');
      return [numbered ? ('1. ' + fb) : fb];
    }
    return [];
  }
  async function dropSecondDonee(zip) {
    var xml = await zip.file('word/document.xml').async('string');
    var re = /<w:p[ >][\s\S]*?<\/w:p>/g, paras = [], m;
    while ((m = re.exec(xml))) paras.push({ s: m.index, e: m.index + m[0].length, x: m[0] });
    function txt(p) { return (p.x.match(/<w:t[^>]*>([^<]*)<\/w:t>/g) || []).map(function (t) { return t.replace(/<[^>]+>/g, ''); }).join(''); }
    var idx = paras.map(function (p, i) { return txt(p).indexOf('■ 수증인') === 0 ? i : -1; }).filter(function (i) { return i >= 0; });
    if (idx.length < 2) return;
    var cut = paras.slice(idx[1], idx[1] + 6);   // 같은 내용의 문단이 앞에도 있으므로 위치로 잘라 낸다
    zip.file('word/document.xml', xml.slice(0, cut[0].s) + xml.slice(cut[cut.length - 1].e));
  }
  async function giftContract(f) {
    var donor = (f.sellers || [])[0] || {};
    var donees = (f.buyers || []).filter(function (p) { return p && p.name; });
    var b1 = donees[0] || {}, b2 = donees[1] || {};
    var _gShare = function (p) { return (p && p.shareDenom && p.shareNum) ? (' (취득 지분 ' + p.shareDenom + '분의 ' + p.shareNum + ')') : ''; };
    var _doneeLabel = function (p) { return (p.name || '') + (donees.length >= 2 ? _gShare(p) : ''); };
    var reps = {
      PROP_BLDG_TITLE: [f.jibun, f.aptName, f.dong ? '제' + f.dong + '동' : ''].filter(Boolean).join(' '),
      PROP_EXCL_NO: [f.floor ? '제' + String(f.floor).replace(/층$/, '') + '층' : '', f.ho ? '제' + f.ho + '호' : ''].filter(Boolean).join(' '),
      PROP_STRUCT: f.propStruct || '', PROP_AREA: _m2(f.propArea),
      PROP_LAND_DESC: formatLandParcels(f, true).join(NL),
      LAND_RATIO: (f.total && f.unit) ? f.total + '분의 ' + f.unit : '',
      GIFT_SHARE: f.transferMode === 'part' ? (f.transferShare || '') : '전부',
      DONOR_NAME: donor.name || '', DONOR_RRN: '', DONOR_ADDR: donor.addr || '', DONOR_TEL: '',
      DONEE_NAMES: donees.map(_doneeLabel).join(', '),
      DONEE_NAME: _doneeLabel(b1), DONEE_RRN: b1.rrn || '', DONEE_ADDR: b1.addr || '', DONEE_TEL: '',
      DONEE2_NAME: _doneeLabel(b2), DONEE2_RRN: b2.rrn || '', DONEE2_ADDR: b2.addr || '', DONEE2_TEL: '',
      CONTRACT_Y: String(f.causeYr || '').trim() || '    ', CONTRACT_M: String(f.causeMo || '').trim() || '  ', CONTRACT_D: String(f.causeDy || '').trim() || '  '
    };
    var blob = await fill(GIFT_CONTRACT_B64, reps, donees.length < 2 ? dropSecondDonee : null);
    return { blob: blob, name: '증여계약서_' + (donor.name || '') + '_' + (f.dong ? f.dong + '동' : '') + (f.ho || '') + '호.docx' };
  }

  /* 신축·신탁 분양 토지 서류 3종 — ③ 포기증서 · ④ 토지 신탁등기변경 위임장(③④ 신탁사 날인) · ⑤ 토지 신탁등기변경 신청서(대리인 날인)
     근거(2026-12-01 원문 대조): 부동산등기법 제87조①(신탁재산에서 빠지면 말소를 이전등기와 동시에) · ③(신탁등기 말소는 수탁자 단독),
     「신탁등기사무처리에 관한 예규」(제1799호) 5.가.(1)(2)(신탁재산 일부 처분 → 신탁등기 변경을 함께).
     목적 「(갑구 ○번) 신탁등기변경」 · 원인 「신탁재산의 처분」 = 같은 예규 별지 등기기록례 7(일부 처분도 「일부」 · 괄호 없이, 2026-12-16 원문 확인).
     포기증서 서면 이름은 예규에 없고 사용자 실무 샘플이 근거
     (docs/ops/research/sinchuk_registration_2026-11-27.md). */
  async function wrapDocx(bodyXml) {
    var documentXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
      + '<w:body>' + bodyXml
      + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/>'
      + '<w:pgMar w:top="1418" w:right="1134" w:bottom="1418" w:left="1134" w:header="851" w:footer="992" w:gutter="0"/>'
      + '</w:sectPr></w:body></w:document>';
    var zip = new JSZip();
    zip.file('[Content_Types].xml',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      + '<Default Extension="xml" ContentType="application/xml"/>'
      + '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
      + '</Types>');
    zip.folder('_rels').file('.rels',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
      + '</Relationships>');
    zip.folder('word').file('document.xml', documentXml);
    zip.folder('word').folder('_rels').file('document.xml.rels',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>');
    return await zip.generateAsync({ type: 'blob', mimeType: DOCX_MIME, compression: 'DEFLATE' });
  }
  function tbl2Col(rows) {
    var W1 = 2400, W2 = 6600;
    var trs = rows.map(function (r) {
      var lines = Array.isArray(r[1]) ? r[1] : String(r[1] || '').split('\n');
      var c2 = '<w:tc><w:tcPr><w:tcW w:w="' + W2 + '" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>'
        + lines.map(function (l) { return mmPara(l, { before: 40, after: 40, size: 21 }); }).join('') + '</w:tc>';
      return mmRow(mmCell(r[0], W1, { align: 'center', bold: true, before: 60, after: 60, size: 21 }) + c2);
    }).join('');
    // 바깥 굵은 선 · 안쪽 가는 선 = 위임장 템플릿(WIMI_B64)과 같은 선 굵기(2026-12-17)
    return '<w:tbl><w:tblPr><w:tblW w:w="9000" w:type="dxa"/><w:jc w:val="center"/><w:tblBorders>'
      + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']
        .map(function (s) { return '<w:' + s + ' w:val="single" w:sz="' + (/^inside/.test(s) ? 3 : 12) + '" w:space="0" w:color="000000"/>'; }).join('')
      + '</w:tblBorders></w:tblPr><w:tblGrid><w:gridCol w:w="' + W1 + '"/><w:gridCol w:w="' + W2 + '"/></w:tblGrid>'
      + trs + '</w:tbl>';
  }
  async function presaleTrustFiles(f, opt) {
    if (!f || !f.presale || !f.presale.on || f.presale.trust === false) return [];
    opt = opt || {};
    var ps = f.presale || {}, s0 = (f.sellers || [])[0] || {};
    var buyers = (f.buyers && f.buyers.length) ? f.buyers : [{ name: f.buyerName || '', addr: f.buyerAddr || '' }];
    var ai = Math.min(+f.agentIdx || 0, Math.max(buyers.length - 1, 0));
    var agent = buyers[ai] || buyers[0] || {};
    var ownerNames = buyers.map(function (p) { return p.name; }).filter(Boolean).join(', ');
    var suffix = (f.dong ? f.dong + '동' : '') + (f.ho || '') + '호';
    var unitLabel = [f.dong ? '제' + f.dong + '동' : '', f.ho ? '제' + f.ho + '호' : ''].filter(Boolean).join(' ');
    // P0-4: 다필지(landParcels)가 판독돼 있으면 원문 필지별 지번·지목·면적을 그대로 출력하고, 없을 때만 수기 빈칸
    var parsedParcels = Array.isArray(f.landParcels) && f.landParcels.some(function (p) { return p && p.jibun; })
      ? formatLandParcels(f, true) : null;
    var landDesc = parsedParcels || [f.jibun || '소재지번 :                                 ', '지목 · 면적 :                (토지 등기부 표제부대로)'];
    var bldgRef = [f.aptName, unitLabel].filter(Boolean).join(' ');
    var ratioTxt = (f.total && f.unit) ? (f.total + '분의 ' + f.unit) : '        분의     ';
    var ownerTag = unitLabel ? (unitLabel + (ownerNames ? ' 소유자 ' + ownerNames : '')) : ownerNames;
    var landTrust = [];
    if (ps.landTrustRank) landTrust.push('토지 갑구 ' + ps.landTrustRank + '번 신탁등기');
    if (ps.landTrustDate || ps.landTrustNo) landTrust.push((ps.landTrustDate || '    년  월  일') + ' 접수 ' + (ps.landTrustNo || '제        호'));
    if (ps.landTrustBook) landTrust.push('신탁원부 ' + ps.landTrustBook); // 12/16: 건물 신탁원부(ps.trustBook)로 대신 채우지 않는다 — 토지 신탁은 원부 번호가 따로다
    if (!landTrust.length) landTrust.push('토지 등기부 갑구 신탁등기 (접수일 · 접수번호 · 신탁원부 번호는 신탁사에서 확인·기재)');
    var landRegPhrase = (ps.landTrustDate || ps.landTrustNo)
      ? ((ps.landTrustDate || '      년   월   일') + ' 접수 ' + (ps.landTrustNo || '제        호'))
      : '      년   월   일 접수 제        호';
    var courtLabel = opt.court || '관할 등기소';
    // 원인일자 = 분양(매매)계약일 (2026-12-19 대법원 인터넷등기소 민원 회신으로 공식 확정: 토지 신청서·위임장 원인일자 = 분양계약서 계약일 기준).
    // 예규 제1799호 5.가.(2) 일부 처분과 건물 신청서 원인일(f.causeYr/Mo/Dy)을 일치시킨다.
    var cy = String(f.causeYr || '').trim() || '    ';
    var cm = String(f.causeMo || '').trim() || '  ';
    var cd = String(f.causeDy || '').trim() || '  ';
    // 예규 제1799호 별지 등기기록례 7: 일부 처분도 목적 「5번신탁등기변경」 · 원인 「신탁재산의 처분」 — ③④⑤ 세 장을 같은 문구로
    var CAUSE = '신탁재산의 처분', PURPOSE = (ps.landTrustRank ? '갑구 ' + ps.landTrustRank + '번 ' : '') + '신탁등기변경';
    var corpName = s0.name || f.sellerName || '(수탁자 상호)';
    var corpAddr = s0.addr || f.sellerAddr || '(수탁자 본점 소재지)';
    var ceoLine = f.sellerCeo ? '대표이사 ' + f.sellerCeo + '   (인)' : '대표이사                (인)';

    // ③ 신탁재산처분에 따른 포기증서 (신탁등기변경 · 지분일부포기)
    var pogiBody =
      mmPara('신탁재산 처분에 따른 포기증서', { align: 'center', bold: true, size: 34, after: 100 })
      + mmPara('(신탁등기변경 · 대지지분 일부포기)', { align: 'center', size: 22, after: 240 })
      + tbl2Col([
        ['부동산의 표시\n(토지)', landDesc.concat([ratioTxt + ' 지분포기' + (ownerTag ? ' (' + ownerTag + ')' : '')])],
        ['해당 구분건물', [bldgRef || ((f.jibun || '') + ' 구분건물')]],
        ['대상 신탁등기', landTrust],
        ['포기 내용', [
          '위 부동산에 대하여 위탁자 (                    )와 수탁자 ' + corpName + ' 간 신탁체결하고 ' + landRegPhrase + '로 ' + courtLabel + '에 접수하였던바 ' + CAUSE + '으로 인하여 위 호수 세대의 토지지분(' + ratioTxt + ')을 포기합니다.',
          '나머지 신탁재산에 관한 기존 신탁계약의 조건은 동일성을 유지합니다.'
        ]]
      ])
      + mmPara('', { before: 240 })
      // 작성일(신탁사 날인일)은 ④ 위임장과 동일하게 공란 — 날인 시 수기 기재(2026-12-17 사용자 결정)
      + mmPara('      년     월     일', { align: 'center', size: 22, after: 240 })
      + mmPara('신청인 겸 수탁자', { bold: true, size: 22, after: 80 })
      + mmPara('상    호 : ' + corpName + (f.sellerCorpReg ? ' (' + f.sellerCorpReg + ')' : ''), { size: 22, after: 60 })
      + mmPara('본    점 : ' + corpAddr, { size: 22, after: 60 })
      + mmPara('           ' + ceoLine, { size: 22, after: 120 });

    // 변경할 사항(④⑤ 공통): 이 호수 지분만 일부말소(포기)로 적고 잔여 신탁 지분은 계산하지 않는다
    // (2026-12-16 docs/ops/research/sinchuk_land_trust_change_2026-12-16.md Q6 — 대단지 동시 분양이라 잔여 분자 산정 불가, 실물 샘플 2건 · 완료 사례 일치)
    var changeTxt = landRegPhrase + '로 등기된 신탁등기' + (ps.landTrustBook ? '(신탁원부 ' + ps.landTrustBook + ')' : '(신탁원부 제        호)')
      + ' 중 지분 ' + ratioTxt + (unitLabel ? '(' + unitLabel + ')' : '') + ' 일부말소(포기)';

    // 토지 부동산의 표시(④⑤ 공통) — P0-4 다필지 판독값이 있으면 필지별 원문, 없으면 수기 빈칸
    var landLines = parsedParcels
      ? ['토지의 표시'].concat(parsedParcels.map(function (l) { return '   ' + l; }))
      : ['토지의 표시', '   1. ' + (f.jibun || ''), '      지목 :              면적 :              ㎡'];
    var corpWithCeo = corpName + (f.sellerCeo ? ' (대표이사 ' + f.sellerCeo + ')' : '');

    // ④ 위임장 — 1 · 2번과 같은 위임장 틀(WIMI_B64)에 토지 칸만 바꿔 넣는다(2026-12-17 사용자 지적: 서류 모양 통일).
    // 위임인 = 신탁사(신청인 겸 수탁자) 1인, 대리인 = 등기소에 가는 수분양자. 작성일은 신탁사가 날인할 때 적는다.
    var wimiTokens = Object.assign(wimiReps({}), {
      YEAR: cy, MONTH: cm, DAY: cd, CAUSE: CAUSE, TRANSFER_SHARE: changeTxt,
      AGENT_NAME: agent.name || '', AGENT_ADDR: agent.addr || '',
      P1_ROLE: '신청인겸수탁자', P1_NAME: corpWithCeo, P1_ADDR: corpAddr,
      P2_ROLE: '', P2_NAME: '', P2_ADDR: '', P3_ROLE: '', P3_NAME: '', P3_ADDR: ''
    });
    var landWimiProps = landLines.concat(bldgRef ? ['관련 전유부분 : ' + bldgRef, '대지권의 비율 : ' + ratioTxt] : []);
    var landWimiHook = function (zip) {
      return zip.file('word/document.xml').async('string').then(function (xml) {
        var GL = '<w:rPr><w:rFonts w:ascii="굴림" w:eastAsia="굴림" w:hAnsi="굴림"/><w:sz w:val="22"/></w:rPr>';
        var paras = landWimiProps.map(function (l) {
          return '<w:p><w:pPr><w:pStyle w:val="a3"/><w:spacing w:line="240" w:lineRule="auto"/>' + GL + '</w:pPr>'
            + '<w:r>' + GL + '<w:t xml:space="preserve">' + xe(l) + '</w:t></w:r></w:p>';
        }).join('');
        var k = xml.indexOf('1동의 건물의 표시');
        if (k < 0) throw new Error('위임장 템플릿의 부동산 표시 칸을 찾지 못했습니다');
        var cs = xml.lastIndexOf('<w:tc>', k), pe = xml.indexOf('</w:tcPr>', cs) + 9, ce = xml.indexOf('</w:tc>', k);
        xml = xml.slice(0, pe) + paras + xml.slice(ce);
        xml = xml.replace('<w:t>소유권이전</w:t>', '<w:t>' + xe(PURPOSE) + '</w:t>')
          .replace('> 이 전 할 지 분<', '> 변 경 할 사 항<');
        zip.file('word/document.xml', xml);
      });
    };

    // ⑤ 토지 신탁등기변경 신청서 — 신청인 = 수탁자(신탁사) 단독(부동산등기법 제23조⑦), 대리인(수분양자)이 ④ 위임장으로 접수.
    // 인터넷등기소 전용 양식 없음 → 배포 중인 매매 신청서 틀을 06-5(신탁원부기록변경) 칸 구성으로 바꾼 TRUST_APPLY_B64
    // (docs/ops/research/forms/mk_trust_apply_tpl.py). 세금 · 수수료는 필지마다(지방세법 시행령 제41조3호 · 수수료규칙 제5조의2④) → 금액은 비워 둔다.
    // 등기필정보 칸 없음: 수탁자 단독신청이라 토지 등기필정보를 내지 않는다(조사 문서 Q7). 법인등기사항증명서는 동시 접수 건 첨부본 원용.
    var applyTokens = {
      LAND_DESC: landLines.join(NL), CAUSE_Y: cy, CAUSE_M: cm, CAUSE_D: cd, CAUSE: CAUSE,
      REG_PURPOSE: PURPOSE, CHANGE: changeTxt,
      APPL_NAME: corpWithCeo, APPL_REGNO: f.sellerCorpReg || '', APPL_ADDR: corpAddr,
      TAX: '              ', EDU_TAX: '', TAX_TOTAL: '', FEE_AMT: '', FEE_NO: '',
      APPL_SIGN: corpName, AGENT_SIGN: agent.name || '', COURT_NAME: opt.court || ''
    };

    return [
      { blob: await wrapDocx(gulim(pogiBody)), name: '신탁재산처분포기증서(대지지분포기)_' + suffix + '.docx' },
      { blob: await fill(WIMI_B64, wimiTokens, landWimiHook), name: '위임장(토지신탁등기변경)_' + suffix + '.docx' },
      { blob: await fill(TRUST_APPLY_B64, applyTokens), name: '신청서(토지신탁등기변경)_' + suffix + '.docx' }
    ];
  }
  /* 대지권 사후등기 서류 세트(3~6종, 2026-12-19) — 부동산등기법 제60조(대지사용권 이전등기 + 대지권표시 변경등기 동시신청)
     공통 3종(LH·SH·시행사·신탁사): ① 위임장(대지지분 소유권일부이전) · ② 신청서(대지지분 소유권일부이전) · ③ 신청서(대지권표시 변경등기, 단독신청)
     신탁사 선택(f.sellerKind === 'trust') 시 기존 검증된 presaleTrustFiles 3종(④ 포기증서 · ⑤ 토지신탁변경 위임장 · ⑥ 토지신탁변경 신청서) 자동 추가 */
  async function landRightFiles(f, opt) {
    opt = opt || {};
    f = f || {};
    var isTrust = f.sellerKind === 'trust';
    var s0 = (f.sellers && f.sellers[0]) || { name: f.sellerName || '', addr: f.sellerAddr || '' };
    var buyers = (f.buyers && f.buyers.length) ? f.buyers : [{ name: f.buyerName || '', addr: f.buyerAddr || '', rrn: f.buyerRrn || '' }];
    var ai = Math.min(+f.agentIdx || 0, Math.max(buyers.length - 1, 0));
    var agent = buyers[ai] || buyers[0] || {};
    var suffix = (f.dong ? f.dong + '동' : '') + (f.ho || '') + '호';
    var unitLabel = [f.dong ? '제' + f.dong + '동' : '', f.ho ? '제' + f.ho + '호' : ''].filter(Boolean).join(' ');
    var bldgTitle = [f.jibun, f.aptName, f.dong ? '제' + f.dong + '동' : ''].filter(Boolean).join(' ');
    var exclNo = [f.floor ? '제' + String(f.floor).replace(/층$/, '') + '층' : '', f.ho ? '제' + f.ho + '호' : ''].filter(Boolean).join(' ');
    var ratioTxt = (f.total && f.unit) ? (f.total + '분의 ' + f.unit) : '        분의     ';
    var parcels = formatLandParcels(f, true);
    var landLines = ['토지의 표시'].concat(
      parcels.length
        ? parcels.map(function (l) { return '   ' + l; })
        : ['   1. ' + (f.jibun || '') + (f.total ? ' 대 ' + f.total + '㎡' : '')]
    );
    var cy = String(f.causeYr || '').trim() || '    ';
    var cm = String(f.causeMo || '').trim() || '  ';
    var cd = String(f.causeDy || '').trim() || '  ';
    var CAUSE_TRANSFER = '전유부분' + (unitLabel ? '(' + unitLabel + ')' : '') + '의 취득';
    var PURPOSE_TRANSFER = '소유권일부이전';
    var corpName = s0.name || '(매도인 법인 상호)';
    var corpAddr = s0.addr || '';
    var corpWithCeo = corpName + (f.sellerCeo ? ' (대표이사 ' + f.sellerCeo + ')' : '');
    var shareLabel = corpName + ' 지분 중 ' + ratioTxt;
    var courtLabel = opt.court || '';

    // ① 위임장(대지지분 소유권일부이전) — WIMI_B64 기반, 작성일 공란(매도인 날인 시 기재)
    // 위임인 = 등기의무자(매도인 법인) + 등기소에 방문하지 않는 나머지 공동소유자(자기위임 방지 · 3인 이상 누락 방지)
    var otherBuyers = buyers.filter(function (p, idx) { return idx !== ai && p && p.name; });
    var ob1 = otherBuyers[0] || {};
    var obRest = otherBuyers.slice(1);
    var ob2Name = obRest.map(function (p) { return p.name; }).filter(Boolean).join(NL);
    var ob2Addr = obRest.map(function (p) { return p.addr || ''; }).filter(Boolean).join(NL);
    var wimiTokens = Object.assign(wimiReps({}), {
      YEAR: cy, MONTH: cm, DAY: cd, CAUSE: CAUSE_TRANSFER, TRANSFER_SHARE: shareLabel,
      AGENT_NAME: agent.name || '', AGENT_ADDR: agent.addr || '',
      P1_ROLE: '등기의무자', P1_NAME: corpWithCeo, P1_ADDR: corpAddr,
      P2_ROLE: ob1.name ? '등기권리자' : '', P2_NAME: ob1.name || '', P2_ADDR: ob1.addr || '',
      P3_ROLE: ob2Name ? '등기권리자' : '', P3_NAME: ob2Name, P3_ADDR: ob2Addr
    });
    var wimiProps = landLines.concat([
      '관련 전유부분 : ' + [f.aptName, unitLabel].filter(Boolean).join(' '),
      '이전할 대지지분 : ' + ratioTxt
    ]);
    var wimiHook = function (zip) {
      return zip.file('word/document.xml').async('string').then(function (xml) {
        var GL = '<w:rPr><w:rFonts w:ascii="굴림" w:eastAsia="굴림" w:hAnsi="굴림"/><w:sz w:val="22"/></w:rPr>';
        var paras = wimiProps.map(function (l) {
          return '<w:p><w:pPr><w:pStyle w:val="a3"/><w:spacing w:line="240" w:lineRule="auto"/>' + GL + '</w:pPr>'
            + '<w:r>' + GL + '<w:t xml:space="preserve">' + xe(l) + '</w:t></w:r></w:p>';
        }).join('');
        var k = xml.indexOf('1동의 건물의 표시');
        if (k < 0) throw new Error('위임장 템플릿의 부동산 표시 칸을 찾지 못했습니다');
        var cs = xml.lastIndexOf('<w:tc>', k), pe = xml.indexOf('</w:tcPr>', cs) + 9, ce = xml.indexOf('</w:tc>', k);
        xml = xml.slice(0, pe) + paras + xml.slice(ce);
        xml = xml.replace('<w:t>소유권이전</w:t>', '<w:t>' + xe(PURPOSE_TRANSFER) + '</w:t>');
        zip.file('word/document.xml', xml);
      });
    };

    // ② 신청서(대지지분 소유권일부이전) — APPLY_B64 기반, 부동산등기법 제60조 공동신청(대리인=수분양자)
    var _bShare = function (p) { return (p && p.shareDenom && p.shareNum) ? (p.shareDenom + '분의 ' + p.shareNum) : ''; };
    var transferTokens = {
      DEAL_REPORT_NO: '', DEAL_PRICE: '',
      CAUSE_Y: cy, CAUSE_M: cm, CAUSE_D: cd, CAUSE_DATE: '',
      REG_PURPOSE: PURPOSE_TRANSFER, TRANSFER_SHARE: shareLabel,
      SELLER_NAME: corpName + (f.sellerCeo ? NL + '대표이사 ' + f.sellerCeo : ''),
      SELLER_ADDR: corpAddr, APPL_SELLER: corpName, SELLER_SHARE: '',
      BUYER_NAME: joinLines(buyers.map(function (p) { return p.name; })),
      BUYER_RRN: joinLines(buyers.map(function (p) { return p.rrn || ''; })),
      BUYER_ADDR: joinLines(buyers.map(function (p) { return p.addr || ''; })),
      BUYER_SHARE: joinLines(buyers.map(function (p) { return buyers.length > 1 ? _bShare(p) : ''; })),
      APPL_BUYER: buyers.map(function (p) { return p.name; }).filter(Boolean).join(', '),
      SIGA: '', BOND_AMT: '', BOND_TOTAL: '', BOND_NO: '',
      TAX: '', EDU_TAX: '', RURAL_TAX: '', TAX_TOTAL: '',
      /* 수수료는 매 부동산마다(수수료규칙 제5조의2① · 예규 제1861호 2.나) — 대지권 등기 전이라 토지 필지가 각각 1개 부동산 */
      FEE_AMT: (18000 * Math.max(parcels.length, 1)).toLocaleString('ko-KR'), FEE_NO: f.feeNoTransfer || '',
      PROPERTY_UID: f.propertyUid || '', COURT_NAME: courtLabel,
      PROP_BLDG_TITLE: bldgTitle, PROP_ROAD_ADDR: f.propRoadAddr || '',
      PROP_EXCL_NO: exclNo, PROP_STRUCT: f.propStruct || '', PROP_AREA: f.propArea || '',
      PROP_LAND_DESC: parcels.length ? parcels.join(NL) : ((f.jibun || '') + (f.total ? ' 대 ' + f.total + '㎡' : '')),
      LAND_RATIO: ratioTxt, PROP_KIND: f.propKind || ''
    };
    var transferHook = function (zip) {
      return zip.file('word/document.xml').async('string').then(function (xml) {
        if (f.sellerCorpReg) {
          xml = xml.replace(/(w14:paraId="5DEA4555"[\s\S]*?<\/w:pPr>)(<\/w:p>)/,
            '$1<w:r><w:rPr><w:sz w:val="22"/></w:rPr><w:t>' + xe(f.sellerCorpReg) + '</w:t></w:r>$2');
        }
        xml = xml.replace('소유권이전등기신청(매매)', '소유권일부이전등기신청(대지사용권 사후취득)');
        xml = xml.replace('일 매매</w:t>', '일 ' + xe(CAUSE_TRANSFER) + '</w:t>');
        zip.file('word/document.xml', xml);
      });
    };

    // ③ 신청서(대지권표시 변경등기) — 부동산등기법 제60조③ 동시신청, 현재 구분건물 소유자 단독신청
    // 등록면허세 6,000원 + 지방교육세 1,200원 = 7,200원 · 등기신청수수료 서면 4,000원(2025.8.1 개정)
    var ownerInfo = buyers.map(function (p) {
      return (p.name || '') + (p.rrn ? ' (' + p.rrn + ')' : ' (주민등록번호 자필 기재)') + (p.addr ? ' / ' + p.addr : '');
    });
    var changeBody =
      mmPara('부동산표시변경등기신청 (대지권표시)', { align: 'center', bold: true, size: 32, after: 80 })
      + mmPara('※ 부동산등기법 제60조 제3항 — 대지사용권 이전등기와 동시신청(소유자 단독)', { align: 'center', size: 19, after: 200 })
      + tbl2Col([
        ['부동산의 표시\n(구분건물)', [
          '1동의 건물의 표시 : ' + (bldgTitle || '(등기부 표제부대로)'),
          f.propRoadAddr ? '[도로명주소] ' + f.propRoadAddr : '',
          '전유부분의 건물의 표시 : ' + (exclNo || '(층·호수)') + (f.propStruct ? ' / ' + f.propStruct : '') + (f.propArea ? ' / ' + _m2(f.propArea) : ''),
          f.propertyUid ? '[부동산 고유번호] ' + f.propertyUid : ''
        ].filter(Boolean)],
        ['등기원인과\n그 연월일', [cy + '년  ' + cm + '월  ' + cd + '일   대지권']],
        ['등기의 목적', ['대지권표시 변경등기 (대지권 설정)']],
        ['변경할 사항\n(대지권의 표시)', [
          '1. 대지권의 목적인 토지의 표시',
        ].concat(parcels.length ? parcels.map(function (l) { return '   ' + l; }) : ['   1. ' + (f.jibun || '') + (f.total ? ' 대 ' + f.total + '㎡' : '')]).concat([
          '2. 대지권의 종류 : 소유권대지권',
          '3. 대지권의 비율 : ' + ratioTxt
        ])],
        ['신 청 인\n(구분건물 소유자)', ownerInfo],
        ['등록면허세 ·\n지방교육세', ['등록면허세 금 6,000원 / 지방교육세 금 1,200원 (합계 금 7,200원)']],
        ['등기신청수수료', ['금 4,000원 (서면방문 기준, 2025.8.1 개정)' + (f.feeNoChange ? ' · 납부번호 ' + f.feeNoChange : ' · 납부번호 :                    ')]],
        ['첨부서면', [
          '1. 등록면허세 영수필확인서   1통 (위택스 납부)',
          '2. 등기신청수수료 영수필확인서   1통 (인터넷등기소 · 대지지분 이전 수수료와 별도 분리 납부)',
          '3. 집합건축물대장(전유부)   1통 · 토지대장(대지권등록부 포함)   1통',
          '4. 주민등록초본(또는 등본)   1통 (동시 접수 대지사용권 이전등기 첨부본 원용)'
        ]]
      ])
      + mmPara('', { before: 220 })
      + mmPara('      년     월     일', { align: 'center', size: 22, after: 180 })
      + mmPara('위 신청인 : ' + buyers.map(function (p) { return p.name; }).filter(Boolean).join(', ') + '   (인)', { size: 22, after: 180 })
      + mmPara((courtLabel || '관할 등기소') + '    귀중', { align: 'center', bold: true, size: 24, after: 80 });

    var files = [
      { blob: await fill(WIMI_B64, wimiTokens, wimiHook), name: '1_위임장(대지지분_소유권일부이전)_' + suffix + '.docx' },
      { blob: await fill(SINCHUNGSEO_B64, transferTokens, transferHook), name: '2_신청서(대지지분_소유권일부이전)_' + suffix + '.docx' },
      { blob: await wrapDocx(gulim(changeBody)), name: '3_신청서(대지권표시_변경등기)_' + suffix + '.docx' }
    ];

    // 신탁사 매도 단지: 검증 완료된 토지 신탁등기변경 3종(포기증서·토지위임장·토지신청서) 자동 추가 → 총 6종
    if (isTrust) {
      var psF = Object.assign({}, f, {
        presale: {
          on: true, trust: true,
          landTrustRank: f.landTrustRank || '',
          landTrustDate: f.landTrustDate || '',
          landTrustNo: f.landTrustNo || '',
          landTrustBook: f.landTrustBook || ''
        }
      });
      var trustExtra = await presaleTrustFiles(psF, { court: courtLabel });
      trustExtra.forEach(function (item, idx) {
        files.push({ blob: item.blob, name: (idx + 4) + '_' + item.name });
      });
    }
    return files;
  }

  /* ③ 포기증서는 법정 양식이 없어 직접 짠 표를 쓰되, 글꼴을 위임장 · 신청서 템플릿과 같은 굴림으로 */
  function gulim(body) {
    return body.replace(/<w:rPr>/g, '<w:rPr><w:rFonts w:ascii="굴림" w:eastAsia="굴림" w:hAnsi="굴림"/>');
  }

  root.SRDoc = {
    NL: NL, joinLines: joinLines, xe: xe, fmtWon: fmtWon, b64ToBytes: b64ToBytes,
    fill: fill, wimiPlan: wimiPlan, wimiReps: wimiReps, wimiFiles: wimiFiles, formData: formData,
    partiesOf: partiesOf, applyFiles: applyFiles, buildMaemaeMokrok: buildMaemaeMokrok,
    mokrokNeeded: mokrokNeeded, mokrokFile: mokrokFile, giftContract: giftContract,
    presaleTrustFiles: presaleTrustFiles, landRightFiles: landRightFiles, SLOT_MAX: SLOT_MAX
  };
})(window);
