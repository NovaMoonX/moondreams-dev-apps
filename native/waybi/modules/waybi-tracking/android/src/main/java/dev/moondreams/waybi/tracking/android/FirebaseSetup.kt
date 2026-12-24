package dev.moondreams.waybi.tracking.android

import android.content.Context
import android.content.pm.ApplicationInfo
import android.util.Log
import com.google.firebase.appcheck.FirebaseAppCheck
import com.google.firebase.appcheck.debug.DebugAppCheckProviderFactory
import com.google.firebase.appcheck.playintegrity.PlayIntegrityAppCheckProviderFactory
import com.google.firebase.database.FirebaseDatabase

/**
 * An upload can run while the app's JavaScript isn't running (after the app was killed, or at
 * boot), so it can't rely on the JavaScript side's Firebase setup. The app tells the module that
 * setup when it starts (`configureTrackingUploads`); this applies it once per process, before
 * the first upload: the same App Check provider, and in a debuggable build the local emulator.
 */
internal object FirebaseSetup {
    const val EMULATOR_HOST = "emulatorHost"
    const val EMULATOR_PORT = "emulatorPort"
    const val DEBUG_APP_CHECK = "debugAppCheck"

    @Volatile
    private var done = false

    @Synchronized
    fun ensure(context: Context) {
        if (done) return
        done = true
        val prefs = TrackingController.firebaseSettings()
        val debuggable = context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0
        val factory = if (debuggable && prefs.getBoolean(DEBUG_APP_CHECK, false)) {
            DebugAppCheckProviderFactory.getInstance()
        } else {
            PlayIntegrityAppCheckProviderFactory.getInstance()
        }
        runCatching { FirebaseAppCheck.getInstance().installAppCheckProviderFactory(factory) }
        val host = prefs.getString(EMULATOR_HOST, null)
        val port = prefs.getInt(EMULATOR_PORT, 0)
        // Only a development build talks to the emulator; a release build never does, whatever was saved.
        if (debuggable && host != null && port > 0) {
            // Fails if the JavaScript side already pointed this instance at the emulator, which is the same place.
            val applied = runCatching { FirebaseDatabase.getInstance().useEmulator(host, port) }
            // Development builds only: says where background uploads go, so a test run can tell the emulator from
            // the real database when uploads never arrive.
            Log.i(
                "WaybiTracking",
                "uploads: emulator $host:$port ${applied.exceptionOrNull()?.message ?: "applied"}; " +
                    "database ${FirebaseDatabase.getInstance().reference}",
            )
        } else if (debuggable) {
            Log.i("WaybiTracking", "uploads: no emulator saved (host=$host, port=$port); database ${FirebaseDatabase.getInstance().reference}")
        }
    }
}
