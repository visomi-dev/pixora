#!/usr/bin/env sh
set -eu

task=$1
app=$2
output=../../../dist/apps/native/$app

strict() {
  sh ../../../tools/odin-lint/strict-odin.sh "$@"
}

build_android() {
  : "${PIXORA_ANDROID_SDL:?Run libs/odin/android/prepare-sdl.sh and set PIXORA_ANDROID_SDL to its output directory}"
  ODIN_ANDROID_NDK=${ANDROID_NDK_HOME:?Android NDK 27.3.13750724 is required}
  export ODIN_ANDROID_NDK

  if ! grep -Eq '^Pkg.Revision *= *27[.]3[.]13750724$' "$ODIN_ANDROID_NDK/source.properties"; then
    echo 'Android builds require NDK 27.3.13750724 in ANDROID_NDK_HOME' >&2
    return 1
  fi

  for pair in arm64-v8a:linux_arm64 x86_64:linux_amd64; do
    abi=${pair%%:*}
    target=${pair#*:}
    sdl="$PIXORA_ANDROID_SDL/$abi"
    if [ ! -s "$sdl/libSDL3.so" ]; then
      echo "Missing SDL3 library for $abi. Run prepare-sdl.sh first." >&2
      return 1
    fi

    mkdir -p "$output-android/$abi"
    strict --native-stb build desktop -collection:pixora=../../../libs/odin \
      -target:"$target" -subtarget:android -minimum-os-version:29 -build-mode:shared \
      -o:speed -vet -strict-style -vet-tabs -out:"$output-android/$abi/libmain.so" \
      -extra-linker-flags:"-L\"$sdl\" -Wl,-z,max-page-size=16384"
    cp "$sdl/libSDL3.so" "$output-android/$abi/"
  done
}

case "$task" in
  build-android)
    build_android
    ;;
  check)
    strict --native-stb check src -collection:pixora=../../../libs/odin -no-entry-point -vet -strict-style -vet-tabs
    strict check src -collection:pixora=../../../libs/odin -target:js_wasm32 -vet -strict-style -vet-tabs
    for target in linux_amd64 windows_amd64; do
      strict --native-stb check desktop -collection:pixora=../../../libs/odin -target:"$target" -vet -strict-style -vet-tabs
    done
    ;;
  build)
    mkdir -p "$output/pixora-web"
    strict build src -collection:pixora=../../../libs/odin -target:js_wasm32 -o:size -out:"$output/$app.wasm"
    cp "$(odin root)/core/sys/wasm/js/odin.js" web/* "$output/"
    cp ../../../libs/odin/web/host.mjs ../../../libs/odin/web/surface.mjs \
      ../../../libs/odin/web/accessibility.mjs ../../../libs/odin/web/textures.mjs \
      ../../../libs/odin/web/webgl-effects.mjs ../../../libs/odin/web/input.mjs \
      ../../../libs/odin/web/audio.mjs ../../../libs/odin/web/audio-context.mjs "$output/pixora-web/"
    ;;
  build-linux)
    mkdir -p "$output-linux"
    strict --native-stb build desktop -collection:pixora=../../../libs/odin \
      -target:linux_amd64 -o:speed -vet -strict-style -vet-tabs -out:"$output-linux/$app"
    ;;
  build-windows)
    mkdir -p "$output-windows"
    # Keep Odin's flags and relative paths intact when Git Bash starts odin.exe.
    MSYS2_ARG_CONV_EXCL='*' strict build desktop -collection:pixora=../../../libs/odin \
      -target:windows_amd64 -o:speed -subsystem:windows -vet -strict-style -vet-tabs -out:"$output-windows/$app.exe"
    sdk=$(odin root)
    sdk=$(cygpath -u "$(printf '%s' "$sdk" | tr -d '\r')")
    cp "$sdk/vendor/sdl3/SDL3.dll" "$output-windows/"
    cp "$sdk/vendor/sdl3/LICENSE.txt" "$output-windows/SDL3-LICENSE.txt"
    ;;
  *) exit 2 ;;
esac
