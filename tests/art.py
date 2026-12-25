"""检查插画组件的预览、换样、缓存与草稿图片。"""
from pathlib import Path
import json
from subprocess import run, check_output
from playwright.sync_api import sync_playwright

assets = Path('app/src/main/assets').resolve()
Path('.local/work').mkdir(exist_ok=True, parents=True)
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome')
    page = browser.new_page(viewport={'width':1280,'height':800})
    errors = []
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.route('https://editor.test/**', lambda r:r.fulfill(path=assets/r.request.url.split('/')[-1]))
    page.goto('https://editor.test/index.html')
    page.set_default_timeout(4000)
    def click(action):
        page.locator('[data-do="'+action+'"]').first.click()
    def snap(name):
        page.wait_for_timeout(250)
        page.screenshot(path='.local/work/'+name+'.png')
    page.wait_for_selector('.selected')
    pack=check_output(['node','scripts/resources.mjs','2','--stdout'],encoding='utf8')
    page.evaluate('pack=>loadPack(pack)',pack)
    assert page.evaluate('packVersion===2 && artCount()===64')
    print(page.evaluate('[catalog.length+themes.length+editions.length,componentTotal]'))
    click('market')
    snap('art-shop')
    click('artKind:all')
    assert page.locator('.item').count()==64
    page.evaluate('Promise.all(Array.from(document.querySelectorAll(".item img"),im=>im.decode()))')
    for w,h in [(390,800),(960,600),(1280,800)]:
        page.set_viewport_size({'width':w,'height':h})
        assert page.evaluate("Array.from(document.querySelectorAll('.item,.artGrid,.itemBar')).every(el=>el.scrollWidth<=el.clientWidth+1)")
    click('artSeries:school')
    snap('art-school')
    click('artKind:image')
    click('artSeries:all')
    snap('art-covers')
    click('artKind:line')
    snap('art-dividers')
    click('artKind:title')
    old=page.evaluate('current().text')
    click('swapPiece:1-hero')
    assert page.evaluate('current().text')==old
    click('undo')
    assert page.evaluate('!current().art')
    click('piece:2-hero')
    page.locator('.selected [data-key=text]').dblclick()
    page.keyboard.insert_text('校园')
    assert '校园' in page.evaluate('current().text')
    page.wait_for_timeout(450)
    page.reload()
    page.wait_for_selector('.selected')
    assert page.evaluate("doc.blocks.some(b=>b.art&&b.text.includes('校园'))")
    click('tab:themes')
    click('inspect:art2')
    click('create:art2')
    snap('art-pad')
    page.evaluate("""window.Yejian={paired:()=>true,draft:(action,body)=>{
        window.draftPayload=JSON.parse(body)
        draftResult(action,{media_id:'test'})
    }}""")
    click('sync')
    click('sendDraft')
    page.wait_for_function('!!window.draftPayload')
    payload=page.evaluate('window.draftPayload')
    assert len(payload['images'])==3 and payload['html'].count('src="yj:')==7
    assert 'data:' not in payload['html'] and 'contenteditable' not in payload['html']
    run(['node','tests/packet.mjs'],input=json.dumps(payload).encode(),check=True)
    assert not errors,errors
    print('PASS artwork, responsive picker, swap, undo, double tap, persistence, JPEG deduplication')
    browser.close()
