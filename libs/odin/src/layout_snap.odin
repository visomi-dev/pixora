package pixora

import "core:math"

@(private)
Layout_Snap :: struct {
	scale, offset: Vec2,
}

@(private)
Layout_Origin :: struct {
	logical, snapped, mount: Vec2,
}

@(private)
layout_snap_root :: proc(root: ^Layout_Node) -> Layout_Snap {
	if !root.options.snap { return {} }

	transform := object_world_transform(root.object)
	view := root.runtime.viewport
	density := view.pixel_ratio * f32(view.placement.scale)
	scale := Vec2{transform.right.x, transform.down.y} * density

	if scale.x == 0 || scale.y == 0 || abs(transform.right.y) > 1e-6 || abs(transform.down.x) > 1e-6 {
		return {}
	}

	return {scale, transform.position * density + Vec2(view.placement.offset) * view.pixel_ratio}
}

@(private)
layout_snap_point :: proc(snap: Layout_Snap, point: Vec2) -> Vec2 {
	if snap.scale == {} { return point }

	pixel := point * snap.scale + snap.offset

	return (Vec2{math.round(pixel.x), math.round(pixel.y)} - snap.offset) / snap.scale
}

@(private)
layout_snap_box :: proc(node: ^Layout_Node, parent: Layout_Origin) -> (Rect, Vec2) {
	snap := node.root.snap
	logical := parent.logical + node.pending.origin

	if snap.scale == {} { return node.pending, logical }

	start := layout_snap_point(snap, logical)
	end := layout_snap_point(snap, logical + node.pending.size)

	return {start - parent.snapped, end - start}, logical
}
