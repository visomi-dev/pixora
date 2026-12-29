#!/usr/bin/env sh
set -eu

pixel_colors() {
  if command -v magick >/dev/null 2>&1; then
    timeout 2 magick import -window "$1" -format '%k' info:
  else
    timeout 2 import -window "$1" -format '%k' info:
  fi
}

SDL_AUDIODRIVER=dummy SDL_VIDEODRIVER=x11 LIBGL_ALWAYS_SOFTWARE=1 "$1" &
pid=$!
trap 'kill -KILL "$pid" 2>/dev/null || :; wait "$pid" 2>/dev/null || :' EXIT

drawn=false
for attempt in $(seq 1 100); do
  if ! kill -0 "$pid" 2>/dev/null; then
    echo "Lantern Harbor exited before drawing." >&2
    exit 1
  fi

  window=$(timeout 2 xwininfo -root -tree | awk '/"Lantern Harbor":/ { print $1; exit }')
  if [ -n "$window" ] && colors=$(pixel_colors "$window" 2>/dev/null) && [ "$colors" -ge 128 ]; then
    drawn=true
    break
  fi
  sleep 0.2
done

if [ "$drawn" = false ]; then
  echo "Lantern Harbor did not draw its menu in the X11 window." >&2
  exit 1
fi

kill -TERM "$pid"
for attempt in $(seq 1 50); do
  if ! kill -0 "$pid" 2>/dev/null; then
    code=0
    wait "$pid" || code=$?
    trap - EXIT
    if [ "$code" -ne 0 ]; then
      echo "Lantern Harbor exited with status $code after SIGTERM." >&2
      exit 1
    fi
    echo "Lantern Harbor drew its menu and exited with status 0 after SIGTERM."
    exit 0
  fi
  sleep 0.2
done

echo "Lantern Harbor did not exit after SIGTERM." >&2
exit 1
