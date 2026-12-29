#!/usr/bin/env sh
set -eu

mkdir -p dist/odin
binary=$(mktemp dist/odin/odin-lint.XXXXXX)
trap 'rm -f "$binary"' EXIT

sh tools/odin-lint/strict-odin.sh build tools/odin-lint -out:"$binary"
"$binary" "$@"
