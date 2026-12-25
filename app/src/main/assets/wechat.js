// 在用户确认的微信空白图文页中执行。只操作页面编辑器，不读取登录凭据。
;(async function () {
  const state = (s) => {
    window.__yjState = s
  }
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const fail = (message) => {
    throw new Error(message)
  }
  state('…正在检查公众号编辑器')
  const raw = window.__yjData
  delete window.__yjData
  try {
    const { title, html } = JSON.parse(raw)
    const api = window.__MP_Editor_JSAPI__
    const visible = (s) => [...document.querySelectorAll(s)].find((el) => el.getClientRects().length)
    const headline = visible(
      'input#title,textarea#title,#title[contenteditable=true],textarea[placeholder*="标题"],input[placeholder*="标题"]',
    )
    const body = visible(
      '#ueditor_0 .ProseMirror[contenteditable=true],.ProseMirror[contenteditable=true],#ueditor_0[contenteditable=true]',
    )
    if (!headline || !body || typeof api?.invoke !== 'function')
      fail('未识别微信编辑器。请在公众号后台打开空白图文，等页面加载完成后重试。')
    const readTitle = () => ('value' in headline ? headline.value : headline.innerText).trim()
    const text = () => body.innerText.replace(/[\s\u200b\ufeff]/g, '')
    if (new URL(location.href).searchParams.get('appmsgid')?.match(/^[1-9]/))
      fail('已打开已有图文，请新建空白图文后写入。')
    if (
      readTitle() ||
      text() ||
      body.querySelector('img,video,audio,iframe,svg,mpvoice,mp-common-mpaudio,mp-common-videosnap')
    )
      fail('当前图文已有内容，已停止写入。请新建空白图文。')
    const article = document.createElement('section')
    article.innerHTML = html
    const images = [...article.querySelectorAll('img')]
    const uploaded = new Map()
    const deadline = Date.now() + 210000
    const imageUrl = (img) =>
      [img.getAttribute('data-src'), img.src].find((s) =>
        /^https?:\/\/mmbiz[\w-]*\.(qpic\.cn|qlogo\.cn)\//i.test(s || ''),
      )
    for (const [i, img] of images.entries()) {
      state('…正在导入图片 ' + (i + 1) + ' / ' + images.length + '，请保持页面打开')
      const src = img.getAttribute('src')
      if (!uploaded.has(src)) {
        if (!src.startsWith('data:image/jpeg;base64,')) fail('发现无法上传的图片，请返回排版页换图。')
        const binary = atob(src.split(',')[1])
        const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
        const file = new File([bytes], 'yejian-' + i + '.jpg', { type: 'image/jpeg' })
        const transfer = new DataTransfer()
        transfer.items.add(file)
        const previous = new Set([...body.querySelectorAll('img')].map(imageUrl).filter(Boolean))
        body.focus()
        const selection = getSelection()
        selection.selectAllChildren(body)
        selection.collapseToEnd()
        body.dispatchEvent(
          new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true }),
        )
        let url
        for (let j = 0; j < 100 && !url; j++) {
          if (Date.now() > deadline) fail('图片上传超时，请检查当前图文。')
          await wait(250)
          url = [...body.querySelectorAll('img')].map(imageUrl).find((s) => s && !previous.has(s))
        }
        if (!url)
          fail('微信未返回第 ' + (i + 1) + ' 张图片的上传结果。请检查网络和页面中的图片，换空白图文重试。')
        uploaded.set(src, url)
      }
      img.src = uploaded.get(src)
      img.setAttribute('data-src', img.src)
    }
    if (
      !body.isConnected ||
      !headline.isConnected ||
      text() ||
      readTitle() ||
      body.querySelectorAll('img').length > uploaded.size
    )
      fail('页面内容已变化，已停止写入。请检查当前图文。')
    state('…正在写入正文')
    await new Promise((ok, no) => {
      const timer = setTimeout(() => no(Error('等待微信编辑器响应超时，请检查正文。')), 12000)
      api.invoke({
        apiName: 'mp_editor_set_content',
        apiParam: { content: article.innerHTML },
        sucCb: () => {
          clearTimeout(timer)
          ok()
        },
        errCb: () => {
          clearTimeout(timer)
          no(Error('微信未接受正文，请检查当前页面。'))
        },
      })
    })
    headline.focus()
    if ('value' in headline)
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(headline), 'value').set.call(headline, title)
    else headline.textContent = title
    headline.dispatchEvent(new Event('input', { bubbles: true }))
    headline.dispatchEvent(new Event('change', { bubbles: true }))
    headline.blur()
    await wait(500)
    const expected = article.textContent.replace(/\s/g, '')
    if (
      readTitle() !== title ||
      (expected && !text().includes(expected.slice(0, 12))) ||
      body.querySelectorAll('img').length < images.length
    )
      fail('微信页面未完整显示图文，请检查标题、正文和图片。')
    state('已写入编辑页。请核对排版、选择封面并在微信页面保存为草稿。')
  } catch (e) {
    state(e.message || '微信页面写入失败，请检查当前图文。')
  }
})()
