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
import org.json.JSONObject

private const val HOST = "https://editer.660304.xyz/releases/"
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

    private fun get(path: String, limit: Int, hash: String? = null): ByteArray {
        val connection = URL(HOST + path).openConnection() as HttpsURLConnection
        try {
            connection.connectTimeout = 8500
            connection.readTimeout = 24000
            connection.instanceFollowRedirects = false
            connection.useCaches = false
            require(connection.responseCode == 200)
            val data = connection.inputStream.use { input ->
                val buf = ByteArray(32768)
                val out = java.io.ByteArrayOutputStream()
                while (true) {
                    val size = input.read(buf)
                    if (size < 0) break
                    require(out.size() + size <= limit)
                    out.write(buf,0,size)
                }
                out.toByteArray()
            }
            if (hash != null) {
                val actual = MessageDigest.getInstance("SHA-256").digest(data).joinToString("") { "%02x".format(it) }
                require(actual == hash)
            }
            return data
        } finally { connection.disconnect() }
    }

    fun library(local: Int, manual: Boolean) {
        executor.execute {
            try {
                val meta = JSONObject(String(get("resources.json",4096)))
                val version = meta.getInt("version")
                if (version <= local) {
                    if (manual) note("模板和组件已是最新版本")
                    return@execute
                }
                val raw = String(get("library-" + version + ".json", 1000000, meta.getString("sha256")))
                require(JSONObject(raw).getInt("version") == version)
                ui { editor.evaluateJavascript("loadPack(" + JSONObject.quote(raw) + "," + manual + ")",null) }
            } catch (_: Exception) {
                if (manual) note("暂时无法更新，已保留本地模板和组件")
            }
        }
    }

    fun check(manual: Boolean) {
        if (manual) note("正在检查新版…")
        executor.execute {
            try {
                val meta = JSONObject(String(get("android.json",8192)))
                if (meta.getInt("code") <= current.versionCode) {
                    if (manual) note("已是最新版本 v" + current.versionName)
                    return@execute
                }
                pendingUpdate = meta
                val info = JSONObject()
                    .put("version", meta.optString("version"))
                    .put("current", current.versionName.orEmpty())
                    .put("notes", meta.optString("notes"))
                ui {
                    editor.evaluateJavascript("window.showUpdateDialog && showUpdateDialog($info)", null)
                }
            } catch (_: Exception) {
                if (manual) note("检查更新失败，请检查网络后重试")
            }
        }
    }

    fun installPending() {
        val meta = pendingUpdate ?: return
        ui { download(meta) }
    }

    private fun download(meta: JSONObject) {
        if (!pm.canRequestPackageInstalls()) {
            afterPermission = meta
            try {
                activity.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + activity.packageName)))
            } catch (_: Exception) {
                afterPermission = null
                note("请在系统设置中允许页间安装应用")
            }
            return
        }
        if (!installing.compareAndSet(false,true)) return
        note("正在下载并校验安装包…")
        executor.execute {
            try {
                val code = meta.getInt("code")
                val file = File(activity.cacheDir,APK)
                file.writeBytes(get("yejian-" + code + ".apk", 24000000, meta.getString("sha256")))
                val candidate = requireNotNull(pm.getPackageArchiveInfo(file.path, PackageManager.GET_SIGNATURES))
                require(candidate.packageName == current.packageName && candidate.versionCode == code && code > current.versionCode)
                require(current.signatures?.isNotEmpty() == true && current.signatures.contentEquals(candidate.signatures))
                ui {
                    try {
                        editor.evaluateJavascript("flushDraft()",null)
                        activity.startActivity(Intent(Intent.ACTION_VIEW)
                            .setDataAndType(packageUri,"application/vnd.android.package-archive")
                            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
                    } catch (_: Exception) { note("无法打开系统安装器，请检查设备权限") }
                }
            } catch (_: Exception) { note("下载或签名校验失败，未安装更新") }
            finally { installing.set(false) }
        }
    }

    fun resume() {
        val meta = afterPermission ?: return
        afterPermission = null
        if (pm.canRequestPackageInstalls()) download(meta) else note("未授权安装，已保留当前版本")
    }
    fun close() { executor.shutdownNow() }
}
