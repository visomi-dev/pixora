#!/usr/bin/env sh
set -eu

: "${RUNNER_TEMP:?This setup runs in GitHub Actions}" "${GITHUB_ENV:?}" "${GITHUB_PATH:?}"
sdk=${ANDROID_HOME:?Android SDK is unavailable on this runner}
export JAVA_HOME="${JAVA_HOME_17_X64:?JDK 17 is unavailable on this runner}"
if [ ! -x "$JAVA_HOME/bin/java" ]; then
  echo 'JDK 17 is unavailable on this runner' >&2
  exit 1
fi

platform=android-37.0
build_tools=37.0.0
ndk_version=27.3.13750724
ndk="$sdk/ndk/$ndk_version"

missing_sdk_packages() {
  if [ ! -f "$sdk/platforms/$platform/android.jar" ]; then
    printf 'platforms;%s\n' "$platform"
  fi
  if [ ! -x "$sdk/build-tools/$build_tools/zipalign" ] || [ ! -x "$sdk/build-tools/$build_tools/apksigner" ]; then
    printf 'build-tools;%s\n' "$build_tools"
  fi
  if [ ! -x "$ndk/toolchains/llvm/prebuilt/linux-x86_64/bin/clang" ] ||
     [ "$(sed -n 's/^Pkg[.]Revision *= *//p' "$ndk/source.properties" 2>/dev/null)" != "$ndk_version" ]; then
    printf 'ndk;%s\n' "$ndk_version"
  fi
}

missing=$(missing_sdk_packages)
if [ -n "$missing" ]; then
  sdkmanager="$sdk/cmdline-tools/latest/bin/sdkmanager"
  if [ ! -x "$sdkmanager" ]; then
    sdkmanager=$(command -v sdkmanager) || {
      echo 'sdkmanager is unavailable on this runner' >&2
      exit 1
    }
  fi
  # Package IDs are fixed strings without spaces or glob characters.
  # shellcheck disable=SC2086
  "$sdkmanager" --install $missing --sdk_root="$sdk" </dev/null || {
    printf 'Could not install required Android SDK packages:\n%s\n' "$missing" >&2
    exit 1
  }
fi

missing=$(missing_sdk_packages)
if [ -n "$missing" ]; then
  printf 'Required Android SDK packages are still missing:\n%s\n' "$missing" >&2
  exit 1
fi

gradle_version=9.9.3
# Binary-only ZIP checksum from https://gradle.org/release-checksums/
gradle_sha256=4f2135b741f272acc88c168a52202a0a63fceee0cd61ee753da79694cd2b1e4b
gradle_dir=$(mktemp -d "$RUNNER_TEMP/gradle.XXXXXX")
archive="$gradle_dir/gradle.zip"
curl --fail --show-error --silent --location --retry 3 --output "$archive" \
  "https://services.gradle.org/distributions/gradle-$gradle_version-bin.zip"
printf '%s  %s\n' "$gradle_sha256" "$archive" | sha256sum --check
unzip -q "$archive" -d "$gradle_dir"
gradle_bin="$gradle_dir/gradle-$gradle_version/bin"
test -x "$gradle_bin/gradle"

printf '%s\n' "$gradle_bin" >> "$GITHUB_PATH"
printf '%s\n' "JAVA_HOME=$JAVA_HOME" "ANDROID_NDK_HOME=$ndk" \
  "GRADLE_USER_HOME=$RUNNER_TEMP/pixora-gradle" >> "$GITHUB_ENV"
