#!/usr/bin/env sh
set -eu

package=${1:?Pass the directory containing both Android APKs}
tools="${ANDROID_HOME:?Android SDK is unavailable}/build-tools/37.0.0"
readelf="${ANDROID_NDK_HOME:?Android NDK is unavailable}/toolchains/llvm/prebuilt/linux-x86_64/bin/llvm-readelf"
library=$(mktemp)
trap 'rm -f "$library"' EXIT

for app in lantern-harbor workbench; do
  apk="$package/$app-debug.apk"
  "$tools/apksigner" verify "$apk"
  "$tools/zipalign" -c -P 16 4 "$apk"

  for abi in arm64-v8a x86_64; do
    for name in libmain.so libSDL3.so; do
      unzip -p "$apk" "lib/$abi/$name" > "$library"
      if ! "$readelf" --program-headers --wide "$library" | awk '
        $1 == "LOAD" {
          found = 1
          if ($NF !~ /^0x(4000|8000|[1-9a-f][0-9a-f]{4,})$/) bad = 1
        }
        END { exit !found || bad }
      '; then
        echo "$app $abi $name has an ELF load segment aligned below 16 KiB" >&2
        exit 1
      fi
    done
  done
done
