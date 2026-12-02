# Validation semantics

The twelve gates are recorded individually as `pass`, `fail`, `infrastructure_error`, `skipped` or `not_run`. Only a complete set of passing mandatory gates can qualify a live task. A missing gate does not inherit the outcome of a prior run.

## Before and after

The unchanged baseline regression suite must pass before feature testing. Feature absence requires ordinary assertion failures from a nonempty collected suite. Missing imports, missing dependencies, exceptions outside an assertion, collection errors, skips, timeouts and absent/malformed JUnit XML do not count as feature absence. Tests for a new public API should assert its existence before invoking it.

The reference patch is applied in a disposable snapshot. Patch paths are restricted and source is parsed before execution. The feature suite and original regressions then must pass. Repeatability creates fresh snapshots and repeats baseline and patched checks rather than trusting earlier files.

## Mutation evidence

Each mutant is a separate patch against the original baseline, not a patch against the reference implementation. A meaningful mutant must apply, remain executable, preserve baseline regressions and fail the feature assertions associated with its declared defect. Invalid mutants are not counted as successful kills. A survivor blocks acceptance; it requires review for equivalence or test/specification gaps.

The reported selected-mutant score is detected valid mutants divided by evaluated valid mutants. Rejected runs may have incomplete mutation evaluation. Even a 100% score on three selected mutants is evidence about those mutants only, not a proof that all incorrect implementations are rejected.

## Harbor evidence

Oracle should receive reward 1.0 and NOP reward 0.0. Both trials must complete without infrastructure exceptions. A missing reward or failed trial is not a successful NOP evaluation. Raw results are retained privately for inspection.

The manual fixture checks Harbor's package and trial plumbing. It does not demonstrate Click regression compatibility or automatic feature generation, and it never counts toward the final task target.

## Limits

Novelty and leakage reviews are heuristic. Static checks do not prove arbitrary Python code safe. Tests execute in a restricted Docker environment, but generated code shares the interpreter with pytest and could attempt to manipulate results. See [THREAT_MODEL.md](THREAT_MODEL.md) for unresolved boundaries and the stronger isolation needed for hostile workloads.

An automated quality target is not an achieved result. Keep simulated unit tests, actual local tests, actual Docker runs and actual Harbor rewards clearly labeled in any demonstration or submission.
