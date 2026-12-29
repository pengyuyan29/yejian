"""使用本机 Chrome 验证编辑器与微信页面适配逻辑。"""
from pathlib import Path
from subprocess import check_output
from playwright.sync_api import sync_playwright

ASSETS = Path(__file__).resolve().parents[1] / "app/src/main/assets"


def run(p):
    Path(".local/work").mkdir(parents=True,exist_ok=True)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.set_default_timeout(5000)
    art_dir = ASSETS.parents[3] / "dist/releases/art"
    p.route(
        "https://editor.test/**",
        lambda r: r.fulfill(
            path=(art_dir / r.request.url.split("/art/")[-1])
            if "/art/" in r.request.url
            else (ASSETS / r.request.url.split("/")[-1])
        ),
    )
    p.goto("https://editor.test/index.html", timeout=15000)
    p.wait_for_selector(".selected")
    click = lambda key: p.locator('[data-do="' + key + '"]').first.click()
    count = lambda: p.locator(".block").count()
    n = count()
    click("copy")
    assert count() == n + 1
    click("del")
    assert count() == n
    click("undo")
    assert count() == n + 1
    click("redo")
    assert count() == n
    click("cat:grid")
    click("add:2")
    assert p.locator(".selected [data-key]").count() == 2
    click("up")
    click("down")
    click("align:center")
    click("themeColor:#278477")
    p.locator(".articleTitle").click()
    assert p.locator(".articleTitle").get_attribute("contenteditable")=="false"
    p.wait_for_timeout(450)
    p.locator(".articleTitle").dblclick()
    p.locator(".articleTitle").fill("排版测试 <tag>")
    p.locator("[data-key=other]").dblclick()
    p.locator(".selected [data-key=other]").fill("正文 & 符号")
    p.wait_for_timeout(450)
    p.reload()
    p.wait_for_selector(".selected")
    assert p.locator(".articleTitle").inner_text() == "排版测试 <tag>"
    assert p.locator("[data-key=other]").inner_text() == "正文 & 符号"
    assert p.evaluate("doc.theme") == "#278477"
    click("preview")
    assert p.locator(".preview").get_by_text("正文 & 符号").count() == 1
    assert p.evaluate("document.getElementById('dialog').getBoundingClientRect().bottom<=innerHeight")
    click("close")
    click("macMenu:app")
    click("appearance")
    p.locator("[data-range=opacity]").fill("68")
    assert p.evaluate("localStorage.opacity") == "68"
    click("reset")
    click("close")
    click("tab:themes")
    click("inspect:base1")
    click("create:base1")
    assert p.locator(".articleTitle").inner_text().startswith("去山里")
    click("macMenu:file")
    click("docs")
    p.wait_for_selector(".doc")
    assert p.locator(".doc").count() == 2
    p.locator("#findDoc").fill("排版测试")
    assert p.locator(".doc").count() == 1
    p.locator("#findDoc").fill("")
    p.screenshot(path=".local/work/cards.png")
    click("close")
    click("tab:themes")
    click("inspect:0")
    click("apply:0")
    before=p.evaluate("output(doc)")
    p.wait_for_timeout(450)
    pack=check_output(["node","scripts/resources.mjs","1","--stdout"],cwd=ASSETS.parents[3], encoding="utf8")
    p.evaluate("s=>loadPack(s)",pack)
    assert p.evaluate("packVersion")==1
    assert p.evaluate("output(doc)")==before
    p.reload()
    p.wait_for_selector(".selected")
    assert p.evaluate("packVersion")==1 and p.evaluate("output(doc)")==before
    p.evaluate("s=>{const p=JSON.parse(s);p.version=2;p.themes[0].h2WrapOpen='<script>';loadPack(JSON.stringify(p))}",pack)
    assert p.evaluate("packVersion")==1
    print("PASS card search, double tap, cached updates, previous styles, invalid pack")
    print(p.evaluate("()=>[catalog.length+themes.length,componentTotal]"))
    click("tab:themes")
    click("filter:原创")
    click("inspect:28")
    p.screenshot(path=".local/work/layout.png")
    click("apply:28")
    p.wait_for_timeout(500)
    hot_before=p.evaluate("output(doc)")
    p.evaluate("s=>{const p=JSON.parse(s);p.version=2;p.themes.splice(28);loadPack(JSON.stringify(p))}",pack)
    assert p.evaluate("packVersion")==2 and p.evaluate("output(doc)")==hot_before
    p.reload()
    p.wait_for_selector(".selected")
    assert p.evaluate("packVersion")==2 and p.evaluate("output(doc)")==hot_before
    print("PASS cached article after its theme was removed")
    click("tab:themes")
    click("tab:parts")
    # Verify top-bar Components & Templates menus (categorized parts including image + filtered templates)
    click("macMenu:parts")
    click("menuCat:image")
    assert p.locator('#menuLayer [data-do="addKind:image:0"]').count() == 1
    assert p.locator('#menuLayer [data-do="addKind:image:3"]').count() == 1
    click("menuCat:quote")
    before_cnt = count()
    click("addKind:quote:1")
    assert count() == before_cnt + 1
    click("macMenu:themes")
    click("menuFilter:插画")
    assert p.locator('#menuLayer [data-do="inspect:art8"]').count() == 1
    p.locator('#menuLayer [data-do="inspect:art8"]').click()
    assert "红心向党" in p.locator("#dialog .heading").inner_text()
    click("close")
    # Verify top-bar Insert menu: macOS Finder file picker (image + document) & editable native Table
    click("macMenu:insert")
    click("quickAdd:image")
    p.wait_for_selector("#finderDialog .finderChrome")
    assert p.locator("#finderDialog .finderTile").count() >= 3
    click("finder:variant:1")
    before_img = count()
    p.locator('#finderDialog [data-do="finder:confirm"]').click()
    assert count() == before_img + 1
    assert p.evaluate("current().kind === 'image' && current().variant === 1")
    click("macMenu:insert")
    click("insertTable")
    p.wait_for_selector("#dialog.macWindow .macChrome .trafficLights .tlRed")
    p.wait_for_selector("#dialog .tbGrid")
    click("tablePreset:compare")
    click("tableVariant:1")
    before_tbl = count()
    click("confirmTable")
    assert count() == before_tbl + 1
    assert p.evaluate("current().kind === 'table' && current().rows.length === 4 && current().rows[0].length === 3")
    click("tableOp:addRow")
    assert p.evaluate("current().rows.length === 5")
    click("tableOp:addCol")
    assert p.evaluate("current().rows[0].length === 4")
    p.locator('.selected [data-key="cell-0-0"]').dblclick()
    p.locator('.selected [data-key="cell-0-0"]').fill("评估项")
    assert p.evaluate("current().rows[0][0]") == "评估项"
    # Verify Android in-window local storage browsing (no external SAF jump)
    p.evaluate("""() => {
      window.__fsGranted = false
      window.Yejian = {
        hasStoragePermission: () => window.__fsGranted,
        requestStoragePermission: () => { window.__fsGranted = true; window.onFinderStoragePermission(true) },
        listLocalDir: (rel, mode, q) => JSON.stringify(
          !window.__fsGranted
            ? { granted: false, rootName: '本机存储', path: '', parent: '', shortcuts: [], dirs: [], files: [] }
            : rel === 'Download'
              ? {
                  granted: true, rootName: '本机存储', path: 'Download', parent: '',
                  shortcuts: [{ path: '', name: '内部存储' }, { path: 'Download', name: '下载' }],
                  dirs: [],
                  files: [{ id: 'fs:Download/demo.md', relPath: 'Download/demo.md', name: 'demo.md', source: 'Download', size: 42, date: Date.now(), ext: 'md', isDir: false }]
                }
              : {
                  granted: true, rootName: '本机存储', path: '', parent: '',
                  shortcuts: [{ path: '', name: '内部存储' }, { path: 'Download', name: '下载' }],
                  dirs: [{ id: 'fsdir:Download', relPath: 'Download', name: 'Download', date: Date.now(), count: 1, isDir: true }],
                  files: []
                }
        ),
        readLocalText: (rel) => JSON.stringify({ ok: true, text: '# 本机文档标题\\n\\n直接读取本机存储内容。', size: 42 }),
        listMedia: () => JSON.stringify({ granted: false, buckets: [], items: [] }),
        hasMediaPermission: () => false,
        requestMediaPermission: () => {},
      }
    }""")
    click("macMenu:insert")
    click("insertDoc")
    p.wait_for_selector("#finderDialog .finderChrome")
    assert p.locator('#finderDialog [data-do="finder:system"]').count() == 0
    click("finder:loc:fs:")
    p.wait_for_selector('#finderDialog [data-do="finder:grantStorage"]')
    click("finder:grantStorage")
    p.wait_for_selector('#finderDialog [data-do="finder:openDir:Download"]')
    click("finder:openDir:Download")
    p.wait_for_selector("#finderDialog .finderPathBar")
    assert "直接读取本机存储内容" in p.locator("#finderDialog .finderPreviewDoc").inner_text()
    p.locator('#finderDialog [data-do="finder:confirm"]').click()
    p.wait_for_selector("#mdInput")
    assert "本机文档标题" in p.locator("#mdInput").input_value()
    click("close")
    p.evaluate("delete window.Yejian")
    # Verify right-click context menu on style card (insert / apply to all titles) + canvas block
    click("tab:parts")
    click("cat:title")
    p.locator('#library [data-do="add:2"]').first.click(button="right")
    p.wait_for_selector("#ctxLayer .contextMenu")
    assert p.locator('#ctxLayer [data-do="ctxApplyAll:base:title:2"]').count() == 1
    p.locator('#ctxLayer [data-do="ctxApplyAll:base:title:2"]').click()
    assert p.evaluate("doc.blocks.filter(b => b.kind === 'title').every(b => b.variant === 2 && !b.skin && !b.art)")
    p.locator('#paper .block').first.click(button="right")
    p.wait_for_selector("#ctxLayer .contextMenu")
    assert p.locator('#ctxLayer [data-do="formatTool"]').count() == 1
    p.keyboard.press("Escape")
    p.locator("#ctxLayer").wait_for(state="hidden")
    # Verify top-bar Quick Format studio with mix-and-match dropdowns (templates + skins + illustrated + base)
    p.locator('#bar [data-do="formatTool"]').click()
    p.wait_for_selector("#dialog.quickFmtSheet")
    click("openQfMenu:titleStyle")
    p.wait_for_selector("#menuLayer .popoverMenu")
    p.locator('#menuLayer [data-do="qfPick:titleStyle:art:0-badge"]').click()
    click("openQfMenu:imageStyle")
    p.locator('#menuLayer [data-do="qfPick:imageStyle:base:1"]').click()
    click("openQfMenu:imageRadius")
    p.locator('#menuLayer [data-do="qfPick:imageRadius:16"]').click()
    click("openQfMenu:textStyle")
    p.locator('#menuLayer [data-do="qfPick:textStyle:art:0-body"]').click()
    click("openQfMenu:textIndent")
    p.locator('#menuLayer [data-do="qfPick:textIndent:on"]').click()
    click("runFormat")
    assert p.evaluate("doc.blocks.filter(b => b.kind === 'title').every(b => b.art && b.art.type === 'badge')")
    assert p.evaluate("doc.blocks.filter(b => b.kind === 'image').every(b => !b.art && b.variant === 1 && b.radius === 16)")
    assert p.evaluate("doc.blocks.filter(b => b.kind === 'text').every(b => b.art && b.art.type === 'body' && b.indent === true)")
    # Verify consecutive text paragraphs merge into ONE continuous body frame (no repeated emblem/border slicing)
    p.evaluate("""() => {
      const idx = doc.blocks.findIndex(b => b.kind === 'text')
      const extra = { ...doc.blocks[idx], id: uid(), text: '第二段紧接在第一段后面，应连续显示在同一个正文框内。', art: { ...doc.blocks[idx].art } }
      doc.blocks.splice(idx + 1, 0, extra)
      renderAll()
    }""")
    assert p.locator("#paper .block.flow-first").count() == 1
    assert p.locator("#paper .block.flow-last").count() == 1
    assert p.evaluate("document.querySelector('#paper .block.flow-first').style.marginBottom === '0px'")
    assert p.evaluate("document.querySelector('#paper .block.flow-last img') === null")
    # Verify real mouse hover tracking (.is-hover on canvas block & menu item)
    blk_box = p.locator("#paper .block").nth(2).bounding_box()
    p.mouse.move(blk_box["x"] + 30, blk_box["y"] + 15)
    assert p.locator("#paper .block.is-hover").count() == 1
    click("macMenu:edit")
    item_box = p.locator("#menuLayer .menuItem").first.bounding_box()
    p.mouse.move(item_box["x"] + 30, item_box["y"] + 15)
    assert p.locator("#menuLayer .menuItem.is-hover").count() == 1
    p.keyboard.press("Escape")
    click("undo")
    click("tab:parts")
    for w,h in [(960,600),(820,1180),(390,810),(1280,752)]:
        p.set_viewport_size({"width":w,"height":h})
        assert p.evaluate("document.body.scrollWidth<=innerWidth")
        if w<960:
            click("left")
            click("cat:text")
            click("add:2")
            click("right")
            click("toggle:italic")
            p.keyboard.press("Escape")
    # 对照编辑器中的原组件，验证自检、合并边界和发送前拦截。
    p.evaluate("act('draftReview')")
    p.wait_for_function("document.querySelector('#draftReview').textContent.includes('/20000')")
    click("close")
    p.evaluate(r"""async () => {
        const cover = 'data:image/jpeg;base64,/9j/2Q=='
        const blocks = Array.from({length:100}, (_,i) => block('text',0,'第'+i+'段 & 测试'))
        blocks[30].space = 27
        blocks[50].bold = true
        blocks.splice(80, 0, block('quote',0,'引用'))
        const article = {title:'文稿', theme:'#313944', blocks}
        const before = JSON.stringify(article)
        const result = JSON.parse(await buildDraftPayload(article,cover,'',''))
        if (before !== JSON.stringify(article)) throw Error('自检改动了原文')
        const html = result.html
        if ((html.match(/font-size:/g)||[]).length !== 5 || !html.includes('padding:0 0 27px') ||
            !html.includes('第99段 &amp; 测试') || !html.includes('引用')) throw Error('正文合并边界有误')
        const photo = block('image',0)
        photo.src = cover
        const text = block('text',0,'甲'.repeat(19500))
        const heavy = {...article, blocks:[text,photo,photo]}
        const light = {...article, blocks:[block('text',0,'正常'),photo]}
        const items = [heavy,light].map(doc=>({doc,coverSrc:cover,status:'pending'}))
        batchSyncState = {items, author:'', doneCount:0}
        renderBatchSyncDialog()
        const packets = []
        window.Yejian = {draft: (a,json)=>{packets.push(json); draftResult(a,{media_id:'test'})}}
        window.checkPackets = () => packets.length
    }""")
    p.wait_for_function("document.querySelector('[data-do=batchSyncRun]').innerText.includes('1 篇')")
    assert '20000' in p.locator('.batchRowInfo small').first.inner_text()
    assert p.evaluate('checkPackets()') == 0
    p.evaluate("runBatchSync()")
    assert p.evaluate('checkPackets()') == 1
    click("close")
    print("PASS 本地自检、正文样式共享、重复图片链接计数和批量拦截")
    p.evaluate("""window.Yejian={
        paired:()=>!!window.saved,
        setSyncServer:url=>window.mockHost=url,
        getSyncServer:()=>window.mockHost,
        prepare:json=>window.packet=JSON.parse(json),
        draft:(action,body)=>{
            if(action==='check'){window.saved=true; draftResult(action,{count:3,account:'1234'})}
            if(action==='send'){window.draftPayload=JSON.parse(body); draftResult(action,{media_id:'draft-unit-1'})}
        }
    }""")
    click("sync")
    p.locator("#syncServerUrl").fill("https://sync.test")
    p.locator("#pairKey").fill("F"*40)
    click("checkDraft")
    assert "3 篇" in p.locator("#draftStatus").inner_text()
    p.locator('#dialog [data-do="sync"]').click()
    p.locator("#author").fill("页间")
    p.locator("#intro").fill("摘录：测试。")
    click("sendDraft")
    p.wait_for_selector('#dialog input[value="draft-unit-1"]')
    payload=p.evaluate("window.draftPayload")
    assert payload["author"]=="页间" and payload["cover"]==0
    assert 'src="yj:0"' in payload["html"] and 'data:image' not in payload["html"]
    assert payload['images'][0].startswith('/9j/')
    import json,subprocess
    subprocess.run(["node","tests/packet.mjs"],input=json.dumps(payload).encode(),check=True)
    click("close")
    click("sync")
    click("connect")
    assert p.locator("#syncServerUrl").input_value() == "https://sync.test"
    # 连接设置使用自建服务，旧版网页同步的兼容逻辑通过动作入口单独验证。
    p.evaluate("act('legacy')")
    for _ in range(30):
        if p.evaluate("!!window.packet"):
            break
        p.wait_for_timeout(100)
    assert p.evaluate("!!window.packet"),p.locator("#toast").text_content()
    packet=p.evaluate("packet")
    assert 'data:image/jpeg;base64,' in packet["html"]
    assert 'contenteditable' not in packet["html"]
    print("PASS editor, persistence, layouts, preview, template, image encoding")
    script=(ASSETS/"wechat.js").read_text(encoding="utf-8")
    p.route("https://mmbiz.qpic.cn/**", lambda r: r.abort())
    p.route("https://mock.test/",lambda r: r.fulfill(body="<body></body>",content_type="text/html"))
    p.goto("https://mock.test/")
    for mode in ["ok","occupied","missing","image_error","reject"]:
        p.set_content('<input id="title"><div style="min-height:70px" class="ProseMirror" contenteditable="true"></div>')
        p.evaluate("""([packet, mode])=>{
            window.__yjData=JSON.stringify(packet)
            const body=document.querySelector('.ProseMirror')
            if(mode==='occupied')body.textContent='已有正文'
            window.__MP_Editor_JSAPI__=mode==='missing'?null:{invoke:o=>{
                if(mode==='reject'){o.errCb();return}
                body.innerHTML=o.apiParam.content
                o.sucCb()
            }}
            body.onpaste=e=>{
                e.preventDefault()
                if(mode==='image_error')return
                if(e.clipboardData.files.length===1){window.__imgN=(window.__imgN||0)+1;body.insertAdjacentHTML('beforeend','<img src="https://mmbiz.qpic.cn/test-'+window.__imgN+'">')}
            }
            if(!window.oldTimeout)window.oldTimeout=window.setTimeout
            window.setTimeout=(cb,t)=>window.oldTimeout(cb,t===250||t===500?1:t)
        }""",[packet,mode])
        p.evaluate("()=>{"+script+"}")
        p.wait_for_function("!window.__yjState.startsWith('…')")
        result=p.evaluate("window.__yjState")
        if mode=="ok":
            assert result.startswith("已写入"), result
            assert p.locator("#title").input_value()==packet["title"]
            assert "data:image" not in p.locator(".ProseMirror").inner_html()
        else:
            assert not result.startswith("已写入"),result
            assert not p.locator("#title").input_value()
            if mode=="occupied":
                assert p.locator(".ProseMirror").inner_text()=="已有正文"
        print("PASS mock:",mode)
    assert not errors,errors


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel="chrome")
        run(browser.new_page(viewport={"width":1280,"height":752}))
        browser.close()
