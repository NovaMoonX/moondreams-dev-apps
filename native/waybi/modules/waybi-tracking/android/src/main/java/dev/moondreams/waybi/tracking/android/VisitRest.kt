package dev.moondreams.waybi.tracking.android

import android.content.Context
import com.google.android.gms.tasks.Tasks
import com.google.firebase.FirebaseApp
import com.google.firebase.appcheck.FirebaseAppCheck
import com.google.firebase.auth.FirebaseAuth
import dev.moondreams.waybi.tracking.VisitSend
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
 * What the answers come to is VisitSend's (core, VisitSendTest): a 401 or 403 can be an expired token, so it tries once
 * more with fresh tokens and then reads the visit back; only "there" or a refusal with working tokens ends it.
 *
 * The token goes in the address (the REST API's `auth` parameter), so nothing here logs the address, the response or
 * an error, and nothing it returns carries them. Every try writes the same key (the visit's own id), which the rules
 * take only once, so a visit is saved and told once.
 */
internal object VisitRest {
    /** On a background thread. [record] as VisitUpload builds it; the server's time placeholder goes as REST's own. */
    fun put(context: Context, path: String, record: Map<String, Any>): VisitSend.Outcome {
        val body = JSONObject(record).toString()
        return VisitSend.run(
            put = { fresh -> request(context, path, "PUT", body, fresh)?.first },
            read = {
                val answer = request(context, path, "GET", null, fresh = false)
                when {
                    answer == null || answer.first !in 200..299 -> VisitSend.Read.FAILED
                    answer.second.trim() == "null" -> VisitSend.Read.ABSENT
                    else -> VisitSend.Read.THERE
                }
            },
        )
    }

    /** The status and body, or null when there was no answer or no token to send. */
    private fun request(context: Context, path: String, method: String, body: String?, fresh: Boolean): Pair<Int, String>? =
        try {
            val user = FirebaseAuth.getInstance().currentUser
            val token = user?.let { Tasks.await(it.getIdToken(fresh), 15, TimeUnit.SECONDS).token }
            val appCheck = runCatching {
                Tasks.await(FirebaseAppCheck.getInstance().getAppCheckToken(fresh), 15, TimeUnit.SECONDS).token
            }.getOrNull()
            val url = token?.let { address(context, path, it) }
            if (url == null) null else {
                val connection = (URL(url).openConnection() as HttpURLConnection).apply {
                    requestMethod = method
                    connectTimeout = 15_000
                    readTimeout = 15_000
                    if (appCheck != null) setRequestProperty("X-Firebase-AppCheck", appCheck)
                    if (body != null) {
                        doOutput = true
                        setRequestProperty("Content-Type", "application/json")
                    }
                }
                if (body != null) connection.outputStream.use { it.write(body.toByteArray()) }
                val code = connection.responseCode
                val text = if (code in 200..299) connection.inputStream.use { it.readBytes().decodeToString() } else ""
                connection.disconnect()
                code to text
            }
        } catch (e: Exception) {
            // No signal, or the server didn't answer: nothing was written, so it's tried again later. Never logged or
            // passed on: the address carries the sign-in token, and an error's text can repeat it.
            null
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
