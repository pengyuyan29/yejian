package studio.yejian.pad

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.ContentUris
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import android.provider.Settings
import android.util.Size
import android.view.*
import android.webkit.*
import android.widget.*
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.net.URLEncoder
import java.util.concurrent.Executors
import org.json.JSONArray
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
    private var portal: FrameLayout? = null
    private var portalDialog: FrameLayout? = null
    private var remote: WebView? = null
    private var payload = ""
    private var running = false
    private var generation = 0
    private var waitingStoragePerm = false
    private var lastImeOpen = false
    private val ioPool = Executors.newFixedThreadPool(2)
    private val density get() = resources.displayMetrics.density
    private fun dp(n: Int) = (n * density).toInt()

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        root = FrameLayout(this)
        root.setBackgroundColor(Color.rgb(238,243,249))
        setContentView(root)
        applySystemBarAppearance(false, Color.rgb(238, 243, 249))
        root.setOnApplyWindowInsetsListener { v, insets ->
            if (Build.VERSION.SDK_INT >= 30) {
                val sys = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
                val ime = insets.getInsets(WindowInsets.Type.ime())
                val bottom = maxOf(sys.bottom, ime.bottom)
                v.setPadding(sys.left, sys.top, sys.right, bottom)
                val imeOpen = insets.isVisible(WindowInsets.Type.ime()) && ime.bottom > sys.bottom + dp(40)
                if (imeOpen != lastImeOpen) {
                    lastImeOpen = imeOpen
                    val imeDp = ((ime.bottom - sys.bottom).coerceAtLeast(0) / density).toInt()
                    editor.post {
                        if (!isDestroyed && !isFinishing) {
                            editor.evaluateJavascript("window.onAndroidImeChange && onAndroidImeChange($imeOpen,$imeDp)", null)
                        }
                    }
                }
            } else {
                @Suppress("DEPRECATION")
                val bottom = insets.systemWindowInsetBottom
                @Suppress("DEPRECATION")
                v.setPadding(insets.systemWindowInsetLeft, insets.systemWindowInsetTop, insets.systemWindowInsetRight, bottom)
                val imeOpen = bottom > dp(120)
                if (imeOpen != lastImeOpen) {
                    lastImeOpen = imeOpen
                    val imeDp = (bottom / density).toInt()
                    editor.post {
                        if (!isDestroyed && !isFinishing) {
                            editor.evaluateJavascript("window.onAndroidImeChange && onAndroidImeChange($imeOpen,$imeDp)", null)
                        }
                    }
                }
            }
            insets
        }
        editor = browser()
        var lastHoverMs = 0L
        editor.setOnHoverListener { _, ev ->
            when (ev.actionMasked) {
                MotionEvent.ACTION_HOVER_MOVE, MotionEvent.ACTION_HOVER_ENTER -> {
                    val now = System.currentTimeMillis()
                    if (now - lastHoverMs >= 24L) {
                        lastHoverMs = now
                        val x = ev.x / density
                        val y = ev.y / density
                        editor.evaluateJavascript("window.onNativeHover && onNativeHover($x,$y)", null)
                    }
                }
                MotionEvent.ACTION_HOVER_EXIT -> {
                    editor.evaluateJavascript("window.clearAllHover && clearAllHover()", null)
                }
            }
            false
        }
        root.addView(editor)
        editor.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse {
                val url = request.url.toString()
                val name = request.url.lastPathSegment.orEmpty()
                val ext = name.substringAfterLast('.')
                if (url.startsWith(LOCAL + "media/thumb/") && name.matches(Regex("[0-9]+"))) {
                    val bytes = loadMediaThumb(name.toLong())
                    return WebResourceResponse("image/jpeg", null, bytes?.let { ByteArrayInputStream(it) })
                }
                if (url.startsWith(LOCAL + "media/full/") && name.matches(Regex("[0-9]+"))) {
                    val uri = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, name.toLong())
                    val mime = contentResolver.getType(uri) ?: "image/jpeg"
                    val stream = runCatching { contentResolver.openInputStream(uri) }.getOrNull()
                    return WebResourceResponse(mime, null, stream)
                }
                if (url.startsWith(LOCAL + "fs/thumb")) {
                    val rel = request.url.getQueryParameter("path").orEmpty()
                    val file = resolveSafeLocalFile(rel)?.takeIf { it.isFile }
                    if (file != null && file.extension.lowercase() == "svg") {
                        return WebResourceResponse("image/svg+xml", "utf-8", runCatching { FileInputStream(file) }.getOrNull())
                    }
                    val bytes = file?.let { loadLocalFileThumb(it) }
                    return WebResourceResponse("image/jpeg", null, bytes?.let { ByteArrayInputStream(it) })
                }
                if (url.startsWith(LOCAL + "fs/raw")) {
                    val rel = request.url.getQueryParameter("path").orEmpty()
                    val file = resolveSafeLocalFile(rel)?.takeIf { it.isFile }
                    val mime = file?.let { localMimeType(it) } ?: "application/octet-stream"
                    val stream = file?.let { runCatching { FileInputStream(it) }.getOrNull() }
                    return WebResourceResponse(mime, if (mime == "image/svg+xml") "utf-8" else null, stream)
                }
                if (url == LOCAL + "art/" + name && name.matches(Regex("[a-z0-9_-]+[.](svg|webp|png)"))) {
                    val mime = when (ext) {
                        "svg" -> "image/svg+xml"
                        "webp" -> "image/webp"
                        else -> "image/png"
                    }
                    val file = File(File(filesDir, "art"), name)
                    val stream = if (file.isFile) runCatching { FileInputStream(file) }.getOrNull() else null
                    return WebResourceResponse(mime, if (ext == "svg") "utf-8" else null, stream)
                }
                val mime = when (ext) {
                    "js" -> "application/javascript"
                    "css" -> "text/css"
                    "svg" -> "image/svg+xml"
                    else -> "text/html"
                }
                val stream = if (url == LOCAL + name && name.matches(Regex("[a-z0-9_-]+[.](html|js|css|svg)")))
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
            notifyWeb("找不到文件选择器")
        }
        return true
    }

    private fun notifyWeb(message: String) {
        runOnUiThread {
            if (!isDestroyed && !isFinishing) {
                editor.evaluateJavascript("window.notify && notify(" + JSONObject.quote(message) + ")", null)
            }
        }
    }

    private fun roundedBg(fill: Int, stroke: Int = Color.TRANSPARENT, radiusDp: Int = 14, strokeDp: Int = 1) =
        GradientDrawable().apply {
            shape = GradientDrawable.RECTANGLE
            cornerRadius = dp(radiusDp).toFloat()
            setColor(fill)
            if (stroke != Color.TRANSPARENT) setStroke(dp(strokeDp).coerceAtLeast(1), stroke)
        }

    private fun applySystemBarAppearance(dark: Boolean, bgColor: Int) {
        root.setBackgroundColor(bgColor)
        window.statusBarColor = bgColor
        window.navigationBarColor = bgColor
        if (Build.VERSION.SDK_INT >= 30) {
            window.insetsController?.let { ctrl ->
                val flags = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
                ctrl.setSystemBarsAppearance(if (dark) 0 else flags, flags)
            }
        } else {
            @Suppress("DEPRECATION")
            val lightFlags = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
            @Suppress("DEPRECATION")
            window.decorView.systemUiVisibility = if (dark) {
                window.decorView.systemUiVisibility and lightFlags.inv()
            } else {
                window.decorView.systemUiVisibility or lightFlags
            }
        }
    }

    private fun resolveAsyncToWeb(reqId: String, jsonPayload: String) {
        runOnUiThread {
            if (!isDestroyed && !isFinishing) {
                editor.evaluateJavascript(
                    "window.__yjAsyncResolve && __yjAsyncResolve(" + JSONObject.quote(reqId) + "," + JSONObject.quote(jsonPayload) + ")",
                    null,
                )
            }
        }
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
            @JavascriptInterface fun hideKeyboard() {
                runOnUiThread {
                    if (!isDestroyed) {
                        getSystemService(android.view.inputmethod.InputMethodManager::class.java)
                            ?.hideSoftInputFromWindow(editor.windowToken, 0)
                    }
                }
            }
            @JavascriptInterface fun setSystemTheme(dark: Boolean, bgHex: String) {
                val parsed = runCatching { Color.parseColor(bgHex) }.getOrDefault(
                    if (dark) Color.rgb(11, 13, 18) else Color.rgb(238, 243, 249),
                )
                runOnUiThread {
                    if (!isDestroyed && !isFinishing) applySystemBarAppearance(dark, parsed)
                }
            }
            @JavascriptInterface fun autoUpdate(local: Int) {
                updates.check(false)
                updates.library(local,false)
            }
            @JavascriptInterface fun refreshPack(local: Int) = updates.library(local,true)
            @JavascriptInterface fun updates() = updates.check(true)
            @JavascriptInterface fun installUpdate() = updates.installPending()
            @JavascriptInterface fun hasMediaPermission() = hasImageReadPermission()
            @JavascriptInterface fun requestMediaPermission() {
                runOnUiThread {
                    if (hasImageReadPermission()) {
                        editor.evaluateJavascript("window.onFinderPermission && onFinderPermission(true)", null)
                    } else {
                        val perm = if (Build.VERSION.SDK_INT >= 33) Manifest.permission.READ_MEDIA_IMAGES
                        else Manifest.permission.READ_EXTERNAL_STORAGE
                        requestPermissions(arrayOf(perm), 22)
                    }
                }
            }
            @JavascriptInterface fun listMedia(bucket: String, query: String): String = queryDeviceImages(bucket, query)
            @JavascriptInterface fun listMediaAsyncBridge(reqId: String, bucket: String, query: String) {
                ioPool.execute {
                    val out = runCatching { queryDeviceImages(bucket, query) }
                        .getOrElse { """{"granted":false,"buckets":[],"items":[]}""" }
                    resolveAsyncToWeb(reqId, out)
                }
            }
            @JavascriptInterface fun hasStoragePermission() = hasStorageAccess()
            @JavascriptInterface fun requestStoragePermission() {
                runOnUiThread {
                    if (hasStorageAccess()) {
                        editor.evaluateJavascript("window.onFinderStoragePermission && onFinderStoragePermission(true)", null)
                    } else if (Build.VERSION.SDK_INT >= 30) {
                        waitingStoragePerm = true
                        val opened = runCatching {
                            startActivity(
                                Intent(
                                    Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION,
                                    Uri.parse("package:" + packageName),
                                ),
                            )
                        }.isSuccess || runCatching {
                            startActivity(Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION))
                        }.isSuccess
                        if (!opened) {
                            waitingStoragePerm = false
                            notifyWeb("请在系统设置中授予页间「所有文件访问权限」")
                        }
                    } else {
                        requestPermissions(arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE), 23)
                    }
                }
            }
            @JavascriptInterface fun listLocalDir(relPath: String, mode: String, query: String): String =
                queryLocalDir(relPath, mode, query)
            @JavascriptInterface fun listLocalDirAsyncBridge(reqId: String, relPath: String, mode: String, query: String) {
                ioPool.execute {
                    val out = runCatching { queryLocalDir(relPath, mode, query) }
                        .getOrElse { """{"granted":false,"path":"","parent":"","shortcuts":[],"dirs":[],"files":[]}""" }
                    resolveAsyncToWeb(reqId, out)
                }
            }
            @JavascriptInterface fun readLocalText(relPath: String): String = readLocalTextFile(relPath)
            @JavascriptInterface fun readLocalTextAsyncBridge(reqId: String, relPath: String) {
                ioPool.execute {
                    val out = runCatching { readLocalTextFile(relPath) }
                        .getOrElse { """{"ok":false,"error":"读取文本文件失败"}""" }
                    resolveAsyncToWeb(reqId, out)
                }
            }
            @JavascriptInterface fun paired() = drafts.paired()
            @JavascriptInterface fun getSyncServer(): String = drafts.getSyncServer()
            @JavascriptInterface fun setSyncServer(url: String): Boolean = drafts.setSyncServer(url)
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
        val host = FrameLayout(this).apply {
            setBackgroundColor(Color.rgb(245, 245, 247))
        }
        val container = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.WHITE)
        }
        host.addView(container, FrameLayout.LayoutParams(-1, -1))
        portal = host
        root.addView(host, FrameLayout.LayoutParams(-1, -1))
        val bar = LinearLayout(this).apply {
            gravity = Gravity.CENTER_VERTICAL
            setBackgroundColor(Color.rgb(245, 245, 247))
            setPadding(dp(12), dp(8), dp(12), dp(8))
        }
        val info = TextView(this).apply {
            text = "登录微信公众平台，打开一篇空白图文，再点「写入图文」。"
            setTextColor(Color.rgb(45, 91, 148))
            setBackgroundColor(Color.rgb(240, 244, 250))
            textSize = 13f
            setPadding(dp(14), dp(8), dp(14), dp(8))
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
        fun action(label: String, style: String = "normal", task: () -> Unit) {
            val (fill, stroke, textColor) = when (style) {
                "primary" -> Triple(Color.rgb(45, 91, 148), Color.TRANSPARENT, Color.WHITE)
                "danger" -> Triple(Color.rgb(251, 236, 237), Color.argb(60, 201, 59, 71), Color.rgb(184, 45, 58))
                else -> Triple(Color.WHITE, Color.rgb(226, 226, 231), Color.rgb(28, 28, 30))
            }
            bar.addView(TextView(this).apply {
                text = label
                textSize = 13.5f
                typeface = Typeface.DEFAULT_BOLD
                gravity = Gravity.CENTER
                setTextColor(textColor)
                background = roundedBg(fill, stroke, 18)
                setPadding(dp(14), dp(8), dp(14), dp(8))
                minHeight = dp(38)
                isClickable = true
                isFocusable = true
                setOnClickListener { task() }
            }, LinearLayout.LayoutParams(-2, -2).apply { marginEnd = dp(8) })
        }
        action("返回排版") { leavePortal() }
        action("公众号首页") { web.loadUrl(MP) }
        action("刷新") { web.reload() }
        bar.addView(View(this), LinearLayout.LayoutParams(0, 1, 1f))
        action("写入图文", "primary") {
            if (!running) {
                if (!isArticle(web.url)) info.text = "请在公众号后台新建空白图文。"
                else showPortalDialog(
                    title = "写入当前公众号？",
                    message = "将《" + JSONObject(payload).getString("title") + "》的标题、正文和图片传入当前空白图文。请核对账号，写入后在微信页面选择封面并保存草稿。",
                    confirmText = "写入",
                ) { if (isArticle(web.url) && !running) transfer(web, info) }
            }
        }
        action("清除登录", "danger") {
            showPortalDialog(
                title = "清除网页登录？",
                message = "将清除本应用中的微信网页登录 Cookie，本地文章与排版设置会完整保留。",
                confirmText = "清除登录",
                danger = true,
            ) { closePortal(); CookieManager.getInstance().removeAllCookies(null) }
        }
        val scroll = HorizontalScrollView(this).apply {
            isFillViewport = true
            isHorizontalScrollBarEnabled = false
            setBackgroundColor(Color.rgb(245, 245, 247))
            addView(bar)
        }
        val divider = View(this).apply { setBackgroundColor(Color.rgb(226, 226, 231)) }
        container.addView(scroll)
        container.addView(divider, LinearLayout.LayoutParams(-1, dp(1).coerceAtLeast(1)))
        container.addView(info)
        container.addView(web, LinearLayout.LayoutParams(-1, 0, 1f))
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

    private fun dismissPortalDialog() {
        val dialog = portalDialog ?: return
        portal?.removeView(dialog)
        portalDialog = null
    }

    private fun showPortalDialog(
        title: String,
        message: String,
        confirmText: String,
        cancelText: String = "取消",
        danger: Boolean = false,
        onConfirm: () -> Unit,
    ) {
        val host = portal ?: return
        dismissPortalDialog()
        val scrim = FrameLayout(this).apply {
            setBackgroundColor(Color.argb(92, 16, 22, 34))
            isClickable = true
            isFocusable = true
            setOnClickListener { dismissPortalDialog() }
        }
        val cardWidth = minOf(dp(440), resources.displayMetrics.widthPixels - dp(36))
        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = roundedBg(Color.rgb(248, 250, 254), Color.rgb(220, 226, 236), 18)
            elevation = dp(24).toFloat()
            clipToOutline = true
            isClickable = true
            alpha = 0f
            scaleX = 0.96f
            scaleY = 0.96f
        }
        val chrome = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setBackgroundColor(Color.rgb(245, 247, 252))
            setPadding(dp(14), dp(12), dp(14), dp(12))
        }
        fun dot(fill: Int, onClick: (() -> Unit)? = null) = View(this).apply {
            background = roundedBg(fill, Color.argb(38, 0, 0, 0), 6)
            if (onClick != null) {
                isClickable = true
                setOnClickListener { onClick() }
            }
        }
        chrome.addView(dot(Color.rgb(255, 95, 87)) { dismissPortalDialog() }, LinearLayout.LayoutParams(dp(12), dp(12)).apply { marginEnd = dp(7) })
        chrome.addView(dot(Color.rgb(254, 188, 46)), LinearLayout.LayoutParams(dp(12), dp(12)).apply { marginEnd = dp(7) })
        chrome.addView(dot(Color.rgb(40, 200, 64)), LinearLayout.LayoutParams(dp(12), dp(12)).apply { marginEnd = dp(12) })
        chrome.addView(TextView(this).apply {
            text = title
            textSize = 14.5f
            typeface = Typeface.DEFAULT_BOLD
            setTextColor(Color.rgb(28, 28, 30))
        }, LinearLayout.LayoutParams(0, -2, 1f))
        card.addView(chrome, LinearLayout.LayoutParams(-1, -2))
        card.addView(View(this).apply { setBackgroundColor(Color.argb(22, 28, 28, 30)) }, LinearLayout.LayoutParams(-1, dp(1).coerceAtLeast(1)))
        card.addView(TextView(this).apply {
            text = message
            textSize = 14f
            setTextColor(Color.rgb(70, 82, 98))
            setLineSpacing(dp(4).toFloat(), 1f)
            setPadding(dp(20), dp(18), dp(20), dp(18))
        })
        card.addView(View(this).apply { setBackgroundColor(Color.argb(20, 28, 28, 30)) }, LinearLayout.LayoutParams(-1, dp(1).coerceAtLeast(1)))
        val actions = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL or Gravity.END
            setBackgroundColor(Color.rgb(245, 247, 252))
            setPadding(dp(14), dp(10), dp(14), dp(10))
        }
        val cancelBtn = TextView(this).apply {
            text = cancelText
            textSize = 13.5f
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            setTextColor(Color.rgb(28, 28, 30))
            background = roundedBg(Color.WHITE, Color.rgb(220, 224, 232), 10)
            setPadding(dp(16), dp(8), dp(16), dp(8))
            minHeight = dp(38)
            setOnClickListener { dismissPortalDialog() }
        }
        val confirmBtn = TextView(this).apply {
            text = confirmText
            textSize = 13.5f
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            setTextColor(Color.WHITE)
            background = roundedBg(
                if (danger) Color.rgb(201, 59, 71) else Color.rgb(45, 91, 148),
                Color.TRANSPARENT,
                10,
            )
            setPadding(dp(18), dp(8), dp(18), dp(8))
            minHeight = dp(38)
            setOnClickListener {
                dismissPortalDialog()
                onConfirm()
            }
        }
        actions.addView(cancelBtn, LinearLayout.LayoutParams(-2, -2).apply { marginEnd = dp(8) })
        actions.addView(confirmBtn, LinearLayout.LayoutParams(-2, -2))
        card.addView(actions, LinearLayout.LayoutParams(-1, -2))
        scrim.addView(card, FrameLayout.LayoutParams(cardWidth, -2, Gravity.CENTER))
        host.addView(scrim, FrameLayout.LayoutParams(-1, -1))
        portalDialog = scrim
        card.animate().alpha(1f).scaleX(1f).scaleY(1f).setDuration(180).start()
    }

    private fun leavePortal() {
        if (!isArticle(remote?.url) && !running) { closePortal(); return }
        showPortalDialog(
            title = "返回本地排版？",
            message = "离开前请确认图文已在微信页面保存。",
            confirmText = "离开",
            cancelText = "留在此页",
        ) { closePortal() }
    }

    private fun closePortal() {
        dismissPortalDialog()
        generation++
        running = false
        payload = ""
        portal?.let { root.removeView(it); it.removeAllViews() }
        remote?.destroy()
        remote = null
        portal = null
    }

    private fun hasStorageAccess(): Boolean {
        return if (Build.VERSION.SDK_INT >= 30) Environment.isExternalStorageManager()
        else checkSelfPermission(Manifest.permission.READ_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED
    }

    private fun hasImageReadPermission(): Boolean {
        if (hasStorageAccess()) return true
        val perm = if (Build.VERSION.SDK_INT >= 33) Manifest.permission.READ_MEDIA_IMAGES
        else Manifest.permission.READ_EXTERNAL_STORAGE
        return checkSelfPermission(perm) == PackageManager.PERMISSION_GRANTED
    }

    private fun resolveSafeLocalFile(relPath: String): File? {
        if (!hasStorageAccess()) return null
        val rootDir = runCatching { Environment.getExternalStorageDirectory().canonicalFile }.getOrNull() ?: return null
        val clean = relPath.trim().trimStart('/')
        val target = runCatching {
            (if (clean.isEmpty()) rootDir else File(rootDir, clean)).canonicalFile
        }.getOrNull() ?: return null
        if (target != rootDir && !target.path.startsWith(rootDir.path + File.separator)) return null
        return target
    }

    private fun localMimeType(file: File): String = when (file.extension.lowercase()) {
        "jpg", "jpeg" -> "image/jpeg"
        "png" -> "image/png"
        "webp" -> "image/webp"
        "gif" -> "image/gif"
        "bmp" -> "image/bmp"
        "svg" -> "image/svg+xml"
        "avif" -> "image/avif"
        "heic", "heif" -> "image/heic"
        "md", "markdown", "txt", "text" -> "text/plain; charset=utf-8"
        "html", "htm" -> "text/html; charset=utf-8"
        else -> "application/octet-stream"
    }

    private fun loadLocalFileThumb(file: File): ByteArray? = runCatching {
        val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(file.absolutePath, opts)
        val maxDim = maxOf(opts.outWidth, opts.outHeight)
        if (maxDim <= 0) return@runCatching null
        val sample = maxOf(1, maxDim / 320)
        val dec = BitmapFactory.Options().apply { inSampleSize = sample }
        val bmp = BitmapFactory.decodeFile(file.absolutePath, dec) ?: return@runCatching null
        val out = ByteArrayOutputStream()
        bmp.compress(Bitmap.CompressFormat.JPEG, 82, out)
        bmp.recycle()
        out.toByteArray()
    }.getOrNull()

    private fun queryLocalDir(relPath: String, mode: String, query: String): String {
        val granted = hasStorageAccess()
        val res = JSONObject()
            .put("granted", granted)
            .put("rootName", "本机存储")
            .put("path", relPath.trim().trim('/'))
            .put("parent", "")
        val shortcutsArr = JSONArray()
        val dirsArr = JSONArray()
        val filesArr = JSONArray()
        if (!granted) {
            return res
                .put("shortcuts", shortcutsArr)
                .put("dirs", dirsArr)
                .put("files", filesArr)
                .toString()
        }
        val rootDir = runCatching { Environment.getExternalStorageDirectory().canonicalFile }.getOrNull()
            ?: return res.put("shortcuts", shortcutsArr).put("dirs", dirsArr).put("files", filesArr).toString()
        val candidates = listOf(
            "" to "内部存储",
            "Download" to "下载",
            "Download/WeiXin" to "微信文件",
            "Documents" to "文档",
            "Pictures" to "图片",
            "DCIM" to "相册",
            "Pictures/Screenshots" to "截图",
            "DCIM/Screenshots" to "截图",
        )
        val seenShort = HashSet<String>()
        for ((p, label) in candidates) {
            val f = if (p.isEmpty()) rootDir else File(rootDir, p)
            if (f.isDirectory && f.canRead() && seenShort.add(label)) {
                shortcutsArr.put(JSONObject().put("path", p).put("name", label))
            }
        }
        val target = resolveSafeLocalFile(relPath)?.takeIf { it.isDirectory } ?: rootDir
        val normPath = if (target == rootDir) "" else target.path.removePrefix(rootDir.path + File.separator).replace('\\', '/')
        val parentPath = if (normPath.contains('/')) normPath.substringBeforeLast('/') else ""
        res.put("path", normPath).put("parent", if (normPath.isEmpty()) "" else parentPath)

        val imageExts = setOf("jpg", "jpeg", "png", "webp", "gif", "bmp", "avif", "heic", "heif", "svg")
        val docExts = setOf("md", "markdown", "txt", "text", "html", "htm", "json", "csv")
        val allowed = if (mode == "document") docExts else imageExts
        val kw = query.trim().lowercase()

        fun relOf(f: File) = f.path.removePrefix(rootDir.path + File.separator).replace('\\', '/')
        fun addFileJson(f: File) {
            val rel = relOf(f)
            val enc = URLEncoder.encode(rel, "UTF-8")
            val obj = JSONObject()
                .put("id", "fs:" + rel)
                .put("relPath", rel)
                .put("name", f.name)
                .put("source", f.parentFile?.name?.takeIf { f.parentFile != rootDir } ?: "本机存储")
                .put("size", f.length())
                .put("date", f.lastModified())
                .put("ext", f.extension.lowercase())
                .put("isDir", false)
            if (mode != "document") {
                obj.put("thumb", "fs/thumb?path=" + enc).put("src", "fs/raw?path=" + enc)
            }
            filesArr.put(obj)
        }

        if (kw.isEmpty()) {
            val children = target.listFiles()?.filter { !it.name.startsWith(".") } ?: emptyList()
            val subDirs = children.filter { it.isDirectory && it.canRead() }
                .sortedBy { it.name.lowercase() }
                .take(120)
            for (d in subDirs) {
                val rel = relOf(d)
                val cnt = runCatching { d.list()?.count { !it.startsWith(".") } ?: 0 }.getOrDefault(0)
                dirsArr.put(
                    JSONObject()
                        .put("id", "fsdir:" + rel)
                        .put("relPath", rel)
                        .put("name", d.name)
                        .put("date", d.lastModified())
                        .put("count", cnt)
                        .put("isDir", true),
                )
            }
            val matchedFiles = children.filter { it.isFile && it.canRead() && it.extension.lowercase() in allowed }
                .sortedByDescending { it.lastModified() }
                .take(200)
            for (f in matchedFiles) addFileJson(f)
        } else {
            val queue = ArrayDeque<Pair<File, Int>>()
            queue.add(target to 0)
            var visited = 0
            while (queue.isNotEmpty() && visited < 360 && filesArr.length() < 120) {
                val (dir, depth) = queue.removeFirst()
                visited++
                val children = dir.listFiles()?.filter { !it.name.startsWith(".") } ?: continue
                for (c in children) {
                    if (c.isDirectory && c.canRead()) {
                        if (depth == 0 && c.name.lowercase().contains(kw) && dirsArr.length() < 40) {
                            val rel = relOf(c)
                            dirsArr.put(
                                JSONObject()
                                    .put("id", "fsdir:" + rel)
                                    .put("relPath", rel)
                                    .put("name", c.name)
                                    .put("date", c.lastModified())
                                    .put("isDir", true),
                            )
                        }
                        if (depth < 3) queue.add(c to depth + 1)
                    } else if (c.isFile && c.canRead() && c.extension.lowercase() in allowed && c.name.lowercase().contains(kw)) {
                        addFileJson(c)
                        if (filesArr.length() >= 120) break
                    }
                }
            }
        }
        return res
            .put("shortcuts", shortcutsArr)
            .put("dirs", dirsArr)
            .put("files", filesArr)
            .toString()
    }

    private fun readLocalTextFile(relPath: String): String {
        val file = resolveSafeLocalFile(relPath)?.takeIf { it.isFile && it.canRead() }
            ?: return JSONObject().put("ok", false).put("error", "无法读取该文件或尚未授予文件访问权限").toString()
        if (file.length() > 512000L) {
            return JSONObject().put("ok", false).put("error", "文件超过 500 KB，请分段后导入").toString()
        }
        return runCatching {
            val text = file.readText(Charsets.UTF_8)
            if (text.contains('\u0000')) {
                JSONObject().put("ok", false).put("error", "请选择 UTF-8 编码的 Markdown 或纯文本文件").toString()
            } else {
                JSONObject().put("ok", true).put("text", text).put("size", file.length()).toString()
            }
        }.getOrElse {
            JSONObject().put("ok", false).put("error", "读取文本文件失败").toString()
        }
    }

    private fun loadMediaThumb(id: Long): ByteArray? {
        if (!hasImageReadPermission()) return null
        val uri = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id)
        return runCatching {
            val bmp: Bitmap? = if (Build.VERSION.SDK_INT >= 29) {
                contentResolver.loadThumbnail(uri, Size(320, 320), null)
            } else {
                val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, opts) }
                val sample = maxOf(1, maxOf(opts.outWidth, opts.outHeight) / 320)
                val dec = BitmapFactory.Options().apply { inSampleSize = sample }
                contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, dec) }
            }
            if (bmp == null) return@runCatching null
            val out = ByteArrayOutputStream()
            bmp.compress(Bitmap.CompressFormat.JPEG, 82, out)
            bmp.recycle()
            out.toByteArray()
        }.getOrNull()
    }

    private fun queryDeviceImages(bucket: String, query: String): String {
        val granted = hasImageReadPermission()
        val root = JSONObject().put("granted", granted)
        val bucketsArr = JSONArray()
        val itemsArr = JSONArray()
        if (!granted) {
            return root.put("buckets", bucketsArr).put("items", itemsArr).toString()
        }
        val counts = LinkedHashMap<String, Int>()
        var total = 0
        val kw = query.trim().lowercase()
        val proj = arrayOf(
            MediaStore.Images.Media._ID,
            MediaStore.Images.Media.DISPLAY_NAME,
            MediaStore.Images.Media.BUCKET_DISPLAY_NAME,
            MediaStore.Images.Media.SIZE,
            MediaStore.Images.Media.DATE_MODIFIED,
            MediaStore.Images.Media.WIDTH,
            MediaStore.Images.Media.HEIGHT,
            MediaStore.Images.Media.MIME_TYPE,
        )
        runCatching {
            contentResolver.query(
                MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
                proj,
                null,
                null,
                MediaStore.Images.Media.DATE_MODIFIED + " DESC",
            )?.use { c ->
                val iId = c.getColumnIndexOrThrow(MediaStore.Images.Media._ID)
                val iName = c.getColumnIndexOrThrow(MediaStore.Images.Media.DISPLAY_NAME)
                val iBucket = c.getColumnIndexOrThrow(MediaStore.Images.Media.BUCKET_DISPLAY_NAME)
                val iSize = c.getColumnIndexOrThrow(MediaStore.Images.Media.SIZE)
                val iDate = c.getColumnIndexOrThrow(MediaStore.Images.Media.DATE_MODIFIED)
                val iW = c.getColumnIndexOrThrow(MediaStore.Images.Media.WIDTH)
                val iH = c.getColumnIndexOrThrow(MediaStore.Images.Media.HEIGHT)
                val iMime = c.getColumnIndexOrThrow(MediaStore.Images.Media.MIME_TYPE)
                while (c.moveToNext()) {
                    val mime = c.getString(iMime) ?: "image/jpeg"
                    if (!mime.startsWith("image/")) continue
                    val bName = c.getString(iBucket)?.takeIf { it.isNotBlank() } ?: "其他相册"
                    total++
                    counts[bName] = (counts[bName] ?: 0) + 1
                    if (itemsArr.length() >= 180) continue
                    if (bucket.isNotBlank() && bucket != "all" && bName != bucket) continue
                    val dName = c.getString(iName) ?: "image.jpg"
                    if (kw.isNotEmpty() && !dName.lowercase().contains(kw) && !bName.lowercase().contains(kw)) continue
                    val id = c.getLong(iId)
                    itemsArr.put(
                        JSONObject()
                            .put("id", id.toString())
                            .put("name", dName)
                            .put("bucket", bName)
                            .put("size", c.getLong(iSize))
                            .put("date", c.getLong(iDate) * 1000L)
                            .put("width", c.getInt(iW))
                            .put("height", c.getInt(iH))
                            .put("mime", mime)
                            .put("thumb", "media/thumb/" + id)
                            .put("src", "media/full/" + id),
                    )
                }
            }
        }
        bucketsArr.put(JSONObject().put("id", "all").put("name", "全部照片").put("count", total))
        for ((bName, cnt) in counts.entries.sortedByDescending { it.value }.take(12)) {
            bucketsArr.put(JSONObject().put("id", bName).put("name", bName).put("count", cnt))
        }
        return root.put("buckets", bucketsArr).put("items", itemsArr).toString()
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == 22) {
            val ok = grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED
            editor.evaluateJavascript("window.onFinderPermission && onFinderPermission($ok)", null)
        } else if (requestCode == 23) {
            val ok = grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED
            editor.evaluateJavascript("window.onFinderStoragePermission && onFinderStoragePermission($ok)", null)
        }
    }

    override fun onPause() {
        editor.evaluateJavascript("window.flushDraft && flushDraft()",null)
        CookieManager.getInstance().flush()
        super.onPause()
    }

    @Deprecated("Android back")
    override fun onBackPressed() {
        if (portalDialog != null) dismissPortalDialog()
        else if (portal != null) leavePortal()
        else editor.evaluateJavascript("window.goBack && goBack()") { if (it != "true") moveTaskToBack(true) }
    }

    override fun onResume() {
        super.onResume()
        updates.resume()
        if (waitingStoragePerm) {
            waitingStoragePerm = false
            val ok = hasStorageAccess()
            editor.evaluateJavascript("window.onFinderStoragePermission && onFinderStoragePermission($ok)", null)
        }
    }

    override fun onDestroy() {
        ioPool.shutdownNow()
        updates.close()
        closePortal()
        root.removeAllViews()
        drafts.close()
        editor.destroy()
        super.onDestroy()
    }
}
