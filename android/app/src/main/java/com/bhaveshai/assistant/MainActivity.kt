package com.bhaveshai.assistant

import android.Manifest
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.graphics.Color
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import android.webkit.WebView
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import com.bhaveshai.assistant.bridge.BhaveshPhoneBridge
import com.bhaveshai.assistant.service.BhaveshScreenCaptureService
import com.bhaveshai.assistant.service.BhaveshVoiceForegroundService
import com.bhaveshai.assistant.ui.BhaveshComposeShell
import com.bhaveshai.assistant.ui.theme.BhaveshAITheme
import org.json.JSONObject

class MainActivity : ComponentActivity() {

    private var webView: WebView? = null
    private lateinit var phoneBridge: BhaveshPhoneBridge
    private var pendingMicGrantCallback: (() -> Unit)? = null

    private val runtimePermissionsLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { results ->
        if (results[Manifest.permission.RECORD_AUDIO] == true) {
            pendingMicGrantCallback?.invoke()
            pendingMicGrantCallback = null
        }
    }

    private val mediaProjectionLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode == RESULT_OK && result.data != null) {
            val serviceIntent = Intent(this, BhaveshScreenCaptureService::class.java).apply {
                action = BhaveshScreenCaptureService.ACTION_START
                putExtra(BhaveshScreenCaptureService.EXTRA_RESULT_CODE, result.resultCode)
                putExtra(BhaveshScreenCaptureService.EXTRA_RESULT_DATA, result.data)
            }
            ContextCompat.startForegroundService(this, serviceIntent)
            dispatchProjectionCallback(granted = true, error = null)
        } else {
            dispatchProjectionCallback(
                granted = false,
                error = "Android MediaProjection screen capture permission was declined."
            )
        }
    }

    private val nativeEventReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            when (intent?.action) {
                BhaveshScreenCaptureService.BROADCAST_PROJECTION_STOPPED -> {
                    dispatchJs(
                        """
                        (function() {
                            if (window.__bhaveshOnMediaProjectionStopped) {
                                window.__bhaveshOnMediaProjectionStopped();
                            }
                            window.dispatchEvent(new CustomEvent('bhavesh-media-projection-stopped'));
                        })();
                        """.trimIndent()
                    )
                }
                BhaveshVoiceForegroundService.BROADCAST_VOICE_ACTION -> {
                    val actionName = intent.getStringExtra(
                        BhaveshVoiceForegroundService.EXTRA_VOICE_ACTION
                    ) ?: return
                    val quoted = JSONObject.quote(actionName)
                    dispatchJs(
                        """
                        (function() {
                            if (window.__bhaveshOnVoiceForegroundAction) {
                                window.__bhaveshOnVoiceForegroundAction($quoted);
                            }
                            window.dispatchEvent(new CustomEvent('bhavesh-voice-foreground-action', { detail: { action: $quoted } }));
                        })();
                        """.trimIndent()
                    )
                }
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(Color.TRANSPARENT)
        )
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        phoneBridge = BhaveshPhoneBridge(
            activity = this,
            onRequestPermissions = { permissions ->
                runtimePermissionsLauncher.launch(permissions)
            },
            onRequestMediaProjection = {
                val projectionManager =
                    getSystemService(MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
                mediaProjectionLauncher.launch(projectionManager.createScreenCaptureIntent())
            }
        )

        registerNativeEventReceiver()
        requestStartupPermissions()

        setContent {
            BhaveshAITheme {
                BhaveshComposeShell(
                    bridge = phoneBridge,
                    onWebViewReady = { created ->
                        webView = created
                    },
                    onRequestMicPermission = { onGranted ->
                        if (ContextCompat.checkSelfPermission(
                                this,
                                Manifest.permission.RECORD_AUDIO
                            ) == PackageManager.PERMISSION_GRANTED
                        ) {
                            onGranted()
                        } else {
                            pendingMicGrantCallback = onGranted
                            runtimePermissionsLauncher.launch(
                                arrayOf(Manifest.permission.RECORD_AUDIO)
                            )
                        }
                    }
                )
            }
        }
    }

    private fun requestStartupPermissions() {
        val needed = mutableListOf<String>()
        if (ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.RECORD_AUDIO
            ) != PackageManager.PERMISSION_GRANTED
        ) {
            needed.add(Manifest.permission.RECORD_AUDIO)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.POST_NOTIFICATIONS
            ) != PackageManager.PERMISSION_GRANTED
        ) {
            needed.add(Manifest.permission.POST_NOTIFICATIONS)
        }
        if (needed.isNotEmpty()) {
            runtimePermissionsLauncher.launch(needed.toTypedArray())
        }
    }

    private fun registerNativeEventReceiver() {
        val filter = IntentFilter().apply {
            addAction(BhaveshScreenCaptureService.BROADCAST_PROJECTION_STOPPED)
            addAction(BhaveshVoiceForegroundService.BROADCAST_VOICE_ACTION)
        }
        ContextCompat.registerReceiver(
            this,
            nativeEventReceiver,
            filter,
            ContextCompat.RECEIVER_NOT_EXPORTED
        )
    }

    private fun dispatchProjectionCallback(granted: Boolean, error: String?) {
        val errorJs = if (error != null) JSONObject.quote(error) else "undefined"
        dispatchJs(
            """
            (function() {
                if (window.__bhaveshMediaProjectionCallback) {
                    window.__bhaveshMediaProjectionCallback($granted, $errorJs);
                }
                window.dispatchEvent(new CustomEvent('bhavesh-media-projection-result', {
                    detail: { granted: $granted, error: $errorJs }
                }));
            })();
            """.trimIndent()
        )
    }

    private fun dispatchJs(script: String) {
        runOnUiThread {
            webView?.evaluateJavascript(script, null)
        }
    }

    override fun onPause() {
        super.onPause()
        // Preserve active WebSocket/WebAudio when Live Voice or Screen Sharing is active in background/screen lock
        if (!BhaveshVoiceForegroundService.isRunning && !BhaveshScreenCaptureService.isProjectionActive) {
            webView?.onPause()
        }
    }

    override fun onResume() {
        super.onResume()
        webView?.onResume()
    }

    override fun onDestroy() {
        runCatching { unregisterReceiver(nativeEventReceiver) }
        webView?.destroy()
        webView = null
        super.onDestroy()
    }
}
