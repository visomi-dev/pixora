"""Temporary CI probes for the synthetic Android resume fixture."""

import io
import json
import math
import re
import struct

EVENT_TAGS = (
    "wm_relaunch_activity", "wm_relaunch_resume_activity", "wm_destroy_activity", "wm_finish_activity", "wm_restart_activity",
)
COMPOSITION = ("UNSPECIFIED", "CLIENT", "DEVICE", "SOLID_COLOR", "CURSOR", "SIDEBAND", "DISPLAY_DECORATION")
PNG = b"\x89PNG\r\n\x1a\n"
EPOCH_LINE = re.compile(r"\s*(\d+\.\d+)\s+\d+\s+\d+\s+[VDIWEFS]\s+([^:]+?)\s*:\s*(.*)")
PROCESS_PREFIXES = (
    "Pixora ", "nativePause()", "nativeResume()", "onPause()", "onResume()", "onStop()", "onDestroy()",
    "onWindowFocusChanged(): ", "nativeFocusChanged()", "surfaceCreated()", "surfaceDestroyed()", "surfaceChanged()",
    "Window size: ", "Finished main function", "call to OpenGL ES API with no current context",
)


def varint(data, offset):
    value = 0
    for shift in range(0, 70, 7):
        byte = data[offset]
        offset += 1
        value |= (byte & 127) << shift
        if byte < 128:
            return value, offset
    raise ValueError("Invalid protobuf varint")


def fields(data):
    # SurfaceFlinger --proto uses the Android 16 Perfetto LayerProto wire format.
    offset = 0
    while offset < len(data):
        tag, offset = varint(data, offset)
        wire = tag & 7
        if wire == 0:
            value, offset = varint(data, offset)
        elif wire == 5:
            value, = struct.unpack_from("<f", data, offset)
            offset += 4
        else:
            if wire == 2:
                size, offset = varint(data, offset)
            elif wire == 1:
                size = 8
            else:
                raise ValueError("Unsupported protobuf field")
            if offset + size > len(data):
                raise ValueError("Truncated protobuf field")
            value = data[offset:offset + size]
            offset += size
        yield tag >> 3, value


def signed(value):
    return None if value is None else (value + 2**31) % 2**32 - 2**31


def layer_facts(trace, frontend, hwc, app):
    if not trace.startswith(b"\tLYRTRACE") or len(trace) > 4 * 1024 * 1024:
        raise ValueError("Unexpected SurfaceFlinger snapshot")
    snapshot = dict(fields(dict(fields(trace))[2]))
    package = re.compile(rf"(?:^|[ \[(]){re.escape(app)}(?=$|[/ #\])])")
    visible = dict(re.findall(r"^  Layer \[[^\]\n]+\] (?:\(Secure\) )?([^\n]+)\n +(visible|invisible) reason=", frontend, re.M))
    output = {
        name: (int(order), mode)
        for name, order, mode in re.findall(r"^ (\S[^\n]*)\n\s+(-?\d+) \|\s+-?\d+ \|\s+([A-Z_0-9]+) \|", hwc, re.M)
    }
    count = 0
    for _, data in fields(snapshot[3]):
        layer = dict(fields(data))
        name = layer.get(2, b"").decode(errors="replace")
        if not package.search(name) or not re.fullmatch(r"[A-Za-z0-9_.#/(){}\[\] +:@,=\-]{1,240}", name):
            continue
        bounds = dict(fields(layer.get(46, layer.get(45, b""))))
        color = dict(fields(layer.get(20, b"")))
        buffer = dict(fields(layer.get(27, b"")))
        composition = layer.get(35, 0)
        output_order, output_mode = output.get(name, (None, None))
        alpha = color.get(4)
        yield {
            "name": name, "id": signed(layer.get(1)), "parent": signed(layer.get(25)), "z": signed(layer.get(10)),
            "relative_to": signed(layer.get(26)), "output_order": output_order, "visible": visible.get(name),
            "bounds": [bounds.get(i, 0) for i in range(1, 5)] if bounds and all(map(math.isfinite, bounds.values())) else None,
            "alpha": alpha if alpha is not None and math.isfinite(alpha) else None,
            "opaque": bool(layer[16]) if 16 in layer else None,
            "buffer_size": [buffer.get(1), buffer.get(2)] if buffer else None, "latched_frame": layer.get(37),
            "composition": output_mode or (COMPOSITION[composition] if 0 < composition < len(COMPOSITION) else None),
        }
        count += 1
        if count == 24:
            return


def event_facts(logs, component):
    for line in logs.splitlines():
        match = EPOCH_LINE.fullmatch(line)
        if not match or match[2] not in EVENT_TAGS:
            continue
        if not match[3].startswith("[") or not match[3].endswith("]"):
            continue
        parts = match[3][1:-1].split(",", 4)
        if len(parts) < 4 or parts[3].strip() != component:
            continue
        detail = parts[4].strip() if len(parts) == 5 else ""
        if "relaunch" in match[2]:
            detail = f"config_mask=0x{detail}" if re.fullmatch(r"[0-9a-fA-F]{1,8}", detail) else "config_mask=unavailable"
        elif detail and not re.fullmatch(r"[a-zA-Z][a-zA-Z0-9 _:-]{0,79}", detail):
            detail = "reason=unreported"
        yield f"{match[1]} {match[2]} {component} {detail}".rstrip()


def process_facts(logs):
    for line in logs.splitlines():
        match = EPOCH_LINE.fullmatch(line)
        if match and match[3].startswith(PROCESS_PREFIXES):
            yield f"{match[1]} {match[3]}"


def save_log(path, raw_count, lines, limit):
    saved = lines[-limit:]
    summary = f"raw_lines={raw_count} matched_lines={len(lines)} saved_lines={len(saved)}"
    path.write_text("\n".join([summary, *saved]) + "\n", encoding="utf-8")
    print(f"{path.stem}: {summary}", flush=True)


def save_events(adb, app, activity, path):
    try:
        output = adb("logcat", "-b", "events", "-d", "-v", "epoch", "-s", *EVENT_TAGS, timeout=12)
        logs = output.decode(errors="replace")
        save_log(path, len(logs.splitlines()), list(event_facts(logs, f"{app}/{activity}")), 80)
    except (RuntimeError, OSError):
        print(f"{path.stem}: WindowManager events unavailable", flush=True)


def save_png(png, path):
    from PIL import Image

    if not png.startswith(PNG) or len(png) > 12 * 1024 * 1024:
        raise ValueError("Unexpected PNG data")
    with Image.open(io.BytesIO(png)) as image:
        rgba = image.convert("RGBA")
        width, height = rgba.size
        center = rgba.getpixel((width // 2, height // 2))
        middle = rgba.crop((width // 4, height // 4, width * 3 // 4, height * 3 // 4)).getextrema()
        facts = {
            "size": rgba.size, "center": center[:3], "central_range": middle[:3],
            "center_alpha": center[3], "central_alpha_range": middle[3],
        }
    path.write_bytes(png)
    return facts


def console_png(adb, folder):
    folder.mkdir()
    try:
        adb("emu", "screenrecord", "screenshot", str(folder.resolve()), check=False, timeout=12)
        image = next(folder.glob("*.png"), None)
        if image is None:
            image = folder / "frame.png"
            adb("emu", "screenrecord", "screenshot", str(image.resolve()), timeout=12)
        return image.read_bytes()
    finally:
        for path in folder.glob("*.png"):
            path.unlink()
        folder.rmdir()


def surface_png(adb, app):
    result = adb("shell", "am", "broadcast", "--receiver-foreground", "-a", "dev.visomi.pixora.CAPTURE_SURFACE", "-p", app, timeout=12)
    match = re.search(rb"\bresult=(10[0-5]|110)\b", result)
    if not match or match[1] != b"100":
        return None, int(match[1]) if match else None
    return adb("exec-out", "run-as", app, "cat", "cache/pixora-surface.png", timeout=12), 100


def capture(adb, app, path):
    # Only run on disposable CI emulators. Save three images and allowlisted app layers per checkpoint.
    facts = {}
    try:
        png, facts["surface_result"] = surface_png(adb, app)
        facts["surface"] = save_png(png, path.with_name(f"{path.name}-surface.png")) if png is not None else "unavailable"
    except (RuntimeError, OSError, ValueError):
        facts["surface"] = "unavailable"
    for source, grab in (
        ("guest", lambda: adb("exec-out", "screencap", "-p", timeout=12)),
        ("console", lambda: console_png(adb, path.with_name(f"{path.name}-console-tmp"))),
    ):
        try:
            facts[source] = save_png(grab(), path.with_name(f"{path.name}-{source}.png"))
        except (RuntimeError, OSError, ValueError):
            facts[source] = "unavailable"
    try:
        args = ("dumpsys", "-t", "5", "SurfaceFlinger")
        trace = adb("exec-out", *args, "--proto", timeout=12)
        frontend = adb("shell", *args, "--frontend", check=False, timeout=12).decode(errors="replace")
        hwc = adb("shell", *args, "--hwclayers", check=False, timeout=12).decode(errors="replace")
        facts["layers"] = list(layer_facts(trace, frontend, hwc, app))
    except (RuntimeError, OSError, ValueError, IndexError, KeyError, TypeError, struct.error):
        facts["layers"] = "unavailable"
    try:
        path.with_suffix(".json").write_text(json.dumps(facts, indent=2) + "\n", encoding="utf-8")
    except OSError:
        print(f"{path.name}: capture report unavailable", flush=True)
    return facts
