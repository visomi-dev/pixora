#!/usr/bin/env sh
set -eu

sdk=${ANDROID_HOME:?Android SDK is unavailable}
export PATH="$sdk/platform-tools:$sdk/emulator:$PATH"
export ANDROID_AVD_HOME="${RUNNER_TEMP:?Run the emulator smoke test in GitHub Actions}/pixora-avd"
export ANDROID_SERIAL=emulator-5554
image='system-images;android-36;default;x86_64'
tools="$sdk/cmdline-tools/latest/bin"
log="$RUNNER_TEMP/pixora-emulator.log"

mkdir -p "$ANDROID_AVD_HOME"
if ! "$tools/sdkmanager" --install emulator "$image" > "$log" 2>&1; then
  echo 'Could not install the Android emulator and API 36 x86_64 system image' >&2
  exit 1
fi
if ! printf 'no\n' | "$tools/avdmanager" create avd --name pixora --package "$image" --device pixel_2 > "$log" 2>&1; then
  echo 'Could not create the Android virtual device' >&2
  exit 1
fi

emulator -avd pixora -port 5554 -no-window -no-snapshot -no-boot-anim -gpu swiftshader -accel on > "$log" 2>&1 &
emulator_pid=$!
trap 'adb emu kill >/dev/null 2>&1 || kill "$emulator_pid" 2>/dev/null || true' EXIT

ready=false
for attempt in $(seq 1 180); do
  if [ "$(adb shell getprop sys.boot_completed 2>/dev/null || true)" = 1 ]; then
    ready=true
    break
  fi
  kill -0 "$emulator_pid" 2>/dev/null || break
  sleep 2
done
if ! "$ready"; then
  echo 'The KVM Android emulator failed to boot' >&2
  exit 1
fi

adb shell input keyevent KEYCODE_WAKEUP >/dev/null 2>&1
adb shell wm dismiss-keyguard >/dev/null 2>&1
/usr/bin/python3 "$(dirname "$0")/smoke.py" "$@"
