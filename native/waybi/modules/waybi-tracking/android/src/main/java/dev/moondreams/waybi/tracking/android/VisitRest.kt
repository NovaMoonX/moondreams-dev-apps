package dev.moondreams.waybi.tracking.android

import android.content.Context
import com.google.android.gms.tasks.Tasks
import com.google.firebase.FirebaseApp
import com.google.firebase.appcheck.FirebaseAppCheck
import com.google.firebase.auth.FirebaseAuth
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.concurrent.TimeUnit

/**
 * One visit written with one web request to the database's REST address, never through the database library: the
 * library holds a write made offline and sends it on reconnecting, even to circles that stopped hearing meanwhile
 * (Hidden, a break, a place's switch off; visits-offline.yaml, Dec 28). Here a write either goes now, after the
 * audience was decided, or fails and the visit stays on the phone for the next try. The same rules apply as for any
 * write: the request carries the person's sign-in token, and App Check's where the app has one.
 *
 * The token goes in the address (the REST API's `auth` parameter), so nothing here logs the address, the response or
 * an error, and nothing it returns carries them. A retry after a lost answer writes the same key (the visit's own id),
 * which the rules take only once: the second try is refused and counts as sent, so a visit is saved and told once.
 */
internal object VisitRest {
    enum class Result { SENT, REFUSED, WAITING }

    /** On a background thread. [record] as VisitUpload builds it; the server's time placeholder goes as REST's own. */
    fun put(context: Context, path: String, record: Map<String, Any>): Result {
        val user = FirebaseAuth.getInstance().currentUser ?: return Result.WAITING
        val token = runCatching { Tasks.await(user.getIdToken(false), 15, TimeUnit.SECONDS).token }.getOrNull()
            ?: return Result.WAITING
        val appCheck = runCatching {
            Tasks.await(FirebaseAppCheck.getInstance().getAppCheckToken(false), 15, TimeUnit.SECONDS).token
        }.getOrNull()
        val url = address(context, path, token) ?: return Result.WAITING
        return try {
            val connection = (URL(url).openConnection() as HttpURLConnection).apply {
                requestMethod = "PUT"
                connectTimeout = 15_000
                readTimeout = 15_000
                doOutput = true
                setRequestProperty("Content-Type", "application/json")
                if (appCheck != null) setRequestProperty("X-Firebase-AppCheck", appCheck)
            }
            connection.outputStream.use { it.write(JSONObject(record).toString().toByteArray()) }
            val code = connection.responseCode
            connection.disconnect()
            when (code) {
                in 200..299 -> Result.SENT
                // The rules said no: the visit is already there (written once only), or can't ever be.
                401, 403 -> Result.REFUSED
                else -> Result.WAITING
            }
        } catch (e: Exception) {
            // No signal, or the server didn't answer: nothing was written, so it's tried again later. Never logged or
            // passed on: the address carries the sign-in token, and an error's text can repeat it.
            Result.WAITING
        }
    }

    /** The REST address of [path]: the emulator in a development build pointed at it, else the app's own database. */
    private fun address(context: Context, path: String, token: String): String? {
        val dbUrl = FirebaseApp.getInstance().options.databaseUrl ?: return null
        val auth = "auth=" + URLEncoder.encode(token, "UTF-8")
        if (FirebaseSetup.usesEmulator(context)) {
            val prefs = TrackingController.firebaseSettings()
            val host = prefs.getString(FirebaseSetup.EMULATOR_HOST, null) ?: return null
            val port = prefs.getInt(FirebaseSetup.EMULATOR_PORT, 0)
            val ns = URL(dbUrl).host.substringBefore('.')
            return "http://$host:$port/$path.json?ns=$ns&$auth"
        }
        return "${dbUrl.trimEnd('/')}/$path.json?$auth"
    }
}
