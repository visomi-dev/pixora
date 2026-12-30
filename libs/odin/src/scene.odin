package pixora

// Notifications run in registration order. Returning an error still allows later hooks to run.
Scene_Notice :: enum {
	Enter,
	Exit,
	Pause,
	Resume,
}

// A preparation hook can return pending and be polled next frame, or return an error to abort entry.
Scene_Preparation :: struct {
	pending: bool,
	error: string,
}

// One entry's borrowed display and scopes. Disposing preparation cancels work before exit.
Scene :: struct {
	root: ^Object,
	scope, preparation: Scope,
	paused: Signal(bool),
	input: Input_View,
	tweens: Tweens,
	root_scope: Scope,
	notices: [dynamic]Scene_Listener,
	preparers: [dynamic]Scene_Preparer,
	updates: [dynamic]Scene_Update,
	preparing: int,
}

@(private)
Scene_Listener :: struct {
	notice: Scene_Notice,
	data: rawptr,
	run: proc(data: rawptr) -> string,
}

@(private)
Scene_Preparer :: struct {
	data: rawptr,
	run: proc(data: rawptr) -> Scene_Preparation,
}

@(private)
Scene_Update :: struct {
	data: rawptr,
	run: proc(data: rawptr, ms: f64) -> string,
}

// Adds a listener during setup. Its data belongs to the scene or another longer-lived owner.
scene_on :: proc(scene: ^Scene, notice: Scene_Notice, data: ^$D, run: proc(data: ^D) -> string) {
	append(&scene.notices, Scene_Listener{notice, data, transmute(proc(data: rawptr) -> string)run})
}

// Adds an offstage preparation step. Pending steps are rechecked before later steps can run.
scene_on_prepare :: proc(scene: ^Scene, data: ^$D, run: proc(data: ^D) -> Scene_Preparation) {
	append(&scene.preparers, Scene_Preparer{data, transmute(proc(data: rawptr) -> Scene_Preparation)run})
}

// Adds an active-frame update and automatically requests a draw when it runs.
scene_on_update :: proc(scene: ^Scene, data: ^$D, run: proc(data: ^D, ms: f64) -> string) {
	append(&scene.updates, Scene_Update{data, transmute(proc(data: rawptr, ms: f64) -> string)run})
}

@(private)
scene_init :: proc(entry: ^Scene_Entry, owner: Scope) {
	scene := &entry.scene

	scene.scope = create_child(owner)
	scope_before_dispose(scene.scope, scene, scene_close)
	on_destroy(scene.scope, entry, scene_disposed)
	scene.root = object_create(scene.scope)
	scene.root_scope = scene.root.scope
	scene.preparation = create_child(scene.scope)
	scene.paused = signal(scene.scope, false)
	input_view_init(&scene.input, scene.scope)
	scene.notices.allocator = context.allocator
	scene.preparers.allocator = context.allocator
	scene.updates.allocator = context.allocator
	scene.tweens.snapshot.allocator = context.allocator
}

@(private)
scene_prepare :: proc(scene: ^Scene, closing: ^bool) -> Scene_Preparation {
	if disposed(scene.scope) { return {} }

	guard: Scope_Borrow

	scope_borrow(&guard, scene.scope, scene.root_scope)
	defer scope_return(&guard)

	for scene.preparing < len(scene.preparers) && !closing^ {
		step := scene.preparers[scene.preparing]
		result := step.run(step.data)

		if result.error != "" || result.pending { return result }

		scene.preparing += 1
	}

	return {}
}

@(private)
scene_notify :: proc(scene: ^Scene, notice: Scene_Notice) -> (error: string) {
	if disposed(scene.scope) { return }

	guard: Scope_Borrow

	scope_borrow(&guard, scene.scope, scene.root_scope)
	defer scope_return(&guard)

	for listener in scene.notices {
		if listener.notice == notice {
			failure := listener.run(listener.data)

			if error == "" { error = failure }
		}
	}

	return
}

@(private)
scene_close :: proc(scene: ^Scene) {
	dispose(scene.preparation)
	dispose(scene.root_scope)
}

@(private)
scene_disposed :: proc(entry: ^Scene_Entry) {
	scene := &entry.scene

	tweens_destroy(&scene.tweens)
	delete(scene.notices)
	delete(scene.preparers)
	delete(scene.updates)

	entry.released = true

	if entry.detached {
		free(entry, entry.allocator)
	} else {
		entry.reap^ = true
	}
}
