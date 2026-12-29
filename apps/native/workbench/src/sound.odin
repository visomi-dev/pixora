package workbench

import px "pixora:src"

Sound_View :: struct {
	view: ^Screen_View,
	player: px.Sound_Player,
	loop_asset, effect_asset: px.Asset_Lease,
	loop_voice, effect_voice: px.Sound_Playback,
	stop, mute, volume, play, loop, modal: px.Button,
	status: ^px.Object,
	status_scope: px.Scope,
}

build_sound :: proc(view: ^Screen_View, scene: ^px.Scene) {
	sound := &view.sound
	workbench := view.workbench

	sound.view = view
	sound.player = {&workbench.mixer, scene.scope, scene.paused}
	sound.status = text(view, view.root, "", {64, 252})
	sound.status_scope = sound.status.scope
	px.on_destroy(view.scope, workbench, proc(workbench: ^Workbench) { workbench.sound_status = "" })

	loop_loaded := px.asset_load(&workbench.assets, &sound.loop_asset, view.scope, "loop")
	effect_loaded := px.asset_load(&workbench.assets, &sound.effect_asset, view.scope, "effect")

	sound_button(&sound.play, sound, "Play tone", {64, 112}, play_tone)
	sound_button(&sound.loop, sound, "Loop tone", {240, 112}, loop_tone)
	sound_button(&sound.stop, sound, "Stop sound", {416, 112}, stop_tones)
	sound_button(&sound.mute, sound, mute_caption(sound), {64, 176}, toggle_mute)
	sound_button(&sound.volume, sound, volume_caption(px.peek(workbench.mixer.volume)), {240, 176}, change_volume)
	sound_button(&sound.modal, sound, "Pause sound", {416, 176}, pause_sound)
	sound_status(
		sound,
		"Ready" if loop_loaded.status == .Ready && effect_loaded.status == .Ready else "Sound unavailable",
	)
}

sound_button :: proc(
	button: ^px.Button,
	sound: ^Sound_View,
	title: string,
	at: px.Vec2,
	activate: proc(_: ^Sound_View),
) {
	view := sound.view

	px.button_create(button, view.root, button_style(view, title, {160, 44}), sound, activate)
	button.panel.object.x, button.panel.object.y = at.x, at.y
}

sound_status :: proc(sound: ^Sound_View, caption: string) {
	view := sound.view

	if px.disposed(view.scope) || px.disposed(sound.status_scope) { return }

	sound.status.text.value = caption
	view.workbench.sound_status = caption
	px.request_render(&view.workbench.app)
}

play_tone :: proc(sound: ^Sound_View) {
	px.sound_stop(sound.effect_voice)
	sound_status(sound, "Playing tone")

	asset, _ := px.asset_get(&sound.effect_asset, "effect").(px.Sound_Asset)

	sound.effect_voice = px.sound_play(sound.player, asset, finished = px.sound_finished(sound, tone_finished))
}

tone_finished :: proc(sound: ^Sound_View, result: px.Sound_Result) {
	sound_status(sound, "Tone completed" if result == .Completed else "Tone stopped")
}

loop_tone :: proc(sound: ^Sound_View) {
	px.sound_stop(sound.loop_voice)
	sound_status(sound, "Looping tone")

	asset, _ := px.asset_get(&sound.loop_asset, "loop").(px.Sound_Asset)

	sound.loop_voice = px.sound_play(
		sound.player,
		asset,
		{loop = true, channel = .Music},
		px.sound_finished(sound, proc(sound: ^Sound_View, _: px.Sound_Result) { sound_status(sound, "Loop stopped") }),
	)
}

stop_tones :: proc(sound: ^Sound_View) {
	px.sound_stop(sound.effect_voice)
	px.sound_stop(sound.loop_voice)
}

mute_caption :: proc(sound: ^Sound_View) -> string {
	return "Unmute sound" if px.peek(sound.view.workbench.mixer.muted) else "Mute sound"
}

toggle_mute :: proc(sound: ^Sound_View) {
	muted := sound.view.workbench.mixer.muted

	px.set(muted, !px.peek(muted))
	px.button_style(&sound.mute, button_style(sound.view, mute_caption(sound), {160, 44}))
}

volume_caption :: proc(level: f32) -> string {
	switch level {
	case 1:
		return "Volume 100%"
	case 0.5:
		return "Volume 50%"
	}

	return "Volume 0%"
}

change_volume :: proc(sound: ^Sound_View) {
	volume := sound.view.workbench.mixer.volume
	level: f32 = 1

	switch px.peek(volume) {
	case 1:
		level = 0.5
	case 0.5:
		level = 0
	}

	px.set(volume, level)
	px.button_style(&sound.volume, button_style(sound.view, volume_caption(level), {160, 44}))
}

pause_sound :: proc(sound: ^Sound_View) {
	px.scene_push(&sound.view.workbench.app.scenes, "sound-pause", .Sound, modal = true)
}

setup_sound_pause :: proc(workbench: ^Workbench, scene: ^px.Scene, _: Screen) -> string {
	view := new(Screen_View)

	view^ = {
		workbench = workbench,
		root = scene.root,
		scope = scene.scope,
		allocator = context.allocator,
	}
	px.on_destroy(scene.scope, view, proc(view: ^Screen_View) { free(view, view.allocator) })
	box(scene.root, {{0, 0}, {WIDTH, HEIGHT}}, BACKGROUND)
	text(view, scene.root, "Sound paused", {64, 96}, 28)
	sound := &view.sound

	sound.view = view
	sound_button(&sound.modal, sound, "Resume sound", {64, 160}, proc(sound: ^Sound_View) {
		px.scene_pop(&sound.view.workbench.app.scenes)
	})

	return ""
}
