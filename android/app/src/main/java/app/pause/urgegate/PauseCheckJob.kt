package app.pause.urgegate

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat

/**
 * Every 15 minutes or so: if Pause's accessibility service has been switched
 * off, post one gentle notification. Nothing is sent anywhere.
 */
class PauseCheckJob : JobService() {
    override fun onStartJob(params: JobParameters?): Boolean {
        check(this)
        return false
    }

    override fun onStopJob(params: JobParameters?): Boolean = true

    companion object {
        private const val JOB_ID = 4357
        private const val CHANNEL = "pause-status"
        private const val NOTE_ID = 1
        private const val FLAG = "offNotified"

        fun schedule(ctx: Context) {
            val js = ctx.getSystemService(JobScheduler::class.java) ?: return
            if (js.allPendingJobs.any { it.id == JOB_ID }) return
            val info = JobInfo.Builder(JOB_ID, ComponentName(ctx, PauseCheckJob::class.java))
                .setPeriodic(15 * 60 * 1000L)
                .setPersisted(true)
                .build()
            try {
                js.schedule(info)
            } catch (e: Exception) {
                // scheduling refused; the home screen still shows the status
            }
        }

        fun canNotify(ctx: Context): Boolean =
            Build.VERSION.SDK_INT < 33 ||
                ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

        fun check(ctx: Context) {
            val prefs = PauseStore.prefs(ctx)
            if (UrgeWatchService.isEnabled(ctx)) {
                prefs.edit().putBoolean(FLAG, false).apply()
                NotificationManagerCompat.from(ctx).cancel(NOTE_ID)
                return
            }
            if (prefs.getBoolean(FLAG, false) || !canNotify(ctx)) return
            val nm = ctx.getSystemService(NotificationManager::class.java) ?: return
            if (Build.VERSION.SDK_INT >= 26) {
                nm.createNotificationChannel(NotificationChannel(CHANNEL, "Pause status", NotificationManager.IMPORTANCE_DEFAULT))
            }
            val open = PendingIntent.getActivity(
                ctx, 0,
                Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
            )
            val n = NotificationCompat.Builder(ctx, CHANNEL)
                .setSmallIcon(R.drawable.ic_stat_pause)
                .setContentTitle("Pause isn't watching right now")
                .setContentText("Turn it back on whenever you're ready.")
                .setContentIntent(open)
                .setAutoCancel(true)
                .build()
            try {
                NotificationManagerCompat.from(ctx).notify(NOTE_ID, n)
                prefs.edit().putBoolean(FLAG, true).apply()
            } catch (e: SecurityException) {
                // notifications not allowed
            }
        }
    }
}
