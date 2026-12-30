#!/usr/bin/env sh
set -eu

sdk=${ANDROID_HOME:?Android SDK is unavailable}
export PATH="$sdk/platform-tools:$sdk/emulator:$PATH"
export ANDROID_AVD_HOME="${RUNNER_TEMP:?Run the emulator smoke test in GitHub Actions}/pixora-avd"
export ANDROID_SERIAL=emulator-5554
image='system-images;android-36;default;x86_64'
tools="$sdk/cmdline-tools/latest/bin"
log="$RUNNER_TEMP/pixora-emulator.log"
package=$1
evidence=$2

mkdir -p "$ANDROID_AVD_HOME" "$evidence"
if ! "$tools/sdkmanager" --install emulator "$image" > "$log" 2>&1; then
  echo 'Could not install the Android emulator and API 36 x86_64 system image' >&2
  exit 1
fi
if ! printf 'no\n' | "$tools/avdmanager" create avd --name pixora --package "$image" --device pixel_2 > "$log" 2>&1; then
  echo 'Could not create the Android virtual device' >&2
  exit 1
fi

run_trial() (
  trial=$1
  gpu=$2
  recreate=$3
  trial_dir="$evidence/$trial"
  mkdir -p "$trial_dir" || exit 1
  printf 'gpu=%s\nrecreate_context=%s\n' "$gpu" "$recreate" > "$trial_dir/mode.txt"

  # Start each trial with the same image and clean guest data. The normal trial keeps SwiftShader.
  if [ "$gpu" = host ]; then export LIBGL_ALWAYS_SOFTWARE=1; fi
  emulator -avd pixora -port 5554 -no-window -no-snapshot -wipe-data \
    -no-boot-anim -gpu "$gpu" -accel on > "$RUNNER_TEMP/pixora-emulator-$trial.log" 2>&1 &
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
  PIXORA_RECREATE_CONTEXT="$recreate" timeout 360 \
    /usr/bin/python3 "$(dirname "$0")/smoke.py" "$package" "$trial_dir" || status=$?
  printf 'smoke_exit=%s\n' "$status" > "$trial_dir/result.txt"
  exit "$status"
)

# Temporary controls. Always run both, and leave the main smoke result authoritative.
gpu_help="$evidence/emulator-help-gpu.txt"
emulator -help-gpu > "$gpu_help" 2>&1 || true
alternate=
for candidate in lavapipe swangle host; do
  if grep -Eq "(^|[^[:alnum:]_-])$candidate([^[:alnum:]_-]|$)" "$gpu_help"; then
    alternate=$candidate
    break
  fi
done

status=0
run_trial normal swiftshader 0 || status=$?
run_trial fresh-context swiftshader 1 || echo 'The fresh-context diagnostic control did not pass'
if [ -n "$alternate" ]; then
  run_trial alternate-gpu "$alternate" 0 || echo 'The alternate-GPU diagnostic control did not pass'
else
  mkdir -p "$evidence/alternate-gpu"
  printf 'No distinct renderer advertised by emulator -help-gpu\n' > "$evidence/alternate-gpu/result.txt"
fi
exit "$status"
