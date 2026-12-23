package dev.moondreams.waybi.tracking.android

import android.content.Context
import android.content.pm.ApplicationInfo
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

    /** Where the database emulator was applied in this process, or null. Lives as long as the process, so a
     *  development build's JavaScript reload (which runs src/lib/firebase/emulators.ts again) can't apply it twice. */
    @Volatile
    private var databaseEmulator: String? = null

    /**
     * Points the app's Realtime Database at the local emulator, once per process, before anything reads it. The
     * JavaScript side calls this on Android instead of React Native Firebase's connectDatabaseEmulator, which makes
     * the database apply the emulator again on every later read; once a read has started that throws
     * "Cannot call useEmulator() after instance has already been initialized" on a native thread, where nothing
     * can catch it, and a development build shows its error screen (seen on CI's phone, Dec 23).
     * Returns true when this call applied it.
     */
    @Synchronized
    fun useDatabaseEmulator(host: String, port: Int): Boolean {
        if (databaseEmulator != null) return false
        databaseEmulator = "$host:$port"
        return runCatching { FirebaseDatabase.getInstance().useEmulator(host, port) }.isSuccess
    }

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
            // The same once-per-process step the JavaScript side uses, so the two never apply it twice.
            useDatabaseEmulator(host, port)
        }
    }
}
