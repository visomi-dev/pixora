#!/usr/bin/env sh
set -eu

destination=${1:?Pass the absolute directory for the SDL Android artifacts}
version=3.4.22
digest=803fe14168ce74c638b16a1188d845e893cc52f934795af4cd934861907c3907
archive=$(mktemp)
trap 'rm -f "$archive"' EXIT

curl --fail --show-error --silent --location --retry 3 --output "$archive" \
  "https://github.com/libsdl-org/SDL/releases/download/release-$version/SDL3-devel-$version-android.zip"
printf '%s  %s\n' "$digest" "$archive" | sha256sum --check --status || {
  echo 'SDL Android archive SHA-256 mismatch' >&2
  exit 1
}

mkdir -p "$destination"
unzip -p "$archive" "SDL3-$version.aar" > "$destination/SDL3.aar"
unzip -p "$archive" LICENSE.txt > "$destination/SDL3-LICENSE.txt"
for abi in arm64-v8a x86_64; do
  mkdir -p "$destination/$abi"
  # The official AAR stores SDL's shared library in Prefab, not in jniLibs.
  unzip -p "$destination/SDL3.aar" "prefab/modules/SDL3-shared/libs/android.$abi/libSDL3.so" \
    > "$destination/$abi/libSDL3.so"
done
