from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image

root = Path(__file__).resolve().parents[2]
svg = (root / "docs/favicon.svg").read_text(encoding="utf-8")
out_dir = root / "desktop/native/assets"
out_dir.mkdir(parents=True, exist_ok=True)
png256 = out_dir / "icon-256.png"

with sync_playwright() as pw:
    b = pw.chromium.launch(channel="chrome")
    p = b.new_page(viewport={"width": 256, "height": 256}, device_scale_factor=1)
    p.set_content(f'<html><body style="margin:0;background:transparent">{svg}</body></html>')
    p.locator("svg").evaluate('el => { el.style.width="256px"; el.style.height="256px"; }')
    p.screenshot(path=str(png256), omit_background=True)
    b.close()

im = Image.open(png256).convert("RGBA")
im.save(
    out_dir / "icon.ico",
    format="ICO",
    sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
)
im64 = im.resize((64, 64), Image.Resampling.LANCZOS)
(out_dir / "icon-64.rgba").write_bytes(im64.tobytes())
print("OK: icon.ico and icon-64.rgba generated")
