"""Run and capture the two Pixora APKs on the CI emulator."""

import io
import math
import re
import subprocess
import sys
import time
from pathlib import Path

from PIL import Image

ACTIVITY = "dev.visomi.pixora.android.GameActivity"
HARBOR = "dev.visomi.pixora.harbor"
WORKBENCH = "dev.visomi.pixora.workbench"
CUTOUT_OVERLAY = "com.android.internal.display.cutout.emulation.corner"
RELAUNCH_EVENTS = ("wm_relaunch_activity", "wm_relaunch_resume_activity")
ACTIVITY_EVENTS = (*RELAUNCH_EVENTS, "wm_destroy_activity")
ACTIVITY_DESTROYED = b"Pixora activity destroyed"
ACTIVITY_TAG = "PixoraActivity:I"
HISTORY_ENTRY = re.compile(rb"^\s*(?:\*\s+)?Hist\s+#\d+:\s+ActivityRecord\{")
ACTIVITY_FIELD = re.compile(rb"^\s*(?:\*\s+)?([a-zA-Z][a-zA-Z_0-9]{0,63})(?:\s+#\d+)?(?:=|:)")
EPOCH_LINE = re.compile(r"\s*(\d+\.\d+)\s+\d+\s+\d+\s+[VDIWEFS]\s+([^:]+?)\s*:\s*(.*)")
PROCESS_LOG = re.compile(
    r"Pixora (?:started|stopped|suspended|resumed|activity destroyed|EGL surface changed|EGL context recreated|"
    r"swap failed|swap recovered|GL error 0x[0-9a-f]+|native host failed: [A-Za-z0-9 .,'-]{1,128})"
)
SDL_LIFECYCLE = re.compile(
    r"(?:onPause|onResume|onDestroy|nativePause|nativeResume|surfaceCreated|surfaceDestroyed|surfaceChanged)\(\)"
)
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


def launch(app, *, no_history=False):
    flags = ("--activity-no-history",) if no_history else ()
    result = adb("shell", "am", "start", "-W", *flags, "-n", f"{app}/{ACTIVITY}")
    if b"Error:" in result:
        raise RuntimeError("Could not launch the Android activity")


def activity_records(app, activities):
    component = re.escape(f"{app}/{ACTIVITY}".encode())
    record = re.compile(rb"ActivityRecord\{[^}\n]*\s" + component + rb"(?=\s|})")
    return (line for line in activities.splitlines() if record.search(line))


def activity_present(app, activities):
    return any(HISTORY_ENTRY.match(line) for line in activity_records(app, activities))


def activity_reference_fields(app, activities):
    fields = set()
    for line in activity_records(app, activities):
        field = ACTIVITY_FIELD.match(line)
        fields.add(field[1].decode() if field else "unlabelled")
    return sorted(fields)[:12]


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
        kind, left, top, right, bottom, details = match.groups()
        if kind not in INSET_TYPES:
            continue
        left, top, right, bottom = map(int, (left, top, right, bottom))
        hint = SIDE_HINT.search(details)
        if hint is None:
            continue
        side = hint[1]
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

    return wait_until(path.stem, capture)


def tap(viewport, x, y):
    px, py = viewport_point(viewport, x, y)
    adb("shell", "input", "tap", str(px), str(py))


def key(name):
    adb("shell", "input", "keyevent", name)


def lifecycle_count(pid, message):
    logs = adb("logcat", "-d", "-v", "raw", "--pid", pid.decode(), "-s", "SDL/APP:I", ACTIVITY_TAG)
    return logs.splitlines().count(message)


def activity_events(app, tags=ACTIVITY_EVENTS, *, timeout=12):
    logs = adb("logcat", "-b", "events", "-d", "-v", "epoch", "-s", *tags, timeout=timeout)
    component = f"{app}/{ACTIVITY}"
    events = []
    for line in logs.decode(errors="replace").splitlines():
        entry = EPOCH_LINE.fullmatch(line)
        if not entry or entry[2] not in tags:
            continue
        payload = entry[3]
        if not payload.startswith("[") or not payload.endswith("]"):
            continue
        fields = payload[1:-1].split(",", 4)
        if len(fields) != 5 or fields[3].strip() != component:
            continue
        reason = fields[4].strip()
        mask = ""
        if entry[2] in RELAUNCH_EVENTS and re.fullmatch(r"[a-fA-F0-9]{1,8}", reason):
            mask = f" config_mask=0x{reason}"
        events.append(f"{entry[1]} {entry[2]}{mask}")
    return events


def wait_for_emulator_to_settle(app):
    deadline = time.monotonic() + 60
    seen = set(activity_events(app, RELAUNCH_EVENTS))
    initial_count = len(seen)
    quiet_until = time.monotonic() + 10
    settled = False
    while (poll_started := time.monotonic()) < deadline:
        try:
            events = set(activity_events(app, RELAUNCH_EVENTS, timeout=min(12, deadline - poll_started)))
        except RuntimeError:
            if time.monotonic() < deadline:
                raise
            break
        now = time.monotonic()
        if now >= deadline:
            break
        if events - seen:
            seen.update(events)
            quiet_until = now + 10
        elif poll_started >= quiet_until:
            settled = True
            break
        time.sleep(min(0.25, deadline - now))

    print(f"Activity relaunches while settling: {len(seen) - initial_count}", flush=True)
    if not settled:
        raise RuntimeError("Emulator did not settle within 60 seconds (needed 10 seconds without activity relaunches)")


def report_failure(app, name, original_pid):
    try:
        pid = app_pid(app)
        activities = adb("shell", "dumpsys", "activity", "activities")
        print(
            f"{name}: process alive={bool(pid)}, activity present={activity_present(app, activities)}, "
            f"resumed={resumed(app, activities)}", flush=True,
        )
        fields = activity_reference_fields(app, activities)
        print(f"{name}: activity reference fields {', '.join(fields) or '(none)'}", flush=True)
        lines = []
        for process in dict.fromkeys((original_pid, pid)):
            if not process.isdigit():
                continue
            logs = adb(
                "logcat", "-b", "main", "-d", "-v", "epoch", "--pid", process.decode(),
                "-s", "SDL/APP:I", "SDL:V", "SDLActivity:V", ACTIVITY_TAG, timeout=12,
            )
            for line in logs.decode(errors="replace").splitlines():
                entry = EPOCH_LINE.fullmatch(line)
                if entry and (PROCESS_LOG.fullmatch(entry[3]) or SDL_LIFECYCLE.fullmatch(entry[3])):
                    lines.append(f"{entry[1]} {entry[3]}")
        print(f"{name}: process log", *sorted(lines)[-60:], sep="\n", flush=True)
    except (RuntimeError, OSError):
        print(f"{name}: process diagnostics unavailable", flush=True)
    try:
        print(f"{name}: activity log", *activity_events(app)[-30:], sep="\n", flush=True)
    except (RuntimeError, OSError):
        print(f"{name}: activity log unavailable", flush=True)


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
    return rendered(path, design, samples)


def wait_for_destruction(pid, previous, condition, description):
    wait_until(description, lambda: lifecycle_count(pid, ACTIVITY_DESTROYED) > previous and condition())


def close_activity(app, pid):
    destroyed = lifecycle_count(pid, ACTIVITY_DESTROYED)
    key("KEYCODE_BACK")
    wait_until("Back leaving the menu", lambda: not resumed(app))
    wait_for_destruction(
        pid, destroyed, lambda: not activity_present(app, adb("shell", "dumpsys", "activity", "activities")),
        "activity destruction",
    )


def close_and_reopen(app, pid, path, design, samples):
    close_activity(app, pid)
    launch(app)
    rendered(path, design, samples)
    if app_pid(app) != pid:
        raise RuntimeError("Back and relaunch did not recreate the activity in the same process")


def wait_for_destruction_event(app, pid, tags, previous_events, previous_destructions, description):
    wait_for_destruction(
        pid, previous_destructions, lambda: any(event not in previous_events for event in activity_events(app, tags)),
        description,
    )


def foreground_recreation(app, pid, path, design, samples):
    listed = adb("shell", "cmd", "overlay", "list", "--user", "current", "android").decode()
    if f"[ ] {CUTOUT_OVERLAY}" not in map(str.strip, listed.splitlines()):
        raise RuntimeError("The emulator's cutout test overlay is unavailable or enabled")

    def checkpoint():
        return (
            set(activity_events(app, RELAUNCH_EVENTS)),
            lifecycle_count(pid, ACTIVITY_DESTROYED),
            lifecycle_count(pid, b"Pixora stopped"),
            lifecycle_count(pid, b"Pixora started"),
        )

    def wait_for_relaunch(previous, destructions, stops, starts):
        wait_for_destruction_event(
            app, pid, RELAUNCH_EVENTS, previous, destructions, "foreground relaunch and activity destruction",
        )
        wait_until("the old native host to stop", lambda: lifecycle_count(pid, b"Pixora stopped") > stops)
        wait_until("the new native host to start", lambda: lifecycle_count(pid, b"Pixora started") > starts)
        wait_until("the recreated activity to resume", lambda: resumed(app))
        if app_pid(app) != pid:
            raise RuntimeError("The foreground activity relaunched in a different process")

    before = checkpoint()
    overlay = ("shell", "cmd", "overlay")
    try:
        adb(*overlay, "enable", "--user", "current", CUTOUT_OVERLAY)
        wait_for_relaunch(*before)
        rendered(path, design, samples)
        before_restore = checkpoint()
    finally:
        adb(*overlay, "disable", "--user", "current", CUTOUT_OVERLAY)
    wait_for_relaunch(*before_restore)


def background_destruction(app, pid, path, design, samples):
    setting = ("global", "always_finish_activities")
    original = adb("shell", "settings", "get", *setting).decode().strip()
    try:
        adb("shell", "settings", "put", *setting, "1")
        stops = lifecycle_count(pid, b"Pixora stopped")
        close_activity(app, pid)
        wait_until("the previous native host to stop", lambda: lifecycle_count(pid, b"Pixora stopped") > stops)

        # The flag makes destruction deterministic even if the emulator caches the developer setting.
        starts = lifecycle_count(pid, b"Pixora started")
        launch(app, no_history=True)
        wait_until("the no-history activity to resume", lambda: resumed(app))
        wait_until("the no-history native host to start", lambda: lifecycle_count(pid, b"Pixora started") > starts)
        stops = lifecycle_count(pid, b"Pixora stopped")
        previous = set(activity_events(app, ("wm_destroy_activity",)))
        destructions = lifecycle_count(pid, ACTIVITY_DESTROYED)
        key("KEYCODE_HOME")
        wait_for_destruction_event(
            app, pid, ("wm_destroy_activity",), previous, destructions, "background activity destruction",
        )
        wait_until("the native host to stop", lambda: lifecycle_count(pid, b"Pixora stopped") > stops)
        launch(app)
        wait_until("the native host to restart after Home", lambda: lifecycle_count(pid, b"Pixora started") > starts + 1)
        rendered(path, design, samples)
        if app_pid(app) != pid:
            raise RuntimeError("The destroyed background activity relaunched in a different process")
    finally:
        if original == "null":
            adb("shell", "settings", "delete", *setting)
        else:
            adb("shell", "settings", "put", *setting, original)


def smoke_harbor(screenshots, pid):
    design = (420, 740)
    menu = screenshots / "lantern-harbor-menu.png"
    rendered(menu, design, HARBOR_MENU)
    # A post-boot overlay change can recreate the first activity and reset it to the menu.
    wait_for_emulator_to_settle(HARBOR)
    viewport = rendered(menu, design, HARBOR_MENU)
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
    foreground_recreation(HARBOR, pid, screenshots / "lantern-harbor-recreated.png", design, HARBOR_MENU)
    background_destruction(HARBOR, pid, screenshots / "lantern-harbor-destroyed.png", design, HARBOR_MENU)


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
    foreground_recreation(WORKBENCH, pid, screenshots / "workbench-recreated.png", design, WORKBENCH_MENU)
    background_destruction(WORKBENCH, pid, screenshots / "workbench-destroyed.png", design, WORKBENCH_MENU)


def main(package, screenshots):
    screenshots.mkdir(parents=True, exist_ok=True)
    failures = []
    for app, name, smoke in (
        (HARBOR, "lantern-harbor", smoke_harbor), (WORKBENCH, "workbench", smoke_workbench),
    ):
        pid = b""
        previous_failures = len(failures)
        try:
            adb("logcat", "-b", "main", "-b", "crash", "-c")
            adb("install", "-r", str(package / f"{name}-debug.apk"))
            launch(app)
            pid = wait_until(f"{name} process", lambda: app_pid(app))
            smoke(screenshots, pid)
        except (RuntimeError, OSError) as error:
            failures.append(f"{name}: {error}")
        finally:
            crashes = adb("logcat", "-b", "crash", "-d", "-v", "raw")
            if app.encode() in crashes:
                failures.append(f"{name}: Android reported a crash")
            if len(failures) != previous_failures:
                report_failure(app, name, pid)
            adb("shell", "am", "force-stop", app, check=False)
    if failures:
        sys.exit("\n".join(failures))
    print("Both Android apps rendered, resumed, and recreated their activities after Back, an overlay change and Home.")


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
