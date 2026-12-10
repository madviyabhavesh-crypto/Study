-keepattributes *Annotation*
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class com.bhaveshai.assistant.bridge.** { *; }
-dontwarn android.webkit.**
