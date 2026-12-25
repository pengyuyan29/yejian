package studio.yejian.pad

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONObject
import java.net.URL
import java.security.KeyStore
import java.util.concurrent.Executors
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.net.ssl.HttpsURLConnection

class DraftClient(context: Context) {
    private val prefs = context.getSharedPreferences("draft_connection", Context.MODE_PRIVATE)
    private val worker = Executors.newSingleThreadExecutor()
    private val alias = "yejian.connection"
    private val host = "https://editer.660304.xyz"
    fun paired() = prefs.contains("key")

    private fun localKey(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey(alias, null) as? SecretKey)?.let { return it }
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        generator.init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .build())
        return generator.generateKey()
    }

    private fun saveKey(value: String) {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, localKey())
        val bytes = cipher.iv + cipher.doFinal(value.toByteArray())
        check(prefs.edit().putString("key", Base64.encodeToString(bytes, Base64.NO_WRAP)).commit())
    }

    private fun readKey(): String {
        val encrypted = Base64.decode(prefs.getString("key", ""), Base64.NO_WRAP)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, localKey(), GCMParameterSpec(128, encrypted, 0, 12))
        return String(cipher.doFinal(encrypted, 12, encrypted.size - 12), Charsets.UTF_8)
    }

    private fun request(key: String, article: String?): JSONObject {
        val endpoint = if (article == null) "/v1/check" else "/v1/drafts"
        val http = URL(host + endpoint).openConnection() as HttpsURLConnection
        try {
            http.instanceFollowRedirects = false
            http.useCaches = false
            http.connectTimeout = 12000
            http.readTimeout = if (article == null) 60000 else 310000
            http.setRequestProperty("Authorization", "Bearer " + key)
            if (article != null) {
                val payload = article.toByteArray(Charsets.UTF_8)
                if (payload.size > 16777216) return error("图文超过 16 MB，请减少图片。")
                http.requestMethod = "POST"
                http.doOutput = true
                http.setRequestProperty("Content-Type", "application/json")
                http.setFixedLengthStreamingMode(payload.size)
                http.outputStream.use { it.write(payload) }
            }
            val code = http.responseCode
            val stream = if (code == 200) http.inputStream else http.errorStream
            val result = stream?.bufferedReader()?.use { reader ->
                val buf = CharArray(8192)
                var n = 0
                while (n < buf.size) {
                    val size = reader.read(buf, n, buf.size - n)
                    if (size < 0) break
                    n += size
                }
                runCatching { JSONObject(String(buf, 0, n)) }.getOrNull()
            }
            if (code != 200) {
                val fallback = when (code) {
                    401 -> "请核对连接码"
                    413 -> "图文过大，请减少图片"
                    else -> "请检查反向代理和服务状态，提交后请先查看微信草稿箱"
                }
                return error(result?.optString("error")?.takeIf { it.isNotBlank() } ?: ("HTTP $code · " + fallback))
            }
            return result ?: error("响应格式不正确，请检查服务器配置。")
        } finally {
            http.disconnect()
        }
    }

    private fun error(message: String) = JSONObject().put("error", message)

    fun execute(action: String, input: String, done: (JSONObject) -> Unit) {
        worker.execute {
            val result = try {
                when (action) {
                    "clear" -> {
                        check(prefs.edit().clear().commit())
                        JSONObject().put("cleared", true)
                    }
                    "check" -> {
                        val key = if (input.isBlank() && paired()) readKey() else input.trim()
                        if (!key.matches(Regex("[a-zA-Z0-9_-]{32,128}"))) error("请输入服务器生成的平板连接码。")
                        else {
                            val reply = request(key, null)
                            if (reply.optInt("count", -1) >= 0 && !reply.has("error")) {
                                saveKey(key)
                                reply
                            } else if (reply.has("error")) reply else error("未能验证草稿读取权限。")
                        }
                    }
                    "send" -> {
                        val reply = request(readKey(), input)
                        if (reply.has("error") || reply.optString("media_id").isNotBlank()) reply
                        else error("没有收到草稿编号，请到微信后台核对。")
                    }
                    else -> error("无法识别的操作")
                }
            } catch (_: java.net.UnknownHostException) {
                error("无法解析 editer.660304.xyz，请检查域名解析和网络。")
            } catch (_: javax.net.ssl.SSLException) {
                error("HTTPS 证书验证失败，请检查服务器证书及设备时间。")
            } catch (_: java.io.IOException) {
                error(if (action == "send") "连接中断，请先核对微信草稿箱，避免重复创建。" else "无法连接，请检查网络及服务器配置。")
            } catch (_: Exception) {
                error("无法读取本机连接设置，请重新输入连接码。")
            }
            done(result)
        }
    }

    fun close() { worker.shutdown() }
}
