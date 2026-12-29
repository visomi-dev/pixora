#!/usr/bin/env sh
set -eu

config=$(cd "$(dirname "$0")/../.." && pwd)/odinfmt.json

if [ "${1:-}" = --write ]; then
  shift
  for file do
    odinfmt "-config:$config" -w "-path:$file"
  done
  exit 0
fi

if [ "$#" -eq 0 ]; then
  echo 'usage: format.sh <directory or Odin file> ...' >&2
  exit 2
fi

mkdir -p dist/odin
formatted=$(mktemp dist/odin/formatted.XXXXXX)
trap 'rm -f "$formatted"' EXIT
find "$@" -type f -name '*.odin' -exec sh -c '
  config=$1 formatted=$2
  shift 2
  failed=0
  for file do
    if ! odinfmt "-config:$config" -stdin < "$file" > "$formatted"; then
      echo "$file: odinfmt failed" >&2
      failed=1
    elif ! cmp -s "$file" "$formatted"; then
      echo "$file: needs odinfmt" >&2
      failed=1
    fi
  done
  exit "$failed"
' sh "$config" "$formatted" {} +
