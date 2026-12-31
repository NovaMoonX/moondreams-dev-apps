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

    // The one database instance the service uses. Pointing an instance at the emulator changes the address the
    // Firebase SDK files it under, so a later FirebaseDatabase.getInstance() hands back a fresh instance on the real
    // database, which refuses the emulator's test sign-in. A release build never points at the emulator, so there the
    // kept instance is the same one getInstance() returns. `npm run tracking-database:check` fails any other caller.
    @Volatile
    private var instance: FirebaseDatabase? = null

    /** The database for the service's reads and writes, set up as the app asked (the emulator in a development build). */
    /** The database if this process has set it up already, else null; never sets it up. */
    fun existing(): FirebaseDatabase? = instance

    fun database(context: Context): FirebaseDatabase {
        ensure(context)
        return instance ?: FirebaseDatabase.getInstance().also { instance = it }
    }

    /**
     * The app's own database, when a development build has it as a second instance next to [instance] (#2059). Pointing
     * the service's instance at the emulator changes the key the SDK files it under, so the app's JavaScript, which
     * asks for the default instance, holds another one with its own connection. Null in a release build, where both are
     * the same, and until the app's JavaScript has set Firebase up, so this never makes an instance nobody uses.
     */
    fun appsOwn(context: Context, appConfigured: Boolean): FirebaseDatabase? {
        if (!appConfigured || !usesEmulator(context)) return null
        val own = instance ?: return null
        return runCatching { FirebaseDatabase.getInstance() }.getOrNull()?.takeIf { it !== own }
    }

    /**
     * A development build pointed at the test database: the only place test-only timings (LiveCheck's short lease)
     * apply. A release build is never debuggable, so this is false there whatever was saved.
     */
    fun usesEmulator(context: Context): Boolean {
        val debuggable = context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0
        val prefs = TrackingController.firebaseSettings()
        return debuggable && prefs.getString(EMULATOR_HOST, null) != null && prefs.getInt(EMULATOR_PORT, 0) > 0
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
        val db = FirebaseDatabase.getInstance()
        instance = db
        val host = prefs.getString(EMULATOR_HOST, null)
        val port = prefs.getInt(EMULATOR_PORT, 0)
        // Only a development build talks to the emulator; a release build never does, whatever was saved.
        if (debuggable && host != null && port > 0) {
            // The database's own connection log (logcat tags PersistentConnection, Connection), so the phone checks
            // show when the service's connection drops and comes back. Only before the instance's first use, so it
            // may already be too late when the app's JavaScript got here first; that's fine.
            runCatching { db.setLogLevel(com.google.firebase.database.Logger.Level.DEBUG) }
            // Fails if the JavaScript side already pointed this instance at the emulator, which is the same place.
            runCatching { db.useEmulator(host, port) }
        }
    }
}
