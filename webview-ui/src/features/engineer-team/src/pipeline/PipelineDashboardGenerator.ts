// Static, read-only Pipeline Status Dashboard HTML generator (generated once per pack by AgentForge).
// Reads sibling ./state.json every 2 seconds via relative fetch() with zero external URLs or network calls.
// All dynamic strings from state.json are rendered via DOM textContent (XSS-safe).

export function generatePipelineDashboardHtml(options?: {
  teamName?: string;
  handoverBaseDir?: string;
}): string {
  const teamLabel = escapeHtmlAttr(options?.teamName || "Engineer Team Pipeline");
  const handoverDir = escapeHtmlAttr(options?.handoverBaseDir || ".engineer-team/handovers");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${teamLabel} — Live Pipeline Dashboard</title>
<style>
  :root {
    --bg: #f8fafc; --card: #ffffff; --sub: #f1f5f9; --fg: #0f172a; --muted: #64748b;
    --border: #e2e8f0; --accent: #4f46e5; --accent-soft: rgba(79,70,229,0.1);
    --ok: #15803d; --ok-bg: rgba(22,163,74,0.12);
    --warn: #b45309; --warn-bg: rgba(217,119,6,0.14);
    --err: #b91c1c; --err-bg: rgba(220,38,38,0.12);
    --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #0b1120; --card: #111827; --sub: #1e293b; --fg: #f8fafc; --muted: #94a3b8;
      --border: #273449; --accent: #818cf8; --accent-soft: rgba(129,140,248,0.15);
      --ok: #4ade80; --ok-bg: rgba(74,222,128,0.14);
      --warn: #fbbf24; --warn-bg: rgba(251,191,36,0.14);
      --err: #f87171; --err-bg: rgba(248,113,113,0.16);
    }
  }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: var(--bg); color: var(--fg); line-height: 1.5; }
  .wrap { max-width: 1220px; margin: 0 auto; padding: 18px 20px 36px; display: flex; flex-direction: column; gap: 14px; }
  .card { background: var(--card); border: 1px solid var(--border); border-radius: 10px; padding: 14px 16px; }
  .hdr { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
  .row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .grid-3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; }
  .grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 14px; }
  .pill { display: inline-flex; align-items: center; gap: 5px; padding: 2px 9px; border-radius: 999px; font-size: 11.5px; font-weight: 600; background: var(--sub); color: var(--fg); border: 1px solid var(--border); }
  .pill.accent { background: var(--accent-soft); color: var(--accent); border-color: transparent; }
  .pill.ok { background: var(--ok-bg); color: var(--ok); border-color: transparent; }
  .pill.warn { background: var(--warn-bg); color: var(--warn); border-color: transparent; }
  .pill.err { background: var(--err-bg); color: var(--err); border-color: transparent; }
  h1 { margin: 0; font-size: 18px; }
  h2 { margin: 0 0 10px; font-size: 14px; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted); }
  .muted { color: var(--muted); font-size: 12px; }
  .mono { font-family: var(--mono); font-size: 11.5px; }
  .stages { display: grid; grid-template-columns: repeat(auto-fit, minmax(112px, 1fr)); gap: 8px; }
  .stage { padding: 8px 10px; border-radius: 8px; border: 1px solid var(--border); background: var(--sub); font-size: 12px; }
  .stage.in_progress { border-color: var(--accent); background: var(--accent-soft); }
  .stage.done { border-color: rgba(22,163,74,0.4); background: var(--ok-bg); }
  .stage.blocked { border-color: rgba(220,38,38,0.45); background: var(--err-bg); }
  .needs-box { border-left: 4px solid var(--warn); background: var(--warn-bg); }
  .needs-box.has-block { border-left-color: var(--err); background: var(--err-bg); }
  table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
  th, td { padding: 8px 10px; text-align: left; border-bottom: 1px solid var(--border); vertical-align: top; }
  th { font-size: 11px; text-transform: uppercase; color: var(--muted); letter-spacing: 0.04em; background: var(--sub); }
  tr:last-child td { border-bottom: none; }
  .meter-track { height: 10px; border-radius: 999px; background: var(--sub); overflow: hidden; border: 1px solid var(--border); }
  .meter-fill { height: 100%; background: var(--ok); transition: width 0.2s ease; }
  .btn { padding: 5px 10px; border-radius: 6px; border: 1px solid var(--border); background: var(--card); color: var(--fg); font-size: 12px; cursor: pointer; font-weight: 600; }
  .btn:hover { border-color: var(--accent); color: var(--accent); }
  a { color: var(--accent); text-decoration: none; font-family: var(--mono); font-size: 11.5px; }
  a:hover { text-decoration: underline; }
</style>
</head>
<body>
<div class="wrap">
  <div class="card hdr">
    <div>
      <div class="row">
        <h1 id="req-title">${teamLabel}</h1>
        <span class="pill accent" id="req-stage">initializing</span>
        <span class="pill">Read-Only Live View</span>
      </div>
      <div class="muted" id="req-meta">Handover folder: ${handoverDir}/&lt;request-slug&gt;/ · Waiting for state.json</div>
    </div>
    <div class="row">
      <span class="pill" id="poll-badge">Polling: 2s</span>
      <button type="button" class="btn" id="toggle-poll">Pause</button>
      <label class="btn" style="display:inline-flex;align-items:center;gap:5px;">
        Load state.json<input type="file" id="file-picker" accept=".json" style="display:none" />
      </label>
    </div>
  </div>

  <div class="card needs-box" id="needs-card">
    <h2>Needs You (Blocked Items &amp; Clarification Questions)</h2>
    <div id="needs-body" class="muted">No user action required. Approvals and answers happen directly in chat.</div>
  </div>

  <div class="card">
    <h2>Pipeline Stages &amp; Gates (G1 - G3)</h2>
    <div class="stages" id="stages-grid"></div>
    <div class="grid-3" id="gates-grid" style="margin-top:12px;"></div>
  </div>

  <div class="grid-2">
    <div class="card">
      <h2>Traceability Coverage &amp; Execution Counters</h2>
      <div class="row" style="justify-content:space-between;margin-bottom:6px;">
        <span id="trace-label" class="mono">0 / 0 criteria covered (0%)</span>
        <div class="row">
          <span class="pill" id="retries-pill">Retries: 0 / 2</span>
          <span class="pill" id="replans-pill">Re-plans: 0 / 3</span>
        </div>
      </div>
      <div class="meter-track"><div class="meter-fill" id="trace-fill" style="width:0%"></div></div>
      <div class="muted" id="uncovered-note" style="margin-top:8px;"></div>
    </div>

    <div class="card">
      <h2>Automatic Agent Selection</h2>
      <table>
        <thead><tr><th>Agent</th><th>Decision</th><th>Reason</th></tr></thead>
        <tbody id="selection-body"><tr><td colspan="3" class="muted">Waiting for 02-agent-selection...</td></tr></tbody>
      </table>
    </div>
  </div>

  <div class="card">
    <h2>Task Board</h2>
    <table>
      <thead><tr><th>Task</th><th>Status</th><th>Agent</th><th>Requirements</th><th>Brief &amp; Report</th></tr></thead>
      <tbody id="tasks-body"><tr><td colspan="5" class="muted">No tasks scheduled yet.</td></tr></tbody>
    </table>
  </div>

  <div class="card">
    <h2>Activity Log</h2>
    <table>
      <thead><tr><th>Time</th><th>Actor</th><th>Stage</th><th>Event</th></tr></thead>
      <tbody id="activity-body"><tr><td colspan="4" class="muted">No activity recorded yet.</td></tr></tbody>
    </table>
  </div>
</div>

<script>
(function () {
  var DEFAULT_STAGES = [
    { id: "intake", label: "00 Intake" },
    { id: "spec", label: "01 Spec" },
    { id: "selection", label: "02 Selection" },
    { id: "design", label: "03 Design" },
    { id: "tasks", label: "04 Tasks" },
    { id: "execution", label: "NN Execute" },
    { id: "review", label: "90 Review" },
    { id: "traceability", label: "95 Trace" },
    { id: "final", label: "99 Final" }
  ];

  var polling = true;
  var stateSource = resolveStatePath();

  function resolveStatePath() {
    try {
      var params = new URLSearchParams(window.location.search);
      var raw = params.get("state");
      if (raw && raw.indexOf("://") === -1 && raw.indexOf("//") !== 0 && raw.indexOf("\\\\") === -1) {
        return raw;
      }
    } catch (_) {}
    return "./state.json";
  }

  function safeHref(path) {
    if (typeof path !== "string") return null;
    var trimmed = path.trim();
    if (!trimmed) return null;
    if (/^(javascript|data|vbscript|https?):/i.test(trimmed) || trimmed.indexOf("//") === 0) return null;
    return trimmed;
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function statusTone(status) {
    var s = String(status || "pending").toLowerCase();
    if (s === "done" || s === "passed" || s === "approved" || s === "auto-verified" || s === "selected" || s === "success") return "ok";
    if (s === "in_progress" || s === "active") return "accent";
    if (s === "blocked" || s === "failed" || s === "fail" || s === "error") return "err";
    if (s === "warning" || s === "partial" || s === "question") return "warn";
    return "";
  }

  function renderNeedsYou(items) {
    var card = document.getElementById("needs-card");
    var body = document.getElementById("needs-body");
    clear(body);
    card.classList.remove("has-block");
    if (!Array.isArray(items) || items.length === 0) {
      body.appendChild(el("div", "muted", "No blocked items or open questions. Approvals and clarifications take place in chat."));
      return;
    }
    var hasBlocking = items.some(function (it) { return it && (it.blocking || it.kind === "blocked"); });
    if (hasBlocking) card.classList.add("has-block");
    items.forEach(function (it) {
      var box = el("div", "card");
      box.style.marginTop = "8px";
      var top = el("div", "row");
      top.appendChild(el("span", "pill " + statusTone(it.kind || (it.blocking ? "blocked" : "question")), it.kind || "question"));
      if (it.agentId) top.appendChild(el("span", "pill mono", it.agentId));
      top.appendChild(el("strong", "", it.title || "Clarification requested"));
      box.appendChild(top);
      if (it.question) {
        var q = el("div", "", it.question);
        q.style.marginTop = "6px";
        q.style.fontSize = "13px";
        box.appendChild(q);
      }
      if (Array.isArray(it.options) && it.options.length > 0) {
        var optRow = el("div", "row");
        optRow.style.marginTop = "6px";
        it.options.forEach(function (o) { optRow.appendChild(el("span", "pill", o)); });
        box.appendChild(optRow);
      }
      body.appendChild(box);
    });
  }

  function renderStagesAndGates(state) {
    var sg = document.getElementById("stages-grid");
    clear(sg);
    var stageMap = {};
    if (Array.isArray(state.stages)) {
      state.stages.forEach(function (st) { if (st && st.id) stageMap[st.id] = st; });
    }
    DEFAULT_STAGES.forEach(function (def) {
      var entry = stageMap[def.id] || { status: (state.currentStage === def.id ? "in_progress" : "pending") };
      var cls = "stage " + String(entry.status || "pending");
      var box = el("div", cls);
      var lbl = el("div", "", entry.label || def.label);
      lbl.style.fontWeight = "700";
      box.appendChild(lbl);
      box.appendChild(el("div", "muted", entry.status || "pending"));
      sg.appendChild(box);
    });

    var gg = document.getElementById("gates-grid");
    clear(gg);
    var gates = state.gates || {};
    [
      { key: "G1", title: "Gate G1 · Specification", legacy: gates.G1_specApproved },
      { key: "G2", title: "Gate G2 · Technical Design", legacy: gates.G2_designApproved },
      { key: "G3", title: "Gate G3 · Review & Traceability", legacy: false }
    ].forEach(function (g) {
      var data = gates[g.key] || { status: g.legacy ? "approved" : "pending", decidedBy: g.legacy ? "recorded" : "pending" };
      var card = el("div", "stage");
      var top = el("div", "row");
      top.style.justifyContent = "space-between";
      top.appendChild(el("strong", "", g.title));
      top.appendChild(el("span", "pill " + statusTone(data.status), data.status || "pending"));
      card.appendChild(top);
      card.appendChild(el("div", "muted", "Decided by: " + (data.decidedBy || "pending") + (data.decidedAt ? " (" + data.decidedAt + ")" : "")));
      if (data.note) card.appendChild(el("div", "muted", data.note));
      gg.appendChild(card);
    });
  }

  function renderSelection(list) {
    var tbody = document.getElementById("selection-body");
    clear(tbody);
    if (!Array.isArray(list) || list.length === 0) {
      var tr0 = el("tr");
      var td0 = el("td", "muted", "Waiting for automatic agent selection...");
      td0.colSpan = 3;
      tr0.appendChild(td0);
      tbody.appendChild(tr0);
      return;
    }
    list.forEach(function (item) {
      var tr = el("tr");
      tr.appendChild(el("td", "mono", item.agentId || ""));
      var tdDec = el("td");
      tdDec.appendChild(el("span", "pill " + statusTone(item.decision), item.decision || "skipped"));
      tr.appendChild(tdDec);
      tr.appendChild(el("td", "", item.reason || ""));
      tbody.appendChild(tr);
    });
  }

  function renderTasks(tasks) {
    var tbody = document.getElementById("tasks-body");
    clear(tbody);
    if (!Array.isArray(tasks) || tasks.length === 0) {
      var tr0 = el("tr");
      var td0 = el("td", "muted", "No tasks recorded in state.json yet.");
      td0.colSpan = 5;
      tr0.appendChild(td0);
      tbody.appendChild(tr0);
      return;
    }
    tasks.forEach(function (t) {
      var tr = el("tr");
      var tdTitle = el("td");
      tdTitle.appendChild(el("strong", "mono", (t.taskId || "") + " "));
      tdTitle.appendChild(document.createTextNode(t.title || ""));
      tr.appendChild(tdTitle);

      var tdSt = el("td");
      tdSt.appendChild(el("span", "pill " + statusTone(t.status), t.status || "pending"));
      tr.appendChild(tdSt);

      tr.appendChild(el("td", "mono", t.agentId || ""));
      tr.appendChild(el("td", "mono", Array.isArray(t.requirementIds) ? t.requirementIds.join(", ") : ""));

      var tdLinks = el("td");
      var bHref = safeHref(t.briefFile);
      var rHref = safeHref(t.reportFile);
      if (bHref) {
        var ab = el("a", "", "brief");
        ab.href = bHref;
        tdLinks.appendChild(ab);
      }
      if (bHref && rHref) tdLinks.appendChild(document.createTextNode(" · "));
      if (rHref) {
        var ar = el("a", "", "report");
        ar.href = rHref;
        tdLinks.appendChild(ar);
      }
      if (!bHref && !rHref) tdLinks.appendChild(el("span", "muted", "-"));
      tr.appendChild(tdLinks);
      tbody.appendChild(tr);
    });
  }

  function renderActivity(log) {
    var tbody = document.getElementById("activity-body");
    clear(tbody);
    if (!Array.isArray(log) || log.length === 0) {
      var tr0 = el("tr");
      var td0 = el("td", "muted", "No activity events recorded yet.");
      td0.colSpan = 4;
      tr0.appendChild(td0);
      tbody.appendChild(tr0);
      return;
    }
    log.slice().reverse().slice(0, 60).forEach(function (ev) {
      var tr = el("tr");
      tr.appendChild(el("td", "mono", ev.timestamp || ""));
      tr.appendChild(el("td", "mono", ev.actor || ""));
      tr.appendChild(el("td", "", ev.stage || ""));
      tr.appendChild(el("td", "", ev.event || ""));
      tbody.appendChild(tr);
    });
  }

  function renderState(state) {
    if (!state || typeof state !== "object") return;
    document.getElementById("req-title").textContent = (state.requestId ? state.requestId + " — " : "") + (state.requestSummary || "Active Engineering Request");
    var stageEl = document.getElementById("req-stage");
    stageEl.textContent = state.currentStage || ("step " + (state.currentStep || 0));
    stageEl.className = "pill " + statusTone(state.currentStage || "in_progress");
    document.getElementById("req-meta").textContent = "Source: " + stateSource + " · Spec v" + (state.specVersion || "1.0.0") + " · Last updated: " + (state.updatedAt || "unknown");

    var retries = Number(state.retries || 0);
    var replans = Number(state.replans || 0);
    document.getElementById("retries-pill").textContent = "Retries: " + retries + " / 2";
    document.getElementById("replans-pill").textContent = "Re-plans: " + replans + " / 3";

    var tr = state.traceability || {};
    var total = Number(tr.totalCriteria || 0);
    var covered = Number(tr.coveredCriteria || 0);
    var pct = total > 0 ? Math.round((covered / total) * 100) : (typeof tr.coveragePct === "number" ? Math.round(tr.coveragePct) : 0);
    document.getElementById("trace-label").textContent = covered + " / " + total + " criteria covered (" + pct + "%)";
    document.getElementById("trace-fill").style.width = Math.max(0, Math.min(100, pct)) + "%";
    document.getElementById("uncovered-note").textContent =
      Array.isArray(tr.uncoveredIds) && tr.uncoveredIds.length > 0
        ? "Uncovered ACs: " + tr.uncoveredIds.join(", ")
        : "All checked criteria covered or awaiting verification.";

    renderNeedsYou(state.needsYou);
    renderStagesAndGates(state);
    renderSelection(state.agentSelection);
    renderTasks(state.tasks);
    renderActivity(state.activityLog);
  }

  function fetchLatest() {
    if (!polling) return;
    fetch(stateSource, { cache: "no-store" })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (data) {
        document.getElementById("poll-badge").textContent = "Live · " + new Date().toLocaleTimeString();
        renderState(data);
      })
      .catch(function () {
        document.getElementById("poll-badge").textContent = "Waiting for state.json (open via VS Code Live Preview or load file)";
      });
  }

  document.getElementById("toggle-poll").addEventListener("click", function () {
    polling = !polling;
    this.textContent = polling ? "Pause" : "Resume";
    document.getElementById("poll-badge").textContent = polling ? "Polling: 2s" : "Paused";
    if (polling) fetchLatest();
  });

  document.getElementById("file-picker").addEventListener("change", function (evt) {
    var file = evt.target && evt.target.files && evt.target.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var parsed = JSON.parse(String(reader.result || "{}"));
        renderState(parsed);
        document.getElementById("poll-badge").textContent = "Loaded local file: " + file.name;
      } catch (_) {}
    };
    reader.readAsText(file);
  });

  fetchLatest();
  setInterval(fetchLatest, 2000);
})();
</script>
</body>
</html>`;
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
