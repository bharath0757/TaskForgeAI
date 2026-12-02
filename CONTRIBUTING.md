# Contributing

Use Python 3.12+ and a feature branch. Run `PYTHONPATH=src python -m unittest discover -s tests -v` before proposing a change. Preserve independent test/patch generation, immutable baseline identity, strict artifact decoding and fail-closed acceptance.

Add tests for meaningful behavior or security boundaries. Never replace a failed live evaluation with simulated results. Keep generated evidence and secrets out of source commits. Record infrastructure blockers and distinguish source inspection from execution verification.

For optional quality tools, install `requirements-dev.txt` and run the checks documented in README. Do not claim clean lint, typing, coverage or security results until those commands have actually passed.
