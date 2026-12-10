package com.bhaveshai.assistant.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

val BhaveshDeepNavy = Color(0xFF02081F)
val BhaveshSurface = Color(0xFF071333)
val BhaveshCyanGlow = Color(0xFF22D3EE)
val BhaveshCyanSoft = Color(0xFF67E8F9)
val BhaveshErrorRed = Color(0xFFF87171)

private val BhaveshDarkColorScheme = darkColorScheme(
    primary = BhaveshCyanGlow,
    onPrimary = BhaveshDeepNavy,
    secondary = BhaveshCyanSoft,
    onSecondary = BhaveshDeepNavy,
    background = BhaveshDeepNavy,
    onBackground = Color.White,
    surface = BhaveshSurface,
    onSurface = Color.White,
    error = BhaveshErrorRed,
    onError = Color.White
)

@Composable
fun BhaveshAITheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = BhaveshDarkColorScheme,
        content = content
    )
}
