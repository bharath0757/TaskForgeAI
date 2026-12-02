# Threat model

## Boundaries

Repository content, provider responses, Python tests, patches and mutants are untrusted. Operator configuration and TaskForge source are trusted. Generated Python is never executed on the host by TaskForge. Host commands use argument arrays without a shell and exclude provider credentials from their environment.

Pinned Git objects are read without checking out the original repository. Binary fixtures are preserved through a validated Git archive. Symlinks, submodules, path traversal, ambiguous paths, oversized files and archives are rejected. Patches can change existing Python files only inside the configured source directory. They cannot change tests, dependencies, CI, file modes or verifier files. Local disposable Git metadata prevents parent repositories from influencing patch path handling. Declared files must actually change.

Docker validation runs non-root, without network, with dropped capabilities, no-new-privileges, a read-only root, read-only repository/verifier mounts, CPU/memory/PID limits, bounded execution and forced cleanup. The result directory is the only writable host mount. No API keys or Docker socket enter generated workloads.

The live provider uses HTTPS, disallows redirects, limits request count and response size, and records hashes/usage instead of prompt transcripts. The evidence bundle still contains private tests and solutions; do not publish it as the dashboard. Dashboard content is escaped and uses no scripts or external assets.

## Known limitations requiring further work

- Python code can monkeypatch pytest or otherwise forge in-process test evidence. AST restrictions and a model review do not prove the absence of malicious behavior. For hostile evaluations, use a disposable VM and independently trusted verification.
- Imported source code can inspect or alter writable container state. The main Docker runner is hardened, but Harbor agent/verifier isolation and resource-policy enforcement still require runtime auditing. Do not claim the same restrictions for unexecuted Harbor jobs.
- Shell-client timeouts trigger forced cleanup for TaskForge's direct Docker runs. Harbor owns its trial lifecycle; interruption/timeout cleanup of Harbor jobs is not yet proven.
- Non-root users and read-only mounts do not protect against Docker/runtime/kernel vulnerabilities.
- Local evidence JSON is not signed or tamper-proof. Only runs from a trusted operator workspace should be considered evidence.
- Configured provider endpoints receive repository context. Use only an approved endpoint; cost accounting has request/token bounds but no monetary limit.
- Development image tags, apt repositories and optional tool transitive dependencies are not fully pinned. Record immutable image provenance and lock all dependencies before submission.
- Secret scanning is heuristic; no completed Gitleaks audit is claimed. Never put actual secrets in fixture inputs or prompts.
- HTTP logs redact configured keys and common token shapes, but arbitrary sensitive business content cannot be automatically identified.

These limits are release blockers for hostile-code claims. The project is currently intended for controlled benchmark research in disposable environments.
