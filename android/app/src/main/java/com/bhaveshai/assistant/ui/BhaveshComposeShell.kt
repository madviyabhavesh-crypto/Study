package com.bhaveshai.assistant.ui

import android.Manifest
import android.annotation.SuppressLint
import android.app.Dialog
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color as AndroidColor
import android.net.Uri
import android.os.Message
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import com.bhaveshai.assistant.BuildConfig
import com.bhaveshai.assistant.bridge.BhaveshPhoneBridge
import com.bhaveshai.assistant.ui.theme.BhaveshCyanGlow
import com.bhaveshai.assistant.ui.theme.BhaveshDeepNavy

@SuppressLint("SetJavaScriptEnabled")
@Composable
fun BhaveshComposeShell(
    bridge: BhaveshPhoneBridge,
    onWebViewReady: (WebView) -> Unit,
    onRequestMicPermission: (onGranted: () -> Unit) -> Unit
) {
    val context = LocalContext.current
    var webViewRef by remember { mutableStateOf<WebView?>(null) }
    var isPageLoaded by remember { mutableStateOf(false) }
    var hasLoadError by remember { mutableStateOf(false) }
    var canGoBack by remember { mutableStateOf(false) }

    BackHandler(enabled = canGoBack) {
        webViewRef?.goBack()
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(BhaveshDeepNavy)
    ) {
        AndroidView(
            modifier = Modifier.fillMaxSize(),
            factory = { ctx ->
                WebView(ctx).apply {
                    layoutParams = ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                    )
                    setBackgroundColor(AndroidColor.parseColor("#02081F"))

                    CookieManager.getInstance().apply {
                        setAcceptCookie(true)
                        setAcceptThirdPartyCookies(this@apply, true)
                    }

                    settings.apply {
                        javaScriptEnabled = true
                        domStorageEnabled = true
                        databaseEnabled = true
                        mediaPlaybackRequiresUserGesture = false
                        allowFileAccess = true
                        allowContentAccess = true
                        setSupportMultipleWindows(true)
                        javaScriptCanOpenWindowsAutomatically = true
                        mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                        useWideViewPort = true
                        loadWithOverviewMode = true
                        // Strip "; wv" token so Google OAuth / Firebase popup sign-in is compatible
                        userAgentString = userAgentString.replace("; wv", "")
                    }

                    addJavascriptInterface(bridge, "BhaveshPhoneBridge")
                    addJavascriptInterface(bridge, "BhaveshAndroidBridge")

                    webViewClient = object : WebViewClient() {
                        override fun shouldOverrideUrlLoading(
                            view: WebView?,
                            request: WebResourceRequest?
                        ): Boolean {
                            val url = request?.url?.toString() ?: return false
                            return handleExternalUriIfNeeded(ctx, url)
                        }

                        override fun onPageFinished(view: WebView?, url: String?) {
                            super.onPageFinished(view, url)
                            isPageLoaded = true
                            hasLoadError = false
                            canGoBack = view?.canGoBack() == true
                        }

                        override fun onReceivedError(
                            view: WebView?,
                            request: WebResourceRequest?,
                            error: WebResourceError?
                        ) {
                            super.onReceivedError(view, request, error)
                            if (request?.isForMainFrame == true) {
                                hasLoadError = true
                                isPageLoaded = true
                            }
                        }
                    }

                    webChromeClient = object : WebChromeClient() {
                        override fun onPermissionRequest(request: PermissionRequest?) {
                            if (request == null) return
                            val resources = request.resources ?: emptyArray()
                            val needsMic = resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)
                            if (needsMic && ContextCompat.checkSelfPermission(
                                    ctx,
                                    Manifest.permission.RECORD_AUDIO
                                ) != PackageManager.PERMISSION_GRANTED
                            ) {
                                onRequestMicPermission {
                                    post { request.grant(resources) }
                                }
                            } else {
                                post { request.grant(resources) }
                            }
                        }

                        override fun onCreateWindow(
                            view: WebView?,
                            isDialog: Boolean,
                            isUserGesture: Boolean,
                            resultMsg: Message?
                        ): Boolean {
                            val popupWebView = WebView(ctx).apply {
                                CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)
                                settings.apply {
                                    javaScriptEnabled = true
                                    domStorageEnabled = true
                                    databaseEnabled = true
                                    userAgentString = userAgentString.replace("; wv", "")
                                }
                            }
                            val popupDialog = Dialog(ctx, android.R.style.Theme_Black_NoTitleBar_Fullscreen)
                            popupDialog.setContentView(popupWebView)

                            popupWebView.webViewClient = object : WebViewClient() {
                                override fun shouldOverrideUrlLoading(
                                    v: WebView?,
                                    req: WebResourceRequest?
                                ): Boolean {
                                    val url = req?.url?.toString() ?: return false
                                    return handleExternalUriIfNeeded(ctx, url)
                                }
                            }
                            popupWebView.webChromeClient = object : WebChromeClient() {
                                override fun onCloseWindow(window: WebView?) {
                                    popupDialog.dismiss()
                                    window?.destroy()
                                }
                            }

                            val transport = resultMsg?.obj as? WebView.WebViewTransport
                            if (transport != null) {
                                transport.webView = popupWebView
                                resultMsg.sendToTarget()
                                popupDialog.show()
                                return true
                            }
                            popupWebView.destroy()
                            return false
                        }
                    }

                    webViewRef = this
                    onWebViewReady(this)

                    val hasLocalBundle = runCatching {
                        ctx.assets.open("www/index.html").close()
                        true
                    }.getOrDefault(false)

                    if (hasLocalBundle) {
                        loadUrl("file:///android_asset/www/index.html")
                    } else {
                        loadUrl(BuildConfig.BHAVESH_APP_URL)
                    }
                }
            }
        )

        if (!isPageLoaded) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(BhaveshDeepNavy),
                contentAlignment = Alignment.Center
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(44.dp),
                        color = BhaveshCyanGlow,
                        strokeWidth = 3.dp
                    )
                    Spacer(modifier = Modifier.height(16.dp))
                    Text(
                        text = "Bhavesh AI",
                        color = Color.White,
                        fontSize = 20.sp,
                        fontWeight = FontWeight.Bold
                    )
                }
            }
        }

        if (hasLoadError) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(BhaveshDeepNavy)
                    .padding(24.dp),
                contentAlignment = Alignment.Center
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(14.dp)
                ) {
                    Text(
                        text = "Unable to reach Bhavesh AI",
                        color = Color.White,
                        fontSize = 20.sp,
                        fontWeight = FontWeight.Bold
                    )
                    Text(
                        text = "Check your internet connection and tap Retry to resume voice and AI services.",
                        color = Color(0xFF94A3B8),
                        fontSize = 14.sp,
                        textAlign = TextAlign.Center
                    )
                    Button(
                        onClick = {
                            hasLoadError = false
                            isPageLoaded = false
                            webViewRef?.reload()
                        },
                        shape = RoundedCornerShape(14.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = BhaveshCyanGlow,
                            contentColor = BhaveshDeepNavy
                        )
                    ) {
                        Text(text = "Retry", fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }
    }
}

private fun handleExternalUriIfNeeded(context: android.content.Context, url: String): Boolean {
    if (url.startsWith("http://") || url.startsWith("https://") || url.startsWith("file://")) {
        return false
    }
    return try {
        val intent = if (url.startsWith("intent:")) {
            Intent.parseUri(url, Intent.URI_INTENT_SCHEME)
        } else {
            Intent(Intent.ACTION_VIEW, Uri.parse(url))
        }
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(intent)
        true
    } catch (_: Exception) {
        true
    }
}
