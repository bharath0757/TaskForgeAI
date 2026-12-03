# Five-minute demonstration

## Available recorded demonstration

Open https://taskforge-studio.vercel.app. Explain that it is a genuine recorded
snapshot with execution offline. Show zero accepted tasks and the export timestamp,
then the cancelled generation run. Show Quality gates and Mutation testing as
unexecuted, and Harbor evaluations with the manual Oracle 1.0/NOP 0.0 clearly
separated from generated tasks. Open Provenance for source digests and Local AI
for the selected local Gemma model. Show dark/light mode and keyboard navigation.

Generation controls are intentionally disabled on the hosted site. No accepted
generated task or package exists to demonstrate. The owner approved keeping this
recorded production site available. Deployment protection is retained; arrange
authorized access for reviewers if required, without publishing credentials.
Use the local workflow below only when Docker's server check succeeds.



Current integrated checkpoint: use `D:/workspace/taskforge-submission` on
`integration/submission`. Start `taskforge serve --port 8765` and open the
same-origin Studio. Its New run dialog calls the actual backend; unavailable
prerequisites produce a blocked run with real events and zero accepted tasks.
The executed example is documented in integrated-browser-results.json.

For a live generation demo, first complete `scripts/run-live.ps1 -Count 1
-CandidateBudget 3` from a normal Windows PowerShell session with Docker's Linux
engine ready and the coding model installed. Do not skip prerequisite failures.
There is currently no accepted generated task to demonstrate. The steps below
describe the intended full demo only after their corresponding evidence exists.

1. Explain Track 1 and why missing dependencies must not count as a missing feature.
2. Run `taskforge doctor --json`; show actual prerequisites and the baseline status.
3. Run `analyze`, then live `discover`, and inspect the candidate evidence paths.
4. Show independent generation requests in the code and artifact hashes in the run evidence.
5. With Docker available, run one candidate and show assertion fail-before, pass-after and unchanged regressions.
6. Show one plausible mutant caught by tests and one rejected candidate's reason.
7. Show real Harbor Oracle/NOP trial files, then the dashboard and accepted package.

Until live integration is completed, demonstrate the offline tests and empty dashboard honestly. Label the mock fixture as synthetic. Do not display simulated unit-test rewards as a benchmark result. The manual Harbor fixture proves the evaluator connection only and never counts as a generated feature task.
