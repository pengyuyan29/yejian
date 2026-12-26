package studio.yejian.pad

import android.app.Activity
import android.content.*
import android.content.pm.PackageManager
import android.database.Cursor
import android.database.MatrixCursor
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.provider.OpenableColumns
import android.provider.Settings
import android.webkit.WebView
import java.io.File
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import javax.net.ssl.HttpsURLConnection
import org.json.JSONArray
import org.json.JSONObject

private val PACK_HOSTS = listOf(
    "https://raw.githubusercontent.com/pengyuyan29/yejian/main/packs/",
    "https://cdn.jsdelivr.net/gh/pengyuyan29/yejian@main/packs/",
)
private const val GITHUB_RELEASES_API =
    "https://api.github.com/repos/pengyuyan29/yejian/releases?per_page=15"
private const val APK = "yejian-update.apk"
private val packageUri = Uri.parse("content://studio.yejian.pad.update/app.apk")

class UpdateProvider : ContentProvider() {
    override fun onCreate() = true
    override fun getType(uri: Uri) = "application/vnd.android.package-archive"
    override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor {
        require(uri == packageUri && mode == "r")
        return ParcelFileDescriptor.open(File(context!!.cacheDir, APK), ParcelFileDescriptor.MODE_READ_ONLY)
    }
    override fun query(uri: Uri, projection: Array<out String>?, selection: String?,
                       selectionArgs: Array<out String>?, sortOrder: String?): Cursor {
        require(uri == packageUri)
        val columns = projection ?: arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE)
        return MatrixCursor(columns).apply {
            val row = newRow()
            columns.forEach { col -> row.add(when (col) {
                OpenableColumns.DISPLAY_NAME -> APK
                OpenableColumns.SIZE -> File(context!!.cacheDir, APK).length()
                else -> null
            }) }
        }
    }
    override fun insert(uri: Uri, values: ContentValues?): Uri? = null
    override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?) = 0
    override fun update(uri: Uri, values: ContentValues?, selection: String?, selectionArgs: Array<out String>?) = 0
}

@Suppress("DEPRECATION")
class Updates(private val activity: Activity, private val editor: WebView) {
    private val executor = Executors.newFixedThreadPool(2)
    private val installing = AtomicBoolean(false)
    @Volatile private var pendingUpdate: JSONObject? = null
    private var afterPermission: JSONObject? = null
    private val pm = activity.packageManager
    private val current = pm.getPackageInfo(activity.packageName, PackageManager.GET_SIGNATURES)

    private fun ui(work: () -> Unit) = activity.runOnUiThread {
        if (!activity.isDestroyed && !activity.isFinishing) work()
    }
    private fun note(s: String) = ui {
        editor.evaluateJavascript("window.notify && notify(" + JSONObject.quote(s) + ")", null)
    }

    private fun fetchHttps(
        urlStr: String,
        limit: Int,
        hash: String? = null,
        followRedirects: Boolean = true,
        onProgress: ((Int) -> Unit)? = null,
    ): ByteArray {
        var currentUrl = urlStr
        var hops = 0
        while (true) {
            require(currentUrl.startsWith("https://", ignoreCase = true))
            val connection = URL(currentUrl).openConnection() as HttpsURLConnection
            try {
                connection.connectTimeout = 9000
                connection.readTimeout = 30000
                connection.instanceFollowRedirects = false
                connection.useCaches = false
                connection.setRequestProperty("User-Agent", "yejian-android/" + (current.versionName ?: "0.9.6"))
                connection.setRequestProperty("Accept", "application/vnd.github+json, */*")
                val code = connection.responseCode
                if (followRedirects && code in listOf(301, 302, 303, 307, 308) && hops < 5) {
                    val loc = connection.getHeaderField("Location") ?: error("missing redirect")
                    currentUrl = if (loc.startsWith("https://", ignoreCase = true)) loc else URL(URL(currentUrl), loc).toString()
                    hops++
                    continue
                }
                require(code == 200)
                val total = connection.contentLengthLong
                var lastPct = -1
                val data = connection.inputStream.use { input ->
                    val buf = ByteArray(32768)
                    val out = java.io.ByteArrayOutputStream()
                    while (true) {
                        val size = input.read(buf)
                        if (size < 0) break
                        require(out.size() + size <= limit)
                        out.write(buf, 0, size)
                        if (onProgress != null && total > 0L) {
                            val pct = ((out.size().toLong() * 95L) / total).toInt().coerceIn(5, 95)
                            if (pct >= lastPct + 3) {
                                lastPct = pct
                                onProgress(pct)
                            }
                        }
                    }
                    out.toByteArray()
                }
                if (!hash.isNullOrBlank()) {
                    val actual = sha256Hex(data)
                    require(actual == hash.lowercase())
                }
                return data
            } finally {
                connection.disconnect()
            }
        }
    }

    private fun sha256Hex(data: ByteArray) =
        MessageDigest.getInstance("SHA-256").digest(data).joinToString("") { "%02x".format(it) }

    private fun syncArtAssets(baseHost: String, pack: JSONObject) {
        val list = pack.optJSONArray("assets") ?: return
        val artDir = File(activity.filesDir, "art")
        if (!artDir.exists()) artDir.mkdirs()
        val validName = Regex("[a-z0-9_-]{3,80}[.](svg|webp|png)")
        val validHash = Regex("[0-9a-f]{64}")
        for (i in 0 until list.length()) {
            val item = list.getJSONObject(i)
            val name = item.getString("file")
            val expected = item.getString("sha256")
            require(validName.matches(name) && validHash.matches(expected))
            val dest = File(artDir, name)
            if (dest.isFile && sha256Hex(dest.readBytes()) == expected) continue
            val bytes = fetchHttps(baseHost + "art/" + name, 524288, expected)
            val tmp = File(artDir, name + ".tmp")
            tmp.writeBytes(bytes)
            if (!tmp.renameTo(dest)) {
                dest.writeBytes(bytes)
                tmp.delete()
            }
        }
    }

    private fun loadBundledOfflinePack(local: Int, manual: Boolean): Boolean {
        return try {
            val metaText = activity.assets.open("packs/resources.json").bufferedReader().use { it.readText() }
            val meta = JSONObject(metaText)
            val version = meta.getInt("version")
            if (version <= local) return false
            val raw = activity.assets.open("packs/library.json").bufferedReader().use { it.readText() }
            ui { editor.evaluateJavascript("loadPack(" + JSONObject.quote(raw) + "," + manual + ")", null) }
            true
        } catch (_: Exception) {
            false
        }
    }

    fun library(local: Int, manual: Boolean) {
        executor.execute {
            // Try GitHub repository packs/ first (with jsDelivr mirror fallback)
            for (baseHost in PACK_HOSTS) {
                try {
                    val meta = JSONObject(String(fetchHttps(baseHost + "resources.json", 4096)))
                    val version = meta.getInt("version")
                    if (version <= local) {
                        if (manual) note("模板和组件已是 GitHub 最新版本")
                        return@execute
                    }
                    val raw = String(fetchHttps(baseHost + "library-" + version + ".json", 2000000, meta.getString("sha256")))
                    val pack = JSONObject(raw)
                    require(pack.getInt("version") == version)
                    syncArtAssets(baseHost, pack)
                    ui { editor.evaluateJavascript("loadPack(" + JSONObject.quote(raw) + "," + manual + ")", null) }
                    return@execute
                } catch (_: Exception) {
                    // try next host
                }
            }
            // Offline fallback: always ensure bundled full pack is loaded
            if (!loadBundledOfflinePack(local, manual) && manual) {
                note("已使用内置全量模板与组件")
            }
        }
    }

    private fun parseSemver(raw: String): Triple<Int, Int, Int> {
        val clean = raw.trim().removePrefix("v").removePrefix("V").substringBefore('-')
        val parts = clean.split('.')
        return Triple(
            parts.getOrNull(0)?.toIntOrNull() ?: 0,
            parts.getOrNull(1)?.toIntOrNull() ?: 0,
            parts.getOrNull(2)?.toIntOrNull() ?: 0,
        )
    }

    private fun isNewerSemver(remote: String, local: String): Boolean {
        val (a1, a2, a3) = parseSemver(remote)
        val (b1, b2, b3) = parseSemver(local)
        if (a1 != b1) return a1 > b1
        if (a2 != b2) return a2 > b2
        return a3 > b3
    }

    fun check(manual: Boolean) {
        if (manual) note("正在从 GitHub 检查新版…")
        executor.execute {
            try {
                val releases = JSONArray(String(fetchHttps(GITHUB_RELEASES_API, 512_000)))
                var bestMeta: JSONObject? = null
                var bestVer = current.versionName.orEmpty()
                for (i in 0 until releases.length()) {
                    val rel = releases.getJSONObject(i)
                    if (rel.optBoolean("draft", false)) continue
                    val assets = rel.optJSONArray("assets") ?: continue
                    var apkUrl = ""
                    var apkName = ""
                    var androidJsonUrl = ""
                    var sumsUrl = ""
                    for (j in 0 until assets.length()) {
                        val a = assets.getJSONObject(j)
                        val name = a.optString("name")
                        val url = a.optString("browser_download_url")
                        when {
                            name.endsWith(".apk", ignoreCase = true) -> { apkUrl = url; apkName = name }
                            name.equals("android.json", ignoreCase = true) -> androidJsonUrl = url
                            name.equals("SHA256SUMS.txt", ignoreCase = true) -> sumsUrl = url
                        }
                    }
                    if (apkUrl.isBlank()) continue
                    val tag = rel.optString("tag_name").removePrefix("v").removePrefix("V")
                    var remoteCode = 0
                    var sha256 = ""
                    var notes = rel.optString("body").trim()
                    if (androidJsonUrl.isNotBlank()) {
                        runCatching {
                            val aj = JSONObject(String(fetchHttps(androidJsonUrl, 8192)))
                            remoteCode = aj.optInt("code", 0)
                            sha256 = aj.optString("sha256", "")
                            if (notes.isBlank()) notes = aj.optString("notes", "")
                        }
                    }
                    if (sha256.isBlank() && sumsUrl.isNotBlank()) {
                        runCatching {
                            val txt = String(fetchHttps(sumsUrl, 16384))
                            for (line in txt.lines()) {
                                val parts = line.trim().split(Regex("\\s+"))
                                if (parts.size >= 2 && parts[1].trimStart('*').equals(apkName, ignoreCase = true) && parts[0].length == 64) {
                                    sha256 = parts[0].lowercase()
                                    break
                                }
                            }
                        }
                    }
                    val newer = if (remoteCode > 0) remoteCode > current.versionCode else isNewerSemver(tag, bestVer)
                    if (newer && (bestMeta == null || isNewerSemver(tag, bestVer))) {
                        bestVer = tag
                        bestMeta = JSONObject()
                            .put("version", tag)
                            .put("code", remoteCode)
                            .put("sha256", sha256)
                            .put("downloadUrl", apkUrl)
                            .put("notes", notes)
                    }
                }
                val found = bestMeta
                if (found == null) {
                    if (manual) note("已是最新版本 v" + current.versionName)
                    return@execute
                }
                pendingUpdate = found
                val info = JSONObject()
                    .put("version", found.optString("version"))
                    .put("current", current.versionName.orEmpty())
                    .put("notes", found.optString("notes"))
                val encoded = JSONObject.quote(info.toString())
                ui {
                    editor.evaluateJavascript("window.showUpdateDialog && showUpdateDialog($encoded)", null)
                }
            } catch (_: Exception) {
                if (manual) note("检查更新失败，请检查网络后重试")
            }
        }
    }

    private fun progress(pct: Int, message: String, failed: Boolean = false) = ui {
        editor.evaluateJavascript(
            "window.updateProgress && updateProgress($pct," + JSONObject.quote(message) + "," + failed + ")",
            null,
        )
    }

    fun installPending() {
        val meta = pendingUpdate ?: return
        ui { download(meta) }
    }

    private fun download(meta: JSONObject) {
        if (!pm.canRequestPackageInstalls()) {
            afterPermission = meta
            try {
                activity.startActivity(
                    Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + activity.packageName),
                    )
                )
            } catch (_: Exception) {
                afterPermission = null
                progress(-1, "请在系统设置中允许页间安装应用", true)
            }
            return
        }
        if (!installing.compareAndSet(false, true)) return
        progress(5, "正在从 GitHub 下载安装包…")
        executor.execute {
            try {
                val url = meta.getString("downloadUrl")
                val expectedSha = meta.optString("sha256", "").takeIf { it.length == 64 }
                val file = File(activity.cacheDir, APK)
                file.writeBytes(fetchHttps(url, 32_000_000, expectedSha) { pct ->
                    progress(pct, "正在从 GitHub 下载安装包…")
                })
                progress(98, "正在校验安装包签名…")
                val candidate = requireNotNull(pm.getPackageArchiveInfo(file.path, PackageManager.GET_SIGNATURES))
                require(candidate.packageName == current.packageName && candidate.versionCode > current.versionCode)
                require(current.signatures?.isNotEmpty() == true && current.signatures.contentEquals(candidate.signatures))
                progress(100, "校验通过，正在打开系统安装器…")
                ui {
                    try {
                        editor.evaluateJavascript("flushDraft()", null)
                        activity.startActivity(
                            Intent(Intent.ACTION_VIEW)
                                .setDataAndType(packageUri, "application/vnd.android.package-archive")
                                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        )
                    } catch (_: Exception) {
                        progress(-1, "无法打开系统安装器，请检查设备权限", true)
                    }
                }
            } catch (_: Exception) {
                progress(-1, "下载或签名校验失败，未安装更新", true)
            } finally {
                installing.set(false)
            }
        }
    }

    fun resume() {
        val meta = afterPermission ?: return
        afterPermission = null
        if (pm.canRequestPackageInstalls()) download(meta) else progress(-1, "未授权安装，已保留当前版本", true)
    }

    fun close() { executor.shutdownNow() }
}
