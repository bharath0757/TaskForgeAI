# Reproducing a run

Use the exact TaskForge commit, a Python 3.12+ environment, a separate Click clone, a verified full Click commit SHA, and an immutable validation image ID. The organizer-approved SHA is still unknown; a developer-selected SHA must remain labeled provisional.

1. Run `uv sync --locked` for the core. The pinned build dependency must be available from the package index or cache.
2. Install Harbor using `uv pip install -r requirements-harbor.txt`. Retain the complete installed dependency listing for a real evaluation; transitive optional dependencies are not yet locked by this repository.
3. Set the baseline and immutable image in `configs/click.toml`. The default repository path is `../../click`, resolved from the configuration directory.
4. Run `uv run --no-sync taskforge doctor --json`. Resolve each failed prerequisite before a live benchmark.
5. Run the manual Harbor fixture. Preserve the actual Oracle and NOP result files; source inspection alone is insufficient.
6. Configure the approved live endpoint and model, then run generation. Retain the private run directory and all per-attempt artifacts.
7. Revalidate a saved `bundle.json` with `taskforge validate`. This reruns gates without another generation call.

Repository indexing is cached by baseline SHA, source directory and generator version. Validation is rerun; cached execution results are never substituted for fresh evidence. Resume requires the original configuration hash and creates a new run from saved bundles. It does not reproduce missing model responses or continue a half-written provider request.

Artifact-level reproduction means rerunning the same saved tests and patches against the same baseline and environment. It does not guarantee that a later stochastic model call generates byte-identical artifacts. Provider/model, settings, prompt version, artifact hashes, Python version, baseline and image identity are retained where the corresponding stages execute.

The development Dockerfiles use mutable base-image tags and package repositories. For a submission, pin image digests, record system package versions, lock tool transitive dependencies, and preserve the relevant image. A local image ID identifies the existing image; it does not by itself make that image available on another machine.

`uv run --no-sync` uses the prepared environment without updating it. A subsequent exact `uv sync` can remove optional packages outside the core lock. This behavior is documented in [uv's locking and syncing guide](https://docs.astral.sh/uv/concepts/projects/sync/).
