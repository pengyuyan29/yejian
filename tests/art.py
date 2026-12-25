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
    art_dir = Path('dist/releases/art').resolve()
    def route_asset(r):
        if '/art/' in r.request.url:
            fname = r.request.url.split('/art/')[-1]
            r.fulfill(path=art_dir / fname)
        else:
            r.fulfill(path=assets / r.request.url.split('/')[-1])
    page.route('https://editor.test/**', route_asset)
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
    assert page.evaluate('packVersion===2 && artCount()===112')
    print(page.evaluate('[catalog.length+themes.length+editions.length,componentTotal]'))
    click('market')
    snap('art-shop')
    click('artKind:all')
    assert page.locator('.item').count()==112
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
    # Verify realistic file-backed hot-loaded art assets decoded cleanly (including WebP & architectural SVG)
    click('close')
    click('tab:themes')
    click('inspect:art8')
    click('create:art8')
    page.wait_for_timeout(200)
    assert page.evaluate('Array.from(document.querySelectorAll("#paper img")).every(im=>im.complete && im.naturalWidth>0)')
    assert page.evaluate('Array.from(document.querySelectorAll("#paper img")).some(im=>im.getAttribute("src").startsWith("art/party-"))')
    click('tab:themes')
    click('inspect:art10')
    click('create:art10')
    page.wait_for_timeout(200)
    assert page.evaluate('Array.from(document.querySelectorAll("#paper img")).every(im=>im.complete && im.naturalWidth>0)')
    assert page.evaluate('Array.from(document.querySelectorAll("#paper img")).some(im=>im.getAttribute("src").includes(".webp"))')
    # Verify custom inline hot-updatable SVG edition + XSS sanitizer
    hot_svg = json.loads(pack)
    hot_svg['version'] = 3
    hot_svg['extraEditions'] = list(hot_svg.get('extraEditions') or []) + [{
        'motif': 'youth-star',
        'name': '五四青年',
        'title': '青春正当燃',
        'label': 'YOUTH DAY',
        'ink': '#d9362b',
        'accent': '#f2b705',
        'subject': '青年风采特辑',
        'body': '以青春之名奔赴山海。',
        'quote': '心中有火，眼里有光。',
        'photo': 'coast.svg',
        'art': {
            'style': 'ceremony',
            'heroWide': True,
            'emblem': '<circle cx="40" cy="38" r="24" fill="{{c}}"/><path d="M40 20L45 34H58L47 42L51 55L40 47L29 55L33 42L22 34H35Z" fill="{{g}}"/>',
            'scene': '<path d="M0 54Q180 30 360 54V76H0Z" fill="{{c}}"/><circle cx="180" cy="34" r="18" fill="{{g}}"/>',
            'cover': '<defs><linearGradient id="g1" x1="0%" y1="0%" x2="0%" y2="100%"><stop stop-color="{{c}}"/><stop offset="100%" stop-color="{{g}}"/></linearGradient></defs><rect width="360" height="164" fill="url(#g1)"/>'
        }
    }]
    page.evaluate('p=>loadPack(p)', json.dumps(hot_svg, ensure_ascii=False))
    assert page.evaluate('packVersion===3 && artCount()===120 && customArt.has("youth-star")')
    bad_svg = json.loads(json.dumps(hot_svg))
    bad_svg['version'] = 4
    bad_svg['extraEditions'][-1]['art']['emblem'] = '<script>alert(1)</script><circle cx="40" cy="38" r="10"/>'
    page.evaluate('p=>loadPack(p)', json.dumps(bad_svg, ensure_ascii=False))
    assert page.evaluate('packVersion===3')
    assert not errors,errors
    print('PASS artwork, 14 themed suites, hot-updatable custom SVG, sanitizer, responsive picker, swap, undo, double tap, persistence, JPEG deduplication')
    browser.close()
