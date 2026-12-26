package io.github.jordanguetchomwq.duenorth

import android.graphics.Color
import android.webkit.JavascriptInterface
import org.json.JSONObject

/**
 * What the screens can ask the phone to do. They see it as `window.dueNorthPhone`; the other half is src/ui/phone.ts.
 * Only text can go across. The WebView calls these from a thread of its own.
 */
class Phone(private val app: MainActivity) {
    @JavascriptInterface fun load() = Saved.read(app)
    @JavascriptInterface fun save(state: String) = Saved.write(app, state)

    @JavascriptInterface fun remind(list: String) = Reminders.replace(app, list)
    @JavascriptInterface fun remindNow(reminder: String) = Reminders.show(app, Reminder(JSONObject(reminder)), isExample = true)
    @JavascriptInterface fun reminders() = app.reminders()
    @JavascriptInterface fun allowReminders() = app.allowReminders()

    @JavascriptInterface fun saveFile(name: String, type: String, text: String) = app.saveFile(name, type, text)
    @JavascriptInterface fun colours(top: String, bottom: String) = app.showColours(colour(top), colour(bottom))
    @JavascriptInterface fun tap() = app.tap()
    @JavascriptInterface fun news() = News.take(app)
}

/** "rgb(100, 189, 247)" as Android's kind of colour. */
fun colour(css: String): Int {
    val (red, green, blue) = Regex("[\\d.]+").findAll(css).map { it.value.toFloat().toInt() }.toList().takeIf { it.size >= 3 } ?: return Color.WHITE
    return Color.rgb(red, green, blue)
}
