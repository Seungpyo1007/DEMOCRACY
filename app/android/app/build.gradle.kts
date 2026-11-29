import java.util.Properties

fun localProperty(key: String): String? {
    val file = rootProject.file("local.properties")
    if (!file.exists()) return null
    return Properties().apply { file.inputStream().use(::load) }.getProperty(key)
}

// Upload key for Play, from android/key.properties (gitignored; the keystore
// itself lives outside the repo). Without it, e.g. on CI, release builds fall
// back to the debug key so `flutter build` still works; Play rejects those.
val keyProperties = Properties().apply {
    val file = rootProject.file("key.properties")
    if (file.exists()) file.inputStream().use(::load)
}

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

android {
    namespace = "com.democracy.kr.democracy"
    // flutter_secure_storage 11 compiles against Android 37 and requires its
    // dependents to as well; Flutter 3.44's default is still 36.
    compileSdk = 37
    ndkVersion = flutter.ndkVersion

    // Glance (the home-screen widget) is written in Compose.
    buildFeatures {
        compose = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    defaultConfig {
        // Confirmed application ID. `flutter create --org com.democracy.kr` seeds
        // this as "<org>.<project-name>"; the trailing project segment is dropped
        // here so the shipped identifier matches the reverse-DNS of the service
        // domain. Kept intentionally distinct from `namespace` above, which stays
        // on the generated value so the Kotlin source package need not move.
        applicationId = "com.democracy.kr"
        // You can update the following values to match your application needs.
        // For more information, see: https://flutter.dev/to/review-gradle-config.
        minSdk = flutter.minSdkVersion
        targetSdk = flutter.targetSdkVersion
        versionCode = flutter.versionCode
        versionName = flutter.versionName
        // Kakao's redirect scheme is kakao<native app key>. Not a secret, but
        // per environment: pass -PKAKAO_NATIVE_KEY=… or set it in
        // android/local.properties.
        manifestPlaceholders["kakaoNativeKey"] =
            (project.findProperty("KAKAO_NATIVE_KEY") as String?)
                ?: localProperty("KAKAO_NATIVE_KEY")
                ?: ""
    }

    signingConfigs {
        create("upload") {
            keyAlias = keyProperties.getProperty("keyAlias")
            keyPassword = keyProperties.getProperty("keyPassword")
            storeFile = keyProperties.getProperty("storeFile")?.let(::file)
            storePassword = keyProperties.getProperty("storePassword")
        }
    }

    buildTypes {
        release {
            signingConfig = if (keyProperties.getProperty("storeFile") != null) {
                signingConfigs.getByName("upload")
            } else {
                signingConfigs.getByName("debug")
            }
        }
    }
}

kotlin {
    compilerOptions {
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
    }
}

flutter {
    source = "../.."
}

dependencies {
    // Gemini Nano on the device through AICore, for the AI tab. No cloud
    // model and no key: see OnDeviceAiPlugin.kt. The GenAI libraries declare
    // minSdk 26; the manifest overrides that and the bridge only loads on 26+.
    implementation("com.google.mlkit:genai-prompt:1.0.0-beta4")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")
    // The home-screen widget (widget/DemocracyWidget.kt).
    implementation("androidx.glance:glance-appwidget:1.1.1")
}
