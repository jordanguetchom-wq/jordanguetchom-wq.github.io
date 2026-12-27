package io.github.jordanguetchomwq.duenorth

import android.Manifest.permission.POST_NOTIFICATIONS
import android.annotation.SuppressLint
import android.app.Activity
import android.app.NotificationManager
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager.PERMISSION_GRANTED
import android.graphics.Color
import android.net.Uri
import android.os.Build.VERSION.SDK_INT
import android.os.Bundle
import android.provider.Settings
import android.view.HapticFeedbackConstants
import android.view.View
import android.view.ViewGroup
import android.view.ViewTreeObserver
import android.view.WindowInsets
import android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
import android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.window.OnBackInvokedDispatcher
import java.io.File
import kotlin.concurrent.thread

/**
 * The only screen Android knows about. Inside it is a WebView showing the same screens as the website,
 * from files that are part of the app. This class connects them to the phone: the Back button, the strips
 * behind the clock and at the bottom, picking and saving files, and what other apps share with it.
 */
class MainActivity : Activity() {
    private lateinit var frame: View
    private lateinit var page: WebView
    private lateinit var top: View
    private lateinit var bottom: View

    /** False until the first screen has been drawn. The splash screen stays up that long. */
    private var isDrawn = false
    private var picking: ValueCallback<Array<Uri>>? = null

    /** What's being saved waits in a file, in case Android restarts the app while the person picks a place for it. */
    private val toSave get() = File(cacheDir, "to-save")

    @SuppressLint("SetJavaScriptEnabled") // it only ever runs the app's own files
    override fun onCreate(before: Bundle?) {
        super.onCreate(before)
        current = this
        // Picked from the list of recent apps, it gets the same intent again. That one has been dealt with.
        if (before == null && intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY == 0) receive(intent)
        setContentView(R.layout.main)
        frame = findViewById(R.id.frame)
        page = findViewById(R.id.page)
        top = findViewById(R.id.top)
        bottom = findViewById(R.id.bottom)

        page.settings.javaScriptEnabled = true
        page.settings.domStorageEnabled = true
        page.settings.allowFileAccess = false
        page.settings.blockNetworkLoads = true
        page.addJavascriptInterface(Phone(this), "dueNorthPhone")
        page.webViewClient = Client(Site(this))
        page.webChromeClient = FilePicker()
        page.loadUrl("${Site.HOME}#${before?.getString("place").orEmpty()}")

        waitForFirstScreen()
        fitBetweenBars()
        if (SDK_INT >= 33) onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT) { goBack() }
    }

    /** From here on Android can close the app at any moment. */
    override fun onStop() {
        super.onStop()
        Saved.finish()
    }

    override fun onDestroy() {
        if (current === this) current = null
        (page.parent as ViewGroup).removeView(page)
        page.destroy()
        super.onDestroy()
    }

    /** So it comes back to the same screen if Android restarts it, like when dark mode turns on. */
    override fun onSaveInstanceState(state: Bundle) {
        super.onSaveInstanceState(state)
        state.putString("place", Uri.parse(page.url.orEmpty()).fragment)
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) tellPage()
    }

    /** Tells the screens to ask for news. They also ask by themselves when they start. */
    fun tellPage() = runOnUiThread { page.evaluateJavascript("window.dueNorthNews?.()", null) }

    // ---------- the page ----------

    private inner class Client(private val site: Site) : WebViewClient() {
        /** Everything the page asks for is answered from inside the app, so it can't load anything from the internet. */
        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest) = site.answer(request.url)
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = request.url.host != Site.HOST

        /** The page crashed, or the phone needed its memory. Nothing is lost, so just start it again. */
        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            recreate()
            return true
        }
    }

    // ---------- Back ----------

    /** The page decides what Back does. When it has nowhere left to go, the app closes. */
    private fun goBack() = page.evaluateJavascript("window.dueNorthBack?.()") { if (it != "true") moveTaskToBack(true) }

    @SuppressLint("GestureBackNavigation") // newer phones use the callback set in onCreate
    @Deprecated("Still how Back works before Android 13")
    override fun onBackPressed() = goBack()

    // ---------- the strips behind the clock and at the bottom ----------

    private fun waitForFirstScreen() {
        val giveUp = System.currentTimeMillis() + 4000
        page.viewTreeObserver.addOnPreDrawListener(object : ViewTreeObserver.OnPreDrawListener {
            override fun onPreDraw(): Boolean {
                val canDraw = isDrawn || System.currentTimeMillis() > giveUp
                if (canDraw) page.viewTreeObserver.removeOnPreDrawListener(this) else page.postInvalidateDelayed(50)
                return canDraw
            }
        })
    }

    /** Newer phones draw apps behind the clock and the bottom bar. This keeps the page between them, and above the keyboard. */
    @Suppress("DEPRECATION")
    private fun fitBetweenBars() {
        if (SDK_INT < 30) return
        window.setDecorFitsSystemWindows(false)
        window.statusBarColor = Color.TRANSPARENT
        window.navigationBarColor = Color.TRANSPARENT
        window.isNavigationBarContrastEnforced = false
        frame.setOnApplyWindowInsetsListener { _, insets ->
            val edges = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime())
            top.layoutParams = top.layoutParams.apply { height = edges.top }
            bottom.layoutParams = bottom.layoutParams.apply { height = edges.bottom }
            frame.setPadding(edges.left, 0, edges.right, 0)
            WindowInsets.CONSUMED
        }
    }

    /** The strips take the colour of the screen next to them, and the clock turns dark or light to match. */
    @Suppress("DEPRECATION")
    fun showColours(above: Int, below: Int) = runOnUiThread {
        isDrawn = true
        // What shows beside a camera in the corner, and for a blink when the keyboard closes.
        frame.setBackgroundColor(below)
        page.setBackgroundColor(below)
        val darkClock = Color.luminance(above) > 0.3f
        val darkButtons = Color.luminance(below) > 0.3f
        if (SDK_INT >= 30) {
            top.setBackgroundColor(above)
            bottom.setBackgroundColor(below)
            val dark = (if (darkClock) APPEARANCE_LIGHT_STATUS_BARS else 0) or (if (darkButtons) APPEARANCE_LIGHT_NAVIGATION_BARS else 0)
            window.insetsController?.setSystemBarsAppearance(dark, APPEARANCE_LIGHT_STATUS_BARS or APPEARANCE_LIGHT_NAVIGATION_BARS)
        } else {
            window.statusBarColor = above
            window.navigationBarColor = below
            window.decorView.systemUiVisibility =
                (if (darkClock) View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR else 0) or (if (darkButtons) View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR else 0)
        }
    }

    fun tap() = runOnUiThread {
        page.performHapticFeedback(if (SDK_INT >= 30) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.VIRTUAL_KEY)
    }

    // ---------- files ----------

    private inner class FilePicker : WebChromeClient() {
        override fun onShowFileChooser(view: WebView, answer: ValueCallback<Array<Uri>>, wants: FileChooserParams): Boolean {
            picking?.onReceiveValue(null)
            picking = answer
            val many = wants.mode == FileChooserParams.MODE_OPEN_MULTIPLE
            openPicker(Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, many), PICK)
            return true
        }
    }

    /** Asks where to put a file, then writes it there. */
    fun saveFile(name: String, type: String, text: String) {
        toSave.writeText(text)
        runOnUiThread { openPicker(Intent(Intent.ACTION_CREATE_DOCUMENT).setType(type).putExtra(Intent.EXTRA_TITLE, name), SAVE) }
    }

    private fun openPicker(intent: Intent, code: Int) = try {
        startActivityForResult(intent.addCategory(Intent.CATEGORY_OPENABLE), code)
    } catch (_: ActivityNotFoundException) {
        onActivityResult(code, RESULT_CANCELED, null) // a few phones have no file picker
    }

    @Deprecated("The newer way needs a library")
    public override fun onActivityResult(code: Int, result: Int, data: Intent?) {
        val picked = if (result == RESULT_OK && data != null) data.clipData?.let { clip -> List(clip.itemCount) { clip.getItemAt(it).uri } } ?: listOfNotNull(data.data) else emptyList()
        when (code) {
            PICK -> {
                picking?.onReceiveValue(picked.toTypedArray().ifEmpty { null })
                picking = null
            }
            SAVE -> if (picked.isEmpty()) News.saved("changed their mind") else thread {
                val worked = runCatching { contentResolver.openOutputStream(picked[0], "wt")!!.use { out -> toSave.inputStream().use { it.copyTo(out) } } }.isSuccess
                News.saved(if (worked) "yes" else "no")
                tellPage()
            }
        }
    }

    // ---------- reminders: asking the phone ----------

    private val settings get() = getSharedPreferences("app", MODE_PRIVATE)

    /** Android 13 and up ask the person first, and stop asking after two no's. */
    private val canAsk get() = SDK_INT >= 33 && checkSelfPermission(POST_NOTIFICATIONS) != PERMISSION_GRANTED &&
        (!settings.getBoolean("asked", false) || shouldShowRequestPermissionRationale(POST_NOTIFICATIONS))

    fun reminders() = when {
        getSystemService(NotificationManager::class.java).areNotificationsEnabled() -> "on"
        canAsk -> "ask"
        else -> "off"
    }

    fun allowReminders() = runOnUiThread {
        if (SDK_INT >= 33 && canAsk) {
            settings.edit().putBoolean("asked", true).apply()
            requestPermissions(arrayOf(POST_NOTIFICATIONS), ASK)
        } else startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName))
    }

    override fun onRequestPermissionsResult(code: Int, wanted: Array<out String>, answers: IntArray) {
        if (code != ASK || answers.isEmpty()) return
        News.answered = true
        tellPage()
    }

    // ---------- what other apps send ----------

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        receive(intent)
        tellPage()
    }

    /** Opened from a reminder, or by another app with a file or some text for it. */
    @Suppress("DEPRECATION")
    private fun receive(intent: Intent) {
        intent.getStringExtra(OPEN)?.let { News.open = it }
        when (intent.action) {
            Intent.ACTION_VIEW -> News.share(this, listOfNotNull(intent.data))
            Intent.ACTION_SEND_MULTIPLE -> News.share(this, intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM).orEmpty())
            Intent.ACTION_SEND -> {
                val file = intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)
                if (file != null) News.share(this, listOf(file))
                else News.text = listOfNotNull(intent.getStringExtra(Intent.EXTRA_SUBJECT)?.let { "Subject: $it" }, intent.getCharSequenceExtra(Intent.EXTRA_TEXT)).joinToString("\n\n").ifEmpty { null }
            }
        }
    }

    companion object {
        /** The screen a reminder leads to. */
        const val OPEN = "open"
        private const val PICK = 1
        private const val SAVE = 2
        private const val ASK = 3

        /** The open app, if there is one. */
        @SuppressLint("StaticFieldLeak") // cleared in onDestroy
        var current: MainActivity? = null
            private set
    }
}
