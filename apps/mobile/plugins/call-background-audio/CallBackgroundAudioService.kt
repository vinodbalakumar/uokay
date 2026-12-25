package com.uokay.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder

/**
 * Holds the OS audio-call foreground exemption only. Never opens a recorder,
 * camera or media session itself; LiveKit owns microphone and playback.
 */
class CallBackgroundAudioService : Service() {
    companion object {
        const val CALL_ID = "uokay_call_id"
        const val CHANNEL_ID = "uokay_active_audio_call"
        const val NOTIFICATION_ID = 8140
        // All accesses from module and service are serialized on main looper.
        var desiredCall: String? = null
        var activeCall: String? = null
        var onStartResult: ((String, Boolean, String?) -> Unit)? = null
        var onUnexpectedStop: ((String) -> Unit)? = null
    }

    private var ownCall: String? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val call = intent?.getStringExtra(CALL_ID)
        if (call == null || call != desiredCall) {
            if (activeCall == null) stopSelf()
            return START_NOT_STICKY
        }
        try {
            val manager = requireNotNull(getSystemService(NotificationManager::class.java))
            if (Build.VERSION.SDK_INT >= 26) {
                manager.createNotificationChannel(NotificationChannel(
                    CHANNEL_ID, "Active audio calls", NotificationManager.IMPORTANCE_LOW
                ))
                check((manager.getNotificationChannel(CHANNEL_ID)?.importance ?: NotificationManager.IMPORTANCE_NONE) != NotificationManager.IMPORTANCE_NONE)
            }
            check(manager.areNotificationsEnabled())
            val launch = packageManager.getLaunchIntentForPackage(packageName)
            val pending = launch?.let {
                PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
            }
            val builder = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, CHANNEL_ID)
                else @Suppress("DEPRECATION") Notification.Builder(this)
            builder.setSmallIcon(android.R.drawable.sym_action_call)
                .setContentTitle("UOkay")
                .setContentText("Call in progress")
                .setCategory(Notification.CATEGORY_CALL)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setVisibility(Notification.VISIBILITY_PRIVATE)
            if (pending != null) builder.setContentIntent(pending)
            if (Build.VERSION.SDK_INT >= 31) builder.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE)
            val notification = builder.build()
            if (Build.VERSION.SDK_INT >= 30) {
                startForeground(NOTIFICATION_ID, notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE or ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
            } else if (Build.VERSION.SDK_INT >= 29) {
                startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
            } else startForeground(NOTIFICATION_ID, notification)
            ownCall = call
            activeCall = call
            onStartResult?.invoke(call, true, null)
        } catch (_: Exception) {
            if (desiredCall == call) desiredCall = null
            if (activeCall == call) activeCall = null
            onStartResult?.invoke(call, false, "foreground-service-unavailable")
            stopSelf()
        }
        return START_NOT_STICKY
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        stopSelf()
        super.onTaskRemoved(rootIntent)
    }

    override fun onDestroy() {
        val call = ownCall
        if (call != null && activeCall == call) {
            activeCall = null
            if (desiredCall == call) {
                desiredCall = null
                onUnexpectedStop?.invoke(call)
            }
        }
        stopForeground(STOP_FOREGROUND_REMOVE)
        super.onDestroy()
    }
}
