package dev.moondreams.waybi.tracking.android

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.SystemClock
import android.util.Log
import com.google.firebase.database.DataSnapshot
import com.google.firebase.database.DatabaseError
import com.google.firebase.database.ValueEventListener

/**
 * Tells the database to connect as soon as the phone has a working network again (#1990). After time with no signal,
 * the database waits longer and longer between its own tries to reconnect, so a level change, a break or Hidden made
 * offline could stay "Not sent yet" for a minute or more after the signal came back (#2019's run, Dec 29). Once per
 * new working network it goes offline and online again, which starts a try at once; writes that wait are kept.
 *
 * Logs the three times the phone checks need (tag WaybiNet): the network back, the nudge, and the database connected.
 */
object ConnectionNudge {
    private const val TAG = "WaybiNet"
    @Volatile private var started = false
    @Volatile private var lastNetwork: Network? = null
    @Volatile private var backAtMs = 0L

    fun start(context: Context) {
        if (started) return
        started = true
        val app = context.applicationContext
        val manager = app.getSystemService(ConnectivityManager::class.java) ?: return
        runCatching {
            manager.registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
                override fun onCapabilitiesChanged(network: Network, caps: NetworkCapabilities) {
                    val works = caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
                        caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
                    if (!works || network == lastNetwork) return
                    lastNetwork = network
                    backAtMs = SystemClock.elapsedRealtime()
                    Log.i(TAG, "network back: a working network")
                    nudge(app)
                }

                override fun onLost(network: Network) {
                    if (network == lastNetwork) lastNetwork = null
                    Log.i(TAG, "network lost")
                }
            })
        }.onFailure { Log.w(TAG, "couldn't watch the network", it) }
    }

    @Volatile private var logging = false

    /** Set once the app's JavaScript has set Firebase up in this process (configureUploads). */
    @Volatile var appConfigured = false

    /**
     * Only once the database is in use in this process: by the tracking itself, or by the app once its JavaScript has
     * set Firebase up. Touched first here, it could be set up before the app points it at the emulator in development,
     * and a database nobody uses needs no nudge.
     */
    private fun nudge(context: Context) {
        val db = FirebaseSetup.existing() ?: if (appConfigured) FirebaseSetup.database(context) else return
        if (!logging) {
            logging = true
            db.reference.child(".info/connected").addValueEventListener(object : ValueEventListener {
                override fun onDataChange(snapshot: DataSnapshot) {
                    val now = snapshot.getValue(Boolean::class.java) == true
                    val since = if (backAtMs > 0) " ${SystemClock.elapsedRealtime() - backAtMs} ms after the network" else ""
                    Log.i(TAG, if (now) "database connected$since" else "database not connected")
                }
                override fun onCancelled(error: DatabaseError) = Unit
            })
        }
        // Probe #2059: is the app's database the same object as the one nudged? In a development build the emulator
        // changes the key the SDK files an instance under, so getInstance() may hand back a new one each time.
        runCatching {
            // Throwaway probe only: the app's own call, which tracking code must never make (tracking-database:check).
            val appsCall: () -> com.google.firebase.database.FirebaseDatabase = com.google.firebase.database.FirebaseDatabase::getInstance
            val a = appsCall()
            val b = appsCall()
            Log.i(TAG, "[Probe2059] nudged=${System.identityHashCode(db)} getInstance=${System.identityHashCode(a)} again=${System.identityHashCode(b)}")
        }
        runCatching {
            // Pending writes stay queued across this; only the waiting between reconnect tries is cut short.
            db.goOffline()
            db.goOnline()
            Log.i(TAG, "database asked to connect now")
        }.onFailure { Log.w(TAG, "couldn't nudge the database", it) }
    }
}
