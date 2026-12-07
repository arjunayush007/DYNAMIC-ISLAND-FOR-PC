# Windows Dynamic Island

A sleek, dark Dynamic Island widget for Windows 11 built with Electron and a persistent PowerShell/WinRT bridge.

## Features
- **Collapsed Pill & Springy Morph:** Sits centered at the top of your screen with click-through transparent margins; expands smoothly on hover, pin (`📌`), or `Ctrl+Shift+Space` (`Esc` to collapse).
- **Live-Activity Peeks:** Briefly peeks on track changes, volume/mute changes, charger plug/unplug, focus timer completion, and AI agent completion.
- **Media Controls (SMTC) & Seek:** Detects Spotify, Brave, Chrome, Edge, YouTube Music, etc., with cached album art, animated waveform, source app badge, clickable timeline seek bar, and smart ±10s seek fallback when Next/Previous isn't supported.
- **System Monitor & Quick Actions:** Live CPU %, RAM usage, Battery %, Download/Upload network speed, Master Volume slider, Mute toggle, plus one-click **Snipping Tool (`✂`)**, **Bluetooth Settings (`ᛒ`)**, and **Lock PC (`🔒`)**.
- **Focus / Pomodoro Timer:** Built-in `5m`, `15m`, and `25m` presets with live countdown in the collapsed pill.
- **Mini Clipboard History:** Saves your last 5 copied text snippets as clickable chips.
- **Open Apps Switcher:** Lists open desktop windows—click any chip to bring that app immediately to the foreground.
- **Auto-Hide in Fullscreen:** Automatically hides over fullscreen videos and games.
- **Settings Panel (`⚙`):** Pick your target monitor, choose the collapsed pill badge (`CPU %`, `Clock`, or `Net Speed`), and toggle fullscreen auto-hide.
- **AI Agents Panel (`Antigravity`, `Claude`, `Codex`):**
  - Streams live output from `claude` CLI (`--output-format stream-json`), runs `codex` CLI safely via `stdin`, or copies the prompt and focuses the open app window.
  - Exposes a local HTTP bridge at `http://127.0.0.1:47890/agent/update` so local scripts can push live status/progress:
    ```json
    POST http://127.0.0.1:47890/agent/update
    {
      "id": "jarvis",
      "name": "Jarvis",
      "status": "working",
      "progress": 65,
      "task": "Indexing files..."
    }
    ```

## Download (Windows 11)
Download the latest `Windows-Dynamic-Island-Portable.exe` from the [Releases](https://github.com/arjunayush007/DYNAMIC-ISLAND-FOR-PC/releases) page and double-click to run—no Node.js installation required.

## Setup & Run from Source
```powershell
npm install
npm start
```

### Build Portable `.exe`
```powershell
npm run dist
```
Outputs `dist/Windows-Dynamic-Island-Portable.exe`.

Or double-click `Launch Dynamic Island.vbs` after installing dependencies to launch silently without a terminal window.

## License
MIT
