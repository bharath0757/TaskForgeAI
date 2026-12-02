# Continuous integration and quality checks

`ci.yml` runs compilation, standard-library tests, package installation and installed CLI help on Python 3.12/3.13, on both Linux and Windows. It runs on pushes and pull requests, uses read-only repository permissions, disables persisted checkout credentials, and allows all matrix jobs to finish so one platform failure does not hide the others.

[Core CI run 46919159070](https://github.com/bharath0757/TaskForgeAI/actions/runs/46919159070) passed all four Linux/Windows and Python 3.12/3.13 combinations, including **90 offline tests**, package installation and installed CLI checks. The earlier [run 46917986157](https://github.com/bharath0757/TaskForgeAI/actions/runs/46917986157) also passed. These tests exercise core logic, local Git and loopback HTTP behavior. Simulated Docker/Harbor responses within unit tests are not benchmark evidence.

`quality.yml` is manually dispatched. Lint, formatting, typing, coverage, source-security analysis, dependency audit and package build are separate jobs. A lint error therefore does not prevent the other checks from producing results. These checks are required work before a submission-ready release; defining the workflow is not evidence that they pass.

`integration.yml` runs on relevant pull-request paths and manual dispatch. It installs Harbor exactly 0.25.0, executes the manually authored fixture with Oracle and NOP, and retains actual job outputs for seven days even if evaluation fails. It does not run a live LLM or count the fixture as a generated task.

[Harbor run 46917674847](https://github.com/bharath0757/TaskForgeAI/actions/runs/46917674847), using source commit `f8dcde119eb1c8da136b102c4c242bdb438c21c1`, completed actual containerized trials with **Oracle reward 1.0 and NOP reward 0.0**, with no recorded trial exceptions. See [the machine-readable summary](harbor-smoke-results.json). Generated Click packages still require their own complete evaluations.

`ui.yml` runs on pushes and pull requests using Ubuntu 24.04 and Playwright 1.56.0. [Browser run 46919159248](https://github.com/bharath0757/TaskForgeAI/actions/runs/46919159248), from source commit `37590cb06e7f64c57205858348855b7ad5ad3968`, passed all **eight test groups**. Checks cover desktop interactions, all seven views at 375-pixel width, search/status filters, keyboard dialog controls and focus return, workflow guidance, XSS-safe text rendering, and absence of JavaScript errors. The browser test data is a temporary synthetic fixture, not actual generated-task evidence. This passing smoke workflow is not a full accessibility audit.

## Verified action pins

Persistent summaries: [browser UI results](ui-smoke-results.json) and [Harbor fixture results](harbor-smoke-results.json). The [browser screenshot archive](https://github.com/bharath0757/TaskForgeAI/actions/runs/46919159248/artifacts/15626156612) expires on 2026-12-09. [Harbor rerun 46919159315](https://github.com/bharath0757/TaskForgeAI/actions/runs/46919159315) also passed at source commit `37590cb06e7f64c57205858348855b7ad5ad3968`.

The following public action tags were resolved through their GitHub API refs on 2026-12-02. Workflows use the returned commit SHAs rather than moving tags.

| Action | Tag inspected | Commit | Source |
|---|---|---|---|
| checkout | v4 | `11d5960a326750d5838078e36cf38b85af677262` | [GitHub ref](https://api.github.com/repos/actions/checkout/git/ref/tags/v4) |
| setup-python | v5 | `a26af69be951a213d495a4c3e4e4022e16d87065` | [GitHub ref](https://api.github.com/repos/actions/setup-python/git/ref/tags/v5) |
| upload-artifact | v4 | `ea165f8d65b6e75b540449e92b4886f43607fa02` | [GitHub ref](https://api.github.com/repos/actions/upload-artifact/git/ref/tags/v4) |

These are verified references, not a claim that the selected action versions are the newest available. Review and update pins deliberately.

## Remaining release work

- Execute the extended quality/security workflow and test the UI with actual generated-task evidence; core CI, the manual Harbor fixture and desktop/mobile browser smoke tests are already verified as described above.
- Lock and audit the optional tools' transitive dependencies; the core `uv.lock` does not include Harbor or the development tools.
- Run a full secret scan such as Gitleaks. A completed scan is not yet claimed or provided by these workflows.
- Pin the runner/container/toolchain provenance needed for final reproducibility. GitHub's `*-latest` runner labels and the development image's package repositories can change.
- Audit Harbor runtime isolation, network policy and container cleanup on the actual execution host.
