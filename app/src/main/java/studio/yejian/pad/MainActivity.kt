package studio.yejian.pad

import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.view.*
import android.webkit.*
import android.widget.*
import org.json.JSONObject
import org.json.JSONTokener

private const val LOCAL = "https://appassets.androidplatform.net/"
private const val MP = "https://mp.weixin.qq.com/"

@SuppressLint("SetJavaScriptEnabled")
class MainActivity : Activity() {
    private lateinit var root: FrameLayout
    private lateinit var editor: WebView
    private lateinit var drafts: DraftClient
    private lateinit var updates: Updates
    private var picker: ValueCallback<Array<Uri>>? = null
    private var portal: LinearLayout? = null
    private var remote: WebView? = null
    private var payload = ""
    private var running = false
    private var generation = 0
    private val density get() = resources.displayMetrics.density
    private fun dp(n: Int) = (n * density).toInt()

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        root = FrameLayout(this)
        root.setBackgroundColor(Color.rgb(238,243,249))
        setContentView(root)
        window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
        root.setOnApplyWindowInsetsListener { v, i ->
            v.setPadding(i.systemWindowInsetLeft,i.systemWindowInsetTop,i.systemWindowInsetRight,i.systemWindowInsetBottom)
            i
        }
        editor = browser()
        root.addView(editor)
        editor.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse {
                val name = request.url.lastPathSegment.orEmpty()
                val mime = when (name.substringAfterLast('.')) {
                    "js" -> "application/javascript"
                    "css" -> "text/css"
                    "svg" -> "image/svg+xml"
                    else -> "text/html"
                }
                val stream = if (request.url.toString() == LOCAL + name && name.matches(Regex("[a-z]+[.](html|js|css|svg)")))
                    runCatching { assets.open(name) }.getOrNull() else null
                return WebResourceResponse(mime, "utf-8", stream)
            }
        }
        editor.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                val document = params.acceptTypes.any { it.contains("text/") || it.contains(".md") }
                return selectFile(callback, document)
            }
        }
        setupLocal()
    }

    private fun selectFile(callback: ValueCallback<Array<Uri>>, document: Boolean = false): Boolean {
        picker?.onReceiveValue(null)
        picker = callback
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            type = if (document) "*/*" else "image/*"
            addCategory(Intent.CATEGORY_OPENABLE)
        }
        if (runCatching { startActivityForResult(intent,11) }.isFailure) {
            picker = null
            callback.onReceiveValue(null)
            Toast.makeText(this@MainActivity,"找不到文件选择器",Toast.LENGTH_LONG).show()
        }
        return true
    }

    private fun setupLocal() {
        drafts = DraftClient(applicationContext)
        updates = Updates(this,editor)
        // 仅离线编辑器可请求打开同步窗口，公众号页面不注册原生接口。
        editor.addJavascriptInterface(object {
            @JavascriptInterface fun keyboard() {
                editor.postDelayed({
                    if (editor.hasFocus() && portal == null && !isDestroyed) {
                        getSystemService(android.view.inputmethod.InputMethodManager::class.java)
                            .showSoftInput(editor,0)
                    }
                },100)
            }
            @JavascriptInterface fun autoUpdate(local: Int) {
                updates.check(false)
                updates.library(local,false)
            }
            @JavascriptInterface fun refreshPack(local: Int) = updates.library(local,true)
            @JavascriptInterface fun updates() = updates.check(true)
            @JavascriptInterface fun paired() = drafts.paired()
            @JavascriptInterface fun draft(action: String, input: String) {
                drafts.execute(action, input) { result ->
                    runOnUiThread {
                        if (!isDestroyed && editor.url == LOCAL + "index.html") {
                            editor.evaluateJavascript("window.draftResult(" + JSONObject.quote(action) + "," + result.toString() + ")", null)
                        }
                    }
                }
            }
            @JavascriptInterface fun prepare(json: String) {
                val valid = runCatching {
                    val data = JSONObject(json)
                    data.getString("title").isNotBlank() && data.getString("html").isNotBlank()
                }.getOrDefault(false)
                if (valid) runOnUiThread { if (portal == null && !isDestroyed) openPortal(json) }
            }
        },"Yejian")
        editor.loadUrl(LOCAL + "index.html")
    }

    private fun browser() = WebView(this).apply {
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.allowFileAccess = false
        settings.allowContentAccess = false
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        settings.setSupportMultipleWindows(false)
        CookieManager.getInstance().setAcceptThirdPartyCookies(this,false)
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode,resultCode,data)
        if (requestCode != 11) return
        val uri = data?.data?.takeIf { resultCode == RESULT_OK && it.scheme == "content" }
        picker?.onReceiveValue(uri?.let { arrayOf(it) })
        picker = null
    }

    private fun openPortal(json: String) {
        payload = json
        val container = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.WHITE)
        }
        portal = container
        root.addView(container)
        val bar = LinearLayout(this).apply { gravity = Gravity.CENTER_VERTICAL }
        val info = TextView(this).apply {
            text = "登录微信公众平台，打开一篇空白图文，再点「写入图文」。"
            setTextColor(Color.rgb(45,91,148))
            textSize = 14f
            setPadding(dp(14),dp(6),dp(14),dp(6))
        }
        val web = browser()
        remote = web
        web.settings.apply {
            useWideViewPort = true
            loadWithOverviewMode = true
            builtInZoomControls = true
            displayZoomControls = false
            javaScriptCanOpenWindowsAutomatically = true
            userAgentString = userAgentString.replace(Regex("[(]Linux[^)]*[)]"),"(X11; Linux x86_64)").replace(" Mobile","")
        }
        fun action(label: String, task: () -> Unit) {
            bar.addView(Button(this, null, android.R.attr.borderlessButtonStyle).apply {
                text = label
                setTextColor(Color.rgb(45,91,148))
                setOnClickListener { task() }
            })
        }
        action("返回排版") { leavePortal() }
        action("公众号首页") { web.loadUrl(MP) }
        action("刷新") { web.reload() }
        bar.addView(View(this),LinearLayout.LayoutParams(0,1,1f))
        action("写入图文") {
            if (!running) {
                if (!isArticle(web.url)) info.text = "请在公众号后台新建空白图文。"
                else AlertDialog.Builder(this).setTitle("写入当前公众号？")
                    .setMessage("将《" + JSONObject(payload).getString("title") + "》的标题、正文和图片传入当前空白图文。请核对账号，写入后在微信页面选择封面并保存草稿。")
                    .setPositiveButton("写入") { _,_ -> if (isArticle(web.url) && !running) transfer(web,info) }
                    .setNegativeButton("取消",null).show()
            }
        }
        action("清除登录") {
            AlertDialog.Builder(this).setMessage("清除本应用中的网页登录 Cookie？本地文章会保留。")
                .setPositiveButton("清除") { _,_ -> closePortal(); CookieManager.getInstance().removeAllCookies(null) }
                .setNegativeButton("取消",null).show()
        }
        val scroll = HorizontalScrollView(this).apply { isFillViewport = true; addView(bar) }
        container.addView(scroll)
        container.addView(info)
        container.addView(web,LinearLayout.LayoutParams(-1,0,1f))
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                return request.isForMainFrame && !request.url.toString().startsWith(MP)
            }
            override fun onPageStarted(view: WebView, url: String?, favicon: android.graphics.Bitmap?) {
                generation++
                running = false
                if (isArticle(url)) info.text = "核对公众号和空白图文后，点击「写入图文」。"
            }
            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (request.isForMainFrame) info.text = "公众号页面加载失败，请检查网络后刷新。"
            }
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView, progress: Int) {
                if (running || !view.url.orEmpty().startsWith(MP)) return
                if (progress < 100) info.text = "正在加载微信公众平台  " + progress + "%"
                else info.text = if (isArticle(view.url)) "核对账号后，将标题、正文和图片写入空白图文。"
                    else "登录微信公众平台，打开一篇空白图文，再点「写入图文」。"
            }
            override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                if (!isArticle(view.url)) return false
                return selectFile(callback)
            }
        }
        web.loadUrl(MP)
    }

    private fun isArticle(url: String?) = url?.startsWith(MP) == true &&
        Uri.parse(url).path in setOf("/cgi-bin/appmsg","/cgi-bin/appmsg_edit","/cgi-bin/operate_appmsg")

    private fun transfer(web: WebView, info: TextView) {
        val id = ++generation
        running = true
        info.text = "正在准备图文，请保持此页打开…"
        val script = assets.open("wechat.js").bufferedReader().use { it.readText() }
        val chunks = payload.chunked(96000)
        fun active() = generation == id && web === remote && isArticle(web.url)
        fun poll(left: Int) {
            if (!active()) return
            web.evaluateJavascript("window.__yjState || '未能启动写入，请检查微信页面'") { result ->
                if (!active()) return@evaluateJavascript
                val state = runCatching { JSONTokener(result).nextValue().toString() }.getOrDefault("读取进度失败")
                info.text = state.removePrefix("…")
                if (state.startsWith("…") && left > 0) web.postDelayed({ poll(left-1) },500)
                else {
                    running = false
                    if (left == 0) info.text = "等待超时，请检查当前图文和图片上传状态。"
                }
            }
        }
        fun send(index: Int) {
            if (!active()) return
            val guard = "location.origin === 'https://mp.weixin.qq.com' && location.pathname === " + JSONObject.quote(Uri.parse(web.url).path)
            if (index == chunks.size) {
                web.evaluateJavascript("if ($guard) { " + script + " }") { poll(480) }
                return
            }
            val op = if (index == 0) "=" else "+="
            web.evaluateJavascript("if ($guard) { window.__yjData $op " + JSONObject.quote(chunks[index]) + "; true }") {
                if (it == "true") send(index+1)
                else { running = false; info.text = "页面已变化，请重新确认。" }
            }
        }
        send(0)
    }

    private fun leavePortal() {
        if (!isArticle(remote?.url) && !running) { closePortal(); return }
        AlertDialog.Builder(this).setTitle("返回本地排版？")
            .setMessage("离开前请确认图文已在微信页面保存。")
            .setNegativeButton("留在此页",null)
            .setPositiveButton("离开") { _,_ -> closePortal() }.show()
    }

    private fun closePortal() {
        generation++
        running = false
        payload = ""
        portal?.let { root.removeView(it); it.removeAllViews() }
        remote?.destroy()
        remote = null
        portal = null
    }

    override fun onPause() {
        editor.evaluateJavascript("window.flushDraft && flushDraft()",null)
        CookieManager.getInstance().flush()
        super.onPause()
    }

    @Deprecated("Android back")
    override fun onBackPressed() {
        if (portal != null) leavePortal()
        else editor.evaluateJavascript("window.goBack && goBack()") { if (it != "true") moveTaskToBack(true) }
    }

    override fun onResume() {
        super.onResume()
        updates.resume()
    }

    override fun onDestroy() {
        updates.close()
        closePortal()
        root.removeAllViews()
        drafts.close()
        editor.destroy()
        super.onDestroy()
    }
}
