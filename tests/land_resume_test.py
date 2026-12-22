# land_form.html 입력값 저장(30일) · 재발급 링크(#r=) · ?pass= 호환 시험 (2026-12-22)
# 사용: python -X utf8 tests/land_resume_test.py [chrome|msedge]   (Playwright 필요, 결제 서버는 가짜 응답)
import functools, http.server, json, sys, tempfile, threading, time
from pathlib import Path
from urllib.parse import quote, urlparse
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
CHANNEL = sys.argv[1] if len(sys.argv) > 1 else 'chrome'
FORM, PASS, SNAP = 'selfregi_land_form_v1', 'selfregi_pass_land_v1', 'selfregi_form_snapshot'
TOKEN, BAD, DAY = 'landtok_AAA.sig_BBB', 'expired_AAA.sig_BBB', 86400 * 1000
fails, errors = [], []


def ok(tag, cond, got=None):
    print(('  ✓ ' if cond else '  ✗ ') + tag + ('' if cond or got is None else '\n      got ' + repr(got)))
    if not cond:
        fails.append(tag)


class H(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript', '.webp': 'image/webp'}

    def log_message(self, *a):
        pass


srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=str(ROOT)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = f'http://127.0.0.1:{srv.server_port}'
URL = BASE + '/land_form.html'
api_log = []


def route(r):
    u = urlparse(r.request.url)
    if u.path.startswith('/api/pay/'):
        name, body = u.path.rsplit('/', 1)[1], json.loads(r.request.post_data or '{}')
        api_log.append((name, body))
        exp = int(time.time() * 1000) + 30 * DAY
        out = {'verify': {'ok': True, 'orderNo': 'SRTEST', 'exp': exp, 'product': 'land'},
               'bind': {'ok': True},
               'create': {'ok': True, 'orderNo': 'SRTEST', 'checkoutPage': BASE + '/pay_return.html?orderNo=SRTEST'},
               'confirm': {'ok': True, 'token': TOKEN, 'orderNo': 'SRTEST', 'exp': exp, 'amount': 9900, 'product': 'land'}}.get(name)
        if name == 'verify' and body.get('token') != TOKEN:
            return r.fulfill(status=400, json={'ok': False, 'msg': '재발급 링크가 만료되었거나 올바르지 않습니다.'})
        return r.fulfill(json=out)
    if u.hostname in ('127.0.0.1', 'cdnjs.cloudflare.com') or u.scheme in ('blob', 'data'):
        return r.continue_()
    return r.fulfill(status=200, content_type='text/javascript', body='')  # 분석 · 공유 스크립트는 막는다


def ctx(b, w=1440, h=900):
    c = b.new_context(viewport={'width': w, 'height': h}, accept_downloads=True, permissions=['clipboard-read', 'clipboard-write'])
    c.route('**/*', route)
    return c


def page(c, url=URL):
    p = c.new_page()
    p.on('pageerror', lambda e: errors.append('pageerror ' + str(e)))
    p.on('console', lambda m: errors.append('console ' + m.text) if m.type == 'error' and 'status of 400' not in m.text else None)
    p.goto(url, wait_until='load')
    p.wait_for_timeout(250)
    return p


TEXT = {'s-ceo': '김대표', 'lt-rank': '5', 'lt-book': '제2021-1234호', 'lt-date': '2021년 3월 15일', 'lt-no': '제45678호',
        'b-name-0': '홍길동', 'b-addr-0': '경기도 평택시 평택로 1', 'jibun': '경기도 평택시 고덕동 100', 'apt': '견본아파트',
        'dong': '107', 'floor': '12', 'ho': '1204', 'cy': '2025', 'cm': '6', 'cd': '30',
        'p-struct': '철근콘크리트구조', 'p-area': '84.97', 'p-road': '경기도 평택시 견본로 1', 'p-uid': '1234-2025-000000',
        'fee-tr': '26012345678901', 'fee-ch': '1234567890'}
PARCELS = [('경기도 평택시 고덕동 100', '대', '1000.5'), ('경기도 평택시 고덕동 101', '도로', '200'), ('경기도 평택시 고덕동 102-3', '대', '50.25')]


def fill(p, parcels=PARCELS):
    p.select_option('#trust-pick', 'hana')
    p.click('#trust-land-more summary')
    p.click('.lf-grp details.lf-more:not(#trust-land-more) summary')
    for k, x in TEXT.items():
        p.fill('#' + k, x)
    for i, (j, c, a) in enumerate(parcels):
        if i:
            p.click('#add-parcel')
        p.fill(f'#p-jibun-{i}', j); p.fill(f'#p-cat-{i}', c); p.fill(f'#p-area-{i}', a)
    p.fill('#total', '1250.75'); p.fill('#unit', '45.12')
    p.wait_for_timeout(500)
    if p.is_visible('#court-wrap'):
        p.select_option('#court-pick', index=1)
    p.wait_for_timeout(600)


def dump(p):
    return p.evaluate('''()=>{const o={};document.querySelectorAll('.lf input[id],.lf select[id]').forEach(e=>{if(e.id!=='reissue-url'&&e.type!=='file')o[e.id]=e.value});
      o._more=document.getElementById('trust-land-more').open;o._court=document.getElementById('court-hp').textContent;
      const c=document.querySelector('#pub-chips [aria-pressed="true"]');o._chip=c?c.dataset.p:null;o._docs=document.getElementById('doc-cnt').textContent;return o}''')


def ls(p, k):
    return p.evaluate('k=>JSON.parse(localStorage.getItem(k)||"null")', k)


def toast(p):
    return p.inner_text('#toast')


def ov(p):
    return p.evaluate('document.documentElement.scrollWidth-innerWidth')


GIVE_PASS = 't=>localStorage.setItem("' + PASS + '",JSON.stringify({token:t,orderNo:"SRTEST",exp:Date.now()+864e5*20}))'

with sync_playwright() as pw:
    b = pw.chromium.launch(channel=CHANNEL)

    print('[1 새로고침 복원 · 30일 만료 · 지우기]')
    c = ctx(b); p = page(c)
    ok('빈 화면은 저장하지 않음 · 지우기 숨김', ls(p, FORM) is None and not p.is_visible('#btn-reset'))
    fill(p); before = dump(p)
    ok('시험값: 관할 후보 선택됨', bool(before['court-pick']), before['_court'])
    ts = ls(p, FORM)['ts']
    p.reload(); p.wait_for_timeout(300); after = dump(p)
    ok('모든 칸 · 필지 3 · 신탁 · 관할 동일', before == after, {k: (before.get(k), after.get(k)) for k in {**before, **after} if before.get(k) != after.get(k)})
    ok('법인등록번호 · 신탁 접기 열림', after['s-reg'] == '110111-1714818' and after['_more'])
    ok('새로고침만으로 저장 시각이 늘지 않음', ls(p, FORM)['ts'] == ts)
    p.fill('#unit', '46'); p.reload(); p.wait_for_timeout(200)
    ok('입력 직후 새로고침해도 남음', p.input_value('#unit') == '46')
    p.click('[data-del-p="1"]'); p.wait_for_timeout(600); p.reload(); p.wait_for_timeout(200)
    ok('필지 삭제 반영', p.locator('#parcels .lf-row').count() == 2 and p.input_value('#p-jibun-1').endswith('102-3'))
    p.evaluate('([k,d])=>{const s=JSON.parse(localStorage.getItem(k));s.ts=Date.now()-d;localStorage.setItem(k,JSON.stringify(s))}', [FORM, 29 * DAY])
    p.reload(); p.wait_for_timeout(200)
    ok('29일: 유지', p.input_value('#jibun') == TEXT['jibun'])
    p.evaluate('([k,d])=>{const s=JSON.parse(localStorage.getItem(k));s.ts=Date.now()-d;localStorage.setItem(k,JSON.stringify(s))}', [FORM, 30 * DAY + 1000])
    p.reload(); p.wait_for_timeout(200)
    ok('30일 초과: 삭제 · 빈칸', ls(p, FORM) is None and p.input_value('#jibun') == '')
    p.evaluate('k=>localStorage.setItem(k,"{broken")', FORM); p.reload(); p.wait_for_timeout(200)
    ok('깨진 저장값: 삭제 · 정상 화면', p.evaluate('k=>localStorage.getItem(k)', FORM) is None)
    p.click('[data-k="public"]'); p.click('[data-p="sh"]'); p.fill('#s-addr', '서울특별시 강남구 개포로 621')
    p.fill('#b-name-0', '홍길동 900101-1234567'); p.fill('#s-reg', '900101-1234567'); p.wait_for_timeout(600)
    raw = p.evaluate('k=>localStorage.getItem(k)', FORM)
    ok('주민등록번호 모양은 저장 안 함', '1234567' not in raw, raw)
    p.reload(); p.wait_for_timeout(200); d = dump(p)
    ok('그 외 매도인 · SH · 3종 복원', (d['seller-kind'], d['_chip'], d['s-name'], d['_docs']) == ('public', 'sh', '서울주택도시공사', '3종'), d)
    p.evaluate(GIVE_PASS, TOKEN)
    p.evaluate('localStorage.setItem("selfregi_land_ck_v1",\'{"b1":1}\')'); p.reload(); p.wait_for_timeout(300)
    p.once('dialog', lambda x: x.dismiss()); p.click('#btn-reset')
    ok('지우기 취소: 그대로', p.input_value('#s-name') == '서울주택도시공사')
    p.once('dialog', lambda x: x.accept()); p.click('#btn-reset'); p.wait_for_timeout(600)
    ok('지우기: 저장값 · 칸 비움', ls(p, FORM) is None and p.input_value('#s-name') == '' and p.input_value('#seller-kind') == 'trust')
    ok('지우기: 이용권 · 체크리스트 유지, 링크는 이용권만', ls(p, PASS)['token'] == TOKEN and ls(p, 'selfregi_land_ck_v1') == {'b1': 1} and '#r=' not in p.input_value('#reissue-url'))
    p.reload(); p.wait_for_timeout(200)
    ok('지운 뒤 새로고침: 빈칸', p.input_value('#s-name') == '' and not p.is_visible('#btn-reset'))
    c.close()

    print('[2 등기부 PDF 판독 저장 · 공동명의 잠금 유지]')
    c = ctx(b); p = page(c)
    pdf = {'name': 'x.pdf', 'mimeType': 'application/pdf', 'buffer': b'x'}
    p.evaluate('''()=>{RegParse.parseRegistry=async()=>({ok:true,docType:'토지',property:{jibunAddress:'경기도 화성시 반월동 974',landCategory:'대',landArea:'63066.9'},
      landTrust:{rank:'5',date:'2021년 3월 15일',no:'제45678호',book:'제2021-1234호',trustee:'주식회사 하나자산신탁'}})}''')
    p.set_input_files('#reg-pdf', pdf); p.wait_for_timeout(700); before = dump(p); p.reload(); p.wait_for_timeout(300); after = dump(p)
    ok('토지 PDF 값 복원', before == after and after['lt-rank'] == '5' and after['trust-pick'] == 'hana' and after['total'] == '63066.9', after)
    p.click('#add-parcel'); p.fill('#p-area-1', '100'); p.click('[data-del-p="1"]')
    ok('복원 뒤에도 면적 합계 자동 계산 유지', p.input_value('#total') == '63066.9', p.input_value('#total'))
    p.fill('#b-name-0', '홍길동')
    p.evaluate("()=>{RegParse.parseRegistry=async()=>({ok:true,docType:'집합건물',property:{},owners:[{name:'가나다'},{name:'라마바'}]})}")
    p.set_input_files('#reg-pdf-more', pdf); p.wait_for_timeout(700); p.reload(); p.wait_for_timeout(300)
    p.click('#btn-dl')
    ok('새로고침 뒤에도 공동명의 발급 보류', '공동명의' in p.inner_text('#dl-err'), p.inner_text('#dl-err'))
    c.close()

    print('[3 재발급 링크 #r= 왕복]')
    c = ctx(b); p = page(c); p.evaluate(GIVE_PASS, TOKEN); fill(p); src = dump(p)
    p.reload(); p.wait_for_timeout(400)
    link = p.input_value('#reissue-url')
    ok('링크 = ?pass= + #r=', link.startswith(URL + '?pass=') and '#r=z' in link, link)
    p.fill('#ho', '1305'); p.evaluate('document.getElementById("btn-copy").click()'); p.wait_for_timeout(300)
    clip = p.evaluate('navigator.clipboard.readText()')
    dec = p.evaluate('h=>SRResume.fromHash(h)', clip.split('#r=')[1])
    ok('입력 직후 복사해도 최신 값', dec['d']['f']['ho'] == '1305' and dec['k'] == TOKEN, dec)
    p.fill('#b-addr-0', '서울 900101-1234567'); p.wait_for_timeout(700)
    dec = p.evaluate('h=>SRResume.fromHash(h)', p.input_value('#reissue-url').split('#r=')[1])
    ok('링크에 주민등록번호 없음', '1234567' not in json.dumps(dec['d'], ensure_ascii=False).replace('제45678', '').replace(TEXT['fee-ch'], ''), dec)
    c.close()
    for name, u in (('?pass= 있음', link), ('QR(#r= 만)', URL + '#r=' + link.split('#r=')[1])):
        c = ctx(b, 390, 844); p = page(c, u); p.wait_for_timeout(500); d = dump(p)
        diff = {k: (src.get(k), d.get(k)) for k in {**src, **d} if src.get(k) != d.get(k)}
        ok(name + ': 모든 칸 복원(납부번호 14자리만 제외)', set(diff) <= {'fee-tr'}, diff)
        ok(name + ': 주소에서 이용권 · #r= 제거', p.url == URL and p.evaluate('location.hash') == '', p.url)
        ok(name + ': 이용권 · 안내 · 저장', (ls(p, PASS) or {}).get('token') == TOKEN and toast(p) == '저장된 입력값과 이용권을 불러왔습니다.' and ls(p, FORM)['f']['ho'] == '1204', toast(p))
        ok(name + ': 390 넘침 0', ov(p) == 0, ov(p))
        if name.startswith('QR'):
            got = []; p.on('download', lambda x: got.append(x.suggested_filename))
            p.click('#btn-dl'); p.wait_for_timeout(5000)
            ok('복원한 값으로 서류 6종 내려받기', len(got) == 6, got)
        c.close()

    c = ctx(b); p = page(c)
    mk = lambda st, tok: p.evaluate('([s,t])=>SRResume.toHash(s,t)', [st, tok])
    pub = {'v': 1, 'p': 'land', 'kind': 'public', 'pub': 'lh', 'f': {'sName': '한국토지주택공사', 'jibun': '경기도 화성시 반월동 974', 'dong': '<img src=x onerror=alert(1)>'},
           'b': [{'name': '홍길동'}], 'lp': [{'jibun': f'경기도 화성시 반월동 {i}', 'cat': '대', 'area': '10'} for i in range(30)]}
    h_pub, h_bad, h_sale = mk(pub, TOKEN), mk(pub, BAD), mk({'f': {'jibun-address': {'v': 'x'}}, 'r': {'jibun': 'x'}}, TOKEN)
    p.evaluate('h=>{location.hash="r="+h}', h_pub); p.wait_for_timeout(500); d = dump(p)
    ok('열린 화면에 링크 붙여넣기: 그 외 · LH · 3종', (d['seller-kind'], d['_chip'], d['_docs']) == ('public', 'lh', '3종') and p.url == URL, d)
    ok('필지 상한 20 · 값은 글자로만', p.locator('#parcels .lf-row').count() == 20 and d['dong'].startswith('<img'))
    c.close()
    for h, tag, msg in ((h_bad, '만료 이용권: 입력값만 복원', '이용권은 확인하지 못했습니다'), (h_sale, '매매 링크: 거절', '대지권등기 서류 링크가 아닙니다'), ('zBROKEN', '잘린 링크: 안내', '읽지 못했습니다')):
        c = ctx(b); p = page(c, URL + '#r=' + h); p.wait_for_timeout(400)
        ok(tag, msg in toast(p) and p.url == URL and ls(p, PASS) is None and (p.input_value('#s-name') != '') == (h is h_bad), toast(p)); c.close()

    print('[4 ?pass= 만 있는 옛 링크]')
    c = ctx(b); p = page(c, URL + '?pass=' + quote(TOKEN)); p.wait_for_timeout(400)
    ok('이용권 확인 · 주소 정리', ls(p, PASS)['token'] == TOKEN and p.url == URL and '이용권을 확인했습니다' in toast(p), toast(p)); 
    ok('빈 입력은 링크에 담지 않음', p.input_value('#reissue-url') == URL + '?pass=' + quote(TOKEN), p.input_value('#reissue-url'))
    c.close()
    c = ctx(b); p = page(c); fill(p); src = dump(p); p.goto(URL + '?pass=' + quote(TOKEN)); p.wait_for_timeout(500)
    ok('같은 기기: 입력값 유지', dump(p) == src and '재발급 링크가 확인' in toast(p), toast(p)); c.close()

    print('[5 결제: 같은 창 이동 → 결제 완료 → 복귀]')
    c = ctx(b); p = page(c); fill(p); src = dump(p)
    p.evaluate('window.open=()=>null'); p.click('#btn-dl'); p.click('.srp-go[data-m="toss"]')
    p.wait_for_selector('.st-ok'); full = p.input_value('.re input')
    ok('결제 완료 화면 링크에 #r=', full.startswith(URL + '?pass=') and '#r=' in full, full)
    ok('QR 그려짐 · 초안 삭제', p.evaluate('document.getElementById("qrc").width>100') and ls(p, 'sr_resume_draft') is None)
    ok('결제 전 화면 복원값 대기 중', p.evaluate('k=>!!sessionStorage.getItem(k)', SNAP))
    p.click('a.btn'); p.wait_for_load_state('load'); p.wait_for_timeout(500); d = dump(p)
    ok('복귀: 모든 칸 동일 · 이용권 반영', d == src and '내려받기' in p.inner_text('#btn-dl'), {k: (src.get(k), d.get(k)) for k in src if src.get(k) != d.get(k)})
    ok('복귀: 재발급 링크에 입력값', '#r=' in p.input_value('#reissue-url'))
    c.close()
    c = ctx(b, 390, 844); p = page(c, full); p.wait_for_timeout(500)
    ok('결제 완료 링크를 다른 기기에서 열기', p.input_value('#p-jibun-2') == PARCELS[2][0] and ls(p, PASS)['token'] == TOKEN); c.close()

    print('[6 필지 20 · 넘침]')
    c = ctx(b); p = page(c); p.evaluate(GIVE_PASS, TOKEN)
    fill(p, [(f'경기도 평택시 고덕동 {100 + i * 7}-{i}', '대', str(1000 + i * 13.7)[:7]) for i in range(20)])
    p.reload(); p.wait_for_timeout(400); n = len(p.input_value('#reissue-url'))
    ok(f'20필지 링크 {n}자 — QR 한도(2,900자) 안', p.locator('#parcels .lf-row').count() == 20 and '#r=' in p.input_value('#reissue-url') and n < 2900, n)
    for w in (1440, 412, 390, 360, 320):
        p.set_viewport_size({'width': w, 'height': 844}); p.wait_for_timeout(100)
        ok(f'{w} 넘침 0', ov(p) == 0, ov(p))
        if w in (1440, 360):
            p.locator('#save-row').scroll_into_view_if_needed()
            p.screenshot(path=str(Path(tempfile.gettempdir()) / f'land_save_{w}.png'))
    c.close(); b.close()

ok('콘솔 · 페이지 오류 0', not errors, errors)
print(f'{len(fails)}건 실패' if fails else '전부 통과')
sys.exit(bool(fails))
