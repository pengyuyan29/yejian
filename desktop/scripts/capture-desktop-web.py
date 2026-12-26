"""启动真实桌面端服务器 (desktop/launcher.mjs --server-only) 并通过 Chrome 采集 2x 高清桌面端实景截图。"""
import os
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
DESKTOP = ROOT / "desktop"
OUT = DESKTOP / "showcase"
OUT.mkdir(parents=True, exist_ok=True)


def wait_server(port: int, timeout: float = 12.0):
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/mcp-info", timeout=1) as r:
                if r.status == 200:
                    return True
        except Exception:
            time.sleep(0.2)
    return False


def run():
    port = 28591
    with tempfile.TemporaryDirectory(prefix="yejian-desktop-webshot-") as tmp_dir:
        env = os.environ.copy()
        env["YEJIAN_DESKTOP_PORT"] = str(port)
        env["YEJIAN_DATA_DIR"] = tmp_dir
        env["YEJIAN_DISABLE_IPC_NOTIFY"] = "1"

        # Seed realistic MCP call logs via store.mjs first so the MCP panel shows live AI activity
        seed_code = (
            "import('./shared/store.mjs').then(s => {"
            "s.ensureInitialArticle();"
            "s.appendMcpLog({ tool: 'list_styles_and_templates', summary: '查询 14 大插画系列与 28 套主题模板目录' });"
            "s.appendMcpLog({ tool: 'create_article', summary: '创建《页间 · 全平台公众号排版与 AI 协作体验》（18 个组件）' });"
            "s.appendMcpLog({ tool: 'add_block', summary: '插入可编辑表格组件（双端能力全景对比）' });"
            "s.appendMcpLog({ tool: 'quick_format', summary: '一键排版洗版（盘古之白 + 自动编号 + 圆角插图）' });"
            "})"
        )
        subprocess.run(["node", "-e", seed_code], cwd=DESKTOP, env=env, check=True)

        proc = subprocess.Popen(
            ["node", "launcher.mjs", "--server-only"],
            cwd=DESKTOP,
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
        )
        try:
            assert wait_server(port), "Desktop server did not start in time"
            pack = subprocess.check_output(
                ["node", "scripts/resources.mjs", "1", "--stdout"], cwd=ROOT, encoding="utf8"
            )

            with sync_playwright() as pw:
                browser = pw.chromium.launch(channel="chrome")
                ctx = browser.new_context(viewport={"width": 1360, "height": 840}, device_scale_factor=2)
                p = ctx.new_page()
                errors = []
                p.on("pageerror", lambda e: errors.append(str(e)))
                p.set_default_timeout(10000)

                p.goto(f"http://127.0.0.1:{port}/index.html")
                p.wait_for_selector(".mcpBarBtn")
                p.evaluate("s => loadPack(s, false)", pack)
                p.wait_for_timeout(500)

                # 1. Desktop 3-column workbench with live MCP pill
                p.screenshot(path=str(OUT / "desktop-workbench.png"))

                # 2. Desktop MCP Service & AI Integration dialog
                p.locator('[data-do="mcpCenter"]').click()
                p.wait_for_selector("#dialog.mcpSheet .mcpLogItem")
                p.wait_for_timeout(300)
                p.screenshot(path=str(OUT / "desktop-mcp-panel.png"))
                p.locator('[data-do="close"]').first.click()
                p.wait_for_timeout(200)

                # 3. Desktop macOS Finder browsing real local project/Windows files
                p.locator('[data-do="macMenu:insert"]').click()
                p.locator('#menuLayer [data-do="quickAdd:image"]').click()
                p.wait_for_selector("#finderDialog .finderChrome")
                p.locator('#finderDialog [data-do="finder:loc:fs:__workspace__/docs"]').click()
                p.wait_for_timeout(500)
                p.screenshot(path=str(OUT / "desktop-finder.png"))
                p.locator('#finderDialog [data-do="finder:close"]').first.click()
                p.wait_for_timeout(200)

                # 4. Desktop editable native Table + macOS right-click context menu
                p.locator('[data-do="macMenu:insert"]').click()
                p.locator('#menuLayer [data-do="insertTable"]').click()
                p.wait_for_selector("#dialog .tbGrid")
                p.locator('[data-do="tablePreset:compare"]').click()
                p.locator('[data-do="confirmTable"]').click()
                p.wait_for_timeout(300)
                blk = p.locator("#paper .block.selected").bounding_box()
                if blk:
                    p.mouse.click(blk["x"] + 240, blk["y"] + 80, button="right")
                p.wait_for_selector("#ctxLayer .contextMenu")
                p.wait_for_timeout(250)
                p.screenshot(path=str(OUT / "desktop-table-context.png"))

                assert not errors, f"Desktop page errors: {errors}"
                browser.close()
                print("OK: captured 4 high-DPI Desktop screenshots in", OUT)
        finally:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except Exception:
                proc.kill()


if __name__ == "__main__":
    run()
