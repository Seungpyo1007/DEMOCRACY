package com.democracy.kr.democracy.widget

import android.content.Context
import android.content.SharedPreferences
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/**
 * What the app and the widget share. The app writes it through
 * [HomeWidgetPlugin] (channel `democracy/home_widget`) whenever the reader's
 * district changes. Only the district id is here, never the address.
 */
object WidgetStore {
    private const val PREFS = "democracy_widget"
    const val DISTRICT_ID = "districtId"
    const val BASE_URL = "baseUrl"
    const val ANON_KEY = "anonKey"
    const val SNAPSHOT = "snapshot"

    fun prefs(context: Context): SharedPreferences =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    /**
     * The widget's data: its own call to the BFF when the app gave it one,
     * else the last snapshot the app or an earlier call left. Null with no
     * district.
     */
    suspend fun load(context: Context): WidgetSnapshot? {
        val prefs = prefs(context)
        val id = prefs.getString(DISTRICT_ID, null) ?: return null
        val live = fetch(prefs, id)
        if (live != null) prefs.edit().putString(SNAPSHOT, live).apply()
        val text = live ?: prefs.getString(SNAPSHOT, null) ?: return null
        return runCatching { WidgetSnapshot.parse(JSONObject(text)) }.getOrNull()
    }

    private suspend fun fetch(prefs: SharedPreferences, districtId: String): String? {
        val base = prefs.getString(BASE_URL, null) ?: return null
        val key = prefs.getString(ANON_KEY, null) ?: return null
        return withContext(Dispatchers.IO) {
            runCatching {
                val id = URLEncoder.encode(districtId, "UTF-8")
                val url = URL("${base.trimEnd('/')}/districts/$id/widget")
                val conn = url.openConnection() as HttpURLConnection
                conn.connectTimeout = 10_000
                conn.readTimeout = 10_000
                conn.setRequestProperty("apikey", key)
                conn.setRequestProperty("Authorization", "Bearer $key")
                try {
                    if (conn.responseCode != 200) return@runCatching null
                    val body = conn.inputStream.bufferedReader().use { it.readText() }
                    // The BFF's {servedAt, data} envelope.
                    JSONObject(body).getJSONObject("data").toString()
                } finally {
                    conn.disconnect()
                }
            }.getOrNull()
        }
    }
}

/** GET /districts/{id}/widget. */
data class WidgetSnapshot(
    val memberName: String,
    val partyName: String?,
    val partyColor: Int?,
    val next: List<Meeting>,
    val asOf: String?,
    val lastVote: Vote?,
) {
    data class Meeting(
        val kind: String,
        val title: String,
        val date: String,
        val time: String?,
        val meeting: String?,
        val committee: String?,
    ) {
        /** What the meeting is, in words: "본회의", "행정안전위원회 전체회의". */
        val label: String
            get() = when (kind) {
                "위원회" -> listOfNotNull(committee, meeting?.takeIf { it != committee })
                    .joinToString(" ").ifEmpty { title }
                "전원위" -> "전원위원회"
                else -> "본회의"
            }
    }

    data class Vote(val billName: String, val result: String)

    companion object {
        private val KST = ZoneId.of("Asia/Seoul")
        private val WEEKDAYS = listOf("월", "화", "수", "목", "금", "토", "일")

        private fun JSONObject.text(key: String): String? =
            if (isNull(key)) null else optString(key).takeIf { it.isNotEmpty() }

        fun parse(json: JSONObject): WidgetSnapshot {
            val member = json.getJSONObject("member")
            val info = member.optJSONObject("partyInfo")
            val color = info?.text("color")?.let {
                runCatching { android.graphics.Color.parseColor(it) }.getOrNull()
            }
            val next = json.optJSONArray("next")
            val vote = json.optJSONObject("lastVote")
            return WidgetSnapshot(
                memberName = member.getString("name"),
                partyName = info?.text("name") ?: member.text("party"),
                partyColor = color,
                next = (0 until (next?.length() ?: 0)).map { i ->
                    val m = next!!.getJSONObject(i)
                    Meeting(
                        kind = m.getString("kind"),
                        title = m.getString("title"),
                        date = m.getString("date"),
                        time = m.text("time"),
                        meeting = m.text("meeting"),
                        committee = m.text("committee"),
                    )
                },
                asOf = json.optJSONObject("scheduleSource")?.text("fetchedAt")?.let(::asOf),
                lastVote = vote?.let { Vote(it.getString("billName"), it.getString("result")) },
            )
        }

        /** "7월 31일 (금)" */
        fun day(iso: String): String = runCatching {
            val d = LocalDate.parse(iso)
            "${d.monthValue}월 ${d.dayOfMonth}일 (${WEEKDAYS[d.dayOfWeek.value - 1]})"
        }.getOrDefault(iso)

        /** "7/31" */
        fun short(iso: String): String = runCatching {
            val d = LocalDate.parse(iso)
            "${d.monthValue}/${d.dayOfMonth}"
        }.getOrDefault(iso)

        /** "7월 30일 기준", in KST. */
        private fun asOf(instant: String): String? = runCatching {
            val d = Instant.parse(instant).atZone(KST)
            "${d.monthValue}월 ${d.dayOfMonth}일 기준"
        }.getOrNull()
    }
}
