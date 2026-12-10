package com.bhaveshai.assistant.bridge

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.telecom.TelecomManager
import android.telephony.SmsManager
import android.webkit.JavascriptInterface
import androidx.core.content.ContextCompat
import com.bhaveshai.assistant.MainActivity
import com.bhaveshai.assistant.service.BhaveshAccessibilityService
import com.bhaveshai.assistant.service.BhaveshScreenCaptureService
import com.bhaveshai.assistant.service.BhaveshVoiceForegroundService
import org.json.JSONArray
import org.json.JSONObject

class BhaveshPhoneBridge(
    private val activity: MainActivity,
    private val onRequestPermissions: (Array<String>) -> Unit,
    private val onRequestMediaProjection: () -> Unit
) {

    @JavascriptInterface
    fun isAccessibilityEnabled(): Boolean {
        return BhaveshAccessibilityService.instance != null
    }

    @JavascriptInterface
    fun openAccessibilitySettings(): Boolean {
        return runCatching {
            val intent = Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            activity.startActivity(intent)
            true
        }.getOrDefault(false)
    }

    @JavascriptInterface
    fun getPermissionStatus(): String {
        val status = JSONObject().apply {
            put("RECORD_AUDIO", hasPermission(Manifest.permission.RECORD_AUDIO))
            put("CALL_PHONE", hasPermission(Manifest.permission.CALL_PHONE))
            put("SEND_SMS", hasPermission(Manifest.permission.SEND_SMS))
            put("READ_SMS", hasPermission(Manifest.permission.READ_SMS))
            put("CAMERA", hasPermission(Manifest.permission.CAMERA))
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                put("POST_NOTIFICATIONS", hasPermission(Manifest.permission.POST_NOTIFICATIONS))
            } else {
                put("POST_NOTIFICATIONS", true)
            }
        }
        return status.toString()
    }

    @JavascriptInterface
    fun requestRuntimePermissions(permissions: Array<String>): Boolean {
        if (permissions.isEmpty()) return false
        activity.runOnUiThread {
            onRequestPermissions(permissions)
        }
        return true
    }

    @JavascriptInterface
    fun launchAppPackage(packageName: String): Boolean {
        return runCatching {
            val launchIntent = activity.packageManager.getLaunchIntentForPackage(packageName)
                ?: return false
            launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            activity.startActivity(launchIntent)
            true
        }.getOrDefault(false)
    }

    @JavascriptInterface
    fun makeCall(phoneNumber: String): Boolean {
        val cleanNumber = phoneNumber.trim()
        if (cleanNumber.isEmpty()) return false
        return runCatching {
            val action = if (hasPermission(Manifest.permission.CALL_PHONE)) {
                Intent.ACTION_CALL
            } else {
                Intent.ACTION_DIAL
            }
            val intent = Intent(action, Uri.parse("tel:$cleanNumber")).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            activity.startActivity(intent)
            true
        }.getOrDefault(false)
    }

    @JavascriptInterface
    fun answerCall(): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return false
        return runCatching {
            val telecom = activity.getSystemService(Context.TELECOM_SERVICE) as TelecomManager
            @Suppress("MissingPermission")
            telecom.acceptRingingCall()
            true
        }.getOrDefault(false)
    }

    @JavascriptInterface
    fun endCall(): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) return false
        return runCatching {
            val telecom = activity.getSystemService(Context.TELECOM_SERVICE) as TelecomManager
            @Suppress("MissingPermission", "DEPRECATION")
            telecom.endCall()
        }.getOrDefault(false)
    }

    @JavascriptInterface
    fun sendSms(phoneNumber: String, body: String): Boolean {
        val cleanNumber = phoneNumber.trim()
        if (cleanNumber.isEmpty() || body.isBlank()) return false
        if (hasPermission(Manifest.permission.SEND_SMS)) {
            val sent = runCatching {
                val smsManager = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    activity.getSystemService(SmsManager::class.java)
                } else {
                    @Suppress("DEPRECATION")
                    SmsManager.getDefault()
                }
                smsManager?.sendTextMessage(cleanNumber, null, body, null, null)
                true
            }.getOrDefault(false)
            if (sent) return true
        }
        return runCatching {
            val intent = Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:$cleanNumber")).apply {
                putExtra("sms_body", body)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            activity.startActivity(intent)
            true
        }.getOrDefault(false)
    }

    @JavascriptInterface
    fun readRecentMessages(): String {
        if (!hasPermission(Manifest.permission.READ_SMS)) {
            return "[]"
        }
        return runCatching {
            val out = JSONArray()
            val cursor = activity.contentResolver.query(
                Uri.parse("content://sms/inbox"),
                arrayOf("address", "body", "date"),
                null,
                null,
                "date DESC"
            )
            cursor?.use { c ->
                val addrIdx = c.getColumnIndex("address")
                val bodyIdx = c.getColumnIndex("body")
                val dateIdx = c.getColumnIndex("date")
                var count = 0
                while (c.moveToNext() && count < 5) {
                    val obj = JSONObject().apply {
                        put("sender", if (addrIdx >= 0) c.getString(addrIdx) else "")
                        put("body", if (bodyIdx >= 0) c.getString(bodyIdx) else "")
                        put("timestamp", if (dateIdx >= 0) c.getLong(dateIdx) else 0L)
                    }
                    out.put(obj)
                    count++
                }
            }
            out.toString()
        }.getOrDefault("[]")
    }

    @JavascriptInterface
    fun setWifiEnabled(enabled: Boolean): Boolean {
        return runCatching {
            val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                Intent(Settings.Panel.ACTION_WIFI)
            } else {
                Intent(Settings.ACTION_WIFI_SETTINGS)
            }.apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            activity.startActivity(intent)
            true
        }.getOrDefault(false)
    }

    @JavascriptInterface
    fun setBluetoothEnabled(enabled: Boolean): Boolean {
        return runCatching {
            val intent = Intent(Settings.ACTION_BLUETOOTH_SETTINGS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            activity.startActivity(intent)
            true
        }.getOrDefault(false)
    }

    @JavascriptInterface
    fun setFlashlight(enabled: Boolean): Boolean {
        return runCatching {
            val camManager = activity.getSystemService(Context.CAMERA_SERVICE) as CameraManager
            val cameraId = camManager.cameraIdList.firstOrNull { id ->
                camManager.getCameraCharacteristics(id)
                    .get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true
            } ?: return false
            camManager.setTorchMode(cameraId, enabled)
            true
        }.getOrDefault(false)
    }

    @JavascriptInterface
    fun setMediaVolume(percent: Int): Boolean {
        return runCatching {
            val audio = activity.getSystemService(Context.AUDIO_SERVICE) as AudioManager
            val max = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
            val clamped = percent.coerceIn(0, 100)
            val target = (max * clamped / 100f).toInt().coerceIn(0, max)
            audio.setStreamVolume(AudioManager.STREAM_MUSIC, target, AudioManager.FLAG_SHOW_UI)
            true
        }.getOrDefault(false)
    }

    @JavascriptInterface
    fun readScreenContent(): String {
        return BhaveshAccessibilityService.instance?.readVisibleScreenText() ?: ""
    }

    @JavascriptInterface
    fun inspectUiElements(): String {
        return BhaveshAccessibilityService.instance?.inspectVisibleElementsJson() ?: "[]"
    }

    @JavascriptInterface
    fun performScroll(direction: String): Boolean {
        return BhaveshAccessibilityService.instance?.scrollScreen(direction) ?: false
    }

    @JavascriptInterface
    fun clickElement(targetLabel: String): Boolean {
        return BhaveshAccessibilityService.instance?.clickByLabel(targetLabel) ?: false
    }

    @JavascriptInterface
    fun inputText(text: String, targetLabel: String?): Boolean {
        return BhaveshAccessibilityService.instance?.inputTextByLabel(text, targetLabel) ?: false
    }

    @JavascriptInterface
    fun performGlobalAction(action: String): Boolean {
        return BhaveshAccessibilityService.instance?.triggerGlobalAction(action) ?: false
    }

    @JavascriptInterface
    fun isMediaProjectionSupported(): Boolean {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP
    }

    @JavascriptInterface
    fun isMediaProjectionActive(): Boolean {
        return BhaveshScreenCaptureService.isProjectionActive
    }

    @JavascriptInterface
    fun requestMediaProjectionStart() {
        activity.runOnUiThread {
            onRequestMediaProjection()
        }
    }

    @JavascriptInterface
    fun stopMediaProjection(): Boolean {
        return runCatching {
            val intent = Intent(activity, BhaveshScreenCaptureService::class.java).apply {
                action = BhaveshScreenCaptureService.ACTION_STOP
            }
            activity.startService(intent)
            true
        }.getOrDefault(false)
    }

    @JavascriptInterface
    fun captureMediaProjectionFrame(): String {
        return BhaveshScreenCaptureService.getLatestCapturedFrameBase64()
    }

    @JavascriptInterface
    fun hasBackgroundMicrophonePermission(): Boolean {
        return hasPermission(Manifest.permission.RECORD_AUDIO)
    }

    @JavascriptInterface
    fun startVoiceForegroundService(configJson: String): Boolean {
        if (!hasPermission(Manifest.permission.RECORD_AUDIO)) {
            return false
        }
        return runCatching {
            val json = runCatching { JSONObject(configJson) }.getOrNull()
            val title = json?.optString("title").takeUnless { it.isNullOrBlank() }
                ?: "Bhavesh AI Voice Active"
            val body = json?.optString("body").takeUnless { it.isNullOrBlank() }
                ?: "Two-way voice conversation active in background & screen lock."
            val intent = Intent(activity, BhaveshVoiceForegroundService::class.java).apply {
                action = BhaveshVoiceForegroundService.ACTION_START
                putExtra(BhaveshVoiceForegroundService.EXTRA_TITLE, title)
                putExtra(BhaveshVoiceForegroundService.EXTRA_BODY, body)
            }
            ContextCompat.startForegroundService(activity, intent)
            true
        }.getOrDefault(false)
    }

    @JavascriptInterface
    fun updateVoiceForegroundService(statusJson: String): Boolean {
        if (!BhaveshVoiceForegroundService.isRunning) return false
        return runCatching {
            val json = runCatching { JSONObject(statusJson) }.getOrNull()
            val phase = json?.optString("phase") ?: "listening"
            val isMuted = json?.optBoolean("isMuted", false) ?: false
            val subtitle = json?.optString("subtitle") ?: ""
            val intent = Intent(activity, BhaveshVoiceForegroundService::class.java).apply {
                action = BhaveshVoiceForegroundService.ACTION_UPDATE
                putExtra(BhaveshVoiceForegroundService.EXTRA_PHASE, phase)
                putExtra(BhaveshVoiceForegroundService.EXTRA_MUTED, isMuted)
                putExtra(BhaveshVoiceForegroundService.EXTRA_BODY, subtitle)
            }
            activity.startService(intent)
            true
        }.getOrDefault(false)
    }

    @JavascriptInterface
    fun stopVoiceForegroundService(): Boolean {
        return runCatching {
            val intent = Intent(activity, BhaveshVoiceForegroundService::class.java).apply {
                action = BhaveshVoiceForegroundService.ACTION_STOP
            }
            activity.startService(intent)
            true
        }.getOrDefault(false)
    }

    @JavascriptInterface
    fun isVoiceForegroundServiceRunning(): Boolean {
        return BhaveshVoiceForegroundService.isRunning
    }

    private fun hasPermission(permission: String): Boolean {
        return ContextCompat.checkSelfPermission(
            activity,
            permission
        ) == PackageManager.PERMISSION_GRANTED
    }
}
