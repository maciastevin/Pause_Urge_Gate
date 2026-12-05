plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// The gate UI lives once, in ../browser-extension/gate, and is shared with
// the Mac/Chrome extension. It's copied into the APK's assets at build time.
val gateSource = rootProject.file("../browser-extension/gate")
val generatedAssets = layout.buildDirectory.dir("generated/pauseAssets").get().asFile

val copyGate by tasks.registering(Copy::class) {
    from(gateSource)
    into(File(generatedAssets, "gate"))
}

android {
    namespace = "app.pause.urgegate"
    compileSdk = 36

    defaultConfig {
        applicationId = "app.pause.urgegate"
        minSdk = 26
        targetSdk = 36
        versionCode = 11
        versionName = "2.3.0"
    }

    signingConfigs {
        // Fixed (non-secret) debug key so every build — local or GitHub —
        // installs over the previous one without uninstalling.
        getByName("debug") {
            storeFile = file("pause-debug.keystore")
            storePassword = "android"
            keyAlias = "androiddebugkey"
            keyPassword = "android"
        }
        // Real upload key for Google Play. CI writes it from repository secrets
        // (PAUSE_UPLOAD_KEYSTORE_B64, PAUSE_UPLOAD_STORE_PASSWORD, PAUSE_UPLOAD_KEY_ALIAS,
        // PAUSE_UPLOAD_KEY_PASSWORD). Without them, release builds fall back to the debug key.
        val uploadStore = System.getenv("PAUSE_UPLOAD_KEYSTORE")
        if (!uploadStore.isNullOrBlank() && file(uploadStore).exists()) {
            create("upload") {
                storeFile = file(uploadStore)
                storePassword = System.getenv("PAUSE_UPLOAD_STORE_PASSWORD")
                keyAlias = System.getenv("PAUSE_UPLOAD_KEY_ALIAS")
                keyPassword = System.getenv("PAUSE_UPLOAD_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.findByName("upload") ?: signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }

    sourceSets["main"].assets.srcDir(generatedAssets)
}

tasks.named("preBuild") { dependsOn(copyGate) }

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.activity:activity-ktx:1.9.2")
    implementation("androidx.webkit:webkit:1.11.0")
    implementation("com.android.billingclient:billing:8.3.0")
    // Billing pulls in an old Fragment; ActivityResult APIs need 1.3+.
    implementation("androidx.fragment:fragment-ktx:1.8.5")
}
