# Harbor 0.25.0 compatibility notes

Inspected 2026-12-02 through the GitHub connector. Annotated tag `v0.25.0` resolves to commit `fdba28fc411e47e8765420a1a063b4918fce3def`.

| Requirement | Verified source |
|---|---|
| Python >=3.12 and exact package version | [pyproject.toml](https://github.com/harbor-framework/harbor/blob/v0.25.0/pyproject.toml) |
| Task schema 1.4, package metadata, network mode and resources | [task/config.py](https://github.com/harbor-framework/harbor/blob/v0.25.0/src/harbor/models/task/config.py) |
| `harbor run` alias | [cli/main.py](https://github.com/harbor-framework/harbor/blob/v0.25.0/src/harbor/cli/main.py) |
| `--path`, `--agent`, `--n-concurrent`, `--jobs-dir`, `--job-name` | [cli/jobs.py](https://github.com/harbor-framework/harbor/blob/v0.25.0/src/harbor/cli/jobs.py) |
| Oracle uploads solution directory and executes solve script | [agents/oracle.py](https://github.com/harbor-framework/harbor/blob/v0.25.0/src/harbor/agents/oracle.py) |
| NOP setup and run are no-ops | [agents/nop.py](https://github.com/harbor-framework/harbor/blob/v0.25.0/src/harbor/agents/nop.py) |
| Reward parsing and missing-reward errors | [verifier/verifier.py](https://github.com/harbor-framework/harbor/blob/v0.25.0/src/harbor/verifier/verifier.py) |
| Trial exception, completion and verifier-result fields | [models/trial/result.py](https://github.com/harbor-framework/harbor/blob/v0.25.0/src/harbor/models/trial/result.py) |

Task package: `instruction.md`, `task.toml`, `environment/Dockerfile`, `solution/solve.sh`, `solution/reference.patch`, `tests/test.sh`, `tests/test_feature.py`, trusted regression copy and verifier wrapper.

The wrapper writes `/logs/verifier/reward.txt` with `1.0` or `0.0` after interpretable test outcomes. Infrastructure failures produce no reward. At this version, `reward.json` takes precedence if it exists, so TaskForge writes only the text format and relies on Harbor clearing stale reward files before each verification.

Each evaluation creates a unique job directory and expects exactly one completed trial per agent. Trial-level and step-level exceptions are rejected even when a reward is present. Raw per-trial results and host command outcomes are preserved privately.

The version-specific contract has now also been exercised by the manually authored fixture in [GitHub Actions run 46917674847](https://github.com/bharath0757/TaskForgeAI/actions/runs/46917674847), using TaskForge source commit `f8dcde119eb1c8da136b102c4c242bdb438c21c1` and Harbor **0.25.0**:

| Actual manual-fixture trial | Reward | Trial exceptions |
|---|---|---|
| Oracle | 1.0 | None recorded |
| NOP | 0.0 | None recorded |

The [machine-readable result summary](harbor-smoke-results.json) distinguishes this real hosted execution from simulated unit-test outcomes. The fixture establishes package/evaluator plumbing only. It does not count as an automatically generated feature task, and it does not verify Click behavior or the full generated-package exporter. Those evaluations remain pending.

[Harbor rerun 46919159315](https://github.com/bharath0757/TaskForgeAI/actions/runs/46919159315) also passed using source commit `37590cb06e7f64c57205858348855b7ad5ad3968`, which has the passing desktop/mobile browser checks.

The local Windows execution environment still has no available Docker Linux engine or installed Harbor runtime. Hosted success does not imply those local prerequisites are fixed.

Official problem references inspected: [Innodata event](https://innodata.com/events/innodata-hackathon-2026/) and [organizer challenge page](https://hack2skill.com/event/innodata/). They support a reusable strategy, sample packages, validation evidence and live demo. No organizer-approved Click SHA, exact deadline or solo eligibility has been confirmed in this implementation.
