#!/bin/bash
# Прогон на iOS-симуляторах (macOS): самопроверка и Monkey внутри приложения, затем Monkey на настоящих касаниях (XCUITest).
# Запускается из .github/workflows/ios-tests.yml после «cap add ios» и «cap sync ios».
OUT=${OUT:-e2e-out-ios/sim}
BUNDLE=horsky.d2m
MONKEY_EVENTS=${MONKEY_EVENTS:-150}
mkdir -p "$OUT/shots"
limited() { local secs=$1; shift; perl -e 'alarm shift; exec @ARGV' "$secs" "$@"; }
xcodebuild -version > "$OUT/xcode.txt" 2>&1
xcrun simctl list devices available > "$OUT/devices.txt" 2>&1
python3 sim-pick.py iPhone > "$OUT/pick-iphone.txt"; python3 sim-pick.py iPad > "$OUT/pick-ipad.txt"
echo "iPhone: $(cat $OUT/pick-iphone.txt) | iPad: $(cat $OUT/pick-ipad.txt)"

# ---------- Этап 1. Тестовая сборка с самопроверкой внутри приложения ----------
node app-build.js www --e2e && npx cap sync ios > "$OUT/sync1.log" 2>&1
# приложение должно уметь отправить результат на сервер-сборщик по обычному http
/usr/libexec/PlistBuddy -c "Add :NSAppTransportSecurity dict" -c "Add :NSAppTransportSecurity:NSAllowsArbitraryLoads bool true" ios/App/App/Info.plist 2>/dev/null
limited 1500 xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Debug -destination 'generic/platform=iOS Simulator' -derivedDataPath build CODE_SIGNING_ALLOWED=NO build > "$OUT/build1.log" 2>&1
echo "сборка 1: код $?"; tail -3 "$OUT/build1.log"
APP=$(find build/Build/Products -maxdepth 3 -name 'App.app' | head -1)
echo "приложение: $APP"

run_harness() {
  local kind=$1 line udid name rt
  line=$(cat "$OUT/pick-$kind.txt"); udid=${line%%|*}; name=$(echo "$line" | cut -d'|' -f2); rt=$(echo "$line" | cut -d'|' -f3)
  echo "=== $kind: $name ($rt) $udid ==="
  xcrun simctl boot "$udid" 2>&1; limited 400 xcrun simctl bootstatus "$udid" -b > "$OUT/boot-$kind.log" 2>&1
  : > "$OUT/collector-$kind.log"
  node sim-collector.js "$OUT/collector-$kind.log" & local CPID=$!
  xcrun simctl install "$udid" "$APP"; echo "установка: $?"
  xcrun simctl launch --console "$udid" $BUNDLE > "$OUT/console-$kind.log" 2>&1 & local LPID=$!
  local waited=0 shot=0
  while [ $waited -lt 900 ]; do
    sleep 15; waited=$((waited+15))
    if grep -q 'E2E|DONE' "$OUT/console-$kind.log" "$OUT/collector-$kind.log" 2>/dev/null; then break; fi
    if [ $((waited % 60)) -eq 0 ]; then shot=$((shot+1)); xcrun simctl io "$udid" screenshot "$OUT/shots/$kind-harness-$shot.png" >/dev/null 2>&1; fi
  done
  sleep 4; xcrun simctl io "$udid" screenshot "$OUT/shots/$kind-harness-final.png" >/dev/null 2>&1
  xcrun simctl spawn "$udid" launchctl list 2>/dev/null | grep -i "$BUNDLE\|UIKitApplication" > "$OUT/alive-$kind.txt"
  echo "ждали: ${waited} с"
  kill $LPID 2>/dev/null
  xcrun simctl terminate "$udid" $BUNDLE >/dev/null 2>&1
  # второй запуск: игра без плашки результатов — замер шапки/безопасной зоны и снимок самого экрана игры
  xcrun simctl launch --console "$udid" $BUNDLE > "$OUT/console2-$kind.log" 2>&1 & local LPID2=$!
  local w2=0
  while [ $w2 -lt 60 ]; do sleep 3; w2=$((w2+3)); grep -q 'E2E|MINI' "$OUT/console2-$kind.log" 2>/dev/null && break; done
  sleep 2; xcrun simctl io "$udid" screenshot "$OUT/shots/$kind-game.png" >/dev/null 2>&1
  kill $LPID2 $CPID 2>/dev/null
  xcrun simctl terminate "$udid" $BUNDLE >/dev/null 2>&1
  xcrun simctl shutdown "$udid" >/dev/null 2>&1
}
run_harness iphone
run_harness ipad

# ---------- Этап 2. Обычная сборка + Monkey на настоящих касаниях (XCUITest) ----------
# По умолчанию выключен: на медленном Mac-раннере iOS ждёт «простоя» приложения до минуты на каждое касание, 150 событий не укладываются в лимит.
# Включить: переменная RUN_UITEST=1.
if [ "${RUN_UITEST:-0}" = "1" ]; then
node app-build.js www --calm && npx cap sync ios > "$OUT/sync2.log" 2>&1
/usr/libexec/PlistBuddy -c "Delete :NSAppTransportSecurity" ios/App/App/Info.plist 2>/dev/null
mkdir -p ios/App/AppUITests && cp ios-uitest/MonkeyUITests.swift ios/App/AppUITests/
ruby ios-uitest/add_uitest_target.rb > "$OUT/uitarget.log" 2>&1; echo "цель UI-тестов: $?"; cat "$OUT/uitarget.log" | tail -3
limited 1200 xcodebuild -project ios/App/App.xcodeproj -scheme AppMonkey -configuration Debug -destination 'generic/platform=iOS Simulator' -derivedDataPath build-ui CODE_SIGNING_ALLOWED=NO build-for-testing > "$OUT/build2.log" 2>&1
echo "сборка 2 (build-for-testing): код $?"; tail -3 "$OUT/build2.log"

run_monkey() {
  local kind=$1 line udid name attempt
  # для UI-тестов берём симулятор iOS 18 (под него собран пакет SDK 18.5): на iOS 26 тестовый раннер ронял SpringBoard
  line=$(python3 sim-pick.py "$([ $kind = iphone ] && echo iPhone || echo iPad)" 18 2>/dev/null); [ -z "$line" ] && line=$(cat "$OUT/pick-$kind.txt")
  udid=${line%%|*}; name=$(echo "$line" | cut -d'|' -f2); echo "$line" > "$OUT/pick-monkey-$kind.txt"
  echo "=== Monkey (XCUITest) $kind: $name ($(echo "$line" | cut -d'|' -f3)) ==="
  for attempt in 1 2; do
  xcrun simctl shutdown "$udid" >/dev/null 2>&1; xcrun simctl erase "$udid" >/dev/null 2>&1
  xcrun simctl boot "$udid" 2>&1; limited 400 xcrun simctl bootstatus "$udid" -b > "$OUT/boot2-$kind.log" 2>&1
  rm -rf "$OUT/monkey-$kind.xcresult"
  TEST_RUNNER_MONKEY_EVENTS=$MONKEY_EVENTS TEST_RUNNER_MONKEY_SEED=101 limited 1200 xcodebuild test-without-building -project ios/App/App.xcodeproj -scheme AppMonkey -destination "platform=iOS Simulator,id=$udid" -derivedDataPath build-ui -only-testing:AppUITests/MonkeyUITests -resultBundlePath "$OUT/monkey-$kind.xcresult" > "$OUT/monkey-$kind.log" 2>&1
  echo "monkey $kind (попытка $attempt): код $?"; grep -E 'MONKEY\||Test Suite .* (passed|failed)|TEST (SUCCEEDED|FAILED)' "$OUT/monkey-$kind.log" | tail -6
  grep -q 'MONKEY|done' "$OUT/monkey-$kind.log" && break
  done
  xcrun simctl io "$udid" screenshot "$OUT/shots/$kind-after-monkey.png" >/dev/null 2>&1
  xcrun simctl shutdown "$udid" >/dev/null 2>&1
}
run_monkey iphone
run_monkey ipad

fi

# отчёты о падениях, появившиеся за время прогона
ls -la ~/Library/Logs/DiagnosticReports 2>/dev/null | grep -i "App\|d2m" > "$OUT/crashes.txt"
cp -R ~/Library/Logs/DiagnosticReports "$OUT/diag" 2>/dev/null
rm -rf "$OUT"/*.xcresult
echo "готово"
exit 0
