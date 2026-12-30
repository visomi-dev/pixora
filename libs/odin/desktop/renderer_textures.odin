package desktop

import "base:runtime"
import gl "vendor:OpenGL"

import px "pixora:src"

@(private)
Gpu_Texture :: struct {
	handle, revision: u32,
	release: ^Gpu_Texture_Release,
}

@(private)
Gpu_Texture_Release :: struct {
	renderer: ^Renderer,
	texture: ^px.Texture,
	registration: px.Registration,
	allocator: runtime.Allocator,
}

@(private)
watch_texture :: proc(r: ^Renderer, texture: ^px.Texture) -> ^Gpu_Texture_Release {
	if px.disposed(texture.lifetime) { return nil }

	allocator := context.allocator
	watch := new(Gpu_Texture_Release, allocator)

	watch^ = {r, texture, {}, allocator}
	watch.registration = px.on_destroy(texture.lifetime, watch, release_texture)

	return watch
}

@(private)
release_texture :: proc(watch: ^Gpu_Texture_Release) {
	r := watch.renderer
	entry, found := r.textures[watch.texture]

	if found {
		gl.DeleteTextures(1, &entry.handle)
		delete_key(&r.textures, watch.texture)
	}

	free(watch, watch.allocator)
}

@(private)
release_renderer_textures :: proc(r: ^Renderer, context_current := true) {
	for _, &texture in r.textures {
		watch := texture.release

		if watch != nil {
			px.unregister(watch.registration)
			free(watch, watch.allocator)
		}

		if context_current { gl.DeleteTextures(1, &texture.handle) }
	}
	delete(r.textures)
}
