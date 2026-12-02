# Continuous integration and quality checks

`ci.yml` runs compilation, standard-library tests, package installation and installed CLI help on Python 3.12/3.13, on both Linux and Windows. It runs on pushes and pull requests, uses read-only repository permissions, disables persisted checkout credentials, and allows all matrix jobs to finish so one platform failure does not hide the others.

`quality.yml` is manually dispatched. Lint, formatting, typing, coverage, source-security analysis, dependency audit and package build are separate jobs. A lint error therefore does not prevent the other checks from producing results. These checks are required work before a submission-ready release; defining the workflow is not evidence that they pass.

`integration.yml` is manually dispatched. It installs Harbor exactly 0.25.0, executes the manually authored fixture with Oracle and NOP, and retains actual job outputs for seven days even if evaluation fails. It does not run a live LLM or count the fixture as a generated task. Run it on the implementation branch when that branch is available in the workflow selector.

## Verified action pins

The following public action tags were resolved through their GitHub API refs on 2026-12-02. Workflows use the returned commit SHAs rather than moving tags.

| Action | Tag inspected | Commit | Source |
|---|---|---|---|
| checkout | v4 | `11d5960a326750d5838078e36cf38b85af677262` | [GitHub ref](https://api.github.com/repos/actions/checkout/git/ref/tags/v4) |
| setup-python | v5 | `a26af69be951a213d495a4c3e4e4022e16d87065` | [GitHub ref](https://api.github.com/repos/actions/setup-python/git/ref/tags/v5) |
| upload-artifact | v4 | `ea165f8d65b6e75b540449e92b4886f43607fa02` | [GitHub ref](https://api.github.com/repos/actions/upload-artifact/git/ref/tags/v4) |

These are verified references, not a claim that the selected action versions are the newest available. Review and update pins deliberately.

## Remaining release work

- Execute all workflows and review their actual outcomes.
- Lock and audit the optional tools' transitive dependencies; the core `uv.lock` does not include Harbor or the development tools.
- Run a full secret scan such as Gitleaks. A completed scan is not yet claimed or provided by these workflows.
- Pin the runner/container/toolchain provenance needed for final reproducibility. GitHub's `*-latest` runner labels and the development image's package repositories can change.
- Audit Harbor runtime isolation, network policy and container cleanup on the actual execution host.
