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
import android.provider.MediaStore
import android.util.Size
import android.view.*
import android.webkit.*
import android.widget.*
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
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
                val stream = if (url == LOCAL + name && name.matches(Regex("[a-z]+[.](html|js|css|svg)")))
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
        val cardWidth = minOf(dp(420), resources.displayMetrics.widthPixels - dp(40))
        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = roundedBg(Color.rgb(252, 252, 254), Color.rgb(226, 226, 231), 28)
            elevation = dp(20).toFloat()
            setPadding(dp(24), dp(22), dp(24), dp(20))
            isClickable = true
            alpha = 0f
            scaleX = 0.96f
            scaleY = 0.96f
        }
        card.addView(TextView(this).apply {
            text = title
            textSize = 18f
            typeface = Typeface.DEFAULT_BOLD
            setTextColor(Color.rgb(28, 28, 30))
        })
        card.addView(TextView(this).apply {
            text = message
            textSize = 14f
            setTextColor(Color.rgb(87, 102, 122))
            setLineSpacing(dp(4).toFloat(), 1f)
            setPadding(0, dp(10), 0, dp(20))
        })
        val actions = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val cancelBtn = TextView(this).apply {
            text = cancelText
            textSize = 14f
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            setTextColor(Color.rgb(28, 28, 30))
            background = roundedBg(Color.rgb(236, 236, 240), Color.TRANSPARENT, 14)
            minHeight = dp(44)
            setOnClickListener { dismissPortalDialog() }
        }
        val confirmBtn = TextView(this).apply {
            text = confirmText
            textSize = 14f
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            setTextColor(Color.WHITE)
            background = roundedBg(
                if (danger) Color.rgb(201, 59, 71) else Color.rgb(45, 91, 148),
                Color.TRANSPARENT,
                14,
            )
            minHeight = dp(44)
            setOnClickListener {
                dismissPortalDialog()
                onConfirm()
            }
        }
        actions.addView(cancelBtn, LinearLayout.LayoutParams(0, -2, 1f).apply { marginEnd = dp(10) })
        actions.addView(confirmBtn, LinearLayout.LayoutParams(0, -2, 1f))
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

    private fun hasImageReadPermission(): Boolean {
        val perm = if (Build.VERSION.SDK_INT >= 33) Manifest.permission.READ_MEDIA_IMAGES
        else Manifest.permission.READ_EXTERNAL_STORAGE
        return checkSelfPermission(perm) == PackageManager.PERMISSION_GRANTED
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
