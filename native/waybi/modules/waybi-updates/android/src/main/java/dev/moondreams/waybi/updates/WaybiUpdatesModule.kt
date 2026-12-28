package dev.moondreams.waybi.updates

import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.install.model.UpdateAvailability
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Google Play's own answer to "is there an update for this phone?", from Play's in-app updates library. It only
 * reads: it never starts a download or shows Play's update sheet. Any failure answers "unknown", never an error.
 */
class WaybiUpdatesModule : Module() {
    override fun definition() = ModuleDefinition {
        Name("WaybiUpdates")

        AsyncFunction("playUpdate") { promise: Promise ->
            val context = appContext.reactContext
            if (context == null) {
                promise.resolve(mapOf("availability" to "unknown", "versionCode" to null))
                return@AsyncFunction
            }
            try {
                AppUpdateManagerFactory.create(context).appUpdateInfo
                    .addOnSuccessListener { info ->
                        val availability = when (info.updateAvailability()) {
                            UpdateAvailability.UPDATE_AVAILABLE -> "available"
                            UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS -> "available"
                            UpdateAvailability.UPDATE_NOT_AVAILABLE -> "none"
                            else -> "unknown"
                        }
                        promise.resolve(mapOf("availability" to availability, "versionCode" to info.availableVersionCode()))
                    }
                    .addOnFailureListener { promise.resolve(mapOf("availability" to "unknown", "versionCode" to null)) }
            } catch (error: Exception) {
                promise.resolve(mapOf("availability" to "unknown", "versionCode" to null))
            }
        }
    }
}
