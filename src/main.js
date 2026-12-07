const {
  app,
  BrowserWindow,
  ipcMain,
  screen,
  clipboard,
  Tray,
  Menu,
  nativeImage,
  globalShortcut,
} = require("electron");
const path = require("path");
const fs = require("fs");
const os = require("os");
const { spawn } = require("child_process");
const { AgentBridge } = require("./agent-bridge");

// Single-instance lock
if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

const WINDOW_WIDTH = 740;
const WINDOW_HEIGHT = 580;
const TOP_OFFSET = 8;

let mainWindow = null;
let tray = null;
let psBridge = null;
let agentBridge = null;
let pollTimer = null;
let watchdogTimer = null;
let isQuitting = false;
let isExpanded = false;
let isPinned = false;
let isHiddenFullscreen = false;
let pollCount = 0;
let prevCpuSample = null;
let prevNetSample = null;
let clipboardHistory = [];

let settings = {
  displayId: null,
  autoHideFullscreen: true,
  pillBadge: "cpu", // "cpu" | "clock" | "net"
};

let lastState = {
  stats: {},
  media: null,
  apps: [],
  agents: [],
  clipboard: [],
  settings,
};

function getSettingsPath() {
  return path.join(app.getPath("userData"), "settings.json");
}

function loadSettings() {
  try {
    const raw = fs.readFileSync(getSettingsPath(), "utf8");
    const parsed = JSON.parse(raw);
    settings = { ...settings, ...parsed };
    lastState.settings = settings;
  } catch {
    // Use defaults
  }
}

function persistSettings() {
  try {
    fs.writeFileSync(getSettingsPath(), JSON.stringify(settings, null, 2), "utf8");
  } catch {
    // Ignore write failures
  }
}

function sampleSystemStats() {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    idle += cpu.times.idle;
    total +=
      cpu.times.user +
      cpu.times.nice +
      cpu.times.sys +
      cpu.times.irq +
      cpu.times.idle;
  }

  let cpuPercent = 0;
  if (prevCpuSample) {
    const idleDiff = idle - prevCpuSample.idle;
    const totalDiff = total - prevCpuSample.total;
    if (totalDiff > 0) {
      cpuPercent = Math.round((1 - idleDiff / totalDiff) * 100);
    }
  }
  prevCpuSample = { idle, total };

  const totalBytes = os.totalmem();
  const freeBytes = os.freemem();
  const usedBytes = totalBytes - freeBytes;
  const ramUsedGb = Math.round((usedBytes / 1073741824) * 10) / 10;
  const ramTotalGb = Math.round((totalBytes / 1073741824) * 10) / 10;
  const ramPercent = Math.round((usedBytes / totalBytes) * 100);

  return {
    cpu: Math.max(0, Math.min(100, cpuPercent)),
    ramUsedGb,
    ramTotalGb,
    ramPercent,
  };
}

function sampleNetSpeed(net) {
  if (!net || typeof net.rx !== "number" || typeof net.tx !== "number") {
    return { downBps: 0, upBps: 0 };
  }
  const now = Date.now();
  let downBps = 0;
  let upBps = 0;
  if (prevNetSample && now > prevNetSample.ts) {
    const dt = (now - prevNetSample.ts) / 1000;
    if (net.rx >= prevNetSample.rx) {
      downBps = Math.round((net.rx - prevNetSample.rx) / dt);
    }
    if (net.tx >= prevNetSample.tx) {
      upBps = Math.round((net.tx - prevNetSample.tx) / dt);
    }
  }
  prevNetSample = { rx: net.rx, tx: net.tx, ts: now };
  return { downBps, upBps };
}

function sampleClipboard() {
  try {
    const text = clipboard.readText();
    if (!text) return;
    const clean = text.trim();
    if (!clean || clean.length > 4000) return;
    if (clipboardHistory[0] === clean) return;
    clipboardHistory = [clean, ...clipboardHistory.filter((item) => item !== clean)].slice(0, 5);
  } catch {
    // Ignore clipboard read errors
  }
}

function getTargetDisplay() {
  const all = screen.getAllDisplays();
  if (settings.displayId !== null && settings.displayId !== undefined) {
    const match = all.find((d) => d.id === settings.displayId);
    if (match) return match;
  }
  return screen.getPrimaryDisplay();
}

function getCenteredBounds() {
  const display = getTargetDisplay();
  const { x, y, width: screenW } = display.bounds;
  return {
    x: Math.round(x + (screenW - WINDOW_WIDTH) / 2),
    y: y + TOP_OFFSET,
    width: WINDOW_WIDTH,
    height: WINDOW_HEIGHT,
  };
}

function recenterWindow() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setBounds(getCenteredBounds(), false);
  }
}

function updateFullscreenVisibility(isFullscreen) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const shouldHide = Boolean(isFullscreen && settings.autoHideFullscreen && !isPinned);
  if (shouldHide !== isHiddenFullscreen) {
    isHiddenFullscreen = shouldHide;
    if (shouldHide) {
      mainWindow.setIgnoreMouseEvents(true, { forward: true });
      mainWindow.hide();
    } else {
      mainWindow.showInactive();
    }
  }
}

function createWindow() {
  const bounds = getCenteredBounds();
  mainWindow = new BrowserWindow({
    ...bounds,
    title: "Windows Dynamic Island",
    frame: false,
    thickFrame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    focusable: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.setAlwaysOnTop(true, "screen-saver");
  mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  mainWindow.setIgnoreMouseEvents(true, { forward: true });
  mainWindow.loadFile(path.join(__dirname, "index.html"));

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

function createTray() {
  const iconDataUrl =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAPklEQVQ4T2NkYGD4z0ABYBw1gGE0DBhGwwCsgP///z9mJMYwMjIyMDD8J9YARkZGRgYGhn9EGsDIyMjAAABJ4QkV2gY3WQAAAABJRU5ErkJggg==";
  const icon = nativeImage.createFromDataURL(iconDataUrl);
  tray = new Tray(icon);
  tray.setToolTip("Windows Dynamic Island (Ctrl+Shift+Space)");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: "Toggle Pin Island (Ctrl+Shift+Space)",
        click: () => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send("island:toggle-pin");
          }
        },
      },
      {
        label: "Re-center Island",
        click: recenterWindow,
      },
      { type: "separator" },
      {
        label: "Quit Dynamic Island",
        click: () => app.quit(),
      },
    ])
  );
}

function scheduleNextPoll(delayMs = 1500) {
  clearTimeout(pollTimer);
  clearTimeout(watchdogTimer);
  if (isQuitting) return;

  pollTimer = setTimeout(() => {
    pollCount += 1;
    const includeApps = isExpanded || pollCount % 3 === 1;
    sendBridgeCommand({ action: "poll", includeApps });

    watchdogTimer = setTimeout(() => {
      scheduleNextPoll(1500);
    }, 5000);
  }, delayMs);
}

function startWinBridge() {
  if (isQuitting) return;
  const scriptPath = path
    .join(__dirname, "win-bridge.ps1")
    .replace("app.asar", "app.asar.unpacked");
  psBridge = spawn(
    "powershell.exe",
    ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", scriptPath],
    {
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
    }
  );

  let buffer = "";
  psBridge.stdout.on("data", (chunk) => {
    buffer += chunk.toString();
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || "";

    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const msg = JSON.parse(line);
        if (msg.type === "ready") {
          scheduleNextPoll(100);
        } else if (msg.type === "state") {
          const nodeStats = sampleSystemStats();
          const netStats = sampleNetSpeed(msg.net);
          const audio = msg.audio || {};
          sampleClipboard();
          updateFullscreenVisibility(msg.isFullscreen);

          lastState.stats = {
            ...nodeStats,
            ...netStats,
            volume: typeof audio.volume === "number" ? audio.volume : lastState.stats.volume,
            muted: typeof audio.muted === "boolean" ? audio.muted : lastState.stats.muted,
          };
          lastState.media = msg.media || null;
          lastState.clipboard = clipboardHistory;
          lastState.settings = settings;
          if (Array.isArray(msg.apps)) {
            lastState.apps = msg.apps;
          }
          if (agentBridge) {
            agentBridge.updateFromOpenApps(lastState.apps);
            lastState.agents = agentBridge.getAgentsList();
          }
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send("island:state", lastState);
          }
          scheduleNextPoll(1500);
        }
      } catch {
        // Ignore malformed lines
      }
    }
  });

  psBridge.on("exit", () => {
    clearTimeout(pollTimer);
    clearTimeout(watchdogTimer);
    if (!isQuitting) {
      setTimeout(startWinBridge, 2000);
    }
  });
}

function sendBridgeCommand(obj) {
  if (psBridge && psBridge.stdin && !psBridge.stdin.destroyed) {
    psBridge.stdin.write(JSON.stringify(obj) + "\n");
  }
}

function setupIpc() {
  ipcMain.on("island:hover", (_event, over) => {
    if (!mainWindow || mainWindow.isDestroyed() || isHiddenFullscreen) return;
    mainWindow.setIgnoreMouseEvents(!over, { forward: true });
  });

  ipcMain.on("island:set-focusable", (_event, focusable) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.setFocusable(Boolean(focusable));
    if (focusable) {
      mainWindow.focus();
    }
  });

  ipcMain.on("island:set-expanded-state", (_event, expanded) => {
    isExpanded = Boolean(expanded);
    if (isExpanded) {
      sendBridgeCommand({ action: "poll", includeApps: true });
    }
  });

  ipcMain.on("island:set-pinned", (_event, pinned) => {
    isPinned = Boolean(pinned);
    if (isPinned) updateFullscreenVisibility(false);
  });

  ipcMain.on("island:media-toggle", () => sendBridgeCommand({ action: "media-toggle" }));
  ipcMain.on("island:media-next", () => sendBridgeCommand({ action: "media-next" }));
  ipcMain.on("island:media-prev", () => sendBridgeCommand({ action: "media-prev" }));
  ipcMain.on("island:media-seek", (_e, seconds) => sendBridgeCommand({ action: "media-seek", seconds }));
  ipcMain.on("island:focus-app", (_e, hwnd) => sendBridgeCommand({ action: "focus-app", hwnd }));
  ipcMain.on("island:set-volume", (_e, value) => sendBridgeCommand({ action: "set-volume", value }));
  ipcMain.on("island:toggle-mute", () => sendBridgeCommand({ action: "toggle-mute" }));
  ipcMain.on("island:quick-action", (_e, name) => sendBridgeCommand({ action: "quick-action", name }));

  ipcMain.on("island:copy-clip", (_e, text) => {
    if (typeof text === "string" && text) {
      clipboard.writeText(text);
    }
  });

  ipcMain.handle("island:send-agent", (_e, { agentId, prompt }) => {
    if (!agentBridge) return { ok: false };
    const result = agentBridge.sendMessage(agentId, prompt, (text) => clipboard.writeText(text));
    if (result.mode === "clipboard" && result.openHwnd) {
      sendBridgeCommand({ action: "focus-app", hwnd: result.openHwnd });
    }
    return result;
  });

  ipcMain.handle("island:get-displays", () => {
    const primaryId = screen.getPrimaryDisplay().id;
    return screen.getAllDisplays().map((d, idx) => ({
      id: d.id,
      label: `${d.label || `Display ${idx + 1}`} (${d.bounds.width}×${d.bounds.height})${d.id === primaryId ? " • Primary" : ""}`,
      primary: d.id === primaryId,
    }));
  });

  ipcMain.handle("island:get-settings", () => settings);

  ipcMain.handle("island:save-settings", (_e, next) => {
    settings = { ...settings, ...(next || {}) };
    persistSettings();
    lastState.settings = settings;
    recenterWindow();
    if (!settings.autoHideFullscreen) {
      updateFullscreenVisibility(false);
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("island:state", lastState);
    }
    return settings;
  });

  ipcMain.on("island:quit", () => app.quit());
}

app.whenReady().then(() => {
  loadSettings();
  sampleSystemStats();

  agentBridge = new AgentBridge(47890);
  agentBridge.on("update", (agents) => {
    lastState.agents = agents;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("island:state", lastState);
    }
  });

  createWindow();
  createTray();
  setupIpc();
  startWinBridge();

  screen.on("display-metrics-changed", recenterWindow);
  screen.on("display-added", recenterWindow);
  screen.on("display-removed", recenterWindow);

  globalShortcut.register("CommandOrControl+Shift+Space", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("island:toggle-pin");
    }
  });
});

app.on("second-instance", () => {
  recenterWindow();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("island:toggle-pin");
  }
});

app.on("before-quit", () => {
  isQuitting = true;
  clearTimeout(pollTimer);
  clearTimeout(watchdogTimer);
  globalShortcut.unregisterAll();
  if (psBridge) psBridge.kill();
  if (agentBridge) agentBridge.close();
});

app.on("window-all-closed", () => {
  app.quit();
});
