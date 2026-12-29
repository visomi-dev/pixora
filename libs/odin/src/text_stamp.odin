package pixora

import "core:hash"

@(private)
Text_Stamp :: struct {
	length: int,
	digest: u64,
}

// A stamp captures the contents without retaining access to the caller's bytes.
@(private)
text_stamp :: proc(value: string) -> Text_Stamp {
	return {len(value), hash.fnv64a(transmute([]byte)value)}
}

@(private)
text_attributes :: proc(text: Text) -> Text {
	attributes := text

	attributes.value = ""

	return attributes
}
