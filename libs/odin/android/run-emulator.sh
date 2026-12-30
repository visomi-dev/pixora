#!/usr/bin/env sh
set -eu

sdk=${ANDROID_HOME:?Android SDK is unavailable}
export PATH="$sdk/platform-tools:$sdk/emulator:$PATH"
export ANDROID_AVD_HOME="${RUNNER_TEMP:?Run the emulator smoke test in GitHub Actions}/pixora-avd"
export ANDROID_SERIAL=emulator-5554
tools="$sdk/cmdline-tools/latest/bin"
package=$1
evidence=$2

mkdir -p "$ANDROID_AVD_HOME" "$evidence"

run_trial() (
  trial=$1
  api=$2
  shift 2
  image="system-images;android-$api;default;x86_64"
  avd="pixora-$trial"
  log="$RUNNER_TEMP/pixora-emulator-$trial.log"
  trial_dir="$evidence/$trial"
  mkdir -p "$trial_dir" || exit 1
  printf 'api=%s\ngpu=swiftshader\n' "$api" > "$trial_dir/mode.txt"

  if [ ! -x "$sdk/emulator/emulator" ] || [ ! -s "$sdk/system-images/android-$api/default/x86_64/package.xml" ]; then
    if ! timeout 240 "$tools/sdkmanager" --install emulator "$image" > "$log" 2>&1; then
      echo "$trial: could not prepare the emulator and API $api x86_64 system image" >&2
      printf 'image-setup-failed\n' > "$trial_dir/result.txt"
      exit 1
    fi
  fi
  if ! printf 'no\n' | timeout 30 "$tools/avdmanager" create avd --name "$avd" --package "$image" --device pixel_2 > "$log" 2>&1; then
    echo "$trial: could not create the Android virtual device" >&2
    printf 'avd-setup-failed\n' > "$trial_dir/result.txt"
    exit 1
  fi

  # Isolate each trial in a clean AVD and keep the graphics mode fixed.
  emulator -avd "$avd" -port 5554 -no-window -no-snapshot -wipe-data \
    -no-boot-anim -gpu swiftshader -accel on > "$log" 2>&1 &
  emulator_pid=$!
  stop_trial() {
    timeout 8 adb emu kill >/dev/null 2>&1 || true
    for attempt in $(seq 1 10); do
      kill -0 "$emulator_pid" 2>/dev/null || break
      sleep 1
    done
    kill -KILL "$emulator_pid" 2>/dev/null || true
    wait "$emulator_pid" 2>/dev/null || true
  }
  trap stop_trial EXIT

  ready=false
  boot_deadline=$(($(date +%s) + 180))
  while [ "$(date +%s)" -lt "$boot_deadline" ]; do
    if [ "$(timeout 3 adb shell getprop sys.boot_completed 2>/dev/null || true)" = 1 ]; then
      ready=true
      break
    fi
    kill -0 "$emulator_pid" 2>/dev/null || break
    sleep 2
  done
  if ! "$ready"; then
    echo "$trial: the Android emulator failed to boot" >&2
    printf 'boot-failed\n' > "$trial_dir/result.txt"
    exit 1
  fi
  if ! timeout 10 adb shell input keyevent KEYCODE_WAKEUP >/dev/null 2>&1 ||
     ! timeout 10 adb shell wm dismiss-keyguard >/dev/null 2>&1; then
    printf 'unlock-failed\n' > "$trial_dir/result.txt"
    exit 1
  fi
  timeout 8 adb shell dumpsys -t 5 SurfaceFlinger 2>/dev/null | grep '^[[:space:]]*GLES:' |
    grep -Eio 'SwiftShader|ANGLE|llvmpipe|lavapipe|gfxstream|Mesa' | sort -fu > "$trial_dir/gles-renderer-tokens.txt"
  status=0
  PIXORA_API_LEVEL="$api" timeout 360 \
    /usr/bin/python3 "$(dirname "$0")/smoke.py" "$package" "$trial_dir" "$@" || status=$?
  printf 'smoke_exit=%s\n' "$status" > "$trial_dir/result.txt"
  exit "$status"
)

# Temporary controls. The normal API 36 smoke result decides the job outcome.
status=0
run_trial normal 36 || status=$?
run_trial glsurface 36 glsurface || echo 'The GLSurfaceView diagnostic control did not pass'
run_trial api34 34 || echo 'The API 34 diagnostic control did not pass'
exit "$status"
