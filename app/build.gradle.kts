import java.io.File
import java.io.FileInputStream
import java.security.KeyStore
import java.security.MessageDigest
import java.util.Properties

plugins { id("com.android.application") }

val pinnedSigningSha256 = "6b9cee56a1d9f32bdd3f44cba5701bcda595d253accc33c502c3ed6169c07177"

data class SigningSettings(
    val storeFile: File,
    val storePassword: String,
    val keyAlias: String,
    val keyPassword: String,
    val expectedSha256: String,
    val source: String,
)

fun resolveSigningSettings(): SigningSettings? {
    val envStore = System.getenv("YEJIAN_STORE_FILE")?.trim().orEmpty()
    if (envStore.isNotEmpty()) {
        val file = File(envStore).let { if (it.isAbsolute) it else rootProject.file(envStore) }
        val storePass = System.getenv("YEJIAN_STORE_PASSWORD")?.trim().orEmpty()
        val alias = System.getenv("YEJIAN_KEY_ALIAS")?.trim().orEmpty()
        val keyPass = System.getenv("YEJIAN_KEY_PASSWORD")?.trim().orEmpty()
        val sha = System.getenv("YEJIAN_SIGNING_SHA256")?.trim().orEmpty().ifEmpty { pinnedSigningSha256 }
        return SigningSettings(file, storePass, alias, keyPass, sha.lowercase(), "环境变量 YEJIAN_*")
    }

    val candidates = listOf(
        rootProject.file("keystore.properties"),
        File(System.getProperty("user.home"), ".yejian/signing/keystore.properties"),
    )
    val propsFile = candidates.firstOrNull { it.isFile } ?: return null
    val props = Properties().apply { FileInputStream(propsFile).use { load(it) } }
    val rawStore = props.getProperty("storeFile")?.trim().orEmpty()
    val file = File(rawStore).let { if (it.isAbsolute) it else File(propsFile.parentFile, rawStore) }
    val storePass = props.getProperty("storePassword")?.trim().orEmpty()
    val alias = props.getProperty("keyAlias")?.trim().orEmpty()
    val keyPass = props.getProperty("keyPassword")?.trim().orEmpty()
    val sha = props.getProperty("expectedSha256")?.trim().orEmpty().ifEmpty { pinnedSigningSha256 }
    return SigningSettings(file, storePass, alias, keyPass, sha.lowercase(), propsFile.absolutePath)
}

val signingSettings = resolveSigningSettings()
val hasValidSigningFiles = signingSettings != null &&
    signingSettings.storeFile.isFile &&
    signingSettings.storePassword.isNotEmpty() &&
    signingSettings.keyAlias.isNotEmpty() &&
    signingSettings.keyPassword.isNotEmpty()

android {
    namespace = "studio.yejian.pad"
    compileSdk = 36
    defaultConfig {
        applicationId = "studio.yejian.pad"
        minSdk = 26
        targetSdk = 36
        versionCode = 25
        versionName = "0.9.10"
    }
    signingConfigs {
        create("release") {
            if (hasValidSigningFiles && signingSettings != null) {
                storeFile = signingSettings.storeFile
                storePassword = signingSettings.storePassword
                keyAlias = signingSettings.keyAlias
                keyPassword = signingSettings.keyPassword
            }
        }
    }
    buildTypes {
        getByName("debug") {
            if (hasValidSigningFiles) {
                signingConfig = signingConfigs.getByName("release")
            }
        }
        getByName("release") {
            isDebuggable = false
            signingConfig = signingConfigs.getByName("release")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

val verifyReleaseSigning = tasks.register("verifyReleaseSigning") {
    val cfg = signingSettings
    doLast {
        if (cfg == null) {
            throw GradleException(
                "未找到永久发布签名配置。请配置 ~/.yejian/signing/keystore.properties、" +
                    "项目根目录 keystore.properties 或环境变量 YEJIAN_STORE_FILE / YEJIAN_STORE_PASSWORD / YEJIAN_KEY_ALIAS / YEJIAN_KEY_PASSWORD。"
            )
        }
        if (!cfg.storeFile.isFile) {
            throw GradleException("签名密钥库文件不存在: ${cfg.storeFile.absolutePath} (来源: ${cfg.source})")
        }
        if (cfg.storePassword.isEmpty() || cfg.keyAlias.isEmpty() || cfg.keyPassword.isEmpty()) {
            throw GradleException("签名配置缺少 storePassword / keyAlias / keyPassword (来源: ${cfg.source})")
        }
        val ks = KeyStore.getInstance(cfg.storeFile, cfg.storePassword.toCharArray())
        val cert = ks.getCertificate(cfg.keyAlias)
            ?: throw GradleException("密钥库中未找到别名 '${cfg.keyAlias}': ${cfg.storeFile.absolutePath}")
        val actualSha256 = MessageDigest.getInstance("SHA-256")
            .digest(cert.encoded)
            .joinToString("") { "%02x".format(it) }
        val expected = cfg.expectedSha256.replace(":", "").lowercase()
        if (actualSha256 != expected) {
            throw GradleException(
                "签名证书 SHA-256 不匹配！\n" +
                    "期望: $expected\n" +
                    "实际: $actualSha256\n" +
                    "来源: ${cfg.storeFile.absolutePath} (alias=${cfg.keyAlias})"
            )
        }
        logger.lifecycle("Verified release signing certificate SHA-256: $actualSha256 (${cfg.storeFile.absolutePath})")
    }
}

tasks.matching {
    it.name in setOf("validateSigningRelease", "packageRelease", "assembleRelease", "bundleRelease")
}.configureEach {
    dependsOn(verifyReleaseSigning)
}
