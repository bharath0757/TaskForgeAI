"use strict";

(() => {
  const $ = (selector, root = document) => root.querySelector(selector);
  const content = $("#workspace-content");
  const views = {
    overview: ["Workspace overview", "YOUR BENCHMARK CONTROL ROOM", "From repository context to tasks you can trust. Every result, backed by evidence."],
    runs: ["Generation runs", "THE COMPLETE RUN HISTORY", "Follow generation attempts, acceptance outcomes, and the time behind each run."],
    candidates: ["Feature candidates", "DISCOVER. INSPECT. QUALIFY.", "Repository-derived opportunities with a transparent path to acceptance or rejection."],
    gates: ["Quality gates", "TWELVE CHECKS. NO SHORTCUTS.", "A task qualifies only when every mandatory gate passes for the same artifacts."],
    mutations: ["Mutation testing", "TEST THE TESTS", "Inspect how selected incorrect implementations are detected by feature tests."],
    harbor: ["Harbor evaluations", "VERIFY THE EVALUATION CONTRACT", "Inspect completed Oracle and NOP trials. An infrastructure error is never a valid NOP result."],
    provenance: ["Reproducibility & provenance", "EVERY RESULT HAS A STARTING POINT", "Trace repository identity, generation configuration, and the artifacts behind each decision."],
    "local-ai": ["Local AI", "YOUR MODELS. YOUR MACHINE.", "Configure local inference with Ollama. No paid model API required; your hardware supplies the compute."]
  };
  const gateNames = ["Artifact contracts", "Candidate novelty", "Baseline regression", "Feature fail-before", "Patch applicability", "Feature pass-after", "Post-patch regression", "Mutation testing", "Requirement alignment", "Security & leakage", "Repeatability", "Harbor Oracle & NOP"];
  const gateDescriptions = ["Strict schemas and valid artifact boundaries", "Repository-informed review of new behavior", "Original functionality passes unchanged", "New criteria fail through assertions", "The patch applies and changes declared files", "Required behavior passes after implementation", "Existing tests still pass after the patch", "Plausible incorrect variants are caught", "Every criterion maps to asserting tests", "Static restrictions and leakage review", "Clean repeated executions agree", "Completed rewards: Oracle 1.0, NOP 0.0"];
  const labels = { accepted: "Accepted", rejected: "Rejected", blocked: "Blocked", pending: "Pending", pass: "Passed", fail: "Failed", not_run: "Not run", skipped: "Skipped", infrastructure_error: "Infra error", complete: "Complete", running: "Running", shortfall: "Shortfall", dry_run: "Dry run", error: "Error", generating: "Generating", generation_error: "Generation error" };
  let state = null;
  let currentView = "overview";
  let search = "";
  let statusFilter = "all";
  let runFilter = "";
  let paused = false;
  let inFlight = false;
  let previousPayload = "";
  let lastSync = null;
  let localAI = null;
  let localDraft = null;
  let localDirty = false;
  let localBusy = false;
  let localInFlight = false;
  let localError = "";
  let localNotice = "";
  let localPayload = "";

  function element(tag, className, text) {
    const result = document.createElement(tag);
    if (className) result.className = className;
    if (text !== undefined && text !== null) result.textContent = String(text);
    return result;
  }
  function append(parent, ...children) { for (const child of children) if (child) parent.append(child); return parent; }
  const number = value => Number.isFinite(Number(value)) ? Number(value) : 0;
  const shown = (value, fallback = "Unavailable") => value === null || value === undefined || value === "" ? fallback : String(value);
  const percent = value => value === null || value === undefined || !Number.isFinite(Number(value)) ? "Unavailable" : `${Math.round(Number(value) * 100)}%`;
  function duration(value) { if (value === null || value === undefined) return "Unavailable"; const seconds = number(value); return seconds < 60 ? `${seconds.toFixed(1)}s` : `${Math.floor(seconds / 60)}m ${Math.round(seconds % 60)}s`; }
  function stamp(value) { if (!value) return "Not recorded"; const date = new Date(value); return Number.isNaN(date.getTime()) ? String(value) : new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date); }
  function attemptLabel(value) { const match = typeof value === "string" ? value.match(/-attempt-(\d+)$/) : null; if (match) return Number(match[1]) + 1; return typeof value === "number" ? value + 1 : "Revalidation"; }
  function badge(status, customText) { const key = Object.hasOwn(labels, status) ? status : "pending"; return append(element("span", `status-badge ${key}`), element("span", "small-dot"), element("span", "", customText || labels[key])); }
  function chip(text, blue = false) { return element("span", `chip${blue ? " blue" : ""}`, text); }
  function button(text, action, className = "button") { const b = element("button", className, text); b.type = "button"; b.addEventListener("click", action); return b; }
  function panel(title, subtitle, action) {
    const result = element("section", "panel");
    const heading = append(element("div"), element("h2", "", title), subtitle ? element("p", "", subtitle) : null);
    result.append(append(element("div", "panel-header"), heading, action));
    return result;
  }
  function empty(title, text, guide = false, wide = false) {
    const box = element("div", `empty-state${wide ? " wide-empty" : ""}`);
    const picture = append(element("div", "empty-illustration"), element("span", "", "{ }"));
    picture.setAttribute("aria-hidden", "true");
    append(box, picture, element("h3", "", title), element("p", "", text));
    if (guide) box.append(button("Open workflow guide  ↗", showWorkflow));
    return box;
  }
  function table(headers, rows, caption) {
    const outer = element("div", "table-scroll"); outer.tabIndex = 0; outer.setAttribute("role", "region"); outer.setAttribute("aria-label", caption);
    const grid = element("table"); grid.append(element("caption", "sr-only", caption));
    const headRow = element("tr");
    for (const text of headers) { const cell = element("th", "", text); cell.scope = "col"; headRow.append(cell); }
    const body = element("tbody");
    for (const row of rows) { const line = element("tr"); for (const cell of row) line.append(append(element("td"), cell instanceof Node ? cell : element("span", "", shown(cell, "—")))); body.append(line); }
    append(grid, append(element("thead"), headRow), body); outer.append(grid); return outer;
  }
  function valuePair(label, value, mono = false) { return append(element("div", "key-value"), element("span", "", label), element("span", mono ? "mono" : "", value)); }
  function candidates() { return Array.isArray(state?.candidates) ? state.candidates : []; }
  function runs() { return Array.isArray(state?.runs) ? state.runs : []; }
  function go(view) { location.hash = view; }

  function metrics(items) {
    const row = element("div", "metrics-grid");
    for (const item of items) {
      const card = element("div", "metric-card");
      const icon = element("span", "metric-icon", item.icon); icon.setAttribute("aria-hidden", "true");
      append(card, append(element("div", "metric-top"), element("span", "", item.title), icon), element("div", "metric-value", item.value), element("p", "metric-note", item.note));
      row.append(card);
    }
    return row;
  }
  function overview() {
    const page = element("div", "section-stack");
    const summary = state.summary || {};
    page.append(metrics([
      { title:"Discovered candidates", value:number(summary.candidates), note:"Repository-informed opportunities", icon:"◇" },
      { title:"Accepted tasks", value:number(summary.accepted), note:"All 12 mandatory gates passed", icon:"✓" },
      { title:"Not accepted", value:number(summary.rejected), note:"Rejected or blocked candidates", icon:"!" },
      { title:"Generation runs", value:number(summary.runs), note:`${number(summary.active)} active · full audit history`, icon:"↗" }
    ]));
    if (!state.environment?.ready) {
      const callout = element("div", "setup-callout");
      const checking = state.environment?.checking;
      append(callout, element("span", "setup-icon", "⌘"), append(element("div"), element("strong", "", checking ? "Checking your execution environment." : "Your workspace is ready to inspect. Complete setup to validate."), element("p", "", checking ? "Your evidence is available while prerequisite checks run in the background." : "Check the pinned baseline, execution image, Docker, and Harbor before a live run.")), button("Setup guide  →", showWorkflow));
      page.append(callout);
    }
    const layout = element("div", "dashboard-grid");
    const left = element("div"); const right = element("div", "dashboard-right");
    const pipeline = panel("The generation pipeline", "One reusable strategy. Independent artifacts. Evidence at every step.", chip("12 quality gates", true));
    const steps = element("div", "pipeline-steps");
    const stages = [["⌕","Discover","Index repository APIs"],["{ }","Generate","Separate tests & patch"],["✓","Validate","Execute quality gates"],["↗","Package","Verify with Harbor"]];
    for (const [icon,title,description] of stages) append(steps, append(element("div", "pipeline-step"), element("div", "step-icon", icon), element("strong", "", title), element("small", "", description)));
    append(pipeline, steps, append(element("p", "pipeline-caption"), element("span", "small-dot"), element("span", "", "Only complete, passing live validations can become accepted tasks.")));
    left.append(pipeline);
    const recent = panel("Recent activity", "Your latest generation runs", button("View all runs  →", () => go("runs"), "text-button"));
    if (runs().length) recent.append(runTable(runs().slice(0, 4)));
    else recent.append(empty("Your first run starts here", "Generate a candidate from the pinned repository. Its progress and validation outcome will appear here automatically.", true));
    left.append(recent);
    const latest = panel("Candidate outcomes", "A transparent decision for every generated task", button("Explore candidates  →", () => go("candidates"), "text-button"));
    if (candidates().length) latest.append(candidateTable(candidates().slice(0, 4), true));
    else latest.append(empty("No candidates evaluated yet", "There are no accepted tasks, mutation scores, or Harbor rewards to report. New evidence will appear as your pipeline runs."));
    left.append(latest);
    right.append(environmentPanel(), repositoryPanel());
    append(layout, left, right); page.append(layout); return page;
  }
  function environmentPanel() {
    const checks = state.environment?.checks || {};
    const entries = Object.entries(checks);
    const ready = entries.filter(([,value]) => value.ok).length;
    const checking = state.environment?.checking;
    const box = panel("Environment readiness", "Prerequisites checked by the local server", chip(checking ? "Checking…" : `${ready}/${entries.length} ready`));
    const list = element("div", "environment-list");
    if (!entries.length) list.append(empty(checking ? "Checking prerequisites" : "Checks unavailable", checking ? "Inspecting Python, Git, Docker, Harbor, and the baseline configuration. Results will appear automatically." : "Run the environment doctor to inspect prerequisites."));
    for (const [name, check] of entries) {
      const detail = shown(check.detail || check.version || check.status || check.mode, check.ok ? "Available" : "Configuration required");
      const description = element("small", "environment-detail", detail); description.title = detail;
      append(list, append(element("div", `environment-item${check.ok ? " ready" : ""}`), element("span", "check-icon", check.ok ? "✓" : "!"), append(element("div"), element("span", "environment-name", name), description), badge(check.ok ? "pass" : "blocked", check.ok ? "Ready" : "Needed")));
    }
    box.append(list); return box;
  }
  function repositoryPanel() {
    const project = state.project || {};
    const box = panel("Repository context", "An explicit starting point for every task");
    const body = element("div", "panel-body");
    let name = "Repository not configured";
    try { name = new URL(project.repository_url).pathname.replace(/^\//, "").replace(/\.git$/, ""); } catch { /* Show the configured fallback without treating it as a URL. */ }
    append(body, append(element("div", "repo-header"), element("span", "repo-symbol", "</>"), append(element("div"), element("div", "repo-title", name), element("div", "repo-subtitle", "Python · feature-development tasks"))), valuePair("Baseline", project.baseline ? project.baseline.slice(0,12) : "Not configured", true), valuePair("Approval", shown(project.baseline_status, "Provisional")), valuePair("Provider", shown(project.provider)), valuePair("Model", shown(project.model)), element("div", "repo-divider"), element("p", "repo-note", "A pinned commit identifies the exact source. Provisional configuration is never presented as organizer-approved."));
    box.append(body); return box;
  }
  function runTable(items) {
    return table(["Run", "Status", "Accepted / requested", "Duration"], items.map(run => [append(element("div"), button(shown(run.run_id), () => { runFilter = run.run_id; search = ""; statusFilter = "all"; go("candidates"); }, "candidate-link"), element("small", "table-secondary", stamp(run.started_at))), badge(run.status), `${number(run.accepted)} / ${number(run.requested)}${run.mock ? " · mock" : ""}`, duration(run.duration_seconds)]), "Generation run history");
  }
  function runView() {
    const box = panel("Run history", "Each run retains its configuration, attempts, and actual outcomes", chip(`${runs().length} runs`));
    if (runs().length) box.append(runTable(runs())); else box.append(empty("No generation runs yet", "Start the command-line workflow to discover, generate, and validate candidates. The dashboard will update as evidence is written.", true, true));
    return box;
  }
  function candidateTable(items, compact = false) {
    const rows = items.map(candidate => {
      const name = append(element("div"), button(shown(candidate.title, candidate.id), () => showCandidate(candidate), "candidate-link"), element("small", "table-secondary", `${shown(candidate.id)} · ${shown(candidate.family, "Uncategorized")}`));
      const columns = [name, badge(candidate.status), candidate.mock ? chip("Mock") : chip("Live", true)];
      if (!compact) columns.push(`${(candidate.gates || []).filter(g => g.status === "pass").length} / 12`, percent(candidate.mutation_score));
      return columns;
    });
    return table(compact ? ["Candidate", "Outcome", "Generation"] : ["Candidate", "Outcome", "Generation", "Gates passed", "Mutation score"], rows, "Feature candidate outcomes");
  }
  function candidateView() {
    const box = panel("Candidate explorer", "Inspect evidence, compare outcomes, and understand every rejection", chip(`${candidates().length} candidates`));
    const toolbar = element("div", "toolbar");
    const searchLabel = element("label", "search-wrap");
    append(searchLabel, element("span", "", "⌕"), element("span", "sr-only", "Search candidates"));
    const input = element("input"); input.id = "candidate-search"; input.type = "search"; input.placeholder = "Search name, ID, or feature family…"; input.value = search; input.autocomplete = "off";
    searchLabel.append(input);
    const selectLabel = element("label"); selectLabel.append(element("span", "sr-only", "Filter candidate status"));
    const select = element("select", "filter-select"); select.id = "candidate-status";
    for (const [value,label] of [["all","All outcomes"],["accepted","Accepted"],["rejected","Rejected"],["blocked","Blocked"],["pending","Pending"]]) { const option = element("option", "", label); option.value = value; select.append(option); }
    select.value = statusFilter; selectLabel.append(select);
    append(toolbar, searchLabel, selectLabel, element("span", "toolbar-note", "Click a candidate to inspect evidence"));
    box.append(toolbar);
    if (runFilter) { const note = append(element("div", "pipeline-caption"), element("span", "", `Showing run ${runFilter}`), button("Clear run filter", () => {runFilter=""; render();}, "text-button")); box.append(note); }
    const results = element("div"); box.append(results);
    function update() {
      const query = search.toLowerCase().trim();
      const filtered = candidates().filter(candidate => (statusFilter === "all" || candidate.status === statusFilter) && (!runFilter || candidate.run_id === runFilter) && (!query || [candidate.id,candidate.title,candidate.family].some(value => String(value || "").toLowerCase().includes(query))));
      results.replaceChildren();
      if (filtered.length) results.append(candidateTable(filtered));
      else results.append(empty(candidates().length ? "No matching candidates" : "No candidates to inspect yet", candidates().length ? "Try another search or clear the outcome and run filters." : "Candidates will appear after discovery and generation. Accepted tasks require complete validation evidence.", !candidates().length, true));
      results.append(element("p", "table-count", `${filtered.length} of ${candidates().length} candidates`));
    }
    input.addEventListener("input", () => {search = input.value; update();});
    select.addEventListener("change", () => {statusFilter = select.value; update();});
    update(); return box;
  }
  function gateView() {
    const box = panel("The acceptance contract", "Missing, skipped, or incomplete gates cannot qualify a task", chip("Fail closed", true));
    const body = element("div", "panel-body"); const grid = element("div", "gate-grid");
    for (let index=0; index<12; index++) {
      const id = `G${String(index+1).padStart(2,"0")}`;
      const gates = candidates().flatMap(candidate => (candidate.gates || []).filter(gate => gate.name === id));
      const passed = gates.filter(gate => gate.status === "pass").length;
      const failed = gates.filter(gate => ["fail","infrastructure_error"].includes(gate.status)).length;
      const tile = element("article", "gate-tile");
      append(tile, element("span", "gate-number", id), element("h3", "", gateNames[index]), element("p", "", gateDescriptions[index]), append(element("div", "gate-counts"), element("span", "good", `${passed} passed`), element("span", "bad", `${failed} failed`), element("span", "", `${gates.length - passed - failed} pending`)));
      grid.append(tile);
    }
    append(body,grid);box.append(body);return box;
  }
  function mutationView() {
    const page = element("div");
    const total = number(state.summary?.mutation_total), killed = number(state.summary?.mutation_killed);
    page.append(metrics([{title:"Evaluated valid mutants",value:total,note:"Counted in recorded validation reports",icon:"◇"},{title:"Detected defects",value:killed,note:"Behavioral failures confirmed",icon:"✓"},{title:"Surviving mutants",value:Math.max(0,total-killed),note:"Require investigation or repair",icon:"!"},{title:"Detection rate",value:total?percent(killed/total):"—",note:total?"Across evaluated valid mutants":"No mutation evidence yet",icon:"%"}]));
    const box = panel("Mutation evidence", "A small selected mutant set does not prove complete correctness");
    const items = candidates().filter(candidate => number(candidate.mutation_total)>0);
    if (!items.length) box.append(empty("No mutation results recorded", "After a reference implementation passes, the validator checks plausible incorrect variants. Malformed or inapplicable mutants cannot count as caught defects.", false, true));
    else box.append(table(["Candidate","Valid mutants","Detected","Mutation score","Outcome"], items.map(candidate=>[button(shown(candidate.title,candidate.id),()=>showCandidate(candidate),"candidate-link"),number(candidate.mutation_total),number(candidate.mutation_killed),percent(candidate.mutation_score),badge(candidate.status)]),"Mutation test results"));
    page.append(box);return page;
  }
  function harborView() {
    const page = element("div");const cards = element("div","evaluation-grid");
    const definitions = [["Oracle agent","Runs the reference implementation, then the trusted feature and regression verifier.","1.0","oracle_reward","✦"],["NOP agent","Leaves the baseline unchanged. The absent behavior must produce a legitimate zero reward.","0.0","nop_reward","◌"]];
    for(const [name,description,reward,key,icon] of definitions){const recorded=candidates().filter(candidate=>candidate[key]!==null&&candidate[key]!==undefined).length; const card=element("section","evaluation-card");append(card,element("span","evaluation-icon",icon),element("h2","",name),element("p","",description),append(element("div","evaluation-reward"),element("strong","",reward),element("span","","required reward · not an observed result")),chip(`${recorded} recorded evaluations`,recorded>0));cards.append(card);}
    page.append(cards);
    const box=panel("Recorded Harbor results","Exact version 0.25.0 · completed trials only",chip("Oracle + NOP",true));
    const items=candidates().filter(candidate=>candidate.oracle_reward!==null&&candidate.oracle_reward!==undefined||candidate.nop_reward!==null&&candidate.nop_reward!==undefined);
    if(!items.length)box.append(empty("No completed evaluations yet","Harbor results appear only after the installed evaluator and Docker finish actual trials. The manual integration fixture never counts as an automatically generated task.",true,true));
    else box.append(table(["Candidate","Oracle reward","NOP reward","Gate G12"],items.map(candidate=>[button(shown(candidate.title,candidate.id),()=>showCandidate(candidate),"candidate-link"),shown(candidate.oracle_reward,"Not recorded"),shown(candidate.nop_reward,"Not recorded"),badge((candidate.gates||[]).find(gate=>gate.name==="G12")?.status||"not_run")]),"Recorded Oracle and NOP rewards"));
    page.append(box);return page;
  }
  function provenanceView() {
    const page=element("div","section-stack");const project=state.project||{};
    const box=panel("Workspace configuration","Configuration identifies context; execution evidence establishes results",chip(shown(project.baseline_status,"Provisional")));
    const body=element("div","panel-body");const list=element("dl","definition-list");
    const entries=[["Project",shown(project.name,"TaskForge AI")],["Team",shown(project.team,"GB Solutions")],["Team leader",shown(project.leader,"G Bharath")],["Repository",shown(project.repository_url)],["Baseline SHA",shown(project.baseline,"Not configured")],["Baseline approval",shown(project.baseline_status,"Provisional")],["Provider",shown(project.provider)],["Model",shown(project.model)],["Evaluation framework","Harbor 0.25.0"],["Evidence handling","Local files · artifact hashes · independent generation stages"]];
    for(const [key,value] of entries)append(list,element("dt","",key),element("dd",key.includes("SHA")?"mono":"",value));
    body.append(list);box.append(body);page.append(box);
    const artifacts=panel("Artifact identities","Hashes bind each validation decision to its generated artifacts");
    if(!candidates().length)artifacts.append(empty("No artifact identities yet","Each generated candidate records its baseline and artifact hash. Private tests, reference patches, and credentials are excluded from this dashboard."));
    else artifacts.append(table(["Candidate","Baseline","Artifact SHA-256"],candidates().map(candidate=>[button(shown(candidate.title,candidate.id),()=>showCandidate(candidate),"candidate-link"),element("code","",shown(candidate.baseline)),element("code","",shown(candidate.artifact_hash))]),"Artifact provenance"));
    page.append(artifacts);return page;
  }

  function bytes(value) {
    if (value === null || value === undefined || !Number.isFinite(Number(value))) return "Not detected";
    const amount = Number(value);
    return amount >= 1024 ** 3 ? `${(amount / 1024 ** 3).toFixed(1)} GiB` : `${(amount / 1024 ** 2).toFixed(0)} MiB`;
  }
  function actualStat(value, suffix = "") {
    return value === null || value === undefined || !Number.isFinite(Number(value)) ? "—" : `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(Number(value))}${suffix}`;
  }
  function updateLocalNotice() {
    const save = $("#local-save");
    if (save) { save.disabled = localBusy || !localDirty; save.textContent = localBusy ? "Saving settings…" : "Save for next run"; }
    const indicator = $("#local-pending");
    if (indicator) indicator.textContent = localBusy ? "Saving…" : localDirty ? "Unsaved changes" : "Settings saved";
    for(const control of document.querySelectorAll("#local-settings-form input, #local-settings-form select"))control.disabled=localBusy;
  }
  function setDraft(path, value) {
    if (!localDraft) return;
    if (path.length === 1) localDraft[path[0]] = value;
    else localDraft[path[0]][path[1]] = value;
    localDirty = true; localNotice = ""; updateLocalNotice();
  }
  function settingField(label, path, options = {}) {
    const wrapper = element("div", `ai-field${options.wide ? " ai-field-wide" : ""}`);
    const id = `local-${path.join("-")}`;
    const caption = element("label", "", label); caption.htmlFor = id;
    const value = path.length === 1 ? localDraft?.[path[0]] : localDraft?.[path[0]]?.[path[1]];
    let control;
    if (options.choices) {
      control = element("select");
      for (const [key, text] of options.choices) { const option = element("option", "", text); option.value = key; control.append(option); }
      control.value = shown(value, "");
    } else {
      control = element("input"); control.type = options.type || "number";
      if (options.type === "checkbox") control.checked = Boolean(value);
      else control.value = shown(value, "");
      for (const key of ["min", "max", "step"]) if (options[key] !== undefined) control[key] = String(options[key]);
      if (options.type !== "checkbox") control.required = true;
    }
    control.id = id; control.name = path.join("."); control.disabled=localBusy;
    if (options.hint) control.setAttribute("aria-describedby", `${id}-hint`);
    control.addEventListener(options.choices || options.type === "checkbox" ? "change" : "input", () => {
      let next = control.value;
      if (options.type === "checkbox") next = control.checked;
      else if (!options.choices && options.type !== "text" && options.type !== "url") next = control.value === "" ? "" : Number(control.value);
      setDraft(path, next);
    });
    append(wrapper, caption, control);
    if (options.hint) { const hint = element("small", "", options.hint); hint.id = `${id}-hint`; wrapper.append(hint); }
    return wrapper;
  }
  function localSettingsPanel() {
    const marker = chip(localDirty ? "Unsaved changes" : "Settings saved"); marker.id = "local-pending";
    const box = panel("Inference settings", "Saved changes apply to subsequent CLI runs. Ongoing runs keep their configuration.", marker);
    const form = element("form", "ai-settings"); form.id = "local-settings-form";
    const installed = new Set((localAI.status?.installed_models || []).map(model => model.name));
    const names = [...new Set([localDraft.model, "qwen2.5-coder:7b", "qwen2.5-coder:14b", "qwen3-coder:30b", ...installed])].filter(Boolean);
    const choices = names.map(name => [name, `${name}${installed.has(name) ? " · installed" : " · not installed"}`]);
    const fields = element("div", "ai-form-grid");
    append(fields,
      settingField("Model for next run", ["model"], {choices, wide:true, hint:"7B is the default. Larger models require more memory; installation is a separate terminal action."}),
      settingField("Ollama endpoint", ["ollama","endpoint"], {type:"url", wide:true, hint:"Loopback only. The dashboard never forwards requests to an external model API."}),
      settingField("Request timeout (seconds)", ["policy","request_timeout"], {min:1, max:3600, step:1}),
      settingField("Retry limit", ["policy","request_retries"], {min:0, max:5, step:1}),
      settingField("Concurrent requests", ["ollama","concurrency"], {min:1, max:4, step:1, hint:"Start with 1 to limit memory pressure."}),
      settingField("Context window (tokens)", ["ollama","context_window"], {min:4096, max:262144, step:1, hint:"Reserve output tokens plus at least 1,024 tokens for the prompt."}),
      settingField("Maximum output tokens", ["policy","max_output_tokens"], {min:1, max:32768, step:1}),
      settingField("Temperature", ["ollama","temperature"], {min:0, max:2, step:.05}),
      settingField("Top-p", ["ollama","top_p"], {min:.01, max:1, step:.01}),
      settingField("Seed", ["ollama","seed"], {min:0, max:2147483647, step:1}),
      settingField("Keep model loaded", ["ollama","keep_alive"], {type:"text", hint:"Ollama duration, for example 5m or 10m."}),
      settingField("Stream inference responses", ["ollama","stream"], {type:"checkbox", hint:"Progress statistics can update while inference runs."})
    );
    const actions = element("div", "ai-form-actions");
    const reset = button("Discard changes", () => {localDraft=structuredClone(localAI.settings);localDirty=false;localNotice="Unsaved changes discarded.";render();}, "button");
    reset.disabled = localBusy;
    const save = element("button", "button primary", localBusy ? "Saving settings…" : "Save for next run"); save.id="local-save";save.type="submit";save.disabled=localBusy||!localDirty;
    append(actions,element("p", "", "Provider: local Ollama · no model API key"),reset,save);
    append(form,fields,actions);
    form.addEventListener("submit", event => {event.preventDefault();if(form.reportValidity())saveLocalSettings();});
    box.append(form);return box;
  }
  function localHardwarePanel() {
    const hardware=localAI.status?.hardware||{};
    const box=panel("Machine profile", "Detected on the computer running TaskForge", chip(hardware.detected?"Detected":"Unavailable"));
    const body=element("div","panel-body");
    append(body,valuePair("System memory",bytes(hardware.ram_total_bytes)),valuePair("Available memory",bytes(hardware.ram_available_bytes)));
    const gpus=Array.isArray(hardware.gpus)?hardware.gpus:[];
    if(gpus.length){for(const gpu of gpus)append(body,element("div","repo-divider"),element("h3","ai-device-name",shown(gpu.name,"Detected GPU")),valuePair("GPU memory",bytes(gpu.memory_total_bytes)),valuePair("Free GPU memory",bytes(gpu.memory_free_bytes)));}
    else append(body,valuePair("GPU information","Not detected"));
    const recommendation=element("div","ai-recommendation");append(recommendation,element("span","tiny-label","HARDWARE GUIDANCE"),element("p","",shown(hardware.recommendation,"Hardware capacity could not be established. Start with the 7B model and one concurrent request, then observe actual memory use and latency.")));
    body.append(recommendation);box.append(body);return box;
  }
  function modelOptionsPanel() {
    const box=panel("Choose a starting model", "Guidance, not a claim that a model fits your hardware");
    const body=element("div","ai-model-options");
    const selected=localDraft?.model;
    for(const [name,tier,description] of [["qwen2.5-coder:7b","DEFAULT","Start here for local code generation. Verify output quality with every gate."],["qwen2.5-coder:14b","OPTIONAL","A larger alternative when memory and observed latency allow it."],["qwen3-coder:30b","ADVANCED","Use only after checking available memory and testing actual inference."]]){
      const card=element("div",`ai-model-option${selected===name?" selected":""}`);
      append(card,element("span","tiny-label",tier),element("h3","",name),element("p","",description));
      const choose=button(selected===name?(localDirty?"Selected in editor":"Configured model"):"Select model",()=>{setDraft(["model"],name);render();},"text-button");choose.disabled=localBusy;card.append(choose);body.append(card);
    }
    box.append(body);return box;
  }
  function installedModelsPanel() {
    const status=localAI.status||{};const models=status.installed_models||[];
    const box=panel("Installed models", "Model inventory reported by your local Ollama instance",chip(`${models.length} installed`));
    if(!status.reachable)box.append(empty("Model inventory unavailable","Ollama could not be reached. Start the local Ollama service, then test the connection. No models are downloaded from this page."));
    else if(!models.length)box.append(empty("No local models found","Install a model from your terminal, then test the connection again. Start with: ollama pull qwen2.5-coder:7b"));
    else box.append(table(["Model","Size on disk","Digest","Configuration"],models.map(model=>[
      append(element("div"),element("span","table-main",model.name),element("small","table-secondary",[model.details?.parameter_size,model.details?.quantization_level].filter(Boolean).join(" · "))),
      bytes(model.size_bytes),element("code","ai-digest",shown(model.digest)),
      localDraft.model===model.name?chip(localDirty?"Selected in editor":"Configured",true):button("Use this model",()=>{setDraft(["model"],model.name);render();},"text-button")
    ]),"Installed Ollama models"));return box;
  }
  function localAIView() {
    const page=element("div","section-stack");
    if(localError){const error=element("div","notice error",localError);error.setAttribute("role","alert");page.append(error);}
    if(!localAI){page.append(empty("Connecting to Local AI settings","Reading your local runtime configuration. Other workspace views remain available."));return page;}
    if(localNotice){const notice=element("div","notice info",localNotice);notice.setAttribute("role","status");page.append(notice);}
    const status=localAI.status||{},model=status.selected_model||{},stats=localAI.stats||{};
    const checking=Boolean(localAI.checking);
    const runtimeState=checking?"Checking connection":status.ready?"Ready for inference":status.reachable?"Model not ready":"Ollama offline";
    const hero=element("section","ai-hero");
    const symbol=element("div","ai-chip-symbol","◇");symbol.setAttribute("aria-hidden","true");
    const heroText=append(element("div","ai-hero-copy"),element("p","eyebrow","LOCAL INFERENCE RUNTIME"),element("h2","","Ollama, on your terms."),element("p","","Your coding model runs locally. No model API subscription or key is required. Electricity, hardware, and initial model downloads still use resources."));
    const test=button(checking?"Checking connection…":"Test connection",testLocalConnection,"button primary");test.id="local-test";test.disabled=checking||localBusy;
    const actions=append(element("div","ai-hero-actions"),badge(checking?"pending":status.ready?"pass":"blocked",runtimeState),test);
    append(hero,symbol,heroText,actions);page.append(hero);
    const current=element("div","ai-runtime-strip");append(current,valuePair("Configured model",shown(model.name,localAI.settings.model),true),valuePair("Runtime version",shown(status.version,"Unavailable")),valuePair("Loaded in memory",status.reachable?(model.loaded?"Yes":"No"):"Unknown"),valuePair("Last connection check",stamp(status.checked_at)));page.append(current);
    if(!checking&&!status.reachable){const notice=element("div","notice");append(notice,element("strong","","Ollama is not connected"),element("p","","Start Ollama on this computer and verify the loopback endpoint. You can edit settings while offline; generation cannot run until the runtime and selected model are available."));page.append(notice);}
    else if(!checking&&!model.installed){const notice=element("div","notice");append(notice,element("strong","","The configured model is not installed"),element("p","",`Install ${shown(localAI.settings.model,"your model")} in your terminal, or select an installed model below. Saving settings does not download a model.`));page.append(notice);}
    for(const error of status.errors||[]){const notice=element("div","notice error");append(notice,element("strong","",shown(error.code,"Runtime error")),element("p","",shown(error.message)));page.append(notice);}
    page.append(metrics([
      {title:"Inference requests",value:stats.available?actualStat(stats.requests):"—",note:stats.available?`${actualStat(stats.failures)} recorded failures`:"No actual inference statistics yet",icon:"↗"},
      {title:"Generated tokens",value:stats.available?actualStat(stats.completion_tokens):"—",note:"Token counts reported by the runtime",icon:"{ }"},
      {title:"Generation speed",value:stats.available?actualStat(stats.tokens_per_second," t/s"):"—",note:"Observed throughput, not an estimate",icon:"≈"},
      {title:"Last request duration",value:stats.available?duration(stats.last_duration_seconds):"—",note:stats.available?shown(stats.current_stage,"No current stage"):"Waiting for a real generation request",icon:"◷"}
    ]));
    if(stats.available){const activity=element("div","ai-activity");append(activity,element("span","small-dot"),element("span","",`${shown(stats.state,"Idle")} · ${shown(stats.model,"No model recorded")} · ${number(stats.active_requests)} active request(s)`),element("span","muted",`Updated ${stamp(stats.updated_at)}`));page.append(activity);}
    const columns=element("div","ai-columns");const left=element("div"),right=element("div");append(left,localSettingsPanel(),installedModelsPanel());append(right,localHardwarePanel(),modelOptionsPanel());append(columns,left,right);page.append(columns);
    const note=element("p","ai-footnote","Statistics come from actual local inference records. A connection test checks runtime availability and installed models; it is not a generated task or benchmark result.");page.append(note);return page;
  }
  async function refreshLocalAI(manual=false) {
    if(localInFlight||localBusy||paused&&!manual)return;
    localInFlight=true;
    const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),10000);
    try{
      const response=await fetch("/api/local-ai",{cache:"no-store",headers:{"Accept":"application/json"},signal:controller.signal});
      if(!response.ok)throw new Error(`Local AI settings are unavailable (HTTP ${response.status}).`);
      const data=await response.json();if(!data?.settings?.ollama||!data?.settings?.policy||!data.csrf_token)throw new Error("The Local AI server returned an unexpected response.");
      const serialized=JSON.stringify(data);const changed=serialized!==localPayload;localPayload=serialized;localAI=data;localError="";
      if(!localDraft||!localDirty)localDraft=structuredClone(data.settings);
      if(currentView==="local-ai"&&(changed||manual))render();
    }catch(error){localError=error.name==="AbortError"?"The Local AI settings request timed out. Check the local server and retry.":error.message;if(currentView==="local-ai")render();}
    finally{clearTimeout(timer);localInFlight=false;}
  }
  async function localPost(route,body) {
    if(!localAI?.csrf_token)throw new Error("Local AI settings have not loaded. Refresh before saving.");
    const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),15000);
    try{
      const response=await fetch(`/api/local-ai/${route}`,{method:"POST",headers:{"Content-Type":"application/json","X-TaskForge-Token":localAI.csrf_token},body:JSON.stringify(body),signal:controller.signal});
      let data;try{data=await response.json();}catch{throw new Error(`The Local AI server returned HTTP ${response.status}.`);}
      if(!response.ok)throw new Error(typeof data.error==="string"?data.error:`Local AI request failed (HTTP ${response.status}).`);
      if(!data?.settings?.ollama||!data.csrf_token)throw new Error("The Local AI response could not be verified.");
      return data;
    }catch(error){if(error.name==="AbortError")throw new Error("The local action timed out. Its result is unconfirmed; refresh settings before trying again.");throw error;}
    finally{clearTimeout(timer);}
  }
  async function saveLocalSettings() {
    if(localBusy||!localDirty)return;localBusy=true;localError="";localNotice="";updateLocalNotice();
    const submitted=structuredClone(localDraft);submitted.provider="ollama";
    try{localAI=await localPost("settings",submitted);localDraft=structuredClone(localAI.settings);localDirty=false;localNotice="Settings saved for subsequent CLI runs. Ongoing generation is unchanged.";}
    catch(error){localError=error.message;}
    finally{localBusy=false;render();}
  }
  async function testLocalConnection() {
    if(localBusy)return;localBusy=true;localError="";localNotice="";render();
    try{localAI=await localPost("test",{});localNotice="Connection check requested. Status will update when the local probe completes.";}
    catch(error){localError=error.message;}
    finally{localBusy=false;render();}
  }

  function showCandidate(candidate) {
    $("#candidate-title").textContent=shown(candidate.title,candidate.id);
    const detail=$("#candidate-detail");detail.replaceChildren();
    append(detail,append(element("div","detail-summary"),badge(candidate.status),chip(candidate.mock?"Mock generation":"Live generation",!candidate.mock),chip(shown(candidate.family,"Uncategorized"))),element("p","detail-rationale",shown(candidate.rationale,"No candidate rationale recorded.")));
    const metricRow=element("div","detail-metrics");
    for(const [label,value] of [["Gates passed",`${(candidate.gates||[]).filter(g=>g.status==="pass").length} / 12`],["Mutation score",percent(candidate.mutation_score)],["Generation attempt",attemptLabel(candidate.attempt)]])append(metricRow,append(element("div","detail-metric"),element("span","",label),element("strong","",value)));
    detail.append(metricRow);
    const gates=element("section","detail-gates");gates.append(element("h3","","Quality gate evidence"));
    if(!(candidate.gates||[]).length)gates.append(element("p","muted","Validation has not recorded any gates yet."));
    else gates.append(table(["Gate","Status","Expected / actual","Reason"],candidate.gates.map(gate=>[append(element("div"),element("span","table-main",gate.name),element("small","table-secondary",gateNames[number(String(gate.name).slice(1))-1]||"")),badge(gate.status),append(element("div"),element("span","table-main",shown(gate.expected,"Not recorded")),element("small","table-secondary",shown(gate.actual,"Not run"))),element("span","",shown(gate.reason,"—"))]),"Candidate quality gate evidence"));
    detail.append(gates);
    const source=element("div","detail-source");append(source,valuePair("Candidate ID",shown(candidate.id),true),valuePair("Run",shown(candidate.run_id),true),valuePair("Baseline",shown(candidate.baseline),true),valuePair("Artifact SHA-256",shown(candidate.artifact_hash),true),valuePair("Oracle reward",shown(candidate.oracle_reward,"Not recorded")),valuePair("NOP reward",shown(candidate.nop_reward,"Not recorded")));detail.append(source);
    $("#candidate-dialog").showModal();
  }
  function showWorkflow(){ $("#workflow-dialog").showModal(); }
  function render() {
    if(!state)return;
    const focused=document.activeElement?.id;
    const position=document.activeElement instanceof HTMLInputElement?document.activeElement.selectionStart:null;
    const builders={overview,runs:runView,candidates:candidateView,gates:gateView,mutations:mutationView,harbor:harborView,provenance:provenanceView,"local-ai":localAIView};
    const next=builders[currentView]();next.classList.add("view-transition");content.replaceChildren(next);content.setAttribute("aria-busy","false");
    $("#nav-run-count").textContent=String(number(state.summary?.runs));$("#nav-candidate-count").textContent=String(number(state.summary?.candidates));
    const warnings=$("#warnings");warnings.replaceChildren();for(const warning of state.warnings||[]){warnings.append(element("div","notice",typeof warning==="string"?warning:shown(warning.message,"Evidence could not be read.")));}
    if(focused){const replacement=document.getElementById(focused);if(replacement){replacement.focus({preventScroll:true});if(replacement instanceof HTMLInputElement&&position!==null)replacement.setSelectionRange(position,position);}}
  }
  function updateNavigation(){
    const requested=location.hash.replace(/^#/,"");currentView=Object.hasOwn(views,requested)?requested:"overview";
    const [title,eyebrow,description]=views[currentView];$("#page-title").textContent=title;$("#page-eyebrow").textContent=eyebrow;$("#page-description").textContent=description;$("#breadcrumb-view").textContent=currentView==="overview"?"Overview":title;document.title=`TaskForge AI · ${title}`;
    for(const link of document.querySelectorAll("[data-view]")){if(link.dataset.view===currentView)link.setAttribute("aria-current","page");else link.removeAttribute("aria-current");}
    $("#sidebar").classList.remove("open");$("#menu-button").setAttribute("aria-expanded","false");render();if(currentView==="local-ai")refreshLocalAI(true);
  }
  function updateSync(){
    $("#sync-status").textContent=paused?"Automatic updates paused":lastSync?"Live evidence · updates every 5s":"Connecting to evidence…";
    if(lastSync)$("#sync-status").title=`Last successful refresh: ${lastSync.toLocaleTimeString()}`;
    $("#poll-button").textContent=paused?"Resume updates":"Pause updates";$("#poll-button").setAttribute("aria-pressed",String(paused));
  }
  async function refresh(manual=false){
    if(inFlight||paused&&!manual)return;inFlight=true;$("#refresh-button").disabled=true;
    const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),10000);
    try{
      const response=await fetch("/api/state",{cache:"no-store",headers:{"Accept":"application/json"},signal:controller.signal});
      if(!response.ok)throw new Error(`The evidence server returned HTTP ${response.status}.`);
      const data=await response.json();if(!data||typeof data!=="object"||!data.project||!Array.isArray(data.candidates)||!Array.isArray(data.runs))throw new Error("The evidence server returned an unexpected response.");
      const serialized=JSON.stringify(data);state=data;lastSync=new Date();$("#connection-banner").hidden=true;
      if(serialized!==previousPayload||manual){previousPayload=serialized;render();}updateSync();
    }catch(error){
      const banner=$("#connection-banner");banner.hidden=false;banner.textContent=`${error.name==="AbortError"?"The evidence request timed out.":error.message} ${state?"Showing the last successfully loaded evidence.":"Start the local TaskForge server and refresh to connect."}`;
      $("#sync-status").textContent="Evidence connection unavailable";
      if(!state){content.replaceChildren(empty("Waiting for your local workspace","The dashboard connects to /api/state on the TaskForge server. No results are available until that connection succeeds.",false,true));content.setAttribute("aria-busy","false");}
    }finally{clearTimeout(timer);inFlight=false;$("#refresh-button").disabled=false;}
  }
  $("#workflow-button").addEventListener("click",showWorkflow);
  $("#refresh-button").addEventListener("click",()=>{refresh(true);if(currentView==="local-ai")refreshLocalAI(true);});
  $("#poll-button").addEventListener("click",()=>{paused=!paused;updateSync();if(!paused){refresh();if(currentView==="local-ai")refreshLocalAI();}});
  $("#menu-button").addEventListener("click",()=>{const open=$("#sidebar").classList.toggle("open");$("#menu-button").setAttribute("aria-expanded",String(open));});
  for(const dialog of document.querySelectorAll("dialog")){
    $(".dialog-close",dialog).addEventListener("click",()=>dialog.close());
    dialog.addEventListener("click",event=>{const rect=dialog.getBoundingClientRect();if(event.target===dialog&&(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom))dialog.close();});
  }
  for(const copy of document.querySelectorAll("[data-copy]"))copy.addEventListener("click",async()=>{try{await navigator.clipboard.writeText(copy.dataset.copy);$("#copy-status").textContent="Command copied. Paste it into your terminal.";}catch{$("#copy-status").textContent="Copy is unavailable in this browser. Select and copy the command text above.";}});
  document.addEventListener("keydown",event=>{if(event.key==="Escape"){$("#sidebar").classList.remove("open");$("#menu-button").setAttribute("aria-expanded","false");}});
  document.addEventListener("visibilitychange",()=>{if(!document.hidden&&!paused){refresh();if(currentView==="local-ai")refreshLocalAI();}});
  window.addEventListener("hashchange",updateNavigation);
  updateNavigation();refresh();setInterval(()=>{if(!document.hidden){refresh();if(currentView==="local-ai")refreshLocalAI();}},5000);
})();
