#!/usr/bin/env sh
set -eu

scripts=$(cd "$(dirname "$0")" && pwd)
native_stb=false
if [ "$1" = --native-stb ]; then
  shift
  native_stb=true
fi

# The pinned SDK passes this check but its own globals fail the flag during build/test code generation.
if [ "$1" = check ]; then
  set -- "$@" -disable-non-constant-globals
fi

set -- "$@" -warnings-as-errors -vet-nil-deref -vet-uninitialized \
  -vet-atomic-access -vet-style -vet-semicolon -vet-using-param -disallow-do

if "$native_stb"; then
  exec sh "$scripts/../../libs/odin/with-native-stb.sh" "$@"
fi

exec odin "$@"
