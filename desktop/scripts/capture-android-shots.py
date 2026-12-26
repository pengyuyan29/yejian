"""采集最新版 Android 平板端 (v0.9.4) 高清实景截图用于推文展示。"""
from pathlib import Path
from subprocess import check_output
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / "app/src/main/assets"
ART_DIR = ROOT / "dist/releases/art"
OUT = ROOT / "desktop/showcase"
OUT.mkdir(parents=True, exist_ok=True)


def run():
    pack = check_output(["node", "scripts/resources.mjs", "1", "--stdout"], cwd=ROOT, encoding="utf8")
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        ctx = browser.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=2)
        p = ctx.new_page()
        errors = []
        p.on("pageerror", lambda e: errors.append(str(e)))
        p.set_default_timeout(8000)

        def handle_route(r):
            url = r.request.url
            if "/art/" in url:
                name = url.split("/art/")[-1].split("?")[0]
                return r.fulfill(path=ART_DIR / name)
            name = url.split("/")[-1].split("?")[0] or "index.html"
            return r.fulfill(path=ASSETS / name)

        p.route("https://editor.test/**", handle_route)
        p.goto("https://editor.test/index.html")
        p.wait_for_selector(".selected")
        # Load latest resource pack so realistic art assets (Huabiao / Tiananmen / Festivals) are active
        p.evaluate("s => loadPack(s, false)", pack)
        p.wait_for_timeout(450)

        # 1. Android Tablet v0.9.4 main 3-column workbench (with 一键排版 & latest hover border)
        blk = p.locator("#paper .block").nth(2).bounding_box()
        if blk:
            p.mouse.move(blk["x"] + 80, blk["y"] + 20)
            p.wait_for_timeout(150)
        p.screenshot(path=str(OUT / "android-tablet-v094.png"))
        p.mouse.move(5, 5)

        # 2. Illustration Component Shop (插画组件馆 · 写实热加载专题)
        p.locator('[data-do="market"]').first.click()
        p.wait_for_selector("#dialog.market .artGrid .item")
        p.locator('[data-do="artKind:all"]').click()
        p.locator('[data-do="artSeries:national"]').click()
        p.wait_for_timeout(350)
        p.screenshot(path=str(OUT / "android-art-shop.png"))
        p.locator('[data-do="close"]').first.click()
        p.wait_for_timeout(150)

        # 3. Quick Format Studio (一键排版混搭工作台)
        p.locator('#bar [data-do="formatTool"]').click()
        p.wait_for_selector("#dialog.quickFmtSheet")
        p.wait_for_timeout(250)
        p.screenshot(path=str(OUT / "android-quick-format.png"))
        p.locator('[data-do="close"]').first.click()
        p.wait_for_timeout(150)

        # 4. Markdown Auto-Layout Studio (Markdown 双栏自动排版)
        p.locator('[data-do="macMenu:file"]').click()
        p.locator('#menuLayer [data-do="markdown"]').click()
        p.wait_for_selector("#mdInput")
        p.locator("#mdInput").fill(
            "# 页间 · 让公众号排版回归轻松\n\n"
            "## 离线也能随时动笔\n\n"
            "支持 **加粗**、*斜体*、`行内代码` 与列表自动转换，解析全程在设备本地完成。\n\n"
            "- 三栏液态玻璃工作台，双击原地编辑\n"
            "- 14 大原创与党建节日插画系列\n"
            "- 支持一键换肤与微信草稿箱直连\n\n"
            "> 把繁琐交给排版引擎，把专注留给文字本身。\n\n---\n\n"
            "## 多端协同的新可能\n\n"
            "平板随身创作，桌面端新增 **MCP 服务** 让 AI 直接帮你起稿与排版。"
        )
        p.wait_for_timeout(260)
        p.locator("#mdStyleBtn").click()
        p.locator('#menuLayer [data-do="mdStyle:tide"]').click()
        p.wait_for_timeout(350)
        p.screenshot(path=str(OUT / "android-markdown.png"))
        p.locator('[data-do="close"]').first.click()
        p.wait_for_timeout(150)

        # 5. 2D Color Studio (自由调色盘 + 六大色系)
        p.locator('[data-do="colorStudio"]').first.click()
        p.wait_for_selector("#dialog.colorStudio")
        p.wait_for_timeout(250)
        p.screenshot(path=str(OUT / "android-color-studio.png"))
        p.locator('[data-do="close"]').first.click()
        p.wait_for_timeout(150)

        # 6. Android Tablet narrow/portrait responsive view (820x1080) to show adaptive bottom bar
        p.set_viewport_size({"width": 820, "height": 1020})
        p.wait_for_timeout(250)
        p.screenshot(path=str(OUT / "android-tablet-portrait.png"))

        assert not errors, f"Page errors detected: {errors}"
        browser.close()
        print("OK: captured 6 latest Android Tablet v0.9.4 screenshots in", OUT)


if __name__ == "__main__":
    run()
