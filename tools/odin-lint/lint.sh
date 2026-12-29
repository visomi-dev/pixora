#!/usr/bin/env sh
set -eu

if [ "${1:-}" = --format-check ]; then
  shift
  sh tools/odin-lint/format.sh "$@"
fi

mkdir -p dist/odin
binary=$(mktemp dist/odin/odin-lint.XXXXXX)
trap 'rm -f "$binary"' EXIT

sh tools/odin-lint/strict-odin.sh build tools/odin-lint -out:"$binary"
"$binary" "$@"
