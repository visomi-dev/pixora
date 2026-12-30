param(
    [Parameter(Mandatory)][string] $Package,
    [Parameter(Mandatory)][string] $Screenshots
)

$ErrorActionPreference = 'Stop'

Add-Type -AssemblyName System.Drawing
Add-Type @'
using System;
using System.Runtime.InteropServices;

public static class SmokeWindow {
    [StructLayout(LayoutKind.Sequential)]
    public struct Rect { public int Left, Top, Right, Bottom; }

    [StructLayout(LayoutKind.Sequential)]
    public struct Point { public int X, Y; }

    [DllImport("user32.dll")]
    public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);

    [DllImport("user32.dll")]
    public static extern bool GetClientRect(IntPtr window, out Rect bounds);

    [DllImport("user32.dll")]
    public static extern bool ClientToScreen(IntPtr window, ref Point origin);

    [DllImport("user32.dll")]
    public static extern bool GetWindowRect(IntPtr window, out Rect bounds);

    [DllImport("user32.dll")]
    public static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int width, int height, uint flags);

    [DllImport("user32.dll")]
    public static extern bool SetCursorPos(int x, int y);

    [DllImport("user32.dll")]
    public static extern bool PostMessageW(IntPtr window, uint message, IntPtr wparam, IntPtr lparam);
}
'@

$Menus = @{
    'lantern-harbor' = @{ Title = 'Lantern Harbor'; Width = 420; Height = 740; X = 65; Y = 490; Color = 0x88EAD2 }
    'workbench' = @{ Title = 'Pixora Workbench'; Width = 640; Height = 480; X = 40; Y = 105; Color = 0x203044 }
}

function Find-Dumpbin {
    $vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio/Installer/vswhere.exe'
    $pattern = 'VC\Tools\MSVC\**\bin\Hostx64\x64\dumpbin.exe'
    $paths = & $vswhere -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -find $pattern
    if ($LASTEXITCODE -ne 0 -or !$paths) { throw 'Could not find x64 dumpbin with vswhere.' }
    $paths | Select-Object -First 1
}

function Assert-PackageImports($Dumpbin, $Executable) {
    $lines = & $Dumpbin /nologo /dependents $Executable
    if ($LASTEXITCODE -ne 0) { throw "dumpbin /dependents failed for $Executable." }

    $dlls = foreach ($line in $lines) {
        if ($line -match '^\s*([a-z0-9_][a-z0-9_.-]*\.dll)\s*$') { $Matches[1] }
    }
    if ($dlls -notcontains 'SDL3.dll') { throw "dumpbin did not find an SDL3.dll import in $Executable." }

    foreach ($dll in $dlls) {
        if ($dll -eq 'SDL3.dll') { continue }
        if ($dll -match '^(api-ms-win-crt-|ucrtbase|vcruntime|msvcp\d|msvcr\d|concrt|vcomp|vccorlib|vcamp|mfc|atl\d)') {
            throw "$Executable imports a Visual C++ runtime dependency ($dll)."
        }
        # Windows API sets are resolved by the loader and may have no DLL on disk.
        if ($dll -match '^(api-ms-win-core-|ext-ms-win-)') { continue }
        $systemDll = Join-Path ([Environment]::SystemDirectory) $dll
        if ((Test-Path -LiteralPath $systemDll -PathType Leaf) -and
            ([Diagnostics.FileVersionInfo]::GetVersionInfo($systemDll).ProductName -like '*Windows*Operating System*')) {
            continue
        }
        throw "$Executable imports a DLL outside the Windows system libraries ($dll)."
    }
}

function Get-ClientArea([IntPtr] $Window) {
    $bounds = [SmokeWindow+Rect]::new()
    $origin = [SmokeWindow+Point]::new()
    if (![SmokeWindow]::GetClientRect($Window, [ref] $bounds) -or
        ![SmokeWindow]::ClientToScreen($Window, [ref] $origin)) {
        throw 'Could not locate the app client area.'
    }
    [Drawing.Rectangle]::new($origin.X, $origin.Y, $bounds.Right, $bounds.Bottom)
}

function Get-Screenshot([Drawing.Rectangle] $Area) {
    $bitmap = [Drawing.Bitmap]::new($Area.Width, $Area.Height)
    try {
        $graphics = [Drawing.Graphics]::FromImage($bitmap)
        try {
            $graphics.CopyFromScreen($Area.Location, [Drawing.Point]::Empty, $Area.Size)
        } finally {
            $graphics.Dispose()
        }
        $bitmap
    } catch {
        $bitmap.Dispose()
        throw
    }
}

function Wait-Menu($Process, $Menu, $Screenshot, $Before = $null) {
    $deadline = [Diagnostics.Stopwatch]::StartNew()
    $detail = "window '$($Menu.Title)' did not appear"
    $image = $null
    $window = [IntPtr]::Zero
    try {
        while ($deadline.Elapsed.TotalSeconds -lt 20) {
            $Process.Refresh()
            if ($Process.HasExited) { throw "Exited before drawing the menu (exit $($Process.ExitCode))." }

            if ($Process.MainWindowTitle -ceq $Menu.Title) {
                if ($window -eq [IntPtr]::Zero) {
                    $window = $Process.MainWindowHandle
                    # HWND_TOPMOST with SWP_NOSIZE | SWP_NOMOVE | SWP_NOACTIVATE keeps capture unobstructed.
                    if (![SmokeWindow]::SetWindowPos($window, [IntPtr](-1), 0, 0, 0, 0, 0x13)) {
                        throw 'Could not bring the app window above other windows.'
                    }
                }
                $area = Get-ClientArea $window
                if ($image) { $image.Dispose(); $image = $null }
                $image = Get-Screenshot $area
                $scale = [math]::Min($area.Width / $Menu.Width, $area.Height / $Menu.Height)
                $x = [int][math]::Floor(($area.Width - $Menu.Width * $scale) / 2 + $Menu.X * $scale)
                $y = [int][math]::Floor(($area.Height - $Menu.Height * $scale) / 2 + $Menu.Y * $scale)
                $pixel = $image.GetPixel($x, $y)
                $expected = [Drawing.Color]::FromArgb($Menu.Color -bor [int]0xFF000000)
                $resized = !$Before -or ($area.Width -lt $Before.Width -and $area.Height -lt $Before.Height)

                if ($resized -and [math]::Abs($pixel.R - $expected.R) -le 8 -and
                    [math]::Abs($pixel.G - $expected.G) -le 8 -and [math]::Abs($pixel.B - $expected.B) -le 8) {
                    return $window
                }
                $detail = "client $($area.Width)x$($area.Height), menu pixel ($x,$y) #$($pixel.Name) " +
                    "(expected #$($expected.Name), resized=$resized)"
            }
            Start-Sleep -Milliseconds 150
        }
        throw "Timed out waiting for the menu in '$($Menu.Title)' ($detail)."
    } finally {
        try {
            if (!$image) {
                $Process.Refresh()
                if (!$Process.HasExited -and $Process.MainWindowHandle -ne [IntPtr]::Zero) {
                    $image = Get-Screenshot (Get-ClientArea $Process.MainWindowHandle)
                }
            }
            if ($image) { $image.Save($Screenshot, [Drawing.Imaging.ImageFormat]::Png) }
        } finally {
            if ($image) { $image.Dispose() }
        }
    }
}

function Test-App($Exe, $Menu, $Mesa, $ScreenshotDirectory) {
    $folder = Split-Path -Parent $Exe
    $app = [IO.Path]::GetFileNameWithoutExtension($Exe)
    $stderr = Join-Path $folder 'stderr.log'
    $stdout = Join-Path $folder 'stdout.log'
    $options = @{
        FilePath = $Exe
        WorkingDirectory = $folder
        PassThru = $true
        RedirectStandardOutput = $stdout
        RedirectStandardError = $stderr
        Environment = @{
            SDL_AUDIODRIVER = 'dummy'
            SDL_OPENGL_LIBRARY = (Join-Path $Mesa 'opengl32.dll')
            GALLIUM_DRIVER = 'llvmpipe'
        }
    }
    $process = Start-Process @options
    try {
        # Keep the cursor clear of menu buttons so hover colors are stable.
        [void][SmokeWindow]::SetCursorPos(0, 0)
        $window = Wait-Menu $process $Menu (Join-Path $ScreenshotDirectory "$app-initial.png")
        $before = Get-ClientArea $window
        $bounds = [SmokeWindow+Rect]::new()
        if (![SmokeWindow]::GetWindowRect($window, [ref] $bounds)) { throw 'Could not read the window size.' }

        # Shrink by different amounts on each axis to exercise the menu's fitted viewport.
        $width = [int](($bounds.Right - $bounds.Left) * 0.75)
        $height = [int](($bounds.Bottom - $bounds.Top) * 0.85)
        # SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE
        if (![SmokeWindow]::SetWindowPos($window, [IntPtr]::Zero, 0, 0, $width, $height, 0x16)) {
            throw 'Could not resize the app window.'
        }
        $window = Wait-Menu $process $Menu (Join-Path $ScreenshotDirectory "$app-resized.png") $before
        if (![SmokeWindow]::PostMessageW($window, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero)) {
            throw 'Could not send WM_CLOSE.'
        }
        if (!$process.WaitForExit(10000)) { throw 'App did not exit within 10 seconds of WM_CLOSE.' }
        if ($process.ExitCode -ne 0) { throw "App exited with code $($process.ExitCode) after WM_CLOSE." }

        Write-Host "$app drew its menu before and after resize and exited cleanly."
    } finally {
        if (!$process.HasExited) {
            $process.Kill()
            $process.WaitForExit()
        }
        if (Test-Path -LiteralPath $stderr) { Get-Content -LiteralPath $stderr | Write-Host }
        $process.Dispose()
    }
}

$packages = @(Get-ChildItem -LiteralPath $Package -Directory)
if (!$packages) { throw "No Windows app packages were found in $Package." }
$screenshotDirectory = (New-Item -ItemType Directory -Force $Screenshots).FullName
$dumpbin = Find-Dumpbin
$temp = [IO.Directory]::CreateTempSubdirectory('pixora-odin-').FullName
try {
    $archive = Join-Path $temp 'mesa.7z'
    $mesa = Join-Path $temp 'x64'
    $mesaUrl = 'https://github.com/pal1000/mesa-dist-win/releases/download/26.3.3/mesa3d-26.3.3-release-msvc.7z'
    curl.exe --fail --show-error --silent --location --retry 3 --output $archive $mesaUrl
    if ($LASTEXITCODE -ne 0) { throw 'Could not download Mesa.' }
    $hash = (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash
    if ($hash -ne '13e1eac06eae95235d9fc539479e76249aae620073db2a9f3724c25a4d92f48c') {
        throw "Mesa SHA256 mismatch ($hash)."
    }
    7z x $archive "-o$temp" x64/opengl32.dll x64/libgallium_wgl.dll
    if ($LASTEXITCODE -ne 0) { throw 'Could not extract Mesa WGL DLLs.' }

    # Capture real screen pixels when Windows is applying monitor DPI scaling.
    if ([SmokeWindow]::SetThreadDpiAwarenessContext([IntPtr](-4)) -eq [IntPtr]::Zero) {
        throw 'Could not set per-monitor DPI awareness for screen capture.'
    }

    $failures = foreach ($folder in $packages) {
        $app = $folder.Name
        try {
            if (!$Menus.ContainsKey($app)) { throw 'No smoke test menu sample is configured.' }
            Assert-PackageImports $dumpbin (Join-Path $folder.FullName "$app.exe")

            Copy-Item -LiteralPath $folder.FullName -Destination $temp -Recurse
            $copy = Join-Path $temp $app
            $libraries = @((Join-Path $mesa 'opengl32.dll'), (Join-Path $mesa 'libgallium_wgl.dll'))
            Copy-Item -LiteralPath $libraries -Destination $copy
            Test-App (Join-Path $copy "$app.exe") $Menus[$app] $copy $screenshotDirectory
        } catch {
            "${app}: $($_.Exception.Message)"
        }
    }
    if ($failures) { throw ($failures -join [Environment]::NewLine) }
} finally {
    Remove-Item -LiteralPath $temp -Recurse -Force
}
