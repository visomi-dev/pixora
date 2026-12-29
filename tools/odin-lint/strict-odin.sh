#!/usr/bin/env sh
set -eu

scripts=$(cd "$(dirname "$0")" && pwd)
if [ "$1" = --native-stb ]; then
  shift
  set -- sh "$scripts/../../libs/odin/with-native-stb.sh" "$@"
else
  set -- odin "$@"
fi

root=$(odin root)
worktree=$(cd "$scripts/../.." && pwd)
mkdir -p "$worktree/dist/odin"
overlay=$(mktemp -d "$worktree/dist/odin/strict-sdk.XXXXXX")
trap 'rm -rf "$overlay"' EXIT
sh "$scripts/prepare-sdk.sh" "$root" "$overlay"

ODIN_ROOT="$overlay/" "$@" -warnings-as-errors -vet-nil-deref -vet-uninitialized \
  -vet-atomic-access -vet-style -vet-semicolon -vet-using-param \
  -disallow-do -disable-non-constant-globals
