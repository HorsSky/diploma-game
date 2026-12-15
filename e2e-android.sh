#!/usr/bin/env bash
# Запускается внутри эмулятора Android (см. .github/workflows/android-e2e.yml): ставит APK, открывает приложение,
# подключается к его WebView по DevTools и прогоняет сквозной тест e2e-android.js.
set -x
PKG=dev.anoptis.diplomagame
mkdir -p e2e-out
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1
sleep 20
PID=$(adb shell pidof "$PKG" | tr -d '\r')
echo "pid: $PID"
SOCK=$(adb shell cat /proc/net/unix | tr -d '\r' | grep -o "webview_devtools_remote_${PID}" | head -1)
echo "socket: $SOCK"
adb forward tcp:9222 "localabstract:$SOCK"
adb exec-out screencap -p > e2e-out/start.png
node e2e-android.js 2>&1 | tee e2e-out/result.txt
RC=${PIPESTATUS[0]}
adb exec-out screencap -p > e2e-out/end.png
adb logcat -d > e2e-out/logcat.txt
exit $RC
