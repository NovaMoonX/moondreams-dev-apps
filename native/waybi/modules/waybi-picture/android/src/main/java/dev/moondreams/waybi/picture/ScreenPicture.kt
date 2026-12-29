package dev.moondreams.waybi.picture

import android.graphics.Bitmap
import android.graphics.Canvas
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.PixelCopy
import android.view.SurfaceView
import android.view.View
import android.view.ViewGroup
import android.view.Window
import androidx.annotation.RequiresApi
import java.io.File
import java.util.UUID
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * One picture of Waybi's own window, scaled down and saved as a JPEG. The map draws on a surface of its own under the
 * window, which has a see-through hole there: a plain copy of the window leaves the map out, and drawing the map last
 * covers the buttons and the sheet over it. So each surface is copied first and the window goes on top, as on screen.
 * Runs on the main thread and saves on its own.
 */
@RequiresApi(Build.VERSION_CODES.O)
internal class ScreenPicture(
    private val window: Window,
    private val folder: File,
    private val longSide: Int,
) {
    private val main = Handler(Looper.getMainLooper())

    fun take(done: (Result<Map<String, Any>>) -> Unit) {
        val root = window.decorView
        if (root.width == 0 || root.height == 0) return done(Result.failure(IllegalStateException("No window to picture")))
        val picture = runCatching { Bitmap.createBitmap(root.width, root.height, Bitmap.Config.ARGB_8888) }
            .getOrElse { return done(Result.failure(it)) }
        val canvas = Canvas(picture)
        drawSurfaces(surfacesIn(root), canvas) {
            copy(picture.width, picture.height, { into, listener -> PixelCopy.request(window, into, listener, main) }) { top ->
                if (top == null) return@copy done(Result.failure(IllegalStateException("The window could not be copied")))
                canvas.drawBitmap(top, 0f, 0f, null)
                top.recycle()
                Thread { save(picture).let { saved -> main.post { done(saved) } } }.start()
            }
        }
    }

    /** One after another, in the order they are drawn; a surface that can't be copied is left out. */
    private fun drawSurfaces(surfaces: List<SurfaceView>, canvas: Canvas, then: () -> Unit) {
        val surface = surfaces.firstOrNull() ?: return then()
        copy(surface.width, surface.height, { into, listener -> PixelCopy.request(surface, into, listener, main) }) { copied ->
            if (copied != null) {
                val at = IntArray(2).also(surface::getLocationInWindow)
                canvas.drawBitmap(copied, at[0].toFloat(), at[1].toFloat(), null)
                copied.recycle()
            }
            drawSurfaces(surfaces.drop(1), canvas, then)
        }
    }

    private fun copy(
        width: Int,
        height: Int,
        request: (Bitmap, PixelCopy.OnPixelCopyFinishedListener) -> Unit,
        then: (Bitmap?) -> Unit,
    ) {
        val into = runCatching { Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888) }.getOrElse { return then(null) }
        // Asking throws when the surface has gone in the meantime.
        runCatching { request(into) { result -> then(if (result == PixelCopy.SUCCESS) into else null) } }
            .onFailure { then(null) }
    }

    private fun surfacesIn(view: View): List<SurfaceView> = when {
        !view.isShown -> emptyList()
        view is SurfaceView -> if (view.width > 0 && view.height > 0 && view.holder.surface.isValid) listOf(view) else emptyList()
        view is ViewGroup -> (0 until view.childCount).flatMap { surfacesIn(view.getChildAt(it)) }
        else -> emptyList()
    }

    private fun save(picture: Bitmap): Result<Map<String, Any>> = runCatching {
        val scale = (longSide.toFloat() / max(picture.width, picture.height)).coerceAtMost(1f)
        val width = (picture.width * scale).roundToInt()
        val height = (picture.height * scale).roundToInt()
        val small = Bitmap.createScaledBitmap(picture, width, height, true)
        // Only one picture is ever wanted, so an older one that was never thrown away goes here.
        folder.deleteRecursively()
        folder.mkdirs()
        val file = File(folder, "${UUID.randomUUID()}.jpg")
        file.outputStream().use { small.compress(Bitmap.CompressFormat.JPEG, QUALITY, it) }
        mapOf("uri" to Uri.fromFile(file).toString(), "width" to width, "height" to height)
    }

    private companion object {
        const val QUALITY = 75
    }
}
