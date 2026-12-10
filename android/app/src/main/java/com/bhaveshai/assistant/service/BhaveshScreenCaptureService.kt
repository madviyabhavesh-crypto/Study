package com.bhaveshai.assistant.service

import android.app.Activity
import android.app.Notification
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.ImageReader
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.util.Base64
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.IntentCompat
import com.bhaveshai.assistant.BhaveshApplication
import com.bhaveshai.assistant.MainActivity
import java.io.ByteArrayOutputStream
import java.util.concurrent.atomic.AtomicReference

class BhaveshScreenCaptureService : Service() {

    private var mediaProjection: MediaProjection? = null
    private var virtualDisplay: VirtualDisplay? = null
    private var imageReader: ImageReader? = null
    private var captureThread: HandlerThread? = null
    private var captureHandler: Handler? = null

    private val projectionCallback = object : MediaProjection.Callback() {
        override fun onStop() {
            notifyStoppedAndCleanup()
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_START -> {
                // Android 14+ requires startForeground with MEDIA_PROJECTION type BEFORE getMediaProjection()
                promoteToForeground(buildNotification())

                val resultCode = intent.getIntExtra(EXTRA_RESULT_CODE, Activity.RESULT_CANCELED)
                val resultData = IntentCompat.getParcelableExtra(
                    intent,
                    EXTRA_RESULT_DATA,
                    Intent::class.java
                )

                if (resultCode == Activity.RESULT_OK && resultData != null) {
                    startProjection(resultCode, resultData)
                } else {
                    notifyStoppedAndCleanup()
                }
            }
            ACTION_STOP -> {
                notifyStoppedAndCleanup()
            }
        }
        return START_NOT_STICKY
    }

    private fun promoteToForeground(notification: Notification) {
        val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION
        } else {
            0
        }
        ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, type)
    }

    private fun startProjection(resultCode: Int, resultData: Intent) {
        stopProjectionResources()

        val manager = getSystemService(MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
        val projection = manager.getMediaProjection(resultCode, resultData) ?: run {
            notifyStoppedAndCleanup()
            return
        }

        val thread = HandlerThread("BhaveshScreenCapture").apply { start() }
        val handler = Handler(thread.looper)
        captureThread = thread
        captureHandler = handler

        // Android 14+ requires registering MediaProjection.Callback BEFORE createVirtualDisplay
        projection.registerCallback(projectionCallback, handler)

        val metrics = resources.displayMetrics
        val rawWidth = metrics.widthPixels.coerceAtLeast(720)
        val rawHeight = metrics.heightPixels.coerceAtLeast(1280)
        val scale = minOf(1.0f, 1280f / maxOf(rawWidth, rawHeight).toFloat())
        val width = (rawWidth * scale).toInt().coerceAtLeast(360)
        val height = (rawHeight * scale).toInt().coerceAtLeast(640)
        val densityDpi = metrics.densityDpi

        val reader = ImageReader.newInstance(width, height, PixelFormat.RGBA_8888, 2)
        reader.setOnImageAvailableListener({ r ->
            val image = runCatching { r.acquireLatestImage() }.getOrNull() ?: return@setOnImageAvailableListener
            try {
                val plane = image.planes.firstOrNull() ?: return@setOnImageAvailableListener
                val buffer = plane.buffer
                val pixelStride = plane.pixelStride
                val rowStride = plane.rowStride
                val rowPadding = rowStride - pixelStride * width

                val paddedWidth = width + rowPadding / pixelStride
                val fullBitmap = Bitmap.createBitmap(paddedWidth, height, Bitmap.Config.ARGB_8888)
                fullBitmap.copyPixelsFromBuffer(buffer)

                val croppedBitmap = if (paddedWidth != width) {
                    Bitmap.createBitmap(fullBitmap, 0, 0, width, height).also {
                        fullBitmap.recycle()
                    }
                } else {
                    fullBitmap
                }

                val out = ByteArrayOutputStream()
                croppedBitmap.compress(Bitmap.CompressFormat.JPEG, 72, out)
                croppedBitmap.recycle()

                val base64 = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
                latestFrameBase64.set(base64)
            } catch (_: Exception) {
                // Skip transient frame error
            } finally {
                image.close()
            }
        }, handler)

        imageReader = reader
        mediaProjection = projection
        virtualDisplay = projection.createVirtualDisplay(
            "BhaveshAIScreenCapture",
            width,
            height,
            densityDpi,
            DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
            reader.surface,
            null,
            handler
        )
        isProjectionActive = true
    }

    private fun buildNotification(): Notification {
        val openAppIntent = PendingIntent.getActivity(
            this,
            20,
            Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val stopIntent = PendingIntent.getService(
            this,
            21,
            Intent(this, BhaveshScreenCaptureService::class.java).apply {
                action = ACTION_STOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        return NotificationCompat.Builder(this, BhaveshApplication.CHANNEL_SCREEN_SHARE_ID)
            .setSmallIcon(android.R.drawable.ic_menu_view)
            .setContentTitle("Bhavesh AI Screen Sharing")
            .setContentText("Privacy Shield active • Password & banking fields protected")
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(openAppIntent)
            .addAction(0, "Stop Sharing", stopIntent)
            .build()
    }

    private fun notifyStoppedAndCleanup() {
        isProjectionActive = false
        latestFrameBase64.set("")
        stopProjectionResources()
        sendBroadcast(
            Intent(BROADCAST_PROJECTION_STOPPED).apply {
                setPackage(packageName)
            }
        )
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    private fun stopProjectionResources() {
        runCatching { virtualDisplay?.release() }
        virtualDisplay = null
        runCatching { imageReader?.close() }
        imageReader = null
        runCatching {
            mediaProjection?.unregisterCallback(projectionCallback)
            mediaProjection?.stop()
        }
        mediaProjection = null
        runCatching { captureThread?.quitSafely() }
        captureThread = null
        captureHandler = null
    }

    override fun onDestroy() {
        isProjectionActive = false
        latestFrameBase64.set("")
        stopProjectionResources()
        super.onDestroy()
    }

    companion object {
        @Volatile
        var isProjectionActive: Boolean = false
            private set

        private val latestFrameBase64 = AtomicReference("")

        fun getLatestCapturedFrameBase64(): String = latestFrameBase64.get()

        const val NOTIFICATION_ID = 4102
        const val ACTION_START = "com.bhaveshai.assistant.projection.START"
        const val ACTION_STOP = "com.bhaveshai.assistant.projection.STOP"
        const val EXTRA_RESULT_CODE = "extra_result_code"
        const val EXTRA_RESULT_DATA = "extra_result_data"
        const val BROADCAST_PROJECTION_STOPPED = "com.bhaveshai.assistant.PROJECTION_STOPPED"
    }
}
