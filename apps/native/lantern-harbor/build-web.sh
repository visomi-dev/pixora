#!/usr/bin/env sh
set -eu

output=../../../dist/apps/native/lantern-harbor
mkdir -p "$output"
sh ../../../tools/odin-lint/strict-odin.sh build src -collection:pixora=../../../libs/odin -target:js_wasm32 -o:size -out:"$output/lantern-harbor.wasm"
cp "$(odin root)/core/sys/wasm/js/odin.js" web/index.html web/harbor.js "$output/"
mkdir -p "$output/pixora-web"
cp ../../../libs/odin/web/host.mjs ../../../libs/odin/web/surface.mjs \
  ../../../libs/odin/web/accessibility.mjs ../../../libs/odin/web/textures.mjs \
  ../../../libs/odin/web/webgl-effects.mjs ../../../libs/odin/web/input.mjs "$output/pixora-web/"
