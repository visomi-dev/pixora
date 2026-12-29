#!/usr/bin/env sh
set -eu

title=$2
pixel=${3:-}

matches_menu() {
  if [ -n "$pixel" ]; then
    [ "$(window_pixels "$1" -crop 1x1+40+105 -depth 8 -format '%[hex:p{0,0}]' info:)" = "$pixel" ]
  else
    colors=$(window_pixels "$1" -format '%k' info:)
    [ "$colors" -ge 128 ]
  fi
}

window_pixels() {
  window_id=$1
  shift
  if command -v magick >/dev/null 2>&1; then
    timeout 2 magick import -window "$window_id" "$@"
  else
    timeout 2 import -window "$window_id" "$@"
  fi
}

SDL_AUDIODRIVER=dummy SDL_VIDEODRIVER=x11 LIBGL_ALWAYS_SOFTWARE=1 "$1" &
pid=$!
trap 'kill -KILL "$pid" 2>/dev/null || :; wait "$pid" 2>/dev/null || :' EXIT

drawn=false
for attempt in $(seq 1 100); do
  if ! kill -0 "$pid" 2>/dev/null; then
    echo "$title exited before drawing." >&2
    exit 1
  fi

  window=$(timeout 2 xwininfo -root -tree | awk -v title="$title" 'index($0, "\"" title "\":") { print $1; exit }')
  if [ -n "$window" ] && matches_menu "$window" 2>/dev/null; then
    drawn=true
    break
  fi
  sleep 0.2
done

if [ "$drawn" = false ]; then
  echo "$title did not draw its menu in the X11 window." >&2
  exit 1
fi

kill -TERM "$pid"
for attempt in $(seq 1 50); do
  if ! kill -0 "$pid" 2>/dev/null; then
    code=0
    wait "$pid" || code=$?
    trap - EXIT
    if [ "$code" -ne 0 ]; then
      echo "$title exited with status $code after SIGTERM." >&2
      exit 1
    fi
    echo "$title drew its menu and exited with status 0 after SIGTERM."
    exit 0
  fi
  sleep 0.2
done

echo "$title did not exit after SIGTERM." >&2
exit 1
