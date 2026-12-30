#+build !linux:android
package main

import "core:os"

main :: proc() {
	if !run_game() { os.exit(1) }
}
