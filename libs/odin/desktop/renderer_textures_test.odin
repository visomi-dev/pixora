package desktop

import "core:testing"
import gl "vendor:OpenGL"

import px "pixora:src"
import "pixora:test_support"

@(private, thread_local)
deleted_texture: u32

@(test)
managed_texture_unload_invalidates_the_cached_address_and_deletes_the_gpu_handle :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)
	deleted_texture = 0

	original_delete, original_error := gl.impl_DeleteTextures, gl.impl_GetError

	gl.impl_DeleteTextures = capture_texture_delete
	gl.impl_GetError = proc "c" () -> u32 { return gl.NO_ERROR }
	defer {
		gl.impl_DeleteTextures = original_delete
		gl.impl_GetError = original_error
	}

	scope := px.scope_create()
	defer px.dispose(scope)

	image := [?]byte{0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 24, 32, 0, 0, 255}
	definition := [?]px.Asset_Definition{{name = "tile", kind = .Texture, source = image[:]}}
	registry: px.Asset_Registry
	lease: px.Asset_Lease
	renderer: Renderer

	defer release_renderer_textures(&renderer)

	testing.expect_value(t, px.asset_registry_init(&registry, scope, {assets = definition[:]}), .Ready)
	testing.expect_value(t, px.asset_load(&registry, &lease, scope, "tile").status, .Ready)
	first := px.asset_get(&lease, "tile").(^px.Texture)

	renderer.textures[first] = {
		handle = 41,
		revision = first.revision,
		release = watch_texture(&renderer, first),
	}
	px.asset_unload(&lease)
	testing.expect_value(t, deleted_texture, 41)

	image[20] = 64
	testing.expect_value(t, px.asset_load(&registry, &lease, scope, "tile").status, .Ready)
	second := px.asset_get(&lease, "tile").(^px.Texture)

	testing.expect(t, first == second)
	testing.expect(t, second not_in renderer.textures)
	testing.expect_value(t, second.pixels[0], 64)
}

@(private)
capture_texture_delete :: proc "c" (_: i32, textures: [^]u32) {
	deleted_texture = textures[0]
}

@(test)
lost_context_releases_texture_watches_without_touching_gl :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	scope := px.scope_create()
	defer px.dispose(scope)

	texture := px.Texture {
		lifetime = scope,
	}
	renderer := Renderer {
		program = 5,
	}

	renderer.textures[&texture] = {
		handle = 41,
		release = watch_texture(&renderer, &texture),
	}
	append(&renderer.effects.surfaces, Surface{fbo = 28})
	renderer_destroy(&renderer, false)

	testing.expect_value(t, renderer.program, 0)
	testing.expect_value(t, len(renderer.textures), 0)
	testing.expect_value(t, len(renderer.effects.surfaces), 0)
}
