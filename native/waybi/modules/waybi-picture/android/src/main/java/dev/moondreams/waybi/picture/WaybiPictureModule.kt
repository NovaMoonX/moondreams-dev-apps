package dev.moondreams.waybi.picture

import android.os.Build
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

/** The app's side is `../index.ts`. */
class WaybiPictureModule : Module() {
    override fun definition() = ModuleDefinition {
        Name("WaybiPicture")

        AsyncFunction("take") { longSide: Int, promise: Promise ->
            val activity = appContext.currentActivity
            if (activity == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
                promise.resolve(null)
                return@AsyncFunction
            }
            val folder = File(activity.cacheDir, FOLDER)
            activity.runOnUiThread {
                ScreenPicture(activity.window, folder, longSide).take { result ->
                    result.fold(
                        { picture -> promise.resolve(picture) },
                        { error -> promise.reject(CodedException("ERR_SCREEN_PICTURE", error.message, error)) },
                    )
                }
            }
        }
    }

    private companion object {
        const val FOLDER = "problem-pictures"
    }
}
