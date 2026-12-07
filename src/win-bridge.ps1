# Persistent Windows Bridge for Dynamic Island
# Communicates via JSON lines over stdin/stdout

$ErrorActionPreference = "SilentlyContinue"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

public class WinApi {
    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("user32.dll")]
    public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

    [DllImport("user32.dll")]
    public static extern bool IsWindowVisible(IntPtr hWnd);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

    [DllImport("user32.dll")]
    public static extern int GetWindowTextLength(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

    [DllImport("user32.dll")]
    public static extern bool SetForegroundWindow(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

    [DllImport("user32.dll")]
    public static extern bool IsIconic(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern IntPtr GetShellWindow();

    [DllImport("dwmapi.dll")]
    public static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out int pvAttribute, int cbAttribute);

    public class AppWindow {
        public long hwnd;
        public string title;
        public string process;
    }

    public static List<AppWindow> GetOpenWindows() {
        var list = new List<AppWindow>();
        IntPtr shellWindow = GetShellWindow();
        EnumWindows(delegate(IntPtr hWnd, IntPtr lParam) {
            if (hWnd == shellWindow) return true;
            if (!IsWindowVisible(hWnd)) return true;

            int cloaked = 0;
            DwmGetWindowAttribute(hWnd, 14, out cloaked, sizeof(int));
            if (cloaked != 0) return true;

            int length = GetWindowTextLength(hWnd);
            if (length == 0) return true;

            StringBuilder sb = new StringBuilder(length + 1);
            GetWindowText(hWnd, sb, sb.Capacity);
            string title = sb.ToString();

            if (string.IsNullOrWhiteSpace(title)) return true;
            if (title == "Windows Dynamic Island" || title == "Program Manager" || title == "Windows Input Experience" || title == "NVIDIA GeForce Overlay" || title == "NVIDIA Overlay") return true;

            uint pid;
            GetWindowThreadProcessId(hWnd, out pid);
            string procName = "";
            try {
                procName = Process.GetProcessById((int)pid).ProcessName;
            } catch {}

            if (procName == "ApplicationFrameHost" || procName == "TextInputHost" || procName == "NVIDIA Overlay") return true;
            if (procName == "WhatsApp.Root") procName = "WhatsApp";

            list.Add(new AppWindow {
                hwnd = hWnd.ToInt64(),
                title = title,
                process = procName
            });
            return true;
        }, IntPtr.Zero);
        return list;
    }

    [DllImport("user32.dll")]
    public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);

    [DllImport("user32.dll")]
    public static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    public static extern bool BringWindowToTop(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);

    [DllImport("user32.dll")]
    public static extern void SwitchToThisWindow(IntPtr hWnd, bool fAltTab);

    [DllImport("kernel32.dll")]
    public static extern uint GetCurrentThreadId();

    [DllImport("user32.dll")]
    public static extern bool LockWorkStation();

    [DllImport("user32.dll")]
    public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

    [DllImport("user32.dll")]
    public static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint dwFlags);

    [DllImport("user32.dll")]
    public static extern bool GetMonitorInfo(IntPtr hMonitor, ref MONITORINFO lpmi);

    [StructLayout(LayoutKind.Sequential)]
    public struct RECT {
        public int Left, Top, Right, Bottom;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct MONITORINFO {
        public int cbSize;
        public RECT rcMonitor;
        public RECT rcWork;
        public uint dwFlags;
    }

    public static bool IsForegroundFullscreen() {
        IntPtr fg = GetForegroundWindow();
        if (fg == IntPtr.Zero || fg == GetShellWindow()) return false;
        if (!IsWindowVisible(fg) || IsIconic(fg)) return false;

        int len = GetWindowTextLength(fg);
        if (len > 0) {
            StringBuilder sb = new StringBuilder(len + 1);
            GetWindowText(fg, sb, sb.Capacity);
            string title = sb.ToString();
            if (title == "Windows Dynamic Island" || title == "Program Manager") return false;
        }

        uint pid;
        GetWindowThreadProcessId(fg, out pid);
        try {
            string p = Process.GetProcessById((int)pid).ProcessName;
            if (p == "explorer" || p == "SearchHost" || p == "ShellExperienceHost") return false;
        } catch {}

        RECT rect;
        if (!GetWindowRect(fg, out rect)) return false;

        IntPtr mon = MonitorFromWindow(fg, 2); // MONITOR_DEFAULTTONEAREST
        MONITORINFO mi = new MONITORINFO();
        mi.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
        if (!GetMonitorInfo(mon, ref mi)) return false;

        return rect.Left <= mi.rcMonitor.Left &&
               rect.Top <= mi.rcMonitor.Top &&
               rect.Right >= mi.rcMonitor.Right &&
               rect.Bottom >= mi.rcMonitor.Bottom;
    }

    public static void SendMediaKey(byte vk) {
        keybd_event(vk, 0, 1, UIntPtr.Zero); // KEYEVENTF_EXTENDEDKEY
        keybd_event(vk, 0, 3, UIntPtr.Zero); // KEYEVENTF_EXTENDEDKEY | KEYEVENTF_KEYUP
    }

    public static void FocusWindow(long hwndVal) {
        IntPtr hWnd = new IntPtr(hwndVal);
        if (IsIconic(hWnd)) {
            ShowWindow(hWnd, 9); // SW_RESTORE
        }

        IntPtr fgWnd = GetForegroundWindow();
        uint dummy;
        uint fgThread = fgWnd != IntPtr.Zero ? GetWindowThreadProcessId(fgWnd, out dummy) : 0;
        uint targetThread = GetWindowThreadProcessId(hWnd, out dummy);
        uint curThread = GetCurrentThreadId();

        if (fgThread != 0 && fgThread != curThread) AttachThreadInput(curThread, fgThread, true);
        if (targetThread != 0 && targetThread != curThread) AttachThreadInput(curThread, targetThread, true);

        BringWindowToTop(hWnd);
        SetForegroundWindow(hWnd);

        if (fgThread != 0 && fgThread != curThread) AttachThreadInput(curThread, fgThread, false);
        if (targetThread != 0 && targetThread != curThread) AttachThreadInput(curThread, targetThread, false);

        if (GetForegroundWindow() != hWnd) {
            SwitchToThisWindow(hWnd, true);
        }
    }
}

[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume {
    int RegisterControlChangeNotify(IntPtr pNotify);
    int UnregisterControlChangeNotify(IntPtr pNotify);
    int GetChannelCount(out uint pnChannelCount);
    int SetMasterVolumeLevel(float fLevelDB, Guid pguidEventContext);
    int SetMasterVolumeLevelScalar(float fLevel, Guid pguidEventContext);
    int GetMasterVolumeLevel(out float pfLevelDB);
    int GetMasterVolumeLevelScalar(out float pfLevel);
    int SetChannelVolumeLevel(uint nChannel, float fLevelDB, Guid pguidEventContext);
    int SetChannelVolumeLevelScalar(uint nChannel, float fLevel, Guid pguidEventContext);
    int GetChannelVolumeLevel(uint nChannel, out float pfLevelDB);
    int GetChannelVolumeLevelScalar(uint nChannel, out float pfLevel);
    int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, Guid pguidEventContext);
    int GetMute(out bool pbMute);
}

[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice {
    int Activate(ref Guid id, int clsCtx, IntPtr activationParams, out IAudioEndpointVolume aev);
}

[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator {
    int EnumAudioEndpoints(int dataFlow, int stateMask, out IntPtr devices);
    int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice endpoint);
}

[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
class MMDeviceEnumerator {}

public class AudioHelper {
    private static IAudioEndpointVolume _cachedVol = null;

    private static IAudioEndpointVolume GetVol(bool forceRefresh = false) {
        if (!forceRefresh && _cachedVol != null) {
            return _cachedVol;
        }
        var enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumerator());
        IMMDevice dev;
        enumerator.GetDefaultAudioEndpoint(0, 1, out dev);
        Guid iid = typeof(IAudioEndpointVolume).GUID;
        IAudioEndpointVolume aev;
        dev.Activate(ref iid, 1, IntPtr.Zero, out aev);
        _cachedVol = aev;
        return _cachedVol;
    }

    public static int GetVolume() {
        try {
            float v;
            int hr = GetVol().GetMasterVolumeLevelScalar(out v);
            if (hr != 0) {
                GetVol(true).GetMasterVolumeLevelScalar(out v);
            }
            return (int)Math.Round(v * 100);
        } catch {
            _cachedVol = null;
            return -1;
        }
    }

    public static bool GetMute() {
        try {
            bool m;
            int hr = GetVol().GetMute(out m);
            if (hr != 0) {
                GetVol(true).GetMute(out m);
            }
            return m;
        } catch {
            _cachedVol = null;
            return false;
        }
    }

    public static void SetVolume(int percent) {
        try {
            float v = Math.Max(0, Math.Min(100, percent)) / 100f;
            int hr = GetVol().SetMasterVolumeLevelScalar(v, Guid.Empty);
            if (hr != 0) {
                GetVol(true).SetMasterVolumeLevelScalar(v, Guid.Empty);
            }
        } catch { _cachedVol = null; }
    }

    public static void ToggleMute() {
        try {
            var vol = GetVol();
            bool m;
            int hr = vol.GetMute(out m);
            if (hr != 0) {
                vol = GetVol(true);
                vol.GetMute(out m);
            }
            vol.SetMute(!m, Guid.Empty);
        } catch { _cachedVol = null; }
    }
}
"@

# Load WinRT for SMTC (Media Controls)
$script:SmtcReady = $false
try {
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    $asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
        $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
    })[0]

    function Await-WinRT($WinRtTask, $ResultType) {
        $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
        $netTask = $asTask.Invoke($null, @($WinRtTask))
        if (-not $netTask.Wait(2000)) {
            throw "WinRT call timed out"
        }
        return $netTask.Result
    }

    [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime] | Out-Null
    [Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType = WindowsRuntime] | Out-Null
    $script:SessionManager = Await-WinRT ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
    $script:SmtcReady = $true
} catch {
    $script:SmtcReady = $false
}

function Get-ActiveMediaSession {
    if (-not $script:SmtcReady -or $null -eq $script:SessionManager) {
        return $null
    }
    try {
        $sessions = $script:SessionManager.GetSessions()
        foreach ($s in $sessions) {
            $pb = $s.GetPlaybackInfo()
            if ($pb.PlaybackStatus.ToString() -eq "Playing") {
                return $s
            }
        }
        $curr = $script:SessionManager.GetCurrentSession()
        if ($null -ne $curr) { return $curr }
        if ($sessions.Count -gt 0) { return $sessions[0] }
    } catch {}
    return $null
}

$script:LastThumbKey = ""
$script:LastThumbData = $null

function Get-MediaState {
    $session = Get-ActiveMediaSession
    if ($null -eq $session) {
        $script:LastThumbKey = ""
        $script:LastThumbData = $null
        return $null
    }
    try {
        $props = Await-WinRT ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
        $playback = $session.GetPlaybackInfo()
        $status = $playback.PlaybackStatus.ToString()
        $isPlaying = ($status -eq "Playing")

        $trackKey = "$($props.Title)|$($props.Artist)|$($props.AlbumTitle)"
        if ($trackKey -ne $script:LastThumbKey) {
            $script:LastThumbKey = $trackKey
            $script:LastThumbData = $null
            if ($null -ne $props.Thumbnail) {
                try {
                    $stream = Await-WinRT ($props.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
                    $size = [uint32]$stream.Size
                    if ($size -gt 0 -and $size -lt 524288) {
                        $reader = New-Object Windows.Storage.Streams.DataReader($stream.GetInputStreamAt(0))
                        $bytesLoaded = Await-WinRT ($reader.LoadAsync($size)) ([uint32])
                        $bytes = New-Object byte[] $bytesLoaded
                        $reader.ReadBytes($bytes)
                        $script:LastThumbData = "data:image/png;base64," + [Convert]::ToBase64String($bytes)
                        $reader.Dispose()
                    }
                    $stream.Dispose()
                } catch {}
            }
        }

        $posSec = $null
        $durSec = $null
        try {
            $tl = $session.GetTimelineProperties()
            if ($null -ne $tl -and $tl.EndTime.TotalSeconds -gt 0) {
                $posSec = [math]::Max(0, [math]::Round($tl.Position.TotalSeconds))
                $durSec = [math]::Round($tl.EndTime.TotalSeconds)
            }
        } catch {}

        $controls = $playback.Controls
        return @{
            title = $props.Title
            artist = $props.Artist
            album = $props.AlbumTitle
            appId = $session.SourceAppUserModelId
            isPlaying = $isPlaying
            status = $status
            thumbnail = $script:LastThumbData
            positionSec = $posSec
            durationSec = $durSec
            canNext = [bool]$controls.IsNextEnabled
            canPrev = [bool]$controls.IsPreviousEnabled
            canSeek = [bool]$controls.IsPlaybackPositionEnabled
        }
    } catch {
        return $null
    }
}

function Get-AudioState {
    return @{
        volume = [AudioHelper]::GetVolume()
        muted = [AudioHelper]::GetMute()
    }
}

function Get-NetBytes {
    $rx = [int64]0
    $tx = [int64]0
    try {
        $nics = [System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()
        foreach ($nic in $nics) {
            if ($nic.OperationalStatus -eq [System.Net.NetworkInformation.OperationalStatus]::Up -and
                $nic.NetworkInterfaceType -ne [System.Net.NetworkInformation.NetworkInterfaceType]::Loopback -and
                $nic.NetworkInterfaceType -ne [System.Net.NetworkInformation.NetworkInterfaceType]::Tunnel) {
                $stats = $nic.GetIPv4Statistics()
                $rx += $stats.BytesReceived
                $tx += $stats.BytesSent
            }
        }
    } catch {}
    return @{ rx = $rx; tx = $tx }
}

# Signal ready
@{ type = "ready"; smtc = $script:SmtcReady } | ConvertTo-Json -Compress | Write-Output

# Read commands from stdin
while ($null -ne ($line = [Console]::In.ReadLine())) {
    if ([string]::IsNullOrWhiteSpace($line)) { continue }
    try {
        $cmd = $line | ConvertFrom-Json
        switch ($cmd.action) {
            "poll" {
                $appsList = $null
                if ($cmd.includeApps -eq $true) {
                    $appsList = [WinApi]::GetOpenWindows()
                }
                $payload = @{
                    type = "state"
                    audio = Get-AudioState
                    net = Get-NetBytes
                    isFullscreen = [WinApi]::IsForegroundFullscreen()
                    media = Get-MediaState
                    apps = $appsList
                }
                $payload | ConvertTo-Json -Depth 5 -Compress | Write-Output
            }
            "media-toggle" {
                $ok = $false
                try {
                    $s = Get-ActiveMediaSession
                    if ($null -ne $s) {
                        $ok = Await-WinRT ($s.TryTogglePlayPauseAsync()) ([bool])
                    }
                } catch {}
                if (-not $ok) { [WinApi]::SendMediaKey(0xB3) }
            }
            "media-next" {
                $ok = $false
                try {
                    $s = Get-ActiveMediaSession
                    if ($null -ne $s) {
                        $c = $s.GetPlaybackInfo().Controls
                        if ($c.IsNextEnabled) {
                            $ok = Await-WinRT ($s.TrySkipNextAsync()) ([bool])
                        } elseif ($c.IsPlaybackPositionEnabled) {
                            $tl = $s.GetTimelineProperties()
                            $targetSec = $tl.Position.TotalSeconds + 10
                            if ($tl.EndTime.TotalSeconds -gt 0) {
                                $targetSec = [math]::Min($tl.EndTime.TotalSeconds, $targetSec)
                            }
                            $ok = Await-WinRT ($s.TryChangePlaybackPositionAsync([long]($targetSec * 10000000))) ([bool])
                        }
                    }
                } catch {}
                if (-not $ok) { [WinApi]::SendMediaKey(0xB0) }
            }
            "media-prev" {
                $ok = $false
                try {
                    $s = Get-ActiveMediaSession
                    if ($null -ne $s) {
                        $c = $s.GetPlaybackInfo().Controls
                        if ($c.IsPreviousEnabled) {
                            $ok = Await-WinRT ($s.TrySkipPreviousAsync()) ([bool])
                        } elseif ($c.IsPlaybackPositionEnabled) {
                            $tl = $s.GetTimelineProperties()
                            $targetSec = [math]::Max(0, $tl.Position.TotalSeconds - 10)
                            $ok = Await-WinRT ($s.TryChangePlaybackPositionAsync([long]($targetSec * 10000000))) ([bool])
                        }
                    }
                } catch {}
                if (-not $ok) { [WinApi]::SendMediaKey(0xB1) }
            }
            "media-seek" {
                try {
                    $s = Get-ActiveMediaSession
                    if ($null -ne $s) {
                        $ticks = [long]([math]::Max(0, [double]$cmd.seconds) * 10000000)
                        Await-WinRT ($s.TryChangePlaybackPositionAsync($ticks)) ([bool]) | Out-Null
                    }
                } catch {}
            }
            "focus-app" {
                [WinApi]::FocusWindow([long]$cmd.hwnd)
            }
            "set-volume" {
                [AudioHelper]::SetVolume([int]$cmd.value)
            }
            "toggle-mute" {
                [AudioHelper]::ToggleMute()
            }
            "quick-action" {
                switch ($cmd.name) {
                    "screenshot" { Start-Process "ms-screenclip:" }
                    "bluetooth"  { Start-Process "ms-settings:bluetooth" }
                    "lock"       { [WinApi]::LockWorkStation() | Out-Null }
                }
            }
        }
    } catch {
        @{ type = "error"; message = $_.Exception.Message } | ConvertTo-Json -Compress | Write-Output
    }
}
