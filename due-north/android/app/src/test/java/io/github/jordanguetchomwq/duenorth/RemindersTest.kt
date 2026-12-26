package io.github.jordanguetchomwq.duenorth

import android.app.AlarmManager
import android.app.Application
import android.app.Notification
import android.app.NotificationManager
import android.content.Intent
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.time.LocalDateTime
import java.time.ZoneId
import java.util.TimeZone

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [26, 34, 36])
class RemindersTest {
    private val app: Application = RuntimeEnvironment.getApplication()
    private val alarms = shadowOf(app.getSystemService(AlarmManager::class.java))
    private val shown get() = shadowOf(app.getSystemService(NotificationManager::class.java)).allNotifications
    private val Notification.title get() = extras.getString(Notification.EXTRA_TITLE)
    private val Notification.text get() = extras.getCharSequence(Notification.EXTRA_TEXT).toString()

    /** When the phone's alarm clock is set for, by its own clock. */
    @Suppress("DEPRECATION")
    private val alarm get() = alarms.peekNextScheduledAlarm()?.let { LocalDateTime.ofInstant(java.time.Instant.ofEpochMilli(it.triggerAtTime), ZoneId.systemDefault()) }

    private val evening = """{"at":"2027-01-14T19:00","until":"2027-01-15T00:00","title":"2 things due tomorrow","text":"Lab 4 (Physics), 5:00 PM\nHW 6 (Statics), 11:59 PM","open":"day/2027-01-15"}"""
    private val lab = """{"at":"2027-01-15T14:00","until":"2027-01-15T17:00","title":"Lab 4","text":"Due today at 5:00 PM · Physics","open":"task/lab","task":"lab"}"""
    private val hw = """{"at":"2027-01-15T20:59","until":"2027-01-15T23:59","title":"HW 6","text":"Due tonight at 11:59 PM · Statics","open":"task/hw","task":"hw"}"""
    private fun at(time: String) = LocalDateTime.parse(time)
    private fun given(vararg list: String) = Reminders.replace(app, list.joinToString(",", "[", "]"))

    @Test fun `the alarm is set for the next one, then the one after it`() {
        given(evening, lab, hw)
        assertEquals(at("2027-01-14T19:00"), alarm)
        Reminders.ring(app, at("2027-01-14T19:00"))
        assertEquals(listOf("2 things due tomorrow"), shown.map { it.title })
        assertEquals("Lab 4 (Physics), 5:00 PM · HW 6 (Statics), 11:59 PM", shown[0].text)
        assertEquals(at("2027-01-15T14:00"), alarm)
        assertEquals("one alarm at a time", 1, alarms.scheduledAlarms.size)
        Reminders.ring(app, at("2027-01-14T19:01"))
        assertEquals("nothing is shown twice", 1, shown.size)
    }

    @Test fun `a new list replaces the old one, and an empty one stops the alarm`() {
        given(evening)
        given(hw)
        assertEquals(at("2027-01-15T20:59"), alarm)
        given()
        assertNull(alarm)
    }

    @Test fun `after being switched off, it catches up on what still matters`() {
        given(evening, lab, hw)
        Reminders.ring(app, at("2027-01-15T16:30"))
        assertEquals(listOf("Lab 4"), shown.map { it.title })
        assertEquals(at("2027-01-15T20:59"), alarm)
    }

    @Test fun `Mark as done takes it away, drops its later reminders and tells the screens once`() {
        given(lab, lab.replace("2027-01-15T14:00", "2027-01-15T16:00"), hw)
        Reminders.ring(app, at("2027-01-15T14:00"))
        val button = shown.single().actions.single()
        assertEquals("Mark as done", button.title)
        Receiver().onReceive(app, shadowOf(button.actionIntent).savedIntent)
        assertTrue(shown.isEmpty())
        assertEquals(at("2027-01-15T20:59"), alarm)
        assertEquals(setOf("lab"), Reminders.takeDone(app))
        assertEquals(emptySet<String>(), Reminders.takeDone(app))
    }

    @Test fun `only reminders about one task have the button`() {
        given(evening)
        Reminders.ring(app, at("2027-01-14T19:00"))
        assertNull(shown.single().actions)
    }

    @Test fun `pressing one opens its screen`() {
        given(evening, lab)
        Reminders.ring(app, at("2027-01-14T19:00"))
        Reminders.ring(app, at("2027-01-15T14:00"))
        assertEquals(setOf("day/2027-01-15", "task/lab"), shown.map { shadowOf(it.contentIntent).savedIntent.getStringExtra(MainActivity.OPEN) }.toSet())
    }

    @Test fun `due dates pop up, the rest arrive quietly`() {
        given(lab, """{"at":"2027-01-15T14:00","until":"2027-01-16T00:00","title":"Study Trusses for 45 minutes","text":"Midterm 1 is in 5 days · Statics","open":"exams"}""")
        Reminders.ring(app, at("2027-01-15T14:00"))
        assertEquals(mapOf("Lab 4" to "due", "Study Trusses for 45 minutes" to "other"), shown.associate { it.title to it.channelId })
        val manager = app.getSystemService(NotificationManager::class.java)
        assertEquals(NotificationManager.IMPORTANCE_HIGH, manager.getNotificationChannel("due").importance)
        assertEquals(NotificationManager.IMPORTANCE_DEFAULT, manager.getNotificationChannel("other").importance)
    }

    @Test fun `in another time zone it still rings at the same time on the clock`() {
        val home = TimeZone.getDefault()
        try {
            TimeZone.setDefault(TimeZone.getTimeZone("America/New_York"))
            given(evening)
            TimeZone.setDefault(TimeZone.getTimeZone("America/Los_Angeles"))
            Receiver().onReceive(app, Intent(Intent.ACTION_TIMEZONE_CHANGED))
            assertEquals(at("2027-01-14T19:00"), alarm)
        } finally {
            TimeZone.setDefault(home)
        }
    }
}
