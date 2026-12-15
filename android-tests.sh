#!/usr/bin/env bash
# Запускается внутри эмулятора Android (см. .github/workflows/android-tests.yml).
# Этап A: быстрый сквозной тест (35 проверок). Этап B: подробный тест приложения. Этап C: Monkey-тест. Затем отчёт.
set +e
PKG=dev.anoptis.diplomagame
OUT=e2e-out
mkdir -p $OUT/shots
export E2E_OUT=$OUT

forward() {
  for i in $(seq 1 40); do
    PID=$(timeout 20 adb shell pidof "$PKG" | tr -d '\r' | awk '{print $1}')
    if [ -n "$PID" ]; then
      SOCK=$(timeout 20 adb shell cat /proc/net/unix | tr -d '\r' | grep -o "webview_devtools_remote_${PID}" | head -1)
      if [ -n "$SOCK" ]; then adb forward tcp:9222 "localabstract:$SOCK" >/dev/null; return 0; fi
    fi
    sleep 1
  done
  return 1
}
launch() { adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1; sleep "${1:-12}"; forward; }
offline() { adb shell cmd connectivity airplane-mode enable; adb shell svc wifi disable; adb shell svc data disable; }

adb install -r android/app/build/outputs/apk/debug/app-debug.apk
{
  echo "android: $(adb shell getprop ro.build.version.release | tr -d '\r') (API $(adb shell getprop ro.build.version.sdk | tr -d '\r')), модель: $(adb shell getprop ro.product.model | tr -d '\r')"
  echo "приложение: $(adb shell dumpsys package $PKG | grep -m1 versionName | tr -d '\r' | xargs)"
  echo "размер APK: $(du -h android/app/build/outputs/apk/debug/app-debug.apk | cut -f1) (отладочная сборка)"
} > $OUT/env.txt

echo "=== ЭТАП A: быстрый сквозной тест ==="
adb logcat -c
launch 20
timeout 900 node e2e-android.js 2>&1 | tee $OUT/result.txt
RC_A=${PIPESTATUS[0]}
timeout 120 adb logcat -d -v threadtime > $OUT/logcat-A.txt
if [ "$RC_A" != "0" ]; then
  echo "--- диагностика этапа A (rc=$RC_A): процесс и журнал ---"
  timeout 20 adb shell pidof "$PKG" || echo "процесс приложения не найден"
  grep -aiE "FATAL|AndroidRuntime|chromium.*(crash|kill)|lowmemorykiller|Process .* has died|am_kill|ANR in|Renderer" $OUT/logcat-A.txt | tail -25
fi

echo "=== ЭТАП B: подробный тест ==="
adb logcat -c
adb shell dumpsys meminfo $PKG 2>/dev/null | grep -E "TOTAL PSS|TOTAL:" | head -1 > $OUT/mem-B-start.txt
timeout 1500 node e2e-android-deep.js 2>&1 | tee $OUT/deep-log.txt
RC_B=${PIPESTATUS[0]}
adb shell dumpsys meminfo $PKG 2>/dev/null | grep -E "TOTAL PSS|TOTAL:" | head -1 > $OUT/mem-B-end.txt
timeout 120 adb logcat -d -v threadtime > $OUT/logcat-B.txt

echo "=== ЭТАП C: Monkey ==="
adb shell am force-stop $PKG
adb logcat -c
launch 15
timeout 120 node monkey-watch.js prep
offline
adb shell dumpsys meminfo $PKG 2>/dev/null | grep -E "TOTAL PSS|TOTAL:" | head -1 > $OUT/mem-C-start.txt
rm -f $OUT/monkey.stop
timeout 2400 node monkey-watch.js watch &
WATCH=$!
for SEED in 101 202; do
  echo "--- monkey seed $SEED ---"
  timeout 1200 adb shell monkey -p $PKG --throttle 70 --ignore-security-exceptions \
    --pct-touch 70 --pct-motion 25 --pct-pinchzoom 5 --pct-trackball 0 --pct-nav 0 --pct-majornav 0 \
    --pct-syskeys 0 --pct-appswitch 0 --pct-flip 0 --pct-anyevent 0 --pct-permission 0 \
    -s $SEED -v -v 6000 > $OUT/monkey-$SEED.txt 2>&1
  echo "код выхода monkey: $?" >> $OUT/monkey-$SEED.txt
  tail -n 4 $OUT/monkey-$SEED.txt
  if ! adb shell pidof $PKG | grep -qE '^[0-9]+'; then echo "приложение не запущено после seed $SEED" >> $OUT/monkey-$SEED.txt; adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1; sleep 8; fi
done
adb shell dumpsys meminfo $PKG 2>/dev/null | grep -E "TOTAL PSS|TOTAL:" | head -1 > $OUT/mem-C-end.txt
touch $OUT/monkey.stop
wait $WATCH
forward
timeout 120 node monkey-watch.js health
timeout 120 adb logcat -d -v threadtime > $OUT/logcat-C.txt
timeout 30 adb exec-out screencap -p > $OUT/shots/06-after-monkey.png

echo "=== ОТЧЁТ ==="
echo "этап A: код $RC_A, этап B: код $RC_B" > $OUT/rc.txt
timeout 60 node make-report.js
cat $OUT/REPORT.md
if [ -n "$GITHUB_STEP_SUMMARY" ]; then cat $OUT/REPORT.md >> "$GITHUB_STEP_SUMMARY"; fi
if [ -f $OUT/verdict.txt ] && grep -q '^FAIL' $OUT/verdict.txt; then exit 1; fi
exit 0
