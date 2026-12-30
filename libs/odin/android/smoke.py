"""Run and capture the two Pixora APKs on the CI emulator."""

import io
import math
import os
import re
import struct
import subprocess
import sys
import time
from pathlib import Path

from PIL import Image

import resume_diagnostics

ACTIVITY = "dev.visomi.pixora.android.GameActivity"
GLSURFACE_ACTIVITY = "dev.visomi.pixora.android.GlSurfaceControlActivity"
HARBOR = "dev.visomi.pixora.harbor"
WORKBENCH = "dev.visomi.pixora.workbench"
# Menu samples also used by the Windows smoke test.
HARBOR_MENU = ((65, 490, 0x88EAD2),)
WORKBENCH_MENU = ((40, 105, 0x203044),)
HARBOR_PLAY = ((55, 714, 0x2A394E), (360, 711, 0x98474F))
HARBOR_PAUSE = ((82, 392, 0x88EAD2),)
WORKBENCH_SOUND = ((78, 125, 0x203044),)
INSET_TYPES = {
    "statusBars", "navigationBars", "captionBar", "systemGestures",
    "mandatorySystemGestures", "tappableElement", "displayCutout",
}
INSET_LINE = re.compile(
    r"InsetsSource id=\w+ type=(\w+) frame=\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]"
    r"[^\n]*?\bvisible=true\b([^\n]*)"
)
SIDE_HINT = re.compile(r"\bsideHint=(LEFT|TOP|RIGHT|BOTTOM)\b")


class RenderFailure(RuntimeError):
    def __init__(self, message, path):
        super().__init__(message)
        self.path = path


def adb(*args, check=True, timeout=45):
    try:
        result = subprocess.run(
            ["adb", *args], capture_output=True, timeout=timeout, check=False,
        )
    except subprocess.TimeoutExpired:
        raise RuntimeError(f"ADB {args[0]} timed out") from None
    if check and result.returncode:
        raise RuntimeError(f"ADB {args[0]} failed")
    return result.stdout


def app_pid(app):
    return adb("shell", "pidof", "-s", app, check=False).strip()


def launch(app, activity=ACTIVITY):
    result = adb("shell", "am", "start", "-W", "-n", f"{app}/{activity}", "--ez", "pixora_diagnostics", "true")
    if b"Error:" in result:
        raise RuntimeError("Could not launch the Android activity")


def activity_present(app, activities):
    return any(
        f"{app}/{ACTIVITY}".encode() in line and b"ActivityRecord{" in line
        for line in activities.splitlines()
    )


def resumed(app, activities=None, activity=ACTIVITY):
    if activities is None:
        activities = adb("shell", "dumpsys", "activity", "activities")
    return any(
        b"topResumedActivity=" in line and f"{app}/{activity}".encode() in line
        for line in activities.splitlines()
    )


def wait_until(description, condition, timeout=20):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if result := condition():
            return result
        time.sleep(0.25)
    raise RuntimeError(f"Timed out waiting for {description}")


def safe_insets(windows, width, height, legacy=False):
    # These are the same visible inset types combined by SDL's SDLSurface.
    # The CI phone image has one display, with app content extending edge to edge.
    insets = [0, 0, 0, 0]
    for match in INSET_LINE.finditer(windows):
        kind, left, top, right, bottom, details = match.groups()
        if kind not in INSET_TYPES:
            continue
        left, top, right, bottom = map(int, (left, top, right, bottom))
        hint = SIDE_HINT.search(details)
        if hint:
            side = hint[1]
        elif legacy:
            # API 34 has no sideHint. The Pixel 2 fixture uses thin edge strips for bars and gestures.
            horizontal = right - left >= bottom - top
            side = ("TOP" if top == 0 else "BOTTOM") if horizontal else ("LEFT" if left == 0 else "RIGHT")
        else:
            continue
        if side == "LEFT" and left == 0:
            insets[0] = max(insets[0], right)
        if side == "TOP" and top == 0:
            insets[1] = max(insets[1], bottom)
        if side == "RIGHT" and right == width:
            insets[2] = max(insets[2], width - left)
        if side == "BOTTOM" and bottom == height:
            insets[3] = max(insets[3], height - top)
    return insets


def fitted_viewport(size, design, insets):
    left, top, right, bottom = insets
    width, height = size[0] - left - right, size[1] - top - bottom
    dw, dh = design
    scale = min(width / dw, height / dh)
    fitted_width = math.floor(dw * scale + 0.5)
    fitted_height = math.floor(dh * scale + 0.5)
    # The native renderer centers the rounded rectangle from the bottom left.
    return (
        left + (width - fitted_width) // 2,
        top + (height - fitted_height + 1) // 2,
        fitted_width / dw,
        fitted_height / dh,
    )


def viewport_point(viewport, x, y):
    left, top, sx, sy = viewport
    return left + int(x * sx), top + int(y * sy)


def matches_samples(image, viewport, samples):
    for x, y, color in samples:
        point = viewport_point(viewport, x, y)
        actual = image.getpixel(point)
        expected = color.to_bytes(3, "big")
        if any(abs(a - b) > 9 for a, b in zip(actual, expected)):
            return False
    return True


def screenshot_insets(app, size, windows):
    legacy = os.environ.get("PIXORA_API_LEVEL") == "34"
    insets = safe_insets(windows, *size, legacy=legacy)
    if not legacy:
        return insets

    # API 34 can lay out the SurfaceView inside the system bars instead of edge-to-edge.
    trace = adb("exec-out", "dumpsys", "-t", "5", "SurfaceFlinger", "--proto", timeout=8)
    try:
        buffers = [
            layer for layer in resume_diagnostics.layer_facts(trace, "", "", app)
            if "SurfaceView[" in layer["name"] and "(BLAST)" in layer["name"] and layer["buffer_size"] and layer["bounds"]
        ]
    except (ValueError, KeyError, IndexError, TypeError, struct.error):
        return None
    if not buffers:
        return None
    layer = max(buffers, key=lambda layer: layer["latched_frame"] or 0)
    left, top, right, bottom = map(round, layer["bounds"])
    margins = (left, top, size[0] - right, size[1] - bottom)
    left, top, right, bottom = tuple(max(inset, margin) for inset, margin in zip(insets, margins))
    if left + right >= size[0] or top + bottom >= size[1]:
        return None
    return left, top, right, bottom


def rendered(app, path, design, samples):
    def capture():
        png = adb("exec-out", "screencap", "-p")
        if not png:
            return None
        path.write_bytes(png)
        with Image.open(io.BytesIO(png)) as screenshot:
            # A launch screenshot can still have the previous activity's orientation.
            if (screenshot.width > screenshot.height) != (design[0] > design[1]):
                return None
            windows = adb("shell", "dumpsys", "window", "displays").decode(errors="replace")
            insets = screenshot_insets(app, screenshot.size, windows)
            if insets is None:
                return None
            viewport = fitted_viewport(screenshot.size, design, insets)
            if matches_samples(screenshot.convert("RGB"), viewport, samples):
                return viewport
        return None

    try:
        return wait_until(path.stem, capture)
    except (RuntimeError, OSError) as error:
        raise RenderFailure(str(error), path) from error


def tap(viewport, x, y):
    px, py = viewport_point(viewport, x, y)
    adb("shell", "input", "tap", str(px), str(py))


def key(name):
    adb("shell", "input", "keyevent", name)


def lifecycle_count(pid, message, tag="SDL/APP:I"):
    logs = adb("logcat", "-d", "-v", "raw", "--pid", pid.decode(), "-s", tag)
    return logs.splitlines().count(message)


def probe_render_failure(app, name, failure, foreground):
    path = failure.path
    resume_diagnostics.capture(adb, app, path.with_name(f"{path.stem}-failure"))
    if not foreground or path.stem != f"{name}-resumed":
        return

    # Back activates a genuine scene change: Harbor resumes animation and Workbench shows its menu.
    try:
        key("KEYCODE_BACK")
        time.sleep(1)
        resume_diagnostics.capture(adb, app, path.with_name(f"{path.stem}-after-back"))
    except (RuntimeError, OSError):
        print(f"{name}: Back redraw diagnostics unavailable", flush=True)


def report_failure(app, name, render_failure):
    try:
        pid = app_pid(app)
        activities = adb("shell", "dumpsys", "activity", "activities")
        present = activity_present(app, activities)
        foreground = resumed(app, activities)
        print(f"{name}: process alive={bool(pid)}, activity present={present}, resumed={foreground}", flush=True)

        if render_failure is not None:
            probe_render_failure(app, name, render_failure, foreground)
    except (RuntimeError, OSError):
        print(f"{name}: failure diagnostics unavailable")


def save_process_log(app, original_pid, path):
    try:
        # Timestamp evidence can be aligned with WindowManager events without publishing PIDs.
        lines = []
        raw_count = 0
        for pid in dict.fromkeys((original_pid, app_pid(app))):
            if pid.isdigit():
                logs = adb(
                    "logcat", "-b", "main", "-d", "-v", "epoch", "--pid", pid.decode(), "-s",
                    "SDL/APP:I", "SDL:V", "SDLActivity:V", "libEGL:W", "PixoraDiagnostics:I", timeout=12,
                )
                decoded = logs.decode(errors="replace")
                raw_count += len(decoded.splitlines())
                lines.extend(resume_diagnostics.process_facts(decoded))
        resume_diagnostics.save_log(path, raw_count, sorted(lines), 180)
    except (RuntimeError, OSError):
        print(f"{path.stem}: process log unavailable", flush=True)


def background_and_resume(app, pid, path, design, samples):
    key("KEYCODE_HOME")
    wait_until("Android leaving the activity", lambda: not resumed(app))
    wait_until("SDL suspension", lambda: lifecycle_count(pid, b"Pixora suspended"))
    time.sleep(2)
    if lifecycle_count(pid, b"Pixora resumed"):
        raise RuntimeError("The native host resumed while the activity was in the background")
    launch(app)
    wait_until("SDL resumption", lambda: lifecycle_count(pid, b"Pixora resumed"))
    if app_pid(app) != pid:
        raise RuntimeError("The process changed during background and foreground transitions")
    viewport = rendered(app, path, design, samples)
    resume_diagnostics.capture(adb, app, path.with_name(f"{path.stem}-passed"))
    return viewport


def close_and_reopen(app, pid, path, design, samples):
    key("KEYCODE_BACK")
    wait_until("Back leaving the menu", lambda: not resumed(app))
    # Wait for Activity destruction before starting the same package again.
    wait_until(
        "activity destruction",
        lambda: not activity_present(app, adb("shell", "dumpsys", "activity", "activities")),
    )
    launch(app)
    rendered(app, path, design, samples)
    if app_pid(app) != pid:
        raise RuntimeError("Back and relaunch did not recreate the activity in the same process")


def smoke_harbor(screenshots, pid):
    design = (420, 740)
    viewport = rendered(HARBOR, screenshots / "lantern-harbor-menu.png", design, HARBOR_MENU)
    resume_diagnostics.capture(adb, HARBOR, screenshots / "lantern-harbor-menu-good")
    tap(viewport, 210, 499)
    rendered(HARBOR, screenshots / "lantern-harbor-touch.png", design, HARBOR_PLAY)
    background_and_resume(HARBOR, pid, screenshots / "lantern-harbor-resumed.png", design, HARBOR_PAUSE)
    key("KEYCODE_BACK")
    rendered(HARBOR, screenshots / "lantern-harbor-unpaused.png", design, HARBOR_PLAY)
    key("KEYCODE_BACK")
    viewport = rendered(HARBOR, screenshots / "lantern-harbor-paused.png", design, HARBOR_PAUSE)
    tap(viewport, 210, 467)
    rendered(HARBOR, screenshots / "lantern-harbor-returned.png", design, HARBOR_MENU)
    close_and_reopen(HARBOR, pid, screenshots / "lantern-harbor-reopened.png", design, HARBOR_MENU)


def smoke_workbench(screenshots, pid):
    design = (640, 480)
    viewport = rendered(WORKBENCH, screenshots / "workbench-menu.png", design, WORKBENCH_MENU)
    resume_diagnostics.capture(adb, WORKBENCH, screenshots / "workbench-menu-good")
    tap(viewport, 135, 458)
    viewport = rendered(WORKBENCH, screenshots / "workbench-sound.png", design, WORKBENCH_SOUND)
    tap(viewport, 312, 130)
    background_and_resume(WORKBENCH, pid, screenshots / "workbench-resumed.png", design, WORKBENCH_SOUND)
    key("KEYCODE_BACK")
    rendered(WORKBENCH, screenshots / "workbench-returned.png", design, WORKBENCH_MENU)
    close_and_reopen(WORKBENCH, pid, screenshots / "workbench-reopened.png", design, WORKBENCH_MENU)


def main(package, screenshots):
    screenshots.mkdir(parents=True, exist_ok=True)
    failures = []
    for app, name, smoke in (
        (HARBOR, "lantern-harbor", smoke_harbor), (WORKBENCH, "workbench", smoke_workbench),
    ):
        pid = b""
        render_failure = None
        previous_failures = len(failures)
        try:
            adb("logcat", "-b", "main", "-b", "crash", "-c")
            adb("install", "-r", str(package / f"{name}-debug.apk"))
            launch(app)
            pid = wait_until(f"{name} process", lambda: app_pid(app))
            smoke(screenshots, pid)
        except (RuntimeError, OSError) as error:
            failures.append(f"{name}: {error}")
            if isinstance(error, RenderFailure):
                render_failure = error
        finally:
            crashes = adb("logcat", "-b", "crash", "-d", "-v", "raw")
            if app.encode() in crashes:
                failures.append(f"{name}: Android reported a crash")
            if len(failures) != previous_failures:
                report_failure(app, name, render_failure)
            resume_diagnostics.save_events(adb, app, ACTIVITY, screenshots / f"{name}-wm-events.txt")
            save_process_log(app, pid, screenshots / f"{name}-process.txt")
            adb("shell", "am", "force-stop", app, check=False)
    if failures:
        sys.exit("\n".join(failures))
    print("Both Android apps drew their menus, resumed, and reopened after Back.")


def glsurface_checkpoint(path):
    expected = (38, 166, 207)

    def color_matches(rgb):
        return all(abs(channel - target) <= 9 for channel, target in zip(rgb, expected))

    def colored():
        png = adb("exec-out", "screencap", "-p", timeout=12)
        if not png:
            return False
        with Image.open(io.BytesIO(png)) as image:
            rgb = image.convert("RGB")
            return color_matches(rgb.getpixel((rgb.width // 2, rgb.height // 2)))

    guest_ok = False
    try:
        guest_ok = wait_until(path.name, colored)
    except (RuntimeError, OSError):
        print(f"{path.name}: the expected color did not appear", flush=True)
    facts = resume_diagnostics.capture(adb, WORKBENCH, path)
    surface = facts.get("surface")
    surface_ok = isinstance(surface, dict) and color_matches(surface["center"])
    print(f"{path.name}: guest_color_ok={guest_ok} surface_color_ok={surface_ok}", flush=True)
    return guest_ok and surface_ok


def glsurface_control(package, screenshots):
    screenshots.mkdir(parents=True, exist_ok=True)
    tag = "PixoraDiagnostics:I"
    pid = b""
    try:
        adb("install", "-r", str(package / "workbench-debug.apk"))
        launch(WORKBENCH, GLSURFACE_ACTIVITY)
        pid = wait_until("GLSurfaceView process", lambda: app_pid(WORKBENCH))
        initial = glsurface_checkpoint(screenshots / "glsurface-initial")
        key("KEYCODE_HOME")
        wait_until("GLSurfaceView leaving the activity", lambda: not resumed(WORKBENCH, activity=GLSURFACE_ACTIVITY))
        wait_until("GLSurfaceView suspension", lambda: lifecycle_count(pid, b"Pixora GLSurfaceView paused", tag))
        time.sleep(2)
        resumes = lifecycle_count(pid, b"Pixora GLSurfaceView resumed", tag)
        draws = lifecycle_count(pid, b"Pixora GLSurfaceView drew color", tag)
        launch(WORKBENCH, GLSURFACE_ACTIVITY)
        wait_until("GLSurfaceView resumption", lambda: lifecycle_count(pid, b"Pixora GLSurfaceView resumed", tag) > resumes)
        wait_until("GLSurfaceView draw after resume", lambda: lifecycle_count(pid, b"Pixora GLSurfaceView drew color", tag) > draws)
        if app_pid(WORKBENCH) != pid:
            raise RuntimeError("The GLSurfaceView process changed during the control")
        resumed_color = glsurface_checkpoint(screenshots / "glsurface-resumed")
        if not initial or not resumed_color:
            sys.exit("The GLSurfaceView control did not show the expected color at both checkpoints")
    except (RuntimeError, OSError) as error:
        resume_diagnostics.capture(adb, WORKBENCH, screenshots / "glsurface-failure")
        sys.exit(str(error))
    finally:
        resume_diagnostics.save_events(adb, WORKBENCH, GLSURFACE_ACTIVITY, screenshots / "glsurface-wm-events.txt")
        save_process_log(WORKBENCH, pid, screenshots / "glsurface-process.txt")
        adb("shell", "am", "force-stop", WORKBENCH, check=False)


if __name__ == "__main__":
    trial = glsurface_control if sys.argv[3:] == ["glsurface"] else main
    trial(Path(sys.argv[1]), Path(sys.argv[2]))
