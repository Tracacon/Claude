"""Messe-QR mit 500 simulierten HTTP-Einstiegen und einem Browser-Scan, ausschließlich lokaler Test-Mock.
Kein echter KI-Aufruf. MOCK_MESSE_SCAN=1 beim mock_supabase.py, Test-App wie guest_scan_flow.py.
"""
import os, sys, tempfile, re, concurrent.futures, urllib.request, http.cookiejar
from PIL import Image
from playwright.sync_api import expect, sync_playwright
BASE=sys.argv[1] if len(sys.argv)>1 else 'http://localhost:3005'
assert re.match(r'^http://(?:localhost|127\.0\.0\.1):\d+$',BASE), 'Nur lokaler Testserver!'
CODE='m'*32
URL=BASE+'/de/preis?messe='+CODE
photo=os.path.join(tempfile.mkdtemp(),'card.jpg')
Image.new('RGB',(900,1260),(180,70,100)).save(photo,'JPEG')
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROME_PATH','/usr/bin/chromium'), args=['--no-sandbox','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream'])
    ctx=browser.new_context(viewport={'width':390,'height':844},locale='de-DE',permissions=['camera'],has_touch=True)
    page=ctx.new_page()
    sample={}
    def capture(req):
        if req.method=='POST' and req.url.endswith('/scannen/messe') and req.headers.get('next-action') and req.post_data_buffer and b'filename=' in req.post_data_buffer:
            sample.update(body=req.post_data_buffer,headers={k:v for k,v in req.headers.items() if k in ('next-action','content-type','next-router-state-tree','accept','origin')})
    page.on('request',capture)
    page.goto(URL); expect(page).to_have_url(re.compile(r'/de/scannen/messe$'))
    expect(page.get_by_text('Heute kostenlos. Ohne Konto.')).to_be_visible()
    assert [c for c in ctx.cookies() if c['name']=='tc_messe_scan' and c['httpOnly']]
    page.get_by_role('button',name='Jetzt Karte scannen').click()
    dialog=page.get_by_role('dialog',name='Preis-Check'); dialog.get_by_role('button',name='Pause').click()
    dialog.locator('input[type=file][capture]').set_input_files([photo])
    expect(page.get_by_text('Marco',exact=True)).to_be_visible(timeout=20000)
    page.get_by_role('group',name='Welche Ausgabe ist es?').get_by_role('button',name='Alternate Art').click()
    page.get_by_label('Zustand').select_option('near_mint')
    page.get_by_role('button',name='Cardmarket-Link anzeigen').click()
    expect(page.get_by_test_id('price-result').get_by_role('link',name='Bei Cardmarket ansehen')).to_be_visible()
    assert not [c for c in ctx.cookies() if c['name']=='tc_gast_scan'], 'Messe-Scans belasten nicht Gastkonto'
    page.get_by_role('button',name='Nächste Karte').click()
    expect(page.get_by_role('dialog',name='Preis-Check')).to_be_visible()
    fresh=browser.new_context(viewport={'width':390,'height':844}); alt=fresh.new_page()
    alt.goto(BASE+'/de/preis?messe='+'x'*32); expect(alt).to_have_url(re.compile(r'/de/scannen/einstieg$'))
    expect(alt.get_by_test_id('guest-left')).to_have_text('Noch 10 Gratis-Scans, ohne Konto')
    alt.goto(BASE+'/de/scannen/messe'); expect(alt.get_by_text('Der Messe-Preischeck ist derzeit nicht freigeschaltet.',exact=False)).to_be_visible()
    browser.close()
assert sample.get('body') and sample['headers'].get('next-action'), 'Kein Test-Scan-Request erfasst'
print('PASS: Messe-QR -> Scanner -> erkannte Karte -> Cardmarket-Link; getrenntes Gastkontingent und ungültiger QR')
# Exercise real HTTP path on localhost with 500 distinct cookies. Limit worker threads to 25; DB-logic test is separate.
def entry(i):
    jar=http.cookiejar.CookieJar(http.cookiejar.DefaultCookiePolicy(secure_protocols=("https","wss","http"))); opener=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
    with opener.open(URL,timeout=90) as r:
        body=r.read(); active=r.status==200 and r.url.endswith('/scannen/messe') and any(c.name=='tc_messe_scan' for c in jar) and b'Der Messe-Preischeck ist derzeit nicht freigeschaltet' not in body
    if not active: return False
    # Replay only the synthetic upload to the loopback test app; each visitor has a separate cookie.
    req=urllib.request.Request(BASE+'/de/scannen/messe',data=sample['body'],headers=sample['headers'],method='POST')
    with opener.open(req,timeout=90) as r:
        return r.status==200 and b'Marco' in r.read()
with concurrent.futures.ThreadPoolExecutor(max_workers=25) as pool:
    results=list(pool.map(entry,range(500)))
assert all(results),f'{sum(results)}/500 entries'
print('PASS: 500/500 synthetische QR-Einstiege und Scan-Requests mit maximal 25 gleichzeitig laufenden HTTP-Clients auf lokalem Mock')
