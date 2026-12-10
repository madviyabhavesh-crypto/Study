# Bhavesh AI — Native Android Project (Kotlin + Jetpack Compose)

This Android module wraps Bhavesh AI inside a **Kotlin + Jetpack Compose** native host while preserving the full web UI, Gemini AI backend, Google Workspace/Firebase integration, microphone, and real-time Live Voice conversation, and implements the native Android bridges expected by the app:

- **Live Screen Sharing (`MediaProjection`)**: `BhaveshScreenCaptureService` + `BhaveshPhoneBridge` (`requestMediaProjectionStart`, `captureMediaProjectionFrame`, `stopMediaProjection`).
- **Background & Screen-Lock Live Voice**: `BhaveshVoiceForegroundService` (`foregroundServiceType="microphone"`) with `PARTIAL_WAKE_LOCK` and notification Mute/Unmute/Stop controls.
- **Accessibility Navigation & Privacy Shield**: `BhaveshAccessibilityService` redacting password fields while supporting voice navigation, clicking, scrolling, and text input.
- **Phone Controls**: Flashlight (`CameraManager`), media volume (`AudioManager`), calling, SMS, and app launching.

## Build the APK

1. Open the `android` folder in **Android Studio** (Ladybug or newer) and let Gradle sync, then select **Build > Build Bundle(s) / APK(s) > Build APK(s)**.
2. Or push this project to GitHub and run the **Build Bhavesh AI Android APK** workflow (`.github/workflows/build-android-apk.yml`) to download the compiled `.apk` artifact.
