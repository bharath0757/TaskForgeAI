# Source security review - 3 December 2026

Bandit 1.9.2 originally reported five low and one medium findings. The following
five rule instances are narrowly annotated in source after review; they are not
a blanket security guarantee or disabled scan rules.

| Rule | Location | Review and compensating controls |
|---|---|---|
| B404 | execution.py import | subprocess is required for trusted host tools; generated Python is executed through Docker |
| B603 | execution.py Popen | argv list, shell=False, explicit environment allowlist, timeout and process cleanup |
| B105 | models.py Status.PASS | public status string, not a password |
| B405 | sandbox.py XML import | sole parse site is guarded as described below |
| B314 | sandbox.py XML parse | maximum 5 MB, DTD and ENTITY declarations rejected before parsing; invalid XML, wrong root and duplicate/missing test identities fail closed |

The B101 assertion was replaced by an explicit exception, so optimized Python
cannot remove that check. Regression tests exercise hostile XML, missing JUnit,
cleanup failures, absent/duplicate Harbor trials, step exceptions, nonfinite or
boolean rewards, public artifact allowlisting, package tampering, private
rejection redaction and event cursor identity. These use synthetic inputs and
never count as accepted generated tasks.

The reviewed Bandit scan reports zero remaining findings and five skipped rule
instances. Retain the original docs/fresh-bandit.json together with
docs/readiness-bandit.json for transparent comparison.

Dependency vulnerability auditing is separate and must run against all API,
development and Harbor requirements. A successful source scan cannot substitute
for that audit. Container isolation is still subject to the limitations in
THREAT_MODEL.md; JUnit spoofing by hostile in-process Python is not solved by
XML parsing guards.

