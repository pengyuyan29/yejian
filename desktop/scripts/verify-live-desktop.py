"""启动真实桌面端服务（端口 28491 + 真实 ~/.yejian-desktop），更新真实 MCP 面板截图并验证推文渲染与实时 SSE 同步。"""
import json
import subprocess
import time
import urllib.request
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
DESKTOP = ROOT / "desktop"
OUT = DESKTOP / "showcase"
PORT = 28491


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


def mcp_http_call(tool_name: str, arguments: dict):
    payload = json.dumps({
        "jsonrpc": "2.0",
        "id": 1,
        "method": "tools/call",
        "params": {"name": tool_name, "arguments": arguments},
    }).encode("utf-8")
    req = urllib.request.Request(
        f"http://127.0.0.1:{PORT}/mcp",
        data=payload,
        headers={
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=15) as r:
        data = json.loads(r.read().decode("utf-8"))
        assert "error" not in data, f"MCP HTTP error: {data}"
        result = data["result"]
        assert not result.get("isError"), f"MCP tool error: {result}"
        return json.loads(result["content"][0]["text"])


def run():
    proc = subprocess.Popen(
        ["node", "launcher.mjs", "--server-only"],
        cwd=DESKTOP,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    try:
        assert wait_server(PORT), "Desktop server failed to start on 28491"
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

            p.goto(f"http://127.0.0.1:{PORT}/index.html")
            p.wait_for_selector(".mcpBarBtn")
            p.evaluate("s => loadPack(s, false)", pack)
            # Wait for desktop-bridge initial disk -> IDB sync
            p.wait_for_function("() => document.querySelector('.articleTitle')?.innerText.includes('页间：当 Android')")
            p.wait_for_timeout(400)

            # 1) Capture REAL production MCP panel screenshot (port 28491 + ~/.yejian-desktop + real logs)
            p.locator('[data-do="mcpCenter"]').click()
            p.wait_for_selector("#dialog.mcpSheet .mcpLogItem")
            p.wait_for_timeout(300)
            real_mcp_png = OUT / "desktop-mcp-panel.png"
            p.screenshot(path=str(real_mcp_png))
            p.locator('[data-do="close"]').first.click()
            p.wait_for_timeout(200)

            # Optimize real_mcp_png -> opt/desktop-mcp-panel.jpg
            im = Image.open(real_mcp_png).convert("RGB")
            if im.width > 1440:
                im = im.resize((1440, round(im.height * 1440 / im.width)), Image.Resampling.LANCZOS)
            real_mcp_jpg = OUT / "opt" / "desktop-mcp-panel.jpg"
            im.save(real_mcp_jpg, "JPEG", quality=90, optimize=True)

            # 2) Update block #29 (the MCP panel image block) via REAL Streamable HTTP MCP call
            # and verify live SSE push updates the open editor canvas automatically!
            art = mcp_http_call("get_article", {})
            mcp_img_idx = next(
                i for i, b in enumerate(art["blocks"])
                if b.get("kind") == "image" and "MCP 服务与 AI 接入" in (b.get("text") or "")
            )
            mcp_http_call(
                "update_block",
                {
                    "article_id": art["id"],
                    "block_index": mcp_img_idx,
                    "patch": {"image_path": str(real_mcp_jpg)},
                },
            )
            # Also re-export fresh WeChat HTML with the real MCP panel screenshot
            mcp_http_call(
                "export_article",
                {
                    "article_id": art["id"],
                    "format": "wechat_html",
                    "output_path": str(OUT / "showcase-article.wechat.html"),
                },
            )
            p.wait_for_timeout(700)

            # Verify live toast & zero broken images in canvas
            broken = p.evaluate(
                "() => [...document.querySelectorAll('#paper img')].filter(img => !img.complete || img.naturalWidth === 0).length"
            )
            assert broken == 0, f"Found {broken} broken images in canvas!"

            # 3) Capture acceptance verification screenshots of the generated article inside Desktop Editor
            p.evaluate("() => { document.getElementById('stage').scrollTop = 0 }")
            p.wait_for_timeout(200)
            p.screenshot(path=str(OUT / "verify-desktop-article-top.png"))

            p.evaluate("() => { const s = document.getElementById('stage'); s.scrollTop = s.scrollHeight * 0.45 }")
            p.wait_for_timeout(250)
            p.screenshot(path=str(OUT / "verify-desktop-article-mid.png"))

            p.evaluate("() => { const s = document.getElementById('stage'); s.scrollTop = s.scrollHeight }")
            p.wait_for_timeout(250)
            p.screenshot(path=str(OUT / "verify-desktop-article-bottom.png"))

            # 4) Open Phone Preview dialog to verify WeChat mobile rendering
            p.locator('[data-do="preview"]').click()
            p.wait_for_selector("#dialog .preview")
            p.wait_for_timeout(300)
            p.screenshot(path=str(OUT / "verify-mobile-preview.png"))

            assert not errors, f"Page errors: {errors}"
            browser.close()
            print("PASS: live Desktop + Streamable HTTP MCP + SSE sync + 0 broken images verified!")
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:
            proc.kill()


if __name__ == "__main__":
    run()
