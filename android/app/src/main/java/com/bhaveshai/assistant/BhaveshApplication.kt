package com.bhaveshai.assistant

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.os.Build

class BhaveshApplication : Application() {

    override fun onCreate() {
        super.onCreate()
        createNotificationChannels()
    }

    private fun createNotificationChannels() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val manager = getSystemService(NotificationManager::class.java) ?: return

            val voiceChannel = NotificationChannel(
                CHANNEL_VOICE_ID,
                "Bhavesh AI Live Voice",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Keeps two-way Live Voice active in the background and while screen locked."
                setShowBadge(false)
            }

            val screenChannel = NotificationChannel(
                CHANNEL_SCREEN_SHARE_ID,
                "Bhavesh AI Screen Sharing",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Active while Bhavesh AI shares your screen with Privacy Shield."
                setShowBadge(false)
            }

            manager.createNotificationChannel(voiceChannel)
            manager.createNotificationChannel(screenChannel)
        }
    }

    companion object {
        const val CHANNEL_VOICE_ID = "bhavesh_voice_channel"
        const val CHANNEL_SCREEN_SHARE_ID = "bhavesh_screen_share_channel"
    }
}
