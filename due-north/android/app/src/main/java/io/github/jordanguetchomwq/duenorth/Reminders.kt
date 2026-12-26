package io.github.jordanguetchomwq.duenorth

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.graphics.drawable.Icon
import android.os.Build.VERSION.SDK_INT
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDateTime
import java.time.ZoneId

/** One reminder, as src/reminders.ts worked it out. Times are by the phone's own clock, so they stay right in another time zone. */
class Reminder(val json: JSONObject) {
    val at: LocalDateTime? = time("at")

    /** It's no use after this. */
    val until: LocalDateTime? = time("until")
    val title: String = json.getString("title")
    val text: String = json.getString("text")

    /** The screen it opens. */
    val open: String = json.getString("open")

    /** Set when it's about one task. Then it gets a button to mark it as done. */
    val task: String? = json.optString("task").ifEmpty { null }
    val id = (json.optString("at") + title + open).hashCode()

    private fun time(key: String) = json.optString(key).ifEmpty { null }?.let(LocalDateTime::parse)
}

/**
 * Rings the reminders. The screens hand over the whole list whenever something changes, and it's kept here
 * so it works while the app is closed. Only the next one is given to the phone's alarm clock.
 * When that rings, the one after it is set.
 */
object Reminders {
    const val RING = "ring"
    const val DONE = "done"
    private const val LIST = "list"
    private fun saved(context: Context) = context.getSharedPreferences("reminders", Context.MODE_PRIVATE)
    private fun read(context: Context): List<Reminder> = JSONArray(saved(context).getString(LIST, "[]")).let { all -> List(all.length()) { Reminder(all.getJSONObject(it)) } }.filter { it.at != null }

    @Synchronized fun replace(context: Context, list: String) {
        saved(context).edit().putString(LIST, list).apply()
        setAlarm(context)
    }

    /** Shows the ones whose time has come. If the phone was off, that can be a while ago, so it skips what's no use any more. */
    @Synchronized fun ring(context: Context, now: LocalDateTime = LocalDateTime.now()) {
        val (due, later) = read(context).partition { it.at!! <= now }
        due.filter { it.until == null || it.until > now }.forEach { show(context, it) }
        keep(context, later)
    }

    /** "Mark as done" on a reminder. The screens hear about it the next time they're open. */
    @Synchronized fun markDone(context: Context, task: String, id: Int) {
        notifications(context).cancel(id)
        saved(context).edit().putStringSet(DONE, saved(context).getStringSet(DONE, emptySet()).orEmpty() + task).apply()
        keep(context, read(context).filter { it.task != task })
        MainActivity.current?.tellPage()
    }

    @Synchronized fun takeDone(context: Context): Set<String> =
        saved(context).getStringSet(DONE, emptySet()).orEmpty().toSet().also { if (it.isNotEmpty()) saved(context).edit().remove(DONE).apply() }

    private fun keep(context: Context, list: List<Reminder>) = replace(context, JSONArray(list.map { it.json }).toString())

    private fun setAlarm(context: Context) {
        val alarms = context.getSystemService(AlarmManager::class.java)
        val ring = PendingIntent.getBroadcast(context, 0, Intent(context, Receiver::class.java).setAction(RING), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val next = read(context).minOfOrNull { it.at!! } ?: return alarms.cancel(ring)
        val time = next.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
        // Without permission for exact times, Android may ring it up to an hour late to save battery.
        if (SDK_INT < 31 || alarms.canScheduleExactAlarms()) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, time, ring)
        else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, time, ring)
    }

    private fun notifications(context: Context) = context.getSystemService(NotificationManager::class.java)

    fun show(context: Context, r: Reminder, isExample: Boolean = false) {
        // Two kinds, so the phone's settings can treat them differently. Due dates pop up on screen; the rest just arrive.
        val isDue = r.open.startsWith("task/") || r.open.startsWith("day/")
        val channel = if (isDue || isExample) NotificationChannel("due", context.getString(R.string.due_dates), NotificationManager.IMPORTANCE_HIGH)
        else NotificationChannel("other", context.getString(R.string.other_reminders), NotificationManager.IMPORTANCE_DEFAULT)
        notifications(context).createNotificationChannel(channel)

        val open = Intent(context, MainActivity::class.java).setAction(Intent.ACTION_MAIN).putExtra(MainActivity.OPEN, r.open).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        val note = Notification.Builder(context, channel.id)
            .setSmallIcon(R.drawable.ic_reminder).setColor(context.getColor(R.color.brand))
            .setContentTitle(r.title).setContentText(r.text.replace("\n", " · ")).setStyle(Notification.BigTextStyle().bigText(r.text))
            .setContentIntent(PendingIntent.getActivity(context, r.id, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
            .setCategory(Notification.CATEGORY_REMINDER).setAutoCancel(true)
        if (r.task != null && !isExample) {
            val done = Intent(context, Receiver::class.java).setAction(DONE).putExtra("task", r.task).putExtra("id", r.id)
            val press = PendingIntent.getBroadcast(context, r.id, done, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            note.addAction(Notification.Action.Builder(null as Icon?, context.getString(R.string.mark_done), press).build())
        }
        // It goes away by itself once it's no use, so "due tomorrow" never hangs around until tomorrow.
        r.until?.takeIf { !isExample }?.let { note.setTimeoutAfter(maxOf(1, it.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli() - System.currentTimeMillis())) }
        notifications(context).notify(r.id, note.build())
    }
}

/** Wakes up when a reminder is due, when its button is pressed, and when alarms need setting again: after a restart, an update or a clock change. */
class Receiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Reminders.DONE) Reminders.markDone(context, intent.getStringExtra("task") ?: return, intent.getIntExtra("id", 0))
        else Reminders.ring(context)
    }
}
