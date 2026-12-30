package desktop

import "core:os"

import px "pixora:src"

// Supplies a synchronous file reader for a game's asset registry.
asset_reader :: proc() -> px.Asset_Reader {
	return {poll = read_asset}
}

@(private)
read_asset :: proc(path: string, read: ^px.Asset_Read) -> px.Asset_Status {
	bytes, err := os.read_entire_file(path, read.allocator)

	if err != nil { return .Read_Failed }

	read.bytes = bytes

	return .Ready
}
