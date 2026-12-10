package com.bhaveshai.assistant.service

import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import com.bhaveshai.assistant.BhaveshApplication
import com.bhaveshai.assistant.MainActivity

class BhaveshVoiceForegroundService : Service() {

    private var wakeLock: PowerManager.WakeLock? = null
    private var currentTitle = "Bhavesh AI Voice Active"
    private var currentSubtitle = "Two-way voice active in background & screen lock."
    private var currentMuted = false

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_START -> {
                currentTitle = intent.getStringExtra(EXTRA_TITLE) ?: currentTitle
                currentSubtitle = intent.getStringExtra(EXTRA_BODY) ?: currentSubtitle
                currentMuted = intent.getBooleanExtra(EXTRA_MUTED, false)
                isRunning = true
                acquireWakeLock()
                promoteToForeground(buildNotification())
            }
            ACTION_UPDATE -> {
                val phase = intent.getStringExtra(EXTRA_PHASE) ?: "listening"
                currentMuted = intent.getBooleanExtra(EXTRA_MUTED, currentMuted)
                val subtitle = intent.getStringExtra(EXTRA_BODY)
                currentSubtitle = when {
                    !subtitle.isNullOrBlank() -> subtitle
                    currentMuted || phase == "muted" -> "Microphone muted • Tap Unmute to continue"
                    phase == "speaking" -> "Bhavesh AI is speaking..."
                    phase == "reconnecting" -> "Reconnecting live voice..."
                    else -> "Listening in background & screen lock..."
                }
                val manager = getSystemService(NotificationManager::class.java)
                manager?.notify(NOTIFICATION_ID, buildNotification())
            }
            ACTION_STOP -> {
                emitVoiceAction("stop")
                stopSelfCleanly()
            }
            ACTION_TOGGLE_MUTE -> {
                currentMuted = !currentMuted
                emitVoiceAction(if (currentMuted) "mute" else "unmute")
                val manager = getSystemService(NotificationManager::class.java)
                manager?.notify(NOTIFICATION_ID, buildNotification())
            }
            ACTION_RESUME -> {
                emitVoiceAction("resume")
            }
        }
        return START_STICKY
    }

    private fun promoteToForeground(notification: Notification) {
        val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
        } else {
            0
        }
        ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, type)
    }

    private fun buildNotification(): Notification {
        val openAppIntent = PendingIntent.getActivity(
            this,
            10,
            Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val muteIntent = PendingIntent.getService(
            this,
            11,
            Intent(this, BhaveshVoiceForegroundService::class.java).apply {
                action = ACTION_TOGGLE_MUTE
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val stopIntent = PendingIntent.getService(
            this,
            12,
            Intent(this, BhaveshVoiceForegroundService::class.java).apply {
                action = ACTION_STOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        return NotificationCompat.Builder(this, BhaveshApplication.CHANNEL_VOICE_ID)
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setContentTitle(currentTitle)
            .setContentText(currentSubtitle)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setContentIntent(openAppIntent)
            .addAction(
                0,
                if (currentMuted) "Unmute" else "Mute",
                muteIntent
            )
            .addAction(0, "Stop", stopIntent)
            .build()
    }

    private fun emitVoiceAction(actionName: String) {
        val broadcast = Intent(BROADCAST_VOICE_ACTION).apply {
            setPackage(packageName)
            putExtra(EXTRA_VOICE_ACTION, actionName)
        }
        sendBroadcast(broadcast)
    }

    private fun acquireWakeLock() {
        if (wakeLock?.isHeld == true) return
        val pm = getSystemService(PowerManager::class.java) ?: return
        wakeLock = pm.newWakeLock(
            PowerManager.PARTIAL_WAKE_LOCK,
            "BhaveshAI::LiveVoiceWakeLock"
        ).apply {
            setReferenceCounted(false)
            acquire(60 * 60 * 1000L) // 1 hour max safety timeout
        }
    }

    private fun releaseWakeLock() {
        runCatching {
            if (wakeLock?.isHeld == true) {
                wakeLock?.release()
            }
        }
        wakeLock = null
    }

    private fun stopSelfCleanly() {
        isRunning = false
        releaseWakeLock()
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    override fun onDestroy() {
        isRunning = false
        releaseWakeLock()
        super.onDestroy()
    }

    companion object {
        @Volatile
        var isRunning: Boolean = false
            private set

        const val NOTIFICATION_ID = 4101
        const val ACTION_START = "com.bhaveshai.assistant.voice.START"
        const val ACTION_UPDATE = "com.bhaveshai.assistant.voice.UPDATE"
        const val ACTION_STOP = "com.bhaveshai.assistant.voice.STOP"
        const val ACTION_TOGGLE_MUTE = "com.bhaveshai.assistant.voice.TOGGLE_MUTE"
        const val ACTION_RESUME = "com.bhaveshai.assistant.voice.RESUME"

        const val EXTRA_TITLE = "extra_title"
        const val EXTRA_BODY = "extra_body"
        const val EXTRA_PHASE = "extra_phase"
        const val EXTRA_MUTED = "extra_muted"

        const val BROADCAST_VOICE_ACTION = "com.bhaveshai.assistant.VOICE_FOREGROUND_ACTION"
        const val EXTRA_VOICE_ACTION = "voice_action"
    }
}
