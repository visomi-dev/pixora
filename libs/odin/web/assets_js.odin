#+build js

package web

import px "pixora:src"

foreign import browser "pixora"

foreign browser {
	@(private)
	fetch_begin :: proc "c" (key: rawptr, path: [^]byte, length: int) ---

	@(private)
	fetch_size :: proc "c" (key: rawptr) -> int ---

	@(private)
	fetch_take :: proc "c" (key: rawptr, destination: [^]byte) ---

	@(private)
	fetch_cancel :: proc "c" (key: rawptr) ---
}

// Supplies an asynchronous fetch reader for a game's asset registry.
asset_reader :: proc() -> px.Asset_Reader {
	return {poll = read_asset, cancel = cancel_asset}
}

@(private)
read_asset :: proc(path: string, read: ^px.Asset_Read) -> px.Asset_Status {
	if !read.started {
		read.started = true
		fetch_begin(read, raw_data(path), len(path))
	}

	size := fetch_size(read)

	if size == -1 { return .Pending }

	defer fetch_cancel(read)

	if size < 0 { return .Read_Failed }

	bytes, err := make([]byte, size, read.allocator)

	if err != nil { return .Out_Of_Memory }

	read.bytes = bytes
	fetch_take(read, raw_data(bytes))

	return .Ready
}

@(private)
cancel_asset :: proc(read: ^px.Asset_Read) {
	fetch_cancel(read)
}
