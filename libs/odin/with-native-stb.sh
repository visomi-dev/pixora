#!/usr/bin/env sh
set -eu

root=$(odin root)
android=false
case " $* " in
  *" -subtarget:android "*) android=true; suffix=a ;;
  " check "*" -target:windows_amd64 "*) suffix=lib ;;
  " check "*" -target:linux_amd64 "*) suffix=a ;;
  *)
    if [ "$(uname -s)" != Linux ]; then
      exec odin "$@"
    fi
    suffix=a ;;
esac

libraries="stb_truetype stb_rect_pack stb_image stb_image_resize2 stb_image_write stb_vorbis"
missing=
for library in $libraries; do
  if [ ! -f "$root/vendor/stb/lib/$library.$suffix" ]; then
    missing="$missing $library"
  fi
done
if [ -z "$missing" ] && ! "$android"; then
  exec odin "$@"
fi

# Some compiler archives omit the native stb libraries.
worktree=$(cd "$(dirname "$0")/../.." && pwd)
mkdir -p "$worktree/dist/odin"
overlay=$(mktemp -d "$worktree/dist/odin/compiler.XXXXXX")
trap 'rm -rf "$overlay"' EXIT
mkdir -p "$overlay/vendor/stb/lib"
ln -s "$root/base" "$root/core" "$root/shared" "$overlay/"
for directory in "$root"/vendor/*; do
  if [ "$(basename "$directory")" != stb ]; then
    ln -s "$directory" "$overlay/vendor/"
  fi
done
for package in truetype rect_pack image vorbis; do
  cp -R "$root/vendor/stb/$package" "$overlay/vendor/stb/"
done
if "$android"; then
  # The upstream script writes objects and per-ABI archives below ODIN_ROOT.
  cp -R "$root/vendor/stb/src" "$overlay/vendor/stb/"
  ODIN_ROOT="$overlay/" sh "$overlay/vendor/stb/src/build_stb_android.sh"
  ODIN_ROOT="$overlay/" odin "$@"
  exit
fi

for library in $libraries; do
  archive="$overlay/vendor/stb/lib/$library.$suffix"
  if [ -f "$root/vendor/stb/lib/$library.$suffix" ]; then
    ln -s "$root/vendor/stb/lib/$library.$suffix" "$archive"
  elif [ "$1" = check ]; then
    # The bindings check that the file exists, even when Odin does not link.
    : > "$archive"
  else
    "${CC:-cc}" -O2 -c "$root/vendor/stb/src/$library.c" -o "$overlay/$library.o"
    "${AR:-ar}" rcs "$archive" "$overlay/$library.o"
  fi
done
ODIN_ROOT="$overlay/" odin "$@"
