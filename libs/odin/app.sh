#!/usr/bin/env sh
set -eu

task=$1
app=$2
output=../../../dist/apps/native/$app

strict() {
  sh ../../../tools/odin-lint/strict-odin.sh "$@"
}

case "$task" in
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
