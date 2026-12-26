package io.github.jordanguetchomwq.duenorth

import android.content.Context
import android.net.Uri
import android.webkit.WebResourceResponse
import java.io.IOException
import java.io.InputStream

/** Plays the part of the website. The page asks for its files as usual, and they come from inside the app. */
class Site(private val context: Context) {
    fun answer(url: Uri): WebResourceResponse {
        val path = url.path.orEmpty().removePrefix("/")
        return try {
            when {
                url.host != HOST -> missing()
                path.startsWith("shared/") -> found("application/octet-stream", News.file(context, path.removePrefix("shared/")))
                else -> found(TYPES[path.substringAfterLast('.')] ?: "application/octet-stream", context.assets.open("web/$path"))
            }
        } catch (_: IOException) {
            missing()
        }
    }

    private fun found(type: String, file: InputStream) = WebResourceResponse(type, "utf-8", 200, "OK", emptyMap(), file)
    private fun missing() = WebResourceResponse("text/plain", "utf-8", 404, "Not Found", emptyMap(), "".byteInputStream())

    companion object {
        /** An address Google keeps free for exactly this. It never leads to a real website. */
        const val HOST = "appassets.androidplatform.net"
        const val HOME = "https://$HOST/index.html"

        private val TYPES = mapOf("html" to "text/html", "css" to "text/css", "js" to "text/javascript", "svg" to "image/svg+xml", "woff2" to "font/woff2")
    }
}
