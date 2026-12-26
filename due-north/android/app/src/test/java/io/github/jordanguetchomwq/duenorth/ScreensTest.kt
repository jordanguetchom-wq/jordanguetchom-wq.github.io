package io.github.jordanguetchomwq.duenorth

import android.app.Activity
import android.app.Application
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.webkit.WebView
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.io.ByteArrayOutputStream
import java.io.File

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [26, 34, 36])
class ScreensTest {
    private val app: Application = RuntimeEnvironment.getApplication()
    private val site = Site(app)
    private fun ask(address: String) = site.answer(Uri.parse(address))
    private fun news() = JSONObject(News.take(app))
    private fun has(address: String, content: String) = shadowOf(app.contentResolver).registerInputStream(Uri.parse(address), content.byteInputStream())

    @Before fun forgetOldNews() { news() }

    @Test fun `every file the screens ask for is in the app, with the right type`() {
        val page = ask(Site.HOME)
        assertEquals(200, page.statusCode)
        assertEquals("text/html", page.mimeType)
        val asked = Regex("(?:src|href)=\"([^\"]+)\"").findAll(page.data.reader().readText()).map { it.groupValues[1] }.filter { !it.endsWith(".webmanifest") && !it.endsWith("180.png") }.toList()
        assertTrue(asked.containsAll(listOf("style.css", "js/ui/app.js", "fonts/national-park.woff2", "icons/icon.svg")))
        for (file in asked + listOf("vendor/preact.js", "vendor/pdf.js", "vendor/pdf.worker.js")) assertEquals(file, 200, ask("https://${Site.HOST}/$file").statusCode)
        assertEquals("text/javascript", ask("https://${Site.HOST}/js/ui/app.js").mimeType)
        assertEquals("text/css", ask("https://${Site.HOST}/style.css").mimeType)
    }

    @Test fun `every script imports only files that are in the app`() {
        fun check(path: String, seen: MutableSet<String>) {
            if (!seen.add(path)) return
            val answer = ask("https://${Site.HOST}/$path")
            assertEquals(path, 200, answer.statusCode)
            if (path.startsWith("js/")) for (m in Regex("(?:from |import\\()\"(\\.[^\"]+)\"").findAll(answer.data.reader().readText())) check(File("/$path").parentFile!!.resolve(m.groupValues[1]).normalize().path.drop(1), seen)
        }
        val seen = mutableSetOf<String>()
        check("js/ui/app.js", seen)
        assertTrue("${seen.size} files", seen.size > 40)
    }

    @Test fun `anything else gets nothing, and never the internet`() {
        for (address in listOf("https://example.com/", "https://${Site.HOST}/nope.js", "https://${Site.HOST}/shared/99", "https://${Site.HOST}/shared/x")) assertEquals(address, 404, ask(address).statusCode)
    }

    @Test fun `what's saved comes back, and the newest wins`() {
        for (i in 1..50) assertTrue(Saved.write(app, "version $i é"))
        assertEquals("version 50 é", Saved.read(app))
        Saved.finish()
        assertEquals("version 50 é", File(app.filesDir, "due-north.json").readText())
    }

    @Test fun `a file shared to the app reaches the screens once`() {
        has("content://mail/1", "BEGIN:VCALENDAR")
        News.share(app, listOf(Uri.parse("content://mail/1")))
        val file = news().getJSONArray("files").getJSONObject(0)
        assertEquals("BEGIN:VCALENDAR", ask("https://${Site.HOST}/${file.getString("url")}").data.reader().readText())
        assertEquals(0, news().getJSONArray("files").length())
    }

    @Test fun `another app can't trick it into reading its own files`() {
        News.share(app, listOf("file:///data/data/${app.packageName}/files/due-north.json", "content://${app.packageName}.files/x", "https://example.com/x").map(Uri::parse))
        assertEquals(0, news().getJSONArray("files").length())
    }

    @Test fun `news about saving is only there when there is some`() {
        assertFalse(news().has("saved"))
        News.saved("yes"); assertEquals(true, news().get("saved"))
        News.saved("no"); assertEquals(false, news().get("saved"))
        News.saved("changed their mind"); assertEquals(JSONObject.NULL, news().get("saved"))
        assertFalse(news().has("saved"))
    }

    @Test fun `it opens, and an email shared to it becomes text with its subject`() {
        val email = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_SUBJECT, "HW 4 moved").putExtra(Intent.EXTRA_TEXT, "Now due Friday.")
        Robolectric.buildActivity(MainActivity::class.java, email).setup().use { open ->
            assertEquals("${Site.HOME}#", shadowOf(open.get().findViewById<WebView>(R.id.page)).lastLoadedUrl)
            assertEquals("Subject: HW 4 moved\n\nNow due Friday.", news().getString("text"))
            open.newIntent(Intent().putExtra(MainActivity.OPEN, "task/abc"))
            assertEquals("task/abc", news().getString("open"))
            assertEquals(true, news().isNull("open"))
        }
    }

    /** What the phone's file picker answers: a new file at this address. */
    private fun MainActivity.pick(address: String) = shadowOf(this).receiveResult(shadowOf(this).peekNextStartedActivityForResult().intent, Activity.RESULT_OK, Intent().setData(Uri.parse(address)))

    @Test fun `a backup is written where the person says`() {
        val file = ByteArrayOutputStream()
        shadowOf(app.contentResolver).registerOutputStream(Uri.parse("content://files/backup"), file)
        Robolectric.buildActivity(MainActivity::class.java).setup().use { open ->
            open.get().saveFile("backup.json", "application/json", "{\"tasks\":1}")
            open.get().pick("content://files/backup")
            assertEquals(true, waitForNews().get("saved"))
            assertEquals("{\"tasks\":1}", file.toString())
        }
    }

    @Test fun `it's still written if Android restarts the app in the meantime`() {
        val file = ByteArrayOutputStream()
        shadowOf(app.contentResolver).registerOutputStream(Uri.parse("content://files/backup"), file)
        Robolectric.buildActivity(MainActivity::class.java).setup().use { open ->
            open.get().saveFile("backup.json", "application/json", "{\"tasks\":1}")
            val asked = shadowOf(open.get()).peekNextStartedActivityForResult()
            open.recreate()
            open.get().onActivityResult(asked.requestCode, Activity.RESULT_OK, Intent().setData(Uri.parse("content://files/backup")))
            waitForNews()
            assertEquals("{\"tasks\":1}", file.toString())
        }
    }

    /** Files are written in the background, so this waits for the answer. */
    private fun waitForNews(): JSONObject {
        repeat(100) { news().let { if (it.has("saved")) return it }; Thread.sleep(20) }
        throw AssertionError("no answer")
    }

    @Test fun `the strips take the colours the screens give`() {
        assertEquals(Color.rgb(100, 189, 247), colour("rgb(100, 189, 247)"))
        assertEquals(Color.rgb(17, 29, 24), colour("rgba(17, 29, 24, 0.5)"))
        assertEquals(Color.WHITE, colour("transparent"))
    }
}
