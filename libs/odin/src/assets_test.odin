#+build !js

package pixora

import "core:testing"

import "../test_support"

@(private)
TEST_ATLAS_IMAGE :: [?]byte{0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 1, 0, 24, 32, 0, 0, 255, 255, 0, 0}

@(test)
assets_share_a_pending_read_and_release_only_the_last_retainer :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	game := scope_create()
	defer dispose(game)

	left, right := create_child(game), create_child(game)
	manifest := [?]Asset_Definition {
		{name = "first", source = "shared"},
		{name = "alias", source = "shared"},
		{name = "fast", source = []byte{7}},
	}
	bundles := [?]Asset_Bundle{{"bundle", {"first", "fast", "fast"}}}
	reader := Asset_Reader {
		poll = staged_asset_fixture,
	}
	registry: Asset_Registry
	a, b: Asset_Lease

	testing.expect_value(t, asset_registry_init(&registry, game, {manifest[:], bundles[:]}, reader), .Ready)
	testing.expect(t, asset_has(&registry, "alias") && !asset_has(&registry, "missing"))
	testing.expect_value(t, asset_load_bundle(&registry, &a, left, "bundle"), Asset_Result{.Pending, 0.5, ""})
	testing.expect(t, asset_get(&a, "fast") == nil)
	testing.expect_value(t, asset_load(&registry, &b, right, "alias").status, .Ready)
	dispose(left)
	testing.expect_value(t, a.result.status, .Cancelled)
	testing.expect_value(t, asset_get(&b, "alias").([]byte)[0], 42)
	asset_unload(&b)
	testing.expect(t, asset_get(&b, "alias") == nil)
	testing.expect_value(t, asset_load(&registry, &b, right, "alias").status, .Pending)
	testing.expect_value(t, asset_poll(&b).status, .Ready)
}

@(private)
staged_asset_fixture :: proc(_: string, read: ^Asset_Read) -> Asset_Status {
	if !read.started {
		read.started = true

		return .Pending
	}

	read.bytes = make([]byte, 1, read.allocator)
	read.bytes[0] = 42

	return .Ready
}

@(test)
assets_cancel_pending_reads_and_roll_back_failed_bundles :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	scope := scope_create()
	defer dispose(scope)

	definitions := [?]Asset_Definition {
		{name = "word", source = []byte{1, 2}},
		{name = "missing", source = "missing"},
		{name = "pending", source = "pending"},
		{name = "bad_texture", kind = .Texture, source = []byte{0}},
		{name = "bad_font", kind = .Font, source = []byte{0, 1, 0, 0}},
	}
	bundles := [?]Asset_Bundle{{"bad", {"word", "pending", "missing"}}}
	reader := Asset_Reader {
		poll = failing_asset_fixture,
		cancel = cancel_asset_fixture,
	}
	registry: Asset_Registry
	lease: Asset_Lease

	testing.expect_value(t, asset_registry_init(&registry, scope, {definitions[:], bundles[:]}, reader), .Ready)
	testing.expect_value(t, asset_load_bundle(&registry, &lease, scope, "bad").status, .Read_Failed)
	testing.expect_value(t, lease.result.failed_name, "missing")
	testing.expect(t, asset_get(&lease, "word") == nil)
	testing.expect_value(t, asset_load(&registry, &lease, scope, "word").status, .Ready)
	asset_unload(&lease)
	testing.expect_value(t, asset_load(&registry, &lease, scope, "bad_texture").status, .Malformed)
	testing.expect_value(t, asset_load(&registry, &lease, scope, "bad_font").status, .Malformed)
	testing.expect_value(t, asset_load(&registry, &lease, scope, "pending").status, .Pending)
	dispose(scope)
	testing.expect_value(t, lease.result.status, .Cancelled)
}

@(private)
failing_asset_fixture :: proc(path: string, read: ^Asset_Read) -> Asset_Status {
	if path == "missing" { return .Read_Failed }

	read.bytes = make([]byte, 10, read.allocator)

	return .Pending
}

@(private)
cancel_asset_fixture :: proc(read: ^Asset_Read) {
	// Model a host holding temporary buffers until cancellation.
	assert(len(read.bytes) == 10)
	delete(read.bytes, read.allocator)
	read.bytes = nil
}

@(test)
assets_decode_frames_animation_font_and_reuse_texture_address :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	scope := scope_create()
	defer dispose(scope)

	texture_bytes := TEST_ATLAS_IMAGE
	font_bytes := #load("../fixtures/inter-400.ttf", []byte)
	frames := [?]Sheet_Frame{{"red", {{}, {1, 1}}}, {"blue", {{1, 0}, {1, 1}}}}
	animations := [?]Sheet_Animation{{"blink", {"red", "blue", "red"}}}
	definitions := [?]Asset_Definition {
		{name = "sheet", kind = .Spritesheet, source = texture_bytes[:], frames = frames[:], animations = animations[:]},
		{name = "font", kind = .Font, source = font_bytes},
	}
	registry: Asset_Registry
	lease, font_lease: Asset_Lease

	testing.expect_value(t, asset_registry_init(&registry, scope, {assets = definitions[:]}), .Ready)
	testing.expect_value(t, asset_load(&registry, &lease, scope, "sheet").status, .Ready)
	first := asset_get(&lease, "sheet").(^Spritesheet).texture
	frame, found := sheet_frame(asset_get(&lease, "sheet").(^Spritesheet), "blue")
	animation, exists := sheet_animation(asset_get(&lease, "sheet").(^Spritesheet), "blink")

	testing.expect(t, found && exists && len(animation) == 3)
	testing.expect_value(t, frame.source, Rect{{1, 0}, {1, 1}})
	testing.expect_value(t, first.pixels[0], 255)
	owner := first.lifetime

	asset_unload(&lease)
	testing.expect(t, disposed(owner))
	texture_bytes[20], texture_bytes[18] = 0, 255
	testing.expect_value(t, asset_load(&registry, &lease, scope, "sheet").status, .Ready)
	second := asset_get(&lease, "sheet").(^Spritesheet).texture

	testing.expect(t, first == second)
	testing.expect_value(t, second.pixels[0], 0)
	testing.expect_value(t, asset_load(&registry, &font_lease, scope, "font").status, .Ready)
	caption := Text {
		font = asset_get(&font_lease, "font").(^Font),
		size = 16,
		value = "Inter",
	}

	testing.expect(t, text_measure(&caption).x > 0)
}

@(test)
assets_reject_duplicate_names_and_unknown_bundle_members :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	scope := scope_create()
	defer dispose(scope)

	registry: Asset_Registry
	definitions := [?]Asset_Definition{{name = "same", source = []byte{}}, {name = "same", source = []byte{}}}
	bundles := [?]Asset_Bundle{{"bad", {"absent"}}}

	testing.expect_value(t, asset_registry_init(&registry, scope, {assets = definitions[:]}), .Invalid_Manifest)
	testing.expect_value(t, asset_registry_init(&registry, scope, {definitions[:1], bundles[:]}), .Invalid_Manifest)
}

@(test)
decoded_textures_premultiply_color_before_filtering :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	scope := scope_create()
	defer dispose(scope)

	// A 32-bit TGA with opaque red, transparent blue and half-transparent green.
	bytes := [?]byte {
		0,
		0,
		2,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		3,
		0,
		1,
		0,
		32,
		40,
		0,
		0,
		255,
		255,
		255,
		0,
		0,
		0,
		0,
		255,
		0,
		128,
	}
	definitions := [?]Asset_Definition{{name = "colors", kind = .Texture, source = bytes[:]}}
	registry: Asset_Registry
	lease: Asset_Lease

	testing.expect_value(t, asset_registry_init(&registry, scope, {assets = definitions[:]}), .Ready)
	testing.expect_value(t, asset_load(&registry, &lease, scope, "colors").status, .Ready)

	texture := asset_get(&lease, "colors").(^Texture)
	expected := [?]byte{255, 0, 0, 255, 0, 0, 0, 0, 0, 128, 0, 128}

	testing.expect_value(t, (^[12]byte)(raw_data(texture.pixels))^, expected)
}

@(test)
assets_report_the_requested_alias_on_failure :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	scope := scope_create()
	defer dispose(scope)

	definitions := [?]Asset_Definition {
		{name = "original", source = "missing"},
		{name = "alias", source = "missing"},
		{name = "ready", source = []byte{1}},
	}
	bundles := [?]Asset_Bundle{{"bundle", {"ready", "alias", "original"}}}
	registry: Asset_Registry
	lease: Asset_Lease

	testing.expect_value(
		t,
		asset_registry_init(&registry, scope, {definitions[:], bundles[:]}, {poll = failing_asset_fixture}),
		.Ready,
	)
	testing.expect_value(t, asset_load(&registry, &lease, scope, "alias"), Asset_Result{.Read_Failed, 0, "alias"})
	testing.expect_value(t, asset_load_bundle(&registry, &lease, scope, "bundle").failed_name, "alias")
}
