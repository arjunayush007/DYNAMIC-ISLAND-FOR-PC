const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("islandApi", {
  onState: (callback) => ipcRenderer.on("island:state", (_event, data) => callback(data)),
  onTogglePin: (callback) => ipcRenderer.on("island:toggle-pin", () => callback()),
  setHover: (over) => ipcRenderer.send("island:hover", over),
  setFocusable: (focusable) => ipcRenderer.send("island:set-focusable", focusable),
  setExpandedState: (expanded) => ipcRenderer.send("island:set-expanded-state", expanded),
  setPinnedState: (pinned) => ipcRenderer.send("island:set-pinned", pinned),
  mediaToggle: () => ipcRenderer.send("island:media-toggle"),
  mediaNext: () => ipcRenderer.send("island:media-next"),
  mediaPrev: () => ipcRenderer.send("island:media-prev"),
  mediaSeek: (seconds) => ipcRenderer.send("island:media-seek", seconds),
  focusApp: (hwnd) => ipcRenderer.send("island:focus-app", hwnd),
  setVolume: (value) => ipcRenderer.send("island:set-volume", value),
  toggleMute: () => ipcRenderer.send("island:toggle-mute"),
  quickAction: (name) => ipcRenderer.send("island:quick-action", name),
  copyClip: (text) => ipcRenderer.send("island:copy-clip", text),
  sendAgent: (agentId, prompt) => ipcRenderer.invoke("island:send-agent", { agentId, prompt }),
  getDisplays: () => ipcRenderer.invoke("island:get-displays"),
  getSettings: () => ipcRenderer.invoke("island:get-settings"),
  saveSettings: (settings) => ipcRenderer.invoke("island:save-settings", settings),
  quit: () => ipcRenderer.send("island:quit"),
});
