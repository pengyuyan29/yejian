"""用 Chrome 触屏模式验证平板抽屉、正文操作和软键盘避让。"""
from pathlib import Path

from playwright.sync_api import sync_playwright


ASSETS = Path(__file__).resolve().parents[1] / "app/src/main/assets"


def tap(page, container, action):
    page.locator(f'{container} [data-do="{action}"]').tap()


def check_canvas(page):
    # 触控工具和保存状态都应在正文滚动区域之外。
    overlaps = page.evaluate("""() => {
        const stage = $('stage').getBoundingClientRect()
        return Array.from(document.querySelectorAll('#mobile, #status, .blockQuickBar'))
          .filter(el => {
            const rect = el.getBoundingClientRect()
            return rect.width && rect.height && getComputedStyle(el).visibility !== 'hidden' &&
              Math.min(stage.right, rect.right) - Math.max(stage.left, rect.left) > 1 &&
              Math.min(stage.bottom, rect.bottom) - Math.max(stage.top, rect.top) > 1
          }).map(el => el.id || el.className)
    }""")
    assert not overlaps, (page.viewport_size, overlaps)


def check_drawers(page, width, height):
    mode = "dark" if width == 600 else "light"
    page.evaluate("mode => saveLocalAppearance({themeMode: mode}, false)", mode)
    assert page.evaluate("document.documentElement.dataset.mode") == mode
    page.set_viewport_size({"width": width, "height": height})
    page.locator("#mobile").wait_for()
    check_canvas(page)
    before = page.locator("#blocks .block").count()
    tap(page, "#mobile", "left")
    tap(page, "#library", "cat:text")
    tap(page, "#library", "add:0")
    page.locator("#veil").wait_for(state="hidden")
    assert page.locator("#blocks .block").count() == before + 1
    assert page.evaluate("current().kind === 'text' && current().variant === 0")

    tap(page, "#mobile", "right")
    tap(page, "#panel", "align:center")
    assert page.evaluate("current().align") == "center"
    page.locator("#veil").tap(position={"x": 20, "y": height // 2})
    page.locator("#veil").wait_for(state="hidden")
    assert not page.evaluate("document.body.matches('.left,.right')")

    tap(page, "#mobile", "left")
    page.locator("#veil").wait_for()
    page.set_viewport_size({"width": 1024, "height": 720})
    page.locator("body:not(.left):not(.right)").wait_for()
    page.set_viewport_size({"width": width, "height": height})
    page.locator("#veil").wait_for(state="hidden")
    print(f"PASS {width}x{height} {mode} 组件插入、样式调整、遮罩关闭和旋转")


def check_selection(page):
    page.set_viewport_size({"width": 1024, "height": 720})
    page.locator("#paper .articleTitle").tap()
    tap(page, "#panel", "themeColor:#278477")
    assert page.evaluate("doc.theme") == "#278477"
    assert page.locator("#paper .articleTitle.selected").count() == 1
    assert page.locator("#paper .block.selected").count() == 0
    assert page.locator('.blockQuickBar [data-do="del"]').count() == 0
    page.evaluate("saveLocalAppearance({themeMode: 'light'}, false)")
    page.evaluate("""() => {
        const d = makeDoc(-1)
        d.blocks = Array.from({length: 20}, (_, i) => ({...block('text', 0, '短段落 ' + i), space: 0}))
        openDoc(d)
    }""")
    fields = page.locator('#blocks [data-key="text"]')
    fields.nth(4).tap()
    assert page.evaluate("index") == 4
    assert page.locator("#paper .selected").count() == 1
    assert page.locator("#stage .blockQuickBar").count() == 0
    page.locator(".blockQuickBar").wait_for()
    check_canvas(page)
    fields.nth(3).tap()
    assert page.evaluate("index") == 3
    tap(page, ".blockQuickBar", "quickEditBlock")
    assert page.evaluate("document.activeElement.matches('.selected [data-key=text][contenteditable=true]')")
    page.keyboard.insert_text("已修改")
    assert page.evaluate("current().text") == "短段落 3已修改"
    assert page.evaluate("doc.blocks[4].text") == "短段落 4"
    print("PASS 修改主题色保留标题选择、相邻短段落选中、快捷编辑与输入")


def check_long_press(page):
    rect = page.locator('#blocks [data-key="text"]').nth(1).bounding_box()
    session = page.context.new_cdp_session(page)
    session.send("Input.dispatchTouchEvent", {
        "type": "touchStart",
        "touchPoints": [{"x": rect["x"] + 24, "y": rect["y"] + rect["height"] / 2}],
    })
    page.locator('#ctxLayer [data-do="copy"]').wait_for()
    session.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
    tap(page, "#ctxLayer", "copy")
    session.detach()
    assert page.evaluate("doc.blocks.length === 21 && index === 2 && current().text === '短段落 1'")
    print("PASS 长按松手后第一次轻点即可复制")


def check_mixed_blocks(page):
    page.evaluate("""() => {
        const d = makeDoc(-1)
        d.blocks = [block('grid', 0, '左图右文'), block('table')]
        openDoc(d)
    }""")
    page.locator('#blocks [data-key="text"]').tap()
    tap(page, ".blockQuickBar", "quickEditBlock")
    assert page.evaluate("$('finderOverlay').hidden && document.activeElement.dataset.key === 'text'")
    page.keyboard.insert_text("示例")
    assert page.evaluate("current().text") == "左图右文示例"

    page.locator('#blocks [data-key="cell-0-0"]').tap()
    original = page.evaluate("current().rows")
    tap(page, ".blockQuickBar", "copy")
    assert page.evaluate("index === 2 && doc.blocks.length === 3")
    tap(page, ".blockQuickBar", "quickEditBlock")
    assert page.evaluate("document.activeElement.dataset.key") == "cell-0-0"
    page.keyboard.insert_text("副本")
    assert page.evaluate("current().rows[0][0]") == original[0][0] + "副本"
    assert page.evaluate("doc.blocks[1].rows") == original
    print("PASS 图文组件编辑文字、表格复制后独立编辑")


def check_keyboard(page, quick_edit):
    page.set_viewport_size({"width": 1024, "height": 720})
    page.evaluate("""() => {
        const d = makeDoc(-1)
        d.blocks[0].text = '清晨的海岸还没有醒来。'.repeat(180)
        openDoc(d)
    }""")
    field = page.locator('#blocks [data-key="text"]')
    if quick_edit:
        tap(page, ".blockQuickBar", "quickEditBlock")
        offset = page.evaluate("current().text.length")
    else:
        rect = field.bounding_box()
        for _ in range(2):
            page.touchscreen.tap(rect["x"] + 50, rect["y"] + 40)
        offset = page.evaluate("getSelection().anchorOffset")
        assert 0 < offset < 100, offset
    page.locator("#blocks [contenteditable=true]:focus").wait_for()
    page.set_viewport_size({"width": 1024, "height": 340})
    page.evaluate("onAndroidImeChange(true)")
    # 等待输入法回调与滚动动画结束，在输入第一个字前检查光标。
    page.wait_for_timeout(900)
    bounds = field.evaluate("""(field, offset) => {
        const range = document.createRange()
        const start = Math.min(offset, field.textContent.length - 1)
        range.setStart(field.firstChild, start)
        range.setEnd(field.firstChild, start + 1)
        const caret = range.getBoundingClientRect()
        const stage = $('stage').getBoundingClientRect()
        return [stage.top, caret.top, caret.bottom, stage.bottom]
    }""", offset)
    assert bounds[0] <= bounds[1] < bounds[2] <= bounds[3], (offset, bounds)
    page.keyboard.insert_text("光标")
    assert page.evaluate("current().text.indexOf('光标')") == offset
    page.evaluate("onAndroidImeChange(false)")
    print(f"PASS 软键盘弹出后长段落第 {offset} 字处可见，输入位置正确")


def run(page):
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route("https://editor.test/**", lambda route: route.fulfill(
        path=ASSETS / route.request.url.removeprefix("https://editor.test/")
    ))
    page.goto("https://editor.test/index.html")
    page.set_default_timeout(5000)
    page.wait_for_selector("#blocks .block")
    for size in [(800, 1024), (600, 860)]:
        check_drawers(page, *size)
    check_selection(page)
    check_long_press(page)
    check_mixed_blocks(page)
    check_keyboard(page, quick_edit=False)
    check_keyboard(page, quick_edit=True)
    assert not errors, errors


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        run(browser.new_page(viewport={"width": 800, "height": 1024}, has_touch=True, is_mobile=True))
        browser.close()
