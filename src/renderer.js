const island = document.getElementById("island");
const settingsBtn = document.getElementById("settingsBtn");
const pinBtn = document.getElementById("pinBtn");
const quitBtn = document.getElementById("quitBtn");

// Collapsed / Peek elements
const pillArt = document.getElementById("pillArt");
const pillMusicIcon = document.getElementById("pillMusicIcon");
const waveform = document.getElementById("waveform");
const pillTrack = document.getElementById("pillTrack");
const pillPeekSub = document.getElementById("pillPeekSub");
const pillTimerBadge = document.getElementById("pillTimerBadge");
const pillStatBadge = document.getElementById("pillStatBadge");
const pillAgentDot = document.getElementById("pillAgentDot");
const pillBattery = document.getElementById("pillBattery");

// Expanded media
const expArt = document.getElementById("expArt");
const expArtPlaceholder = document.getElementById("expArtPlaceholder");
const expTitle = document.getElementById("expTitle");
const expMediaApp = document.getElementById("expMediaApp");
const expArtist = document.getElementById("expArtist");
const mediaTimeline = document.getElementById("mediaTimeline");
const mediaPos = document.getElementById("mediaPos");
const mediaDur = document.getElementById("mediaDur");
const mediaProgressFill = document.getElementById("mediaProgressFill");
const playBtn = document.getElementById("playBtn");
const prevBtn = document.getElementById("prevBtn");
const nextBtn = document.getElementById("nextBtn");

// System & Quick Actions
const expCpu = document.getElementById("expCpu");
const expRam = document.getElementById("expRam");
const expMemPct = document.getElementById("expMemPct");
const expBat = document.getElementById("expBat");
const netDown = document.getElementById("netDown");
const netUp = document.getElementById("netUp");
const snipBtn = document.getElementById("snipBtn");
const btBtn = document.getElementById("btBtn");
const lockBtn = document.getElementById("lockBtn");
const muteBtn = document.getElementById("muteBtn");
const volumeSlider = document.getElementById("volumeSlider");
const volumeVal = document.getElementById("volumeVal");

// Focus Timer & Clipboard
const timerDisplay = document.getElementById("timerDisplay");
const timerToggleBtn = document.getElementById("timerToggleBtn");
const timerResetBtn = document.getElementById("timerResetBtn");
const presetBtns = document.querySelectorAll(".preset-btn");
const clipCount = document.getElementById("clipCount");
const clipStrip = document.getElementById("clipStrip");

// Apps & Agents
const appsCount = document.getElementById("appsCount");
const appsStrip = document.getElementById("appsStrip");
const agentsList = document.getElementById("agentsList");
const replyWrap = document.getElementById("replyWrap");
const replyBox = document.getElementById("replyBox");
const clearReplyBtn = document.getElementById("clearReplyBtn");
const agentForm = document.getElementById("agentForm");
const agentSelect = document.getElementById("agentSelect");
const agentInput = document.getElementById("agentInput");

// Settings
const settingsOverlay = document.getElementById("settingsOverlay");
const closeSettingsBtn = document.getElementById("closeSettingsBtn");
const displaySelect = document.getElementById("displaySelect");
const badgeSelect = document.getElementById("badgeSelect");
const autoHideToggle = document.getElementById("autoHideToggle");

let isPinned = false;
let isHovering = false;
let isInputFocused = false;
let hoverIntentTimer = null;
let collapseTimer = null;
let peekTimer = null;
let selectedAgentId = "antigravity";

let lastThumbSrc = null;
let lastTrackKey = "";
let lastAppsKey = "";
let lastAgentsKey = "";
let lastClipsKey = "";
let lastVolume = null;
let lastMuted = null;
let prevAgentStatuses = new Map();
let dismissedReplies = new Map();
let latestState = { stats: {}, media: null, apps: [], agents: [], clipboard: [], settings: {} };

// Focus Timer state
let timerDurationSec = 25 * 60;
let timerRemainingSec = 25 * 60;
let timerRunning = false;
let timerInterval = null;

// Battery via Chromium Battery Status API
let batteryState = { level: null, charging: false };
let prevCharging = null;
if (navigator.getBattery) {
  navigator.getBattery().then((bat) => {
    const syncBattery = () => {
      batteryState.level = Math.round(bat.level * 100);
      batteryState.charging = Boolean(bat.charging);
      if (prevCharging !== null && prevCharging !== batteryState.charging) {
        triggerPeek(batteryState.charging ? "Charger Connected ⚡" : "On Battery", `${batteryState.level}%`);
      }
      prevCharging = batteryState.charging;
      renderBattery();
    };
    syncBattery();
    bat.addEventListener("levelchange", syncBattery);
    bat.addEventListener("chargingchange", syncBattery);
  }).catch(() => {});
}

function renderBattery() {
  if (typeof batteryState.level === "number") {
    const batStr = `${batteryState.charging ? "⚡" : ""}${batteryState.level}%`;
    pillBattery.textContent = batStr;
    expBat.textContent = batStr;
  } else {
    pillBattery.textContent = "AC";
    expBat.textContent = "AC";
  }
}

function formatTime(sec) {
  if (typeof sec !== "number" || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function formatSpeed(bps) {
  if (typeof bps !== "number" || bps <= 0) return "0K";
  if (bps < 1024 * 1024) return `${Math.round(bps / 1024)}K`;
  return `${(bps / (1024 * 1024)).toFixed(1)}M`;
}

// Focus Timer logic
function syncTimerUI() {
  const formatted = formatTime(timerRemainingSec);
  timerDisplay.textContent = formatted;
  if (timerRunning || timerRemainingSec !== timerDurationSec) {
    pillTimerBadge.textContent = `⏱ ${formatted}`;
    pillTimerBadge.classList.remove("hidden");
  } else {
    pillTimerBadge.classList.add("hidden");
  }
  timerToggleBtn.textContent = timerRunning ? "Pause" : "Start";
}

function startTimer() {
  if (timerRunning) return;
  timerRunning = true;
  syncTimerUI();
  timerInterval = setInterval(() => {
    if (timerRemainingSec > 0) {
      timerRemainingSec -= 1;
      syncTimerUI();
    } else {
      pauseTimer();
      timerRemainingSec = timerDurationSec;
      syncTimerUI();
      triggerPeek("Focus Timer Complete!", "Time for a break");
    }
  }, 1000);
}

function pauseTimer() {
  timerRunning = false;
  clearInterval(timerInterval);
  timerInterval = null;
  syncTimerUI();
}

presetBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    presetBtns.forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    pauseTimer();
    timerDurationSec = Number(btn.dataset.mins) * 60;
    timerRemainingSec = timerDurationSec;
    syncTimerUI();
  });
});

timerToggleBtn.addEventListener("click", () => {
  if (timerRunning) pauseTimer();
  else startTimer();
});

timerResetBtn.addEventListener("click", () => {
  pauseTimer();
  timerRemainingSec = timerDurationSec;
  syncTimerUI();
});

function setExpanded(expanded) {
  clearTimeout(collapseTimer);
  if (expanded) {
    clearTimeout(peekTimer);
    island.classList.remove("collapsed", "peeking");
    island.classList.add("expanded");
    window.islandApi.setExpandedState(true);
  } else {
    if (isPinned || isInputFocused) return;
    settingsOverlay.classList.add("hidden");
    island.classList.remove("expanded", "peeking");
    island.classList.add("collapsed");
    window.islandApi.setExpandedState(false);
  }
}

function triggerPeek(title, sub = "") {
  if (island.classList.contains("expanded") || isPinned) return;
  clearTimeout(peekTimer);
  if (title) pillTrack.textContent = title;
  pillPeekSub.textContent = sub;
  island.classList.remove("collapsed");
  island.classList.add("peeking");
  peekTimer = setTimeout(() => {
    if (!island.classList.contains("expanded")) {
      island.classList.remove("peeking");
      island.classList.add("collapsed");
      pillPeekSub.textContent = "";
      const m = latestState.media;
      pillTrack.textContent = m && m.title ? m.title : "No Media";
    }
  }, 2400);
}

island.addEventListener("mouseenter", () => {
  isHovering = true;
  window.islandApi.setHover(true);
  clearTimeout(collapseTimer);
  clearTimeout(hoverIntentTimer);
  hoverIntentTimer = setTimeout(() => {
    if (isHovering) setExpanded(true);
  }, 85);
});

island.addEventListener("mouseleave", () => {
  isHovering = false;
  clearTimeout(hoverIntentTimer);
  window.islandApi.setHover(false);
  collapseTimer = setTimeout(() => setExpanded(false), 220);
});

// Focus management for inputs/selects
function enableFocus() {
  window.islandApi.setFocusable(true);
}
[agentInput, agentSelect, displaySelect, badgeSelect].forEach((el) => {
  el.addEventListener("pointerdown", enableFocus);
});
agentInput.addEventListener("focus", () => {
  isInputFocused = true;
  enableFocus();
});
agentInput.addEventListener("blur", () => {
  isInputFocused = false;
  window.islandApi.setFocusable(false);
  if (!isHovering && !isPinned) {
    collapseTimer = setTimeout(() => setExpanded(false), 180);
  }
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    isPinned = false;
    isInputFocused = false;
    agentInput.blur();
    pinBtn.classList.remove("active");
    window.islandApi.setPinnedState(false);
    window.islandApi.setFocusable(false);
    setExpanded(false);
  }
});

function setPinned(val) {
  isPinned = val;
  pinBtn.classList.toggle("active", isPinned);
  window.islandApi.setPinnedState(isPinned);
  if (isPinned) setExpanded(true);
  else if (!isHovering) setExpanded(false);
}

pinBtn.addEventListener("click", () => setPinned(!isPinned));
window.islandApi.onTogglePin(() => setPinned(!isPinned));
quitBtn.addEventListener("click", () => window.islandApi.quit());

// Settings overlay
settingsBtn.addEventListener("click", async () => {
  const [displays, curSettings] = await Promise.all([
    window.islandApi.getDisplays(),
    window.islandApi.getSettings(),
  ]);
  displaySelect.innerHTML = "";
  for (const d of displays) {
    const opt = document.createElement("option");
    opt.value = d.id;
    opt.textContent = d.label;
    displaySelect.appendChild(opt);
  }
  if (curSettings.displayId !== null && curSettings.displayId !== undefined) {
    displaySelect.value = String(curSettings.displayId);
  }
  badgeSelect.value = curSettings.pillBadge || "cpu";
  autoHideToggle.checked = curSettings.autoHideFullscreen !== false;
  settingsOverlay.classList.remove("hidden");
});

closeSettingsBtn.addEventListener("click", () => {
  settingsOverlay.classList.add("hidden");
});

displaySelect.addEventListener("change", () => {
  window.islandApi.saveSettings({ displayId: Number(displaySelect.value) });
});
badgeSelect.addEventListener("change", () => {
  window.islandApi.saveSettings({ pillBadge: badgeSelect.value });
});
autoHideToggle.addEventListener("change", () => {
  window.islandApi.saveSettings({ autoHideFullscreen: autoHideToggle.checked });
});

// Media & Timeline
playBtn.addEventListener("click", () => window.islandApi.mediaToggle());
prevBtn.addEventListener("click", () => window.islandApi.mediaPrev());
nextBtn.addEventListener("click", () => window.islandApi.mediaNext());

const timelineTrack = mediaTimeline.querySelector(".timeline-track");
timelineTrack.addEventListener("click", (e) => {
  const m = latestState.media;
  if (!m || !m.durationSec || !m.canSeek) return;
  const rect = timelineTrack.getBoundingClientRect();
  const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
  const targetSec = Math.round(ratio * m.durationSec);
  mediaProgressFill.style.width = `${Math.round(ratio * 100)}%`;
  mediaPos.textContent = formatTime(targetSec);
  window.islandApi.mediaSeek(targetSec);
});

// Quick actions & Volume
snipBtn.addEventListener("click", () => window.islandApi.quickAction("screenshot"));
btBtn.addEventListener("click", () => window.islandApi.quickAction("bluetooth"));
lockBtn.addEventListener("click", () => window.islandApi.quickAction("lock"));
muteBtn.addEventListener("click", () => window.islandApi.toggleMute());
volumeSlider.addEventListener("input", (e) => {
  const val = Number(e.target.value);
  lastVolume = val;
  volumeVal.textContent = `${val}%`;
  window.islandApi.setVolume(val);
});

agentSelect.addEventListener("change", (e) => {
  selectedAgentId = e.target.value;
  updateReplyBox(latestState.agents || []);
  renderAgents(latestState.agents || []);
});

clearReplyBtn.addEventListener("click", () => {
  const active = (latestState.agents || []).find((a) => a.id === selectedAgentId);
  if (active) dismissedReplies.set(active.id, active.lastReply || "");
  replyWrap.classList.add("hidden");
});

agentForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const prompt = agentInput.value.trim();
  if (!prompt) return;
  agentInput.value = "";
  dismissedReplies.delete(selectedAgentId);
  await window.islandApi.sendAgent(selectedAgentId, prompt);
});

function formatAppBadge(appId) {
  if (!appId) return "";
  const lower = appId.toLowerCase();
  if (lower.includes("spotify")) return "Spotify";
  if (lower.includes("brave")) return "Brave";
  if (lower.includes("chrome")) return "Chrome";
  if (lower.includes("msedge") || lower.includes("edge")) return "Edge";
  if (lower.includes("firefox")) return "Firefox";
  if (lower.includes("music")) return "Music";
  const clean = appId.split("!")[0].split(".").pop() || "";
  return clean.replace(/\.exe$/i, "").slice(0, 12);
}

function updateReplyBox(agents) {
  const activeAgent = agents.find((a) => a.id === selectedAgentId);
  if (
    activeAgent &&
    activeAgent.lastReply &&
    dismissedReplies.get(activeAgent.id) !== activeAgent.lastReply
  ) {
    replyBox.textContent = `${activeAgent.name}: ${activeAgent.lastReply}`;
    replyWrap.classList.remove("hidden");
  } else {
    replyWrap.classList.add("hidden");
  }
}

function renderAgents(agents) {
  const sig = JSON.stringify(
    agents.map((a) => [a.id, a.name, a.status, a.progress, a.task, a.id === selectedAgentId])
  );
  if (sig === lastAgentsKey) return;
  lastAgentsKey = sig;

  const existingOpts = Array.from(agentSelect.options).map((o) => o.value).join(",");
  const nextOpts = agents.map((a) => a.id).join(",");
  if (existingOpts !== nextOpts) {
    agentSelect.innerHTML = "";
    for (const a of agents) {
      const opt = document.createElement("option");
      opt.value = a.id;
      opt.textContent = a.name;
      agentSelect.appendChild(opt);
    }
    agentSelect.value = selectedAgentId;
  }

  agentsList.innerHTML = "";
  for (const agent of agents) {
    const card = document.createElement("div");
    card.className = `agent-item ${agent.id === selectedAgentId ? "selected" : ""}`;
    card.innerHTML = `
      <div class="agent-head">
        <span>${escapeHtml(agent.name)}</span>
        <span class="agent-dot ${escapeHtml(agent.status)}"></span>
      </div>
      <div class="agent-task">${escapeHtml(agent.task || "Ready")}</div>
      <div class="progress-track">
        <div class="progress-fill" style="width:${agent.progress || 0}%"></div>
      </div>
    `;
    card.addEventListener("click", () => {
      selectedAgentId = agent.id;
      agentSelect.value = agent.id;
      lastAgentsKey = "";
      renderAgents(agents);
      updateReplyBox(agents);
    });
    agentsList.appendChild(card);
  }
}

function renderApps(apps) {
  appsCount.textContent = apps.length;
  const sig = apps.slice(0, 14).map((a) => `${a.hwnd}:${a.process}:${a.title}`).join("|");
  if (sig === lastAppsKey) return;
  lastAppsKey = sig;

  appsStrip.innerHTML = "";
  if (apps.length === 0) {
    appsStrip.innerHTML = '<span class="empty-hint">No other open windows</span>';
    return;
  }
  for (const app of apps.slice(0, 14)) {
    const btn = document.createElement("button");
    btn.className = "app-chip";
    btn.title = `${app.process}: ${app.title}`;
    btn.innerHTML = `<span>◈</span><span class="app-chip-title">${escapeHtml(app.process || app.title)}</span>`;
    btn.addEventListener("click", () => window.islandApi.focusApp(app.hwnd));
    appsStrip.appendChild(btn);
  }
}

function renderClipboard(items = []) {
  clipCount.textContent = items.length;
  const sig = items.join("\u0000");
  if (sig === lastClipsKey) return;
  lastClipsKey = sig;

  clipStrip.innerHTML = "";
  if (items.length === 0) {
    clipStrip.innerHTML = '<span class="empty-hint">Copy text to save snippets</span>';
    return;
  }
  for (const text of items) {
    const btn = document.createElement("button");
    btn.className = "clip-chip";
    btn.title = text;
    btn.textContent = text.replace(/\s+/g, " ");
    btn.addEventListener("click", () => {
      window.islandApi.copyClip(text);
      btn.textContent = "Copied!";
      setTimeout(() => {
        btn.textContent = text.replace(/\s+/g, " ");
      }, 900);
    });
    clipStrip.appendChild(btn);
  }
}

function renderPillBadge(stats, curSettings) {
  const mode = (curSettings && curSettings.pillBadge) || "cpu";
  if (mode === "clock") {
    const now = new Date();
    pillStatBadge.textContent = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } else if (mode === "net") {
    pillStatBadge.textContent = `↓${formatSpeed(stats.downBps || 0)}`;
  } else {
    pillStatBadge.textContent = `CPU ${stats.cpu ?? "--"}%`;
  }
}

function renderState(state) {
  latestState = state;
  const { stats = {}, media = null, apps = [], agents = [], clipboard = [], settings = {} } = state;

  // Media
  if (media && media.title) {
    const trackKey = `${media.title}|${media.artist || ""}`;
    if (lastTrackKey && trackKey !== lastTrackKey) {
      triggerPeek(media.title, media.artist || "Now Playing");
    }
    lastTrackKey = trackKey;

    if (!island.classList.contains("peeking")) {
      pillTrack.textContent = media.title;
    }
    expTitle.textContent = media.title;
    expArtist.textContent = media.artist || "Playing";
    playBtn.textContent = media.isPlaying ? "⏸" : "▶";
    prevBtn.title = media.canPrev ? "Previous" : media.canSeek ? "Back 10s" : "Previous";
    nextBtn.title = media.canNext ? "Next" : media.canSeek ? "Forward 10s" : "Next";
    waveform.classList.toggle("paused", !media.isPlaying);

    const appBadge = formatAppBadge(media.appId);
    if (appBadge) {
      expMediaApp.textContent = appBadge;
      expMediaApp.classList.remove("hidden");
    } else {
      expMediaApp.classList.add("hidden");
    }

    if (typeof media.durationSec === "number" && media.durationSec > 0) {
      const pct = Math.min(100, Math.round(((media.positionSec || 0) / media.durationSec) * 100));
      mediaPos.textContent = formatTime(media.positionSec || 0);
      mediaDur.textContent = formatTime(media.durationSec);
      mediaProgressFill.style.width = `${pct}%`;
      mediaTimeline.classList.remove("hidden");
    } else {
      mediaTimeline.classList.add("hidden");
    }

    if (media.thumbnail) {
      if (lastThumbSrc !== media.thumbnail) {
        lastThumbSrc = media.thumbnail;
        pillArt.src = media.thumbnail;
        expArt.src = media.thumbnail;
      }
      pillArt.classList.remove("hidden");
      pillMusicIcon.classList.add("hidden");
      expArt.classList.remove("hidden");
      expArtPlaceholder.classList.add("hidden");
    } else {
      lastThumbSrc = null;
      pillArt.classList.add("hidden");
      pillMusicIcon.classList.remove("hidden");
      expArt.classList.add("hidden");
      expArtPlaceholder.classList.remove("hidden");
    }
  } else {
    lastTrackKey = "";
    lastThumbSrc = null;
    if (!island.classList.contains("peeking")) {
      pillTrack.textContent = "No Media";
    }
    waveform.classList.add("paused");
    pillArt.classList.add("hidden");
    pillMusicIcon.classList.remove("hidden");
    expTitle.textContent = "Nothing Playing";
    expArtist.textContent = "Play music in YT Music, Spotify, or Chrome";
    expMediaApp.classList.add("hidden");
    mediaTimeline.classList.add("hidden");
    playBtn.textContent = "▶";
    expArt.classList.add("hidden");
    expArtPlaceholder.classList.remove("hidden");
  }

  // System stats & Volume peeks
  renderPillBadge(stats, settings);
  expCpu.textContent = `${stats.cpu ?? "--"}%`;
  expRam.textContent = stats.ramUsedGb ? `${stats.ramUsedGb}G` : "--";
  expMemPct.textContent = typeof stats.ramPercent === "number" ? `${stats.ramPercent}%` : "--%";
  netDown.textContent = `↓ ${formatSpeed(stats.downBps || 0)}`;
  netUp.textContent = `↑ ${formatSpeed(stats.upBps || 0)}`;
  renderBattery();

  if (typeof stats.volume === "number" && stats.volume >= 0) {
    if (lastVolume !== null && lastVolume !== stats.volume && document.activeElement !== volumeSlider) {
      triggerPeek(`Volume ${stats.volume}%`, stats.muted ? "Muted" : "Audio");
    }
    lastVolume = stats.volume;
    if (document.activeElement !== volumeSlider) {
      volumeSlider.value = stats.volume;
    }
    volumeVal.textContent = `${stats.volume}%`;
  }
  if (typeof stats.muted === "boolean") {
    if (lastMuted !== null && lastMuted !== stats.muted) {
      triggerPeek(stats.muted ? "Audio Muted 🔇" : "Audio Unmuted 🔊", `${stats.volume ?? ""}%`);
    }
    lastMuted = stats.muted;
  }
  muteBtn.textContent = stats.muted ? "🔇" : "🔊";

  // Clipboard & Apps
  renderClipboard(clipboard);
  renderApps(apps);

  // Agents & completion peeks
  for (const a of agents) {
    const prev = prevAgentStatuses.get(a.id);
    if (prev === "working" && a.status === "done") {
      triggerPeek(`${a.name} finished`, a.task || "Completed");
    }
    prevAgentStatuses.set(a.id, a.status);
  }

  const anyWorking = agents.some((a) => a.status === "working");
  const anyDone = agents.some((a) => a.status === "done");
  pillAgentDot.className = `agent-dot ${anyWorking ? "working" : anyDone ? "done" : "idle"}`;

  renderAgents(agents);
  updateReplyBox(agents);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

window.islandApi.onState(renderState);
