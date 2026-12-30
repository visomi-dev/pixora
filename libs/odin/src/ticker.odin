package pixora

// Millisecond timing for one app, with the same default cap as Pixi's 10 FPS minimum.
Ticker :: struct {
	max_delta_ms: f64,
	paused: bool,
}

// Caps elapsed milliseconds, including the default 100 ms cap for a zero-value ticker.
ticker_delta :: proc(ticker: Ticker, elapsed_ms: f64) -> f64 {
	if ticker.paused || !(elapsed_ms > 0) { return 0 }

	limit := ticker.max_delta_ms

	if !(limit > 0 && limit <= max(f64)) { limit = 100 }

	return min(elapsed_ms, limit)
}
