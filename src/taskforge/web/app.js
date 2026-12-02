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
    provenance: ["Reproducibility & provenance", "EVERY RESULT HAS A STARTING POINT", "Trace repository identity, generation configuration, and the artifacts behind each decision."]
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
    const builders={overview,runs:runView,candidates:candidateView,gates:gateView,mutations:mutationView,harbor:harborView,provenance:provenanceView};
    const next=builders[currentView]();next.classList.add("view-transition");content.replaceChildren(next);content.setAttribute("aria-busy","false");
    $("#nav-run-count").textContent=String(number(state.summary?.runs));$("#nav-candidate-count").textContent=String(number(state.summary?.candidates));
    const warnings=$("#warnings");warnings.replaceChildren();for(const warning of state.warnings||[]){warnings.append(element("div","notice",typeof warning==="string"?warning:shown(warning.message,"Evidence could not be read.")));}
    if(focused){const replacement=document.getElementById(focused);if(replacement){replacement.focus({preventScroll:true});if(replacement instanceof HTMLInputElement&&position!==null)replacement.setSelectionRange(position,position);}}
  }
  function updateNavigation(){
    const requested=location.hash.replace(/^#/,"");currentView=Object.hasOwn(views,requested)?requested:"overview";
    const [title,eyebrow,description]=views[currentView];$("#page-title").textContent=title;$("#page-eyebrow").textContent=eyebrow;$("#page-description").textContent=description;$("#breadcrumb-view").textContent=currentView==="overview"?"Overview":title;document.title=`TaskForge AI · ${title}`;
    for(const link of document.querySelectorAll("[data-view]")){if(link.dataset.view===currentView)link.setAttribute("aria-current","page");else link.removeAttribute("aria-current");}
    $("#sidebar").classList.remove("open");$("#menu-button").setAttribute("aria-expanded","false");render();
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
  $("#refresh-button").addEventListener("click",()=>refresh(true));
  $("#poll-button").addEventListener("click",()=>{paused=!paused;updateSync();if(!paused)refresh();});
  $("#menu-button").addEventListener("click",()=>{const open=$("#sidebar").classList.toggle("open");$("#menu-button").setAttribute("aria-expanded",String(open));});
  for(const dialog of document.querySelectorAll("dialog")){
    $(".dialog-close",dialog).addEventListener("click",()=>dialog.close());
    dialog.addEventListener("click",event=>{const rect=dialog.getBoundingClientRect();if(event.target===dialog&&(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom))dialog.close();});
  }
  for(const copy of document.querySelectorAll("[data-copy]"))copy.addEventListener("click",async()=>{try{await navigator.clipboard.writeText(copy.dataset.copy);$("#copy-status").textContent="Command copied. Paste it into your terminal.";}catch{$("#copy-status").textContent="Copy is unavailable in this browser. Select and copy the command text above.";}});
  document.addEventListener("keydown",event=>{if(event.key==="Escape"){$("#sidebar").classList.remove("open");$("#menu-button").setAttribute("aria-expanded","false");}});
  document.addEventListener("visibilitychange",()=>{if(!document.hidden&&!paused)refresh();});
  window.addEventListener("hashchange",updateNavigation);
  updateNavigation();refresh();setInterval(()=>{if(!document.hidden)refresh();},5000);
})();
