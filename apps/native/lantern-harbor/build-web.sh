#!/usr/bin/env sh
set -eu

output=../../../dist/apps/native/lantern-harbor
mkdir -p "$output"
odin build src -collection:pixora=../../../libs/odin -target:js_wasm32 -o:size -out:"$output/lantern-harbor.wasm"
cp "$(odin root)/core/sys/wasm/js/odin.js" web/index.html web/harbor.js "$output/"
