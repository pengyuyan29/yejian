'use strict'
// 双端共享的外观引擎：6 套明暗皮肤 + 浅色/深色/跟随系统 + 自定义纯色/渐变/图片背景 + Android 系统栏联动
const YEJIAN_SKINS = [
  { id: 'glass', name: '海雾琉璃', mode: 'light', bg: '#eef3f9', swatch: 'linear-gradient(135deg,#e6eef8,#f7fafe)', desc: '经典液态玻璃' },
  { id: 'minimal-white', name: '极简白', mode: 'light', bg: '#f6f7f9', swatch: 'linear-gradient(135deg,#ffffff,#f3f5f8)', desc: '纯净零干扰' },
  { id: 'warm-paper', name: '暖纸米白', mode: 'light', bg: '#f4eee3', swatch: 'linear-gradient(135deg,#f8f3e9,#eee6d8)', desc: '护眼暖调纸感' },
  { id: 'midnight', name: '午夜黑', mode: 'dark', bg: '#0b0d12', swatch: 'linear-gradient(135deg,#0c0e13,#171a22)', desc: '深邃纯净暗黑' },
  { id: 'obsidian', name: '深空曜石', mode: 'dark', bg: '#101724', swatch: 'linear-gradient(135deg,#121926,#1d283a)', desc: '深蓝灰科技玻璃' },
  { id: 'pine-ink', name: '松烟墨绿', mode: 'dark', bg: '#0e1b18', swatch: 'linear-gradient(135deg,#0f1a18,#1a2c29)', desc: '沉静墨绿暗室' },
]

const YEJIAN_BG_PRESETS = [
  { id: 'none', name: '皮肤默认', type: 'none', value: '' },
  { id: 'pure-white', name: '纯净留白', type: 'color', value: '#f6f7f9' },
  { id: 'aurora', name: '晨曦极光', type: 'gradient', value: 'linear-gradient(135deg,#dbeafe 0%,#e0f2fe 45%,#fce7f3 100%)' },
  { id: 'night-nebula', name: '暗夜星云', type: 'gradient', value: 'radial-gradient(circle at 20% 20%,#1e3a5f 0%,#0f172a 55%,#090d16 100%)' },
  { id: 'emerald-mist', name: '松林薄雾', type: 'gradient', value: 'linear-gradient(145deg,#0e2421 0%,#173832 52%,#0c1716 100%)' },
]

const DEFAULT_APPEARANCE = {
  themeMode: 'light',
  skin: 'glass',
  customBgType: 'none',
  customBgValue: '',
  customBgBlur: 0,
  customBgDim: 14,
  darkSoftPaper: false,
}

let sharedAppearance = { ...DEFAULT_APPEARANCE }
let sharedThemeTimer = null

function ensureSharedBgLayers() {
  if (!document.body) return
  if (!document.getElementById('yejianBgLayer')) {
    const layer = document.createElement('div')
    layer.id = 'yejianBgLayer'
    layer.setAttribute('aria-hidden', 'true')
    const tint = document.createElement('div')
    tint.id = 'yejianBgTint'
    tint.setAttribute('aria-hidden', 'true')
    document.body.prepend(tint)
    document.body.prepend(layer)
  }
}

function resolveSharedMode(p) {
  if (p?.themeMode === 'system') {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }
  return p?.themeMode === 'dark' ? 'dark' : 'light'
}

function loadLocalAppearance() {
  try {
    const raw = localStorage.getItem('yejianAppearance')
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object') {
        sharedAppearance = { ...DEFAULT_APPEARANCE, ...parsed }
        return sharedAppearance
      }
    }
  } catch {}
  return sharedAppearance
}

function applySharedAppearance(p, animate = false) {
  const prevMode = document.documentElement.dataset.mode
  const prevSkin = document.documentElement.dataset.skin
  sharedAppearance = { ...DEFAULT_APPEARANCE, ...(p || {}) }
  ensureSharedBgLayers()
  const root = document.documentElement
  const mode = resolveSharedMode(sharedAppearance)
  const skinMeta = YEJIAN_SKINS.find((s) => s.id === sharedAppearance.skin)
  let activeSkin = sharedAppearance.skin || 'glass'
  if (sharedAppearance.themeMode === 'system' && skinMeta && skinMeta.mode !== mode) {
    activeSkin = mode === 'dark' ? 'midnight' : 'glass'
  }
  if (animate && (prevMode !== mode || prevSkin !== activeSkin)) {
    if (!window.matchMedia || !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      root.classList.add('theme-transitioning')
      clearTimeout(sharedThemeTimer)
      sharedThemeTimer = setTimeout(() => root.classList.remove('theme-transitioning'), 260)
    }
  }
  root.dataset.mode = mode
  root.dataset.skin = activeSkin
  root.classList.toggle('dark-soft-paper', Boolean(sharedAppearance.darkSoftPaper && mode === 'dark'))

  const layer = document.getElementById('yejianBgLayer')
  const tint = document.getElementById('yejianBgTint')
  if (layer && tint) {
    const hasCustom = sharedAppearance.customBgType && sharedAppearance.customBgType !== 'none' && sharedAppearance.customBgValue
    root.classList.toggle('has-custom-bg', Boolean(hasCustom))
    if (!hasCustom) {
      layer.style.backgroundImage = ''
      layer.style.backgroundColor = ''
      layer.style.filter = ''
      layer.style.transform = ''
      layer.style.opacity = '0'
      tint.style.opacity = '0'
    } else {
      layer.style.opacity = '1'
      if (sharedAppearance.customBgType === 'image') {
        const val = String(sharedAppearance.customBgValue || '')
        const url =
          val.startsWith('data:') || val.startsWith('http://') || val.startsWith('https://')
            ? val
            : `http://yjfs.localhost/bg/${encodeURIComponent(val)}`
        layer.style.backgroundColor = ''
        layer.style.backgroundImage = `url("${url}")`
      } else if (sharedAppearance.customBgType === 'gradient') {
        layer.style.backgroundColor = ''
        layer.style.backgroundImage = sharedAppearance.customBgValue
      } else if (sharedAppearance.customBgType === 'color') {
        layer.style.backgroundImage = 'none'
        layer.style.backgroundColor = sharedAppearance.customBgValue
      }
      const blur = Math.max(0, Math.min(30, Number(sharedAppearance.customBgBlur || 0)))
      layer.style.filter = blur > 0 ? `blur(${blur}px)` : 'none'
      layer.style.transform = blur > 0 ? 'scale(1.06)' : 'none'
      const dim = Math.max(0, Math.min(80, Number(sharedAppearance.customBgDim || 0))) / 100
      tint.style.background = mode === 'dark' ? `rgba(6, 9, 14, ${dim})` : `rgba(255, 255, 255, ${dim})`
      tint.style.opacity = '1'
    }
  }

  // Sync Android native status bar / navigation bar colors & icon contrast
  const activeMeta = YEJIAN_SKINS.find((s) => s.id === activeSkin) || YEJIAN_SKINS[0]
  try {
    if (window.Yejian?.setSystemTheme) {
      window.Yejian.setSystemTheme(mode === 'dark', activeMeta.bg)
    }
  } catch {}
}

function saveLocalAppearance(patch, animate = true) {
  const next = { ...sharedAppearance, ...(patch || {}) }
  try {
    localStorage.setItem('yejianAppearance', JSON.stringify(next))
  } catch {
    if (typeof notify === 'function') notify('背景图片过大，建议选择更轻量的图片')
  }
  applySharedAppearance(next, animate)
  return next
}

// Apply saved local appearance immediately (desktop-bridge will override with preferences.json when on desktop)
loadLocalAppearance()
applySharedAppearance(sharedAppearance, false)

if (window.matchMedia) {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (!window.Yejian?.isDesktop && sharedAppearance.themeMode === 'system') {
      applySharedAppearance(sharedAppearance, true)
    }
  })
}
