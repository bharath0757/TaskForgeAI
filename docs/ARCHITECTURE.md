# Implementation design

The application has one process, filesystem evidence, a provider protocol and an injected Docker sandbox. There is no backend service or external database.

`models.py` contains strict recursive decoding and typed artifact contracts. `config.py` resolves paths relative to configuration. `repository.py` reads the exact Git commit and indexes public APIs using AST. `generation.py` isolates stage payloads. `providers.py` supplies deterministic mock fixtures and a bounded HTTPS JSON adapter. `security.py` rejects unsafe artifacts before execution.

`validation.py` records all twelve mandatory gates and stops on failure. `sandbox.py` executes tests and classifies JUnit outcomes. `harbor.py` stages a private package, runs Oracle/NOP, and promotes only matching validated artifacts. `pipeline.py` handles candidate budgets, regeneration and resumption. `evidence.py` writes JSON atomically and generates a static HTML dashboard. `cli.py` exposes the workflow.

Source code, configuration, provider/model identifiers, prompt version, artifact hashes, baseline SHA and image ID bind provenance. Cached analysis keys include baseline, source directory and generator version. Validation results are never reused from cache.

The initial runtime deliberately uses standard-library dataclasses, argparse and unittest so it can run in the constrained offline Windows environment. pytest remains the generated-task test runner inside containers. Adding Pydantic/Typer is optional follow-up work, not a claim that those libraries are already in use. Sequential validation is the current supported behavior; bounded concurrency and cancellation-aware multi-process orchestration remain pending.
