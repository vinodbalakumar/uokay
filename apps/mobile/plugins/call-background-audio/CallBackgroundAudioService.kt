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
 * Holds an explicitly requested OS audio foreground exemption only. Never opens
 * a recorder or camera; LiveKit owns all published and subscribed media.
 */
class CallBackgroundAudioService : Service() {
    companion object {
        const val SESSION_ID = "uokay_audio_session_id"
        const val PLAYBACK_ONLY = "uokay_playback_only"
        const val ACTION_STOP = "com.uokay.app.STOP_BACKGROUND_AUDIO"
        const val CHANNEL_ID = "uokay_active_audio_call"
        const val NOTIFICATION_ID = 8140
        // All accesses from module and service are serialized on main looper.
        var desiredSession: String? = null
        var activeSession: String? = null
        var desiredPlaybackOnly: Boolean = false
        var onStartResult: ((String, Boolean, String?) -> Unit)? = null
        var onUnexpectedStop: ((String, Boolean) -> Unit)? = null
    }

    private var ownSession: String? = null
    private var ownPlaybackOnly: Boolean = false

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val session = intent?.getStringExtra(SESSION_ID)
        if (intent?.action == ACTION_STOP) {
            if (session != null && session == activeSession) stopSelf()
            return START_NOT_STICKY
        }
        val playbackOnly = intent?.getBooleanExtra(PLAYBACK_ONLY, false) == true
        if (session == null || session != desiredSession || playbackOnly != desiredPlaybackOnly) {
            if (activeSession == null) stopSelf()
            return START_NOT_STICKY
        }
        try {
            val manager = requireNotNull(getSystemService(NotificationManager::class.java))
            if (Build.VERSION.SDK_INT >= 26) {
                manager.createNotificationChannel(NotificationChannel(
                    CHANNEL_ID, "Calls and live audio", NotificationManager.IMPORTANCE_LOW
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
                .setContentText(if (playbackOnly) "Listening to a live room" else "Call in progress")
                .setCategory(if (playbackOnly) Notification.CATEGORY_TRANSPORT else Notification.CATEGORY_CALL)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setVisibility(Notification.VISIBILITY_PRIVATE)
            if (playbackOnly) {
                val stopIntent = Intent(this, CallBackgroundAudioService::class.java)
                    .setAction(ACTION_STOP).putExtra(SESSION_ID, session)
                val stopPending = PendingIntent.getService(this, NOTIFICATION_ID + 1, stopIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
                builder.addAction(Notification.Action.Builder(android.graphics.drawable.Icon.createWithResource(this, android.R.drawable.ic_media_pause), "Stop listening", stopPending).build())
            }
            if (pending != null) builder.setContentIntent(pending)
            if (Build.VERSION.SDK_INT >= 31) builder.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE)
            val notification = builder.build()
            if (Build.VERSION.SDK_INT >= 30) {
                val serviceType = if (playbackOnly) ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
                    else ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE or ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
                startForeground(NOTIFICATION_ID, notification, serviceType)
            } else if (Build.VERSION.SDK_INT >= 29) {
                startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
            } else startForeground(NOTIFICATION_ID, notification)
            ownSession = session
            ownPlaybackOnly = playbackOnly
            activeSession = session
            onStartResult?.invoke(session, true, null)
        } catch (_: Exception) {
            if (desiredSession == session) desiredSession = null
            if (activeSession == session) activeSession = null
            onStartResult?.invoke(session, false, "foreground-service-unavailable")
            stopSelf()
        }
        return START_NOT_STICKY
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        stopSelf()
        super.onTaskRemoved(rootIntent)
    }

    override fun onDestroy() {
        val session = ownSession
        if (session != null && activeSession == session) {
            activeSession = null
            if (desiredSession == session) {
                desiredSession = null
                onUnexpectedStop?.invoke(session, ownPlaybackOnly)
            }
        }
        stopForeground(STOP_FOREGROUND_REMOVE)
        super.onDestroy()
    }
}
