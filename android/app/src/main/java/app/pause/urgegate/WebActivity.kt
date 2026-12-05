package app.pause.urgegate

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.provider.Settings
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject

const val ASSET_HOST = "appassets.androidplatform.net"
const val GATE_URL = "https://$ASSET_HOST/assets/gate/index.html"

/** Hosts the shared gate UI in a WebView and exposes the PauseNative bridge. */
abstract class WebActivity : ComponentActivity() {

    protected lateinit var web: WebView

    @Volatile
    var locked = false

    private var recognizer: SpeechRecognizer? = null
    private var pendingListen = false

    /** True while a system permission dialog is up, so the pause cover stays out of its way. */
    @Volatile
    var requestingPermission = false

    /** Strict lock: pin the pause screen (Android screen pinning) while the timer runs. */
    private fun strictLockEnabled(): Boolean =
        PauseStore.parsed(this)?.optJSONObject("settings")?.optBoolean("strictLock", false) == true

    /** When Strict lock last asked Android to pin; pinning briefly pauses the screen. */
    private var pinRequestedAt = 0L

    fun applyLock(value: Boolean) {
        locked = value
        try {
            if (value && strictLockEnabled()) {
                pinRequestedAt = android.os.SystemClock.elapsedRealtime()
                startLockTask()
            } else if (!value) {
                stopLockTask()
            }
        } catch (e: Exception) {
            // pinning unavailable or not active
        }
    }

    override fun onPause() {
        super.onPause()
        UrgeWatchService.gateInFront = false
        val pinning = android.os.SystemClock.elapsedRealtime() - pinRequestedAt < 5000
        if (locked && !requestingPermission && !isFinishing && !pinning) UrgeWatchService.instance?.coverNow()
    }

    override fun onResume() {
        super.onResume()
        UrgeWatchService.gateInFront = true
        UrgeWatchService.instance?.uncover()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        // Back in front (e.g. after the pinning message): make sure no cover is left on top.
        if (hasFocus) {
            UrgeWatchService.gateInFront = true
            UrgeWatchService.instance?.uncover()
        }
    }

    private val notifyPermission =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) {
            requestingPermission = false
            js("window.PauseApp && window.PauseApp.refresh()")
        }

    private val micPermission =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
            requestingPermission = false
            if (granted && pendingListen) {
                startListening()
            } else if (!granted) {
                js("window.__pauseSpeechError && window.__pauseSpeechError('denied')")
            }
            pendingListen = false
        }

    abstract fun startUrl(): String

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val loader = WebViewAssetLoader.Builder()
            .setDomain(ASSET_HOST)
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        web = WebView(this)
        web.setBackgroundColor(ContextCompat.getColor(this, R.color.bg))
        web.settings.javaScriptEnabled = true
        web.settings.domStorageEnabled = true
        web.settings.mediaPlaybackRequiresUserGesture = false
        web.settings.allowFileAccess = false

        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView?, request: WebResourceRequest?): WebResourceResponse? {
                val url = request?.url ?: return null
                return loader.shouldInterceptRequest(url)
            }

            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val url = request?.url ?: return false
                if (url.host == ASSET_HOST) return false
                openExternal(url.toString())
                return true
            }
        }

        web.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest?) {
                val req = request ?: return
                runOnUiThread {
                    if (req.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE) && hasMic()) {
                        req.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
                    } else {
                        req.deny()
                        if (!hasMic()) requestMic()
                    }
                }
            }
        }

        web.addJavascriptInterface(Bridge(), "PauseNative")
        // Android 15+ draws apps edge to edge: keep the page clear of the status bar,
        // navigation bar, camera cutout and keyboard.
        val root = android.widget.FrameLayout(this)
        root.setBackgroundColor(androidx.core.content.ContextCompat.getColor(this, R.color.bg))
        root.addView(web, android.widget.FrameLayout.LayoutParams(-1, -1))
        androidx.core.view.ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val t = androidx.core.view.WindowInsetsCompat.Type.systemBars() or
                androidx.core.view.WindowInsetsCompat.Type.displayCutout() or
                androidx.core.view.WindowInsetsCompat.Type.ime()
            val b = insets.getInsets(t)
            v.setPadding(b.left, b.top, b.right, b.bottom)
            androidx.core.view.WindowInsetsCompat.CONSUMED
        }
        setContentView(root)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (!locked) onBackWhenUnlocked()
            }
        })

        web.loadUrl(startUrl())
    }

    open fun onBackWhenUnlocked() {
        finish()
    }

    open fun closeFromWeb() {
        finish()
    }

    /** Google Play purchase for the $5 unlock. Restored quietly on every launch. */
    val billing: PauseBilling by lazy {
        PauseBilling(
            this,
            onOwned = { runOnUiThread { js("window.PauseApp && window.PauseApp.licensed('play')") } },
            onMessage = { m -> runOnUiThread { js("window.PauseApp && window.PauseApp.purchaseMessage(" + org.json.JSONObject.quote(m) + ")") } },
        )
    }

    override fun onDestroy() {
        recognizer?.destroy()
        recognizer = null
        web.destroy()
        super.onDestroy()
    }

    fun js(code: String) {
        runOnUiThread { if (::web.isInitialized) web.evaluateJavascript(code, null) }
    }

    fun requestMic() {
        requestingPermission = true
        micPermission.launch(Manifest.permission.RECORD_AUDIO)
    }

    fun hasMic(): Boolean =
        ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED

    fun openExternal(url: String) {
        try {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (e: Exception) {
            // no browser — nothing to do
        }
    }

    fun openAccessibilitySettings() {
        try {
            startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
        } catch (e: Exception) {
            startActivity(Intent(Settings.ACTION_SETTINGS))
        }
    }

    fun stopListening() {
        try {
            recognizer?.cancel()
        } catch (e: Exception) {
            // already stopped
        }
    }

    fun startListening() {
        if (!hasMic()) {
            pendingListen = true
            requestMic()
            return
        }
        recognizer?.destroy()
        val r = SpeechRecognizer.createSpeechRecognizer(this)
        recognizer = r
        r.setRecognitionListener(object : RecognitionListener {
            override fun onResults(results: Bundle?) {
                val text = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull() ?: ""
                js("window.__pauseSpeech && window.__pauseSpeech(${JSONObject.quote(text)})")
            }

            override fun onError(error: Int) {
                val code = when (error) {
                    SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "denied"
                    SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "nomatch"
                    SpeechRecognizer.ERROR_CLIENT -> "cancelled"
                    else -> "error"
                }
                js("window.__pauseSpeechError && window.__pauseSpeechError('$code')")
            }

            override fun onReadyForSpeech(params: Bundle?) {}
            override fun onBeginningOfSpeech() {}
            override fun onRmsChanged(rmsdB: Float) {}
            override fun onBufferReceived(buffer: ByteArray?) {}
            override fun onEndOfSpeech() {}
            override fun onPartialResults(partialResults: Bundle?) {
                val text = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull() ?: return
                js("window.__pauseSpeechPartial && window.__pauseSpeechPartial(${JSONObject.quote(text)})")
            }
            override fun onEvent(eventType: Int, params: Bundle?) {}
        })
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-US")
            .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
            .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
        r.startListening(intent)
    }

    /** window.PauseNative in the gate UI. Called on a WebView background thread. */
    inner class Bridge {
        @JavascriptInterface
        fun load(): String = PauseStore.load(this@WebActivity) ?: ""

        @JavascriptInterface
        fun save(json: String) {
            PauseStore.save(this@WebActivity, json)
        }

        @JavascriptInterface
        fun platform(): String = "android"

        @JavascriptInterface
        fun isProtectionOn(): Boolean = UrgeWatchService.isEnabled(this@WebActivity)

        @JavascriptInterface
        fun openProtectionSettings() {
            runOnUiThread { openAccessibilitySettings() }
        }

        @JavascriptInterface
        fun openUrl(url: String) {
            runOnUiThread { openExternal(url) }
        }

        @JavascriptInterface
        fun close() {
            runOnUiThread { closeFromWeb() }
        }

        @JavascriptInterface
        fun setLocked(value: Boolean) {
            locked = value
            runOnUiThread { applyLock(value) }
        }

        @JavascriptInterface
        fun openPinningSettings() {
            runOnUiThread {
                try {
                    startActivity(Intent(Settings.ACTION_SECURITY_SETTINGS))
                } catch (e: Exception) {
                    startActivity(Intent(Settings.ACTION_SETTINGS))
                }
            }
        }

        @JavascriptInterface
        fun canListen(): Boolean = SpeechRecognizer.isRecognitionAvailable(this@WebActivity)

        @JavascriptInterface
        fun listApps(): String {
            val pm = packageManager
            val main = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
            val arr = org.json.JSONArray()
            pm.queryIntentActivities(main, 0)
                .map { it.activityInfo.packageName to it.loadLabel(pm).toString() }
                .filter { it.first != packageName }
                .distinctBy { it.first }
                .sortedBy { it.second.lowercase() }
                .forEach { (pkg, label) -> arr.put(JSONObject().put("pkg", pkg).put("label", label)) }
            return arr.toString()
        }

        @JavascriptInterface
        fun openApp(pkg: String) {
            runOnUiThread {
                val i = packageManager.getLaunchIntentForPackage(pkg)
                if (i != null) {
                    try {
                        startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                    } catch (e: Exception) {
                        // ignore
                    }
                }
            }
        }

        @JavascriptInterface
        fun stopListening() {
            runOnUiThread { this@WebActivity.stopListening() }
        }

        /** "family" when Private DNS points at a family filter, "custom", or "off". */
        @JavascriptInterface
        fun dnsStatus(): String {
            return try {
                val mode = Settings.Global.getString(contentResolver, "private_dns_mode") ?: ""
                val host = (Settings.Global.getString(contentResolver, "private_dns_specifier") ?: "").lowercase()
                when {
                    mode == "hostname" && (host.contains("family") || host.contains("adult-filter") || host.contains("cleanbrowsing")) -> "family"
                    mode == "hostname" && host.isNotEmpty() -> "custom"
                    else -> "off"
                }
            } catch (e: Exception) {
                "unknown"
            }
        }

        @JavascriptInterface
        fun openDnsSettings(hostname: String) {
            runOnUiThread {
                try {
                    val cm = getSystemService(android.content.ClipboardManager::class.java)
                    cm?.setPrimaryClip(android.content.ClipData.newPlainText("Private DNS", hostname))
                } catch (e: Exception) {
                    // clipboard unavailable
                }
                try {
                    startActivity(Intent(Settings.ACTION_WIRELESS_SETTINGS))
                } catch (e: Exception) {
                    startActivity(Intent(Settings.ACTION_SETTINGS))
                }
            }
        }

        @JavascriptInterface
        fun sendText(phone: String, body: String) {
            runOnUiThread {
                // Strict lock pins the pause screen; reaching out to a person is always allowed.
                try {
                    stopLockTask()
                } catch (e: Exception) {
                    // not pinned
                }
                try {
                    startActivity(
                        Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:" + Uri.encode(phone)))
                            .putExtra("sms_body", body)
                            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                    )
                } catch (e: Exception) {
                    openExternal("tel:" + phone)
                }
            }
        }

        @JavascriptInterface
        fun purchase() {
            runOnUiThread { billing.buy() }
        }

        @JavascriptInterface
        fun restoreQuiet() {
            runOnUiThread { billing.restore(quiet = true) }
        }

        @JavascriptInterface
        fun restorePurchases() {
            runOnUiThread { billing.restore(quiet = false) }
        }

        /** "2.3.1 (build 12)" for the About section. */
        @JavascriptInterface
        fun version(): String = try {
            val pi = packageManager.getPackageInfo(packageName, 0)
            val code = if (android.os.Build.VERSION.SDK_INT >= 28) pi.longVersionCode else @Suppress("DEPRECATION") pi.versionCode.toLong()
            "${pi.versionName} (build $code)"
        } catch (e: Exception) {
            "?"
        }

        @JavascriptInterface
        fun canNotify(): Boolean = PauseCheckJob.canNotify(this@WebActivity)

        @JavascriptInterface
        fun askNotify() {
            runOnUiThread {
                if (android.os.Build.VERSION.SDK_INT >= 33) {
                    requestingPermission = true
                    notifyPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
                }
            }
        }

        @JavascriptInterface
        fun listen() {
            runOnUiThread { startListening() }
        }
    }
}
