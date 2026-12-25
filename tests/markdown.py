"""验证新段落、Markdown 导入、预览和微信草稿输出。"""
from playwright.sync_api import sync_playwright
from pathlib import Path
import json,subprocess

assets = Path('app/src/main/assets').resolve()
work=Path('.local/work')
work.mkdir(exist_ok=True,parents=True)
source="""# 春日来信

## 走进春天

春风吹过**田野**，遇见 *花朵* 和 `文字`。

> 听一听春天的声音。

1. 去郊外
2. 写手记

- [x] 完成

---

|日期|地点|
|---|---|
|周五|操场|

```
<img src=x onerror=alert(1)>
```

![图片](https://example.org/a.jpg)
"""
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chrome')
    p=browser.new_page(viewport={'width':1280,'height':800})
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.route('https://editor.test/**',lambda r:r.fulfill(path=assets/r.request.url.split('/')[-1]))
    p.goto('https://editor.test/index.html')
    p.set_default_timeout(3500)
    click=lambda k:p.locator('[data-do="'+k+'"]').first.click()
    ev=p.evaluate
    p.wait_for_selector('.selected')
    click('macMenu:file')
    click('new')
    click('macMenu:edit')
    click('paragraph')
    p.keyboard.insert_text('第一段第三段')
    p.keyboard.press('Home')
    for i in range(3):p.keyboard.press('ArrowRight')
    p.keyboard.press('Enter')
    assert ev('current().text')=='第三段',ev('doc.blocks.map(b=>b.text)')
    p.keyboard.insert_text('第二段')
    p.keyboard.press('Enter')
    assert ev('doc.blocks.map(b=>b.text)')[:3]==['第一段','第二段','第三段']
    click('appendText')
    p.keyboard.insert_text('末段')
    assert ev('doc.blocks.at(-1).text')=='末段'
    click('undo')
    assert ev('doc.blocks.at(-1).text')==''
    click('undo')
    assert ev('doc.blocks.length')==4
    click('cat:text')
    click('macMenu:edit')
    click('paragraph')
    p.keyboard.insert_text('试试')
    assert ev('current().text')=='试试'
    click('macMenu:color')
    click('setScheme:vivid')
    click('themeColor:#6b49bc')
    assert ev('doc.theme')=='#6b49bc'
    click('macMenu:file')
    click('markdown')
    p.locator('#markdownFile').set_input_files({'name':'春日.md','mimeType':'text/markdown','buffer':source.encode()})
    p.wait_for_selector('#mdPreview h2')
    assert p.locator('select').count() == 0
    click('openMdStyle')
    p.wait_for_selector('.popoverMenu')
    click('mdStyle:bloom')
    assert p.locator('#mdStyleBtn').get_attribute('data-value') == 'bloom'
    p.screenshot(path=work/'markdown.png')
    assert ev("!$('mdPreview').innerHTML.includes('https://example.org')")
    click('mdNew')
    assert ev('doc.title')=='春日来信'
    assert ev('doc.blocks[0].art.motif')=='bloom'
    assert ev('doc.blocks[1].text')=='春风吹过田野，遇见 花朵 和 文字。'
    assert ev('doc.blocks[1].runs.length')==3
    assert ev("doc.blocks.some(b=>b.text.includes('☑'))")
    assert ev("doc.blocks.some(b=>b.text.includes('操场'))")
    assert ev("doc.blocks.some(b=>b.kind==='line')")
    p.wait_for_timeout(450)
    p.reload()
    p.wait_for_selector('.selected')
    assert ev('doc.blocks[1].runs.length')==3
    p.screenshot(path=work/'release.png')
    click('piece:0-hero')
    ev("""window.Yejian={paired:()=>true,draft:(action,body)=>{
     window.draftPayload=JSON.parse(body)
     draftResult(action,{media_id:'test'})}}""")
    ev("usePiece('2-frame',false)")
    click('sync')
    click('sendDraft')
    p.wait_for_function('!!window.draftPayload')
    payload=ev('window.draftPayload')
    assert '<img src=x' not in payload['html'] and 'font-weight:700">田野' in payload['html']
    subprocess.run(['node','tests/packet.mjs'],input=json.dumps(payload).encode(),check=True)
    click('close')
    click('macMenu:file')
    click('new')
    p.locator('.block [data-key=text]').dblclick()
    def paste(text):
        ev("""text=>{let data=new DataTransfer();data.setData('text/plain',text);document.activeElement.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}))}""",text)
    paste('# 测试一下\n\n一段\n\n二段')
    click('mdInsert')
    assert ev('doc.blocks.map(b=>b.text)')==['一段','二段']
    click('undo')
    assert ev("doc.title===''&&doc.blocks.length===1")
    p.locator('.block [data-key=text]').dblclick()
    paste('**原文**')
    click('mdPlain')
    assert ev("current().text")=='**原文**'
    click('macMenu:file')
    click('markdown')
    click('mdInsert')
    assert ev("current().text")=='原文'
    for w,h in [(1280,752),(960,600),(820,1180),(650,420),(390,810),(360,740)]:
        p.set_viewport_size({'width':w,'height':h})
        assert ev("document.body.scrollWidth<=innerWidth"),(w,ev('document.body.scrollWidth'))
        click('macMenu:file')
        click('markdown')
        click('mdExample')
        assert ev("$('dialog').getBoundingClientRect().right<=innerWidth")
        click('close')
    assert not errors,errors
    print("PASS paragraph split, insert, append, undo, colors, file, paste, Markdown, layout, draft")
    browser.close()
