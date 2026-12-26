package io.github.jordanguetchomwq.duenorth

import android.content.Context
import android.util.AtomicFile
import java.io.File
import java.io.FileNotFoundException
import java.io.IOException
import java.util.concurrent.Executors

/** Everything the person has added, as one file that only this app can open. What's in it is up to src/state.ts. */
object Saved {
    private val writer = Executors.newSingleThreadExecutor()
    @Volatile private var newest: String? = null
    @Volatile private var fits = true

    /** AtomicFile keeps the old version until the new one is safely written, so a dead battery can't ruin it. */
    private fun file(context: Context) = AtomicFile(File(context.filesDir, "due-north.json"))

    fun read(context: Context): String = newest ?: try {
        String(file(context).readFully())
    } catch (_: FileNotFoundException) {
        "" // the first time
    }

    /** Writes it in the background, so typing never waits for it. False if the last one didn't fit. */
    fun write(context: Context, text: String): Boolean {
        newest = text
        writer.execute {
            if (newest !== text) return@execute // there's a newer one right behind it
            val file = file(context)
            val out = try { file.startWrite() } catch (_: IOException) { null }
            fits = try {
                out!!.write(text.toByteArray())
                file.finishWrite(out)
                true
            } catch (_: Exception) {
                file.failWrite(out)
                false
            }
        }
        return fits
    }

    /** Waits for the writing to finish. */
    fun finish() = writer.submit {}.get()
}
