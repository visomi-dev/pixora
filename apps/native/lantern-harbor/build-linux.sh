#!/usr/bin/env sh
set -eu

output=../../../dist/apps/native/lantern-harbor-linux
mkdir -p "$output"
sh ../../../tools/odin-lint/strict-odin.sh --native-stb build desktop -collection:pixora=../../../libs/odin \
  -target:linux_amd64 -o:speed -vet -strict-style -vet-tabs -out:"$output/lantern-harbor"
