"""Run and capture the two Pixora APKs on the CI emulator."""

import io
import math
import os
import re
import subprocess
import sys
import time
from pathlib import Path

from PIL import Image

import resume_diagnostics

ACTIVITY = "dev.visomi.pixora.android.GameActivity"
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
    r".*? visible=true .*? sideHint=(LEFT|TOP|RIGHT|BOTTOM)\b"
)


class RenderFailure(RuntimeError):
    def __init__(self, message, path, design):
        super().__init__(message)
        self.path = path
        self.design = design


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


def launch(app):
    extras = ("--ez", "pixora_diagnostics", "true")
    if os.environ.get("PIXORA_RECREATE_CONTEXT") == "1":
        extras += ("--ez", "pixora_recreate_context", "true")
    result = adb("shell", "am", "start", "-W", "-n", f"{app}/{ACTIVITY}", *extras)
    if b"Error:" in result:
        raise RuntimeError("Could not launch the Android activity")


def activity_present(app, activities):
    return any(
        f"{app}/{ACTIVITY}".encode() in line and b"ActivityRecord{" in line
        for line in activities.splitlines()
    )


def resumed(app, activities=None):
    if activities is None:
        activities = adb("shell", "dumpsys", "activity", "activities")
    return any(
        b"topResumedActivity=" in line and f"{app}/{ACTIVITY}".encode() in line
        for line in activities.splitlines()
    )


def wait_until(description, condition, timeout=20):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if result := condition():
            return result
        time.sleep(0.25)
    raise RuntimeError(f"Timed out waiting for {description}")


def safe_insets(windows, width, height):
    # These are the same visible inset types combined by SDL's SDLSurface.
    # The CI phone image has one display, with app content extending edge to edge.
    insets = [0, 0, 0, 0]
    for match in INSET_LINE.finditer(windows):
        kind, left, top, right, bottom, side = match.groups()
        if kind not in INSET_TYPES:
            continue
        left, top, right, bottom = map(int, (left, top, right, bottom))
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


def rendered(path, design, samples):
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
            insets = safe_insets(windows, *screenshot.size)
            viewport = fitted_viewport(screenshot.size, design, insets)
            if matches_samples(screenshot.convert("RGB"), viewport, samples):
                return viewport
        return None

    try:
        return wait_until(path.stem, capture)
    except (RuntimeError, OSError) as error:
        raise RenderFailure(str(error), path, design) from error


def tap(viewport, x, y):
    px, py = viewport_point(viewport, x, y)
    adb("shell", "input", "tap", str(px), str(py))


def key(name):
    adb("shell", "input", "keyevent", name)


def lifecycle_message(pid, message):
    logs = adb("logcat", "-d", "-v", "raw", "--pid", pid.decode(), "-s", "SDL/APP:I")
    return message in logs.splitlines()


def probe_render_failure(app, name, failure, foreground):
    path = failure.path
    resume_diagnostics.capture(adb, app, path.with_name(f"{path.stem}-failure"))
    if foreground:
        try:
            with Image.open(path) as screenshot:
                windows = adb("shell", "dumpsys", "window", "displays").decode(errors="replace")
                viewport = fitted_viewport(screenshot.size, failure.design, safe_insets(windows, *screenshot.size))
            # Both apps leave this corner of the design area free of controls.
            tap(viewport, 12, 24)
            time.sleep(0.5)
            png = adb("exec-out", "screencap", "-p", timeout=12)
            resume_diagnostics.save_png(png, path.with_name(f"{path.stem}-after-tap.png"))
        except (RuntimeError, OSError, ValueError):
            print(f"{name}: tap diagnostics unavailable", flush=True)

    try:
        if not foreground:
            launch(app)
            wait_until("diagnostic initial launch", lambda: resumed(app), timeout=5)
        key("KEYCODE_HOME")
        wait_until("diagnostic HOME transition", lambda: not resumed(app), timeout=5)
        time.sleep(2)
        launch(app)
        wait_until("diagnostic relaunch", lambda: resumed(app), timeout=5)
        time.sleep(0.5)
    except (RuntimeError, OSError):
        print(f"{name}: relaunch diagnostics unavailable", flush=True)
    resume_diagnostics.capture(adb, app, path.with_name(f"{path.stem}-after-relaunch"))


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
    prefixes = (
        "Pixora ", "nativePause()", "nativeResume()", "onPause()", "onResume()", "onStop()", "onDestroy()",
        "onWindowFocusChanged(): ", "nativeFocusChanged()", "surfaceCreated()", "surfaceDestroyed()", "surfaceChanged()",
        "Window size: ", "Finished main function", "call to OpenGL ES API with no current context",
    )
    try:
        # Timestamp evidence can be aligned with WindowManager events without publishing PIDs.
        lines = []
        for pid in dict.fromkeys((original_pid, app_pid(app))):
            if pid.isdigit():
                logs = adb(
                    "logcat", "-b", "main", "-d", "-v", "epoch", "--pid", pid.decode(), "-s",
                    "SDL/APP:I", "SDL:V", "SDLActivity:V", "libEGL:W", "PixoraDiagnostics:I", timeout=12,
                )
                for line in logs.decode(errors="replace").splitlines():
                    match = re.match(r"^(\d+\.\d+).*?\s[VDIWEF]\s+[^:]+:\s*(.*)$", line)
                    if match and match[2].startswith(prefixes):
                        lines.append(f"{match[1]} {match[2]}")
        path.write_text("\n".join(sorted(lines)[-180:]) + "\n", encoding="utf-8")
    except (RuntimeError, OSError):
        print(f"{path.stem}: process log unavailable", flush=True)


def background_and_resume(app, pid, path, design, samples):
    key("KEYCODE_HOME")
    wait_until("Android leaving the activity", lambda: not resumed(app))
    wait_until("SDL suspension", lambda: lifecycle_message(pid, b"Pixora suspended"))
    time.sleep(2)
    if lifecycle_message(pid, b"Pixora resumed"):
        raise RuntimeError("The native host resumed while the activity was in the background")
    launch(app)
    wait_until("SDL resumption", lambda: lifecycle_message(pid, b"Pixora resumed"))
    if app_pid(app) != pid:
        raise RuntimeError("The process changed during background and foreground transitions")
    viewport = rendered(path, design, samples)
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
    rendered(path, design, samples)
    if app_pid(app) != pid:
        raise RuntimeError("Back and relaunch did not recreate the activity in the same process")


def smoke_harbor(screenshots, pid):
    design = (420, 740)
    viewport = rendered(screenshots / "lantern-harbor-menu.png", design, HARBOR_MENU)
    tap(viewport, 210, 499)
    rendered(screenshots / "lantern-harbor-touch.png", design, HARBOR_PLAY)
    background_and_resume(HARBOR, pid, screenshots / "lantern-harbor-resumed.png", design, HARBOR_PAUSE)
    key("KEYCODE_BACK")
    rendered(screenshots / "lantern-harbor-unpaused.png", design, HARBOR_PLAY)
    key("KEYCODE_BACK")
    viewport = rendered(screenshots / "lantern-harbor-paused.png", design, HARBOR_PAUSE)
    tap(viewport, 210, 467)
    rendered(screenshots / "lantern-harbor-returned.png", design, HARBOR_MENU)
    close_and_reopen(HARBOR, pid, screenshots / "lantern-harbor-reopened.png", design, HARBOR_MENU)


def smoke_workbench(screenshots, pid):
    design = (640, 480)
    viewport = rendered(screenshots / "workbench-menu.png", design, WORKBENCH_MENU)
    tap(viewport, 135, 458)
    viewport = rendered(screenshots / "workbench-sound.png", design, WORKBENCH_SOUND)
    tap(viewport, 312, 130)
    background_and_resume(WORKBENCH, pid, screenshots / "workbench-resumed.png", design, WORKBENCH_SOUND)
    key("KEYCODE_BACK")
    rendered(screenshots / "workbench-returned.png", design, WORKBENCH_MENU)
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


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
