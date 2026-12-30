package pixora

// Availability and permission reported by the current host.
Motion_Permission :: enum {
	Unavailable,
	Prompt,
	Granted,
	Denied,
}

// Acceleration uses X, Y, Z. Angular readings use alpha, beta, gamma (Z, X, Y). Missing axes are nil.
Motion_Vector :: [3]Maybe(f32)

// Sensor streams retain their last published reading when sampling stops.
Motion_Kind :: enum {
	Acceleration,
	Gravity_Acceleration,
	Rotation_Rate,
	Orientation,
}

// Acceleration uses m/s². Rotation rate and orientation use degrees/s and degrees respectively.
Motion_Event :: struct {
	kind: Motion_Kind,
	axes: Motion_Vector,
}

// One app-wide sensor session. The host reports permission and feeds samples while active.
Device_Motion :: struct {
	permission: Signal(Motion_Permission),
	owner: Scope,
	active: bool,
	readings: [Motion_Kind]Motion_Vector,
	session: u64,
}

// Starts sampling when permission is granted. Calling again keeps the current session.
motion_start :: proc(motion: ^Device_Motion) -> bool {
	if disposed(motion.owner) || peek(motion.permission) != .Granted { return false }

	motion.active = true

	return true
}

// Stops sampling and discards unpublished readings from this session.
motion_stop :: proc(motion: ^Device_Motion) {
	if !motion.active { return }

	motion.active = false
	motion.session += 1
}

// Identifies the current sampling session so hosts can discard stale reads across a restart.
motion_session :: proc(motion: ^Device_Motion) -> u64 { return motion.session }

@(private)
motion_set_permission :: proc(motion: ^Device_Motion, permission: Motion_Permission) {
	if permission != .Granted { motion_stop(motion) }

	set(motion.permission, permission)
}

@(private)
motion_publish :: proc(motion: ^Device_Motion, event: Motion_Event, session: u64) {
	if motion.active && session == motion.session { motion.readings[event.kind] = event.axes }
}
