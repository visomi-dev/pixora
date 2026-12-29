#!/usr/bin/env sh
set -eu

root=${1%/}
overlay=$2

# dev-2026-12a's build and test code generation rejects these SDK globals.
# Keep their values and use the SDK startup phase to initialize them.
mkdir -p "$overlay/core/unicode" "$overlay/core/os"
ln -s "$root/base" "$root/shared" "$root/vendor" "$overlay/"
for item in "$root"/core/*; do
  case "${item##*/}" in
    unicode|os) ;;
    *) ln -s "$item" "$overlay/core/" ;;
  esac
done

for package in unicode os; do
  for item in "$root/core/$package/"*; do
    case "${item##*/}" in
      generated.odin|process.odin) ;;
      *) ln -s "$item" "$overlay/core/$package/" ;;
    esac
  done
done

awk '
  /^[a-z_]+_ranges := Range\{$/ {
    print $1 ": Range"
    body = body "\t" $1 " = Range{\n"
    in_range = 1
    next
  }
  in_range {
    body = body ( $0 == "}" ? "\t}" : "\t" $0 ) "\n"
    if ($0 == "}") in_range = 0
    next
  }
  { print }
  END {
    if (body != "") print "\n@(init)\ninitialize_ranges :: proc \"contextless\"() {\n" body "}"
  }
' "$root/core/unicode/generated.odin" > "$overlay/core/unicode/generated.odin"

sed '/^args := get_args()$/c\
args: []string\
\
@(init)\
initialize_args :: proc "contextless"() {\
	args = get_args()\
}
' "$root/core/os/process.odin" > "$overlay/core/os/process.odin"
