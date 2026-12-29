package pixora

@(private)
Sfnt_Tables :: struct {
	head, hhea, hmtx, maxp, cmap, loca, glyf: []byte,
}

@(private)
sfnt_u16 :: proc(data: []byte, at: int) -> int {
	return (int(data[at]) << 8) | int(data[at + 1])
}

@(private)
sfnt_u32 :: proc(data: []byte, at: int) -> u32 {
	return (u32(sfnt_u16(data, at)) << 16) | u32(sfnt_u16(data, at + 2))
}

@(private)
asset_font_valid :: proc(data: []byte) -> bool {
	if len(data) < 12 || len(data) > int(max(i32)) { return false }

	if sfnt_u32(data, 0) != 0x00010000 && string(data[:4]) != "true" { return false }

	count := sfnt_u16(data, 4)

	if count > (len(data) - 12) / 16 { return false }

	tables: Sfnt_Tables

	for i in 0 ..< count {
		record := data[12 + i * 16:][:16]

		if !sfnt_read_table(data, record, &tables) { return false }
	}

	return sfnt_metrics_valid(tables) && sfnt_cmap_valid(tables.cmap)
}

@(private)
sfnt_read_table :: proc(data, record: []byte, tables: ^Sfnt_Tables) -> bool {
	offset, size := u64(sfnt_u32(record, 8)), u64(sfnt_u32(record, 12))

	if offset < 12 || offset + size > u64(len(data)) { return false }

	bytes := data[int(offset):int(offset + size)]
	tag := string(record[:4])

	if sfnt_checksum(bytes, tag == "head") != sfnt_u32(record, 4) { return false }

	switch tag {
	case "head":
		tables.head = bytes
	case "hhea":
		tables.hhea = bytes
	case "hmtx":
		tables.hmtx = bytes
	case "maxp":
		tables.maxp = bytes
	case "cmap":
		tables.cmap = bytes
	case "loca":
		tables.loca = bytes
	case "glyf":
		tables.glyf = bytes
	}

	return true
}

@(private)
sfnt_checksum :: proc(data: []byte, head: bool) -> u32 {
	checksum: u32

	for b, i in data {
		if head && i >= 8 && i < 12 { continue }

		checksum += u32(b) << u32(24 - i % 4 * 8)
	}

	return checksum
}

@(private)
sfnt_metrics_valid :: proc(tables: Sfnt_Tables) -> bool {
	if len(tables.head) < 54 || len(tables.hhea) < 36 || len(tables.maxp) < 6 || len(tables.glyf) == 0 { return false }

	glyphs := sfnt_u16(tables.maxp, 4)
	metrics := sfnt_u16(tables.hhea, 34)
	format := sfnt_u16(tables.head, 50)

	if glyphs == 0 || metrics == 0 || metrics > glyphs || format > 1 { return false }

	if len(tables.hmtx) < (glyphs + metrics) * 2 { return false }

	return sfnt_glyph_offsets(tables, glyphs, format != 0)
}

@(private)
sfnt_glyph_offsets :: proc(tables: Sfnt_Tables, count: int, long: bool) -> bool {
	step := 4 if long else 2
	previous := u32(0)

	if len(tables.loca) < (count + 1) * step { return false }

	for i in 0 ..= count {
		at := i * step
		offset := sfnt_u32(tables.loca, at) if long else u32(sfnt_u16(tables.loca, at) * 2)

		if offset < previous || offset > u32(len(tables.glyf)) { return false }

		if offset != previous && offset - previous < 10 { return false }

		previous = offset
	}

	return true
}

@(private)
sfnt_cmap_valid :: proc(cmap: []byte) -> bool {
	if len(cmap) < 4 { return false }

	count := sfnt_u16(cmap, 2)

	if count == 0 || count > (len(cmap) - 4) / 8 { return false }

	for i in 0 ..< count {
		offset := sfnt_u32(cmap, 8 + i * 8)

		if offset > u32(len(cmap) - 4) { return false }

		table := cmap[int(offset):]
		format := sfnt_u16(table, 0)

		if !sfnt_mapping_extent(table, format) { return false }
	}

	return true
}

@(private)
sfnt_mapping_extent :: proc(table: []byte, format: int) -> bool {
	// Unicode variation tables use a 32-bit length at byte two.
	if format == 14 {
		return len(table) >= 10 && u64(sfnt_u32(table, 2)) <= u64(len(table))
	}

	if format >= 8 {
		return len(table) >= 12 && u64(sfnt_u32(table, 4)) <= u64(len(table))
	}

	return sfnt_u16(table, 2) <= len(table)
}
