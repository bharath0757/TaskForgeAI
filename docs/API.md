# Core interfaces

TaskForge exposes Python functions and a CLI. All paths passed to the CLI should be local paths. Repository files are read from the configured full Git commit, not from uncommitted working-tree contents.

| Interface | Input | Result |
|---|---|---|
| `load_config(path)` | TOML path | Validated `Config`; repository and evidence paths resolved relative to the TOML file |
| `index_repository(config)` | Configuration with existing repository and exact SHA | API index containing source paths, public symbols, tests, docs and content hash |
| `discover(provider, index, budget)` | Provider, index and candidate limit | Ranked candidates and structured discovery rejection reasons |
| `generate_bundle(provider, repository, index, candidate, source_dir)` | Baseline context and candidate | Specification, independent tests, patch, mutants and review |
| `validate(bundle, config, repository, output)` | Saved artifacts, baseline and private output directory | `Validation` with twelve gate results and associated evidence files |
| `generate(config, count, dry_run=False)` | Configuration and desired accepted count | Durable run record; a shortfall is reported when acceptance is below the target |
| `resume(config, run_file)` | Original configuration and prior run record | New validation run using saved bundles, without provider calls |
| `dashboard(root, destination)` | Evidence root and HTML path | Static public report and actual result counts |

The `Provider` protocol has `name`, `model`, `mock`, `history` and `complete(stage, payload)`. Requests are stateless. `MockProvider` is explicitly synthetic. `HTTPProvider` uses the configured HTTPS endpoint and environment variable credential; the credential is not part of artifact JSON.

## Contract behavior

`parse(Type, value)` strictly decodes dataclasses. It rejects unknown fields, missing required values, invalid enums, numeric booleans and non-finite scores. No arbitrary model-generated code is evaluated while decoding. `ContractError` represents invalid artifacts or policy violations.

`Validation.accepted` is the acceptance predicate. Missing, repeated or non-passing gates prevent acceptance, as does mock generation. A matching artifact hash and baseline identity are checked before an accepted package is produced. Editing a report manually is not a supported acceptance workflow; evidence is trusted local data, not a signed attestation.

## CLI behavior

Use `taskforge --help` or `taskforge <command> --help` for supported options. `--json` requests machine-readable output. Successful operations return code 0; invalid configuration, blocked prerequisites or generation shortfalls return code 2. A dry run can make a live discovery request but never validates or accepts tasks.

The `serve` command exposes a read-only UI on loopback. It is not a remote job API, does not launch paid generation, and must not be used as a public evidence-file server. The interactive dashboard consumes sanitized summaries; private source bundles remain on disk.
