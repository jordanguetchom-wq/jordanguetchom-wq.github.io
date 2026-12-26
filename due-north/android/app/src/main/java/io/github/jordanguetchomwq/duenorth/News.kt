package io.github.jordanguetchomwq.duenorth

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import org.json.JSONArray
import org.json.JSONObject
import java.io.FileNotFoundException
import java.io.InputStream

/** What happened outside the screens, kept until they ask for it. src/ui/phone.ts lists what each part means. */
object News {
    @set:Synchronized var open: String? = null
    @set:Synchronized var text: String? = null
    @set:Synchronized var answered = false
    private var saved: String? = null
    private val shared = mutableListOf<Uri>()
    private var told = 0

    /** "yes", "no", or anything else if they changed their mind. */
    @Synchronized fun saved(answer: String) { saved = answer }

    /** Only files another app hands over. An address inside this phone's storage could be a trick to read our own. */
    @Synchronized fun share(context: Context, files: List<Uri>) {
        shared += files.filter { it.scheme == "content" && it.authority?.startsWith(context.packageName) != true }
    }

    /** One of the shared files, by the number the screens were told. */
    fun file(context: Context, number: String): InputStream {
        val file = synchronized(this) { number.toIntOrNull()?.let(shared::getOrNull) } ?: throw FileNotFoundException()
        return try {
            context.contentResolver.openInputStream(file)
        } catch (_: SecurityException) {
            null // the other app took it back
        } ?: throw FileNotFoundException()
    }

    @Synchronized fun take(context: Context): String {
        val files = shared.withIndex().drop(told).map { (i, file) -> JSONObject().put("name", nameOf(context, file)).put("url", "shared/$i") }
        val news = JSONObject().put("done", JSONArray(Reminders.takeDone(context))).put("open", open ?: JSONObject.NULL)
            .put("files", JSONArray(files)).put("text", text ?: JSONObject.NULL).put("answered", answered)
        saved?.let { news.put("saved", when (it) { "yes" -> true; "no" -> false; else -> JSONObject.NULL }) }
        told = shared.size
        open = null
        text = null
        answered = false
        saved = null
        return news.toString()
    }

    private fun nameOf(context: Context, file: Uri): String = runCatching {
        context.contentResolver.query(file, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null }
    }.getOrNull() ?: file.lastPathSegment ?: "Shared file"
}
