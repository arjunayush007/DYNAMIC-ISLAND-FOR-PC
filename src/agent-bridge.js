const http = require("http");
const { spawn, execFile } = require("child_process");
const { EventEmitter } = require("events");

class AgentBridge extends EventEmitter {
  constructor(port = 47890) {
    super();
    this.port = port;
    this.server = null;
    this.cliPaths = {
      claude: null,
      codex: null,
      agy: null,
    };

    this.agents = new Map([
      [
        "antigravity",
        {
          id: "antigravity",
          name: "Antigravity",
          status: "idle",
          progress: 0,
          task: "Ready",
          lastReply: "",
          source: "builtin",
        },
      ],
      [
        "claude",
        {
          id: "claude",
          name: "Claude",
          status: "idle",
          progress: 0,
          task: "Ready",
          lastReply: "",
          source: "builtin",
        },
      ],
      [
        "codex",
        {
          id: "codex",
          name: "Codex",
          status: "idle",
          progress: 0,
          task: "Ready",
          lastReply: "",
          source: "builtin",
        },
      ],
    ]);

    this.detectClis();
    this.startHttpServer();
  }

  detectClis() {
    const checks = [
      { id: "claude", exe: "claude" },
      { id: "codex", exe: "codex" },
      { id: "agy", exe: "agy" },
    ];

    for (const item of checks) {
      execFile("where.exe", [item.exe], { windowsHide: true }, (err, stdout) => {
        const lines = !err && stdout ? stdout.trim().split(/\r?\n/).filter(Boolean) : [];
        // Prefer .exe or .cmd over extensionless bash shims on Windows
        const preferred =
          lines.find((l) => /\.(exe|cmd|bat)$/i.test(l)) || lines[0] || null;
        this.cliPaths[item.id] = preferred;

        const agentKey = item.id === "agy" ? "antigravity" : item.id;
        const agent = this.agents.get(agentKey);
        if (agent && agent.status === "idle") {
          agent.task = preferred ? "CLI ready" : "App / Clipboard mode";
          this.emitUpdate();
        }
      });
    }
  }

  startHttpServer() {
    this.server = http.createServer((req, res) => {
      res.setHeader("Content-Type", "application/json");

      // Block browser cross-origin / same-origin web requests to localhost
      if (req.headers.origin) {
        res.statusCode = 403;
        res.end(JSON.stringify({ ok: false, error: "Forbidden origin" }));
        return;
      }

      if (req.method === "GET" && req.url === "/agents") {
        res.end(JSON.stringify({ agents: this.getAgentsList() }));
        return;
      }

      if (req.method === "POST" && req.url === "/agent/update") {
        let body = "";
        req.on("data", (chunk) => {
          body += chunk;
          if (body.length > 1e6) req.destroy();
        });
        req.on("end", () => {
          try {
            const data = JSON.parse(body || "{}");
            const id = String(data.id || "custom").toLowerCase();
            const existing = this.agents.get(id) || {
              id,
              name: data.name || id,
              status: "idle",
              progress: 0,
              task: "",
              lastReply: "",
              source: "external",
            };
            if (data.name) existing.name = String(data.name);
            if (data.status) existing.status = String(data.status);
            if (typeof data.progress === "number") {
              existing.progress = Math.max(0, Math.min(100, data.progress));
            }
            if (typeof data.task === "string") existing.task = data.task;
            if (typeof data.reply === "string") existing.lastReply = data.reply;

            this.agents.set(id, existing);
            this.emitUpdate();
            res.end(JSON.stringify({ ok: true }));
          } catch (e) {
            res.statusCode = 400;
            res.end(JSON.stringify({ ok: false, error: e.message }));
          }
        });
        return;
      }

      res.statusCode = 404;
      res.end(JSON.stringify({ error: "Not found" }));
    });

    this.server.on("error", () => {
      // Port may already be in use; ignore gracefully
    });
    this.server.listen(this.port, "127.0.0.1");
  }

  updateFromOpenApps(apps = []) {
    const aiMatchers = [
      { id: "antigravity", match: /antigravity/i },
      { id: "claude", match: /claude/i },
      { id: "codex", match: /codex|chatgpt|openai/i },
    ];

    for (const matcher of aiMatchers) {
      const agent = this.agents.get(matcher.id);
      if (!agent) continue;
      const openWin = apps.find(
        (a) => matcher.match.test(a.title || "") || matcher.match.test(a.process || "")
      );
      agent.openHwnd = openWin ? openWin.hwnd : null;
      agent.openTitle = openWin ? openWin.title : null;
    }
  }

  spawnSafe(cliPath, fixedArgs, stdinText) {
    const isCmdScript = /\.(cmd|bat)$/i.test(cliPath);
    const exe = isCmdScript ? (process.env.ComSpec || "cmd.exe") : cliPath;
    const args = isCmdScript ? ["/d", "/c", cliPath, ...fixedArgs] : fixedArgs;

    const child = spawn(exe, args, {
      windowsHide: true,
      shell: false,
      stdio: ["pipe", "pipe", "pipe"],
    });

    if (typeof stdinText === "string" && child.stdin) {
      child.stdin.write(stdinText);
      child.stdin.end();
    }
    return child;
  }

  sendMessage(agentId, prompt, clipboardWriteFn) {
    const id = String(agentId || "claude").toLowerCase();
    const agent = this.agents.get(id);
    if (!agent || !prompt || !prompt.trim()) {
      return { ok: false, mode: "invalid" };
    }

    const cleanPrompt = prompt.trim();
    const cliKey = id === "antigravity" ? "agy" : id;
    const cliPath = this.cliPaths[cliKey];

    // Antigravity (`agy`) is an IDE launcher, so use clipboard + focus window
    if (!cliPath || cliKey === "agy") {
      if (clipboardWriteFn) clipboardWriteFn(cleanPrompt);
      agent.task = "Prompt copied to clipboard";
      agent.lastReply = `Copied to clipboard for ${agent.name}. Focus its window and paste.`;
      this.emitUpdate();
      return {
        ok: true,
        mode: "clipboard",
        openHwnd: agent.openHwnd || null,
      };
    }

    // Run CLI in background without shell interpolation (prompt passed via stdin)
    agent.status = "working";
    agent.progress = 35;
    agent.task = `Running: ${cleanPrompt.slice(0, 38)}${cleanPrompt.length > 38 ? "..." : ""}`;
    agent.lastReply = "";
    this.emitUpdate();

    let fixedArgs = [];
    const isClaudeStream = cliKey === "claude";
    if (cliKey === "claude") {
      fixedArgs = ["-p", "--verbose", "--output-format", "stream-json"];
    } else if (cliKey === "codex") {
      fixedArgs = ["exec", "-"];
    }

    const child = this.spawnSafe(cliPath, fixedArgs, cleanPrompt);

    let lineBuf = "";
    let streamedText = "";
    let plainText = "";
    let stderr = "";

    const handleStreamLine = (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      try {
        const evt = JSON.parse(trimmed);
        if (evt.type === "content_block_delta" && evt.delta && typeof evt.delta.text === "string") {
          streamedText += evt.delta.text;
        } else if (evt.type === "assistant" && evt.message && Array.isArray(evt.message.content)) {
          const textPart = evt.message.content
            .filter((b) => b && b.type === "text" && typeof b.text === "string")
            .map((b) => b.text)
            .join("");
          if (textPart) streamedText = textPart;
        } else if (evt.type === "result" && typeof evt.result === "string") {
          streamedText = evt.result;
          agent.progress = 95;
        }
        if (streamedText) {
          agent.task = "Streaming response...";
          agent.progress = Math.min(92, Math.max(agent.progress, 45) + 4);
          agent.lastReply = streamedText.trim().slice(-1500);
          this.emitUpdate();
        }
      } catch {
        plainText += trimmed + "\n";
        agent.lastReply = plainText.trim().slice(-1500);
        this.emitUpdate();
      }
    };

    child.stdout.on("data", (chunk) => {
      const text = chunk.toString();
      if (isClaudeStream) {
        lineBuf += text;
        const lines = lineBuf.split(/\r?\n/);
        lineBuf = lines.pop() || "";
        for (const l of lines) handleStreamLine(l);
      } else {
        plainText += text;
        const preview = plainText.trim().split(/\r?\n/).pop();
        if (preview) {
          agent.task = preview.slice(0, 46);
          agent.lastReply = plainText.trim().slice(-1500);
          this.emitUpdate();
        }
      }
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    child.on("close", (code) => {
      if (isClaudeStream && lineBuf.trim()) {
        handleStreamLine(lineBuf);
      }
      agent.status = code === 0 ? "done" : "error";
      agent.progress = code === 0 ? 100 : 0;
      agent.task = code === 0 ? "Completed" : `Exited (${code})`;
      const finalOut = (streamedText || plainText || stderr || "Finished with no output.").trim();
      agent.lastReply = finalOut.slice(0, 1500);
      this.emitUpdate();
    });

    child.on("error", (err) => {
      agent.status = "error";
      agent.progress = 0;
      agent.task = "Failed to launch CLI";
      agent.lastReply = err.message;
      this.emitUpdate();
    });

    return { ok: true, mode: "cli" };
  }

  getAgentsList() {
    return Array.from(this.agents.values());
  }

  emitUpdate() {
    this.emit("update", this.getAgentsList());
  }

  close() {
    if (this.server) {
      this.server.close();
    }
  }
}

module.exports = { AgentBridge };
