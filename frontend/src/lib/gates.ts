import type { GateStatus, PipelineStageId } from '../api/types';

export interface GateDefinition {
  id: string;
  name: string;
  category: 'Contract' | 'Review' | 'Execution' | 'Mutation' | 'Repeatability' | 'Harbor';
  description: string;
  expectedOutcome: string;
}

export const GATE_DEFINITIONS: GateDefinition[] = [
  {
    id: 'G01',
    name: 'Structured artifact validation',
    category: 'Contract',
    description: 'Strict dataclass schemas, non-empty criteria, valid patch paths, and mutant boundaries.',
    expectedOutcome: 'Valid typed artifacts with no contract or patch-path violations',
  },
  {
    id: 'G02',
    name: 'Feature novelty',
    category: 'Review',
    description: 'Live generation check and repository-informed novelty review against baseline Click.',
    expectedOutcome: 'Live (non-mock) generation approved with no unresolved review concerns',
  },
  {
    id: 'G03',
    name: 'Baseline regression',
    category: 'Execution',
    description: 'Existing Click regression suite executes inside the immutable Docker sandbox.',
    expectedOutcome: 'All baseline regression tests pass with zero skips or errors',
  },
  {
    id: 'G04',
    name: 'Feature fail-before',
    category: 'Execution',
    description: 'Generated feature tests execute against unpatched baseline; every AC must fail by assertion.',
    expectedOutcome: 'Behavioral assertion failures for every acceptance criterion before patch',
  },
  {
    id: 'G05',
    name: 'Patch applicability',
    category: 'Execution',
    description: 'Reference patch applies cleanly via isolated git apply without modifying test files.',
    expectedOutcome: 'Clean patch application modifying only declared source files with valid Python AST',
  },
  {
    id: 'G06',
    name: 'Feature pass-after',
    category: 'Execution',
    description: 'Generated feature tests run after applying the reference patch with identical test collection.',
    expectedOutcome: 'All collected feature tests pass with zero failures or skips',
  },
  {
    id: 'G07',
    name: 'Post-patch regression',
    category: 'Execution',
    description: 'Original Click regression suite re-executes after applying the reference patch.',
    expectedOutcome: 'All baseline regression tests continue to pass with identical collection',
  },
  {
    id: 'G08',
    name: 'Mutation testing',
    category: 'Mutation',
    description: '3–5 plausible incorrect variants against baseline must fail feature assertions cleanly.',
    expectedOutcome: 'All valid behavioral mutants killed while baseline regressions stay intact',
  },
  {
    id: 'G09',
    name: 'Specification-to-test alignment',
    category: 'Contract',
    description: 'Every acceptance criterion maps explicitly to asserting top-level test_ functions.',
    expectedOutcome: '100% traceability coverage between acceptance criteria and asserting tests',
  },
  {
    id: 'G10',
    name: 'Security and leakage',
    category: 'Review',
    description: 'Static AST safety checks and leakage inspection ensuring tests/patches remain isolated.',
    expectedOutcome: 'No forbidden imports, dynamic eval, or private solution/verifier leakage',
  },
  {
    id: 'G11',
    name: 'Repeatability',
    category: 'Repeatability',
    description: 'Fresh baseline and patched snapshots re-execute cleanly and match earlier outcomes.',
    expectedOutcome: 'Clean repeated executions agree on test identities and failure sets',
  },
  {
    id: 'G12',
    name: 'Harbor Oracle and NOP',
    category: 'Harbor',
    description: 'Fresh Harbor 0.25.0 Oracle (reward 1.0) and NOP (reward 0.0) trials without exceptions.',
    expectedOutcome: 'Oracle reward = 1.0 and NOP reward = 0.0 with clean trial completion',
  },
];

export const STAGE_METADATA: Array<{
  id: PipelineStageId;
  order: number;
  label: string;
  shortLabel: string;
  description: string;
  independentGroup?: 'generation-split';
}> = [
  {
    id: 'repository_analysis',
    order: 1,
    label: 'Repository Analysis',
    shortLabel: 'Analyze',
    description: 'Read pinned Git commit objects, verify SHA, and index public Python AST symbols.',
  },
  {
    id: 'candidate_discovery',
    order: 2,
    label: 'Candidate Discovery',
    shortLabel: 'Discover',
    description: 'Propose behavioral feature gaps grounded in cited baseline files and APIs.',
  },
  {
    id: 'candidate_ranking',
    order: 3,
    label: 'Candidate Ranking',
    shortLabel: 'Rank',
    description: 'Score candidates across testability, usefulness, feasibility, compatibility, and diversity.',
  },
  {
    id: 'specification_generation',
    order: 4,
    label: 'Specification Generation',
    shortLabel: 'Spec',
    description: 'Synthesize problem statement, public API contract, edge cases, and AC-1..N criteria.',
  },
  {
    id: 'test_generation',
    order: 5,
    label: 'Independent Test Generation',
    shortLabel: 'Tests',
    description: 'Generate pytest feature tests & traceability from specification without seeing reference patch.',
    independentGroup: 'generation-split',
  },
  {
    id: 'patch_generation',
    order: 6,
    label: 'Reference Patch Generation',
    shortLabel: 'Patch',
    description: 'Generate baseline unified diff from specification without seeing generated feature tests.',
    independentGroup: 'generation-split',
  },
  {
    id: 'deterministic_validation',
    order: 7,
    label: 'Deterministic Validation',
    shortLabel: 'Gates G01–G11',
    description: 'Execute Docker sandbox regression, fail-before, pass-after, alignment, and repeatability checks.',
  },
  {
    id: 'mutation_testing',
    order: 8,
    label: 'Mutation Testing',
    shortLabel: 'Mutants',
    description: 'Run 3–5 plausible incorrect implementations against baseline to verify test sensitivity (G08).',
  },
  {
    id: 'harbor_evaluation',
    order: 9,
    label: 'Harbor Evaluation',
    shortLabel: 'Harbor 0.25.0',
    description: 'Stage private task package and execute fresh Oracle (1.0) and NOP (0.0) Harbor trials (G12).',
  },
  {
    id: 'final_export',
    order: 10,
    label: 'Final Export',
    shortLabel: 'Export',
    description: 'Verify package digest match and atomically promote accepted task package.',
  },
];

export const GATE_STATUS_LABELS: Record<GateStatus, string> = {
  pass: 'Passed',
  fail: 'Behavioral fail',
  infrastructure_error: 'Infra error',
  skipped: 'Skipped',
  not_run: 'Not run',
};
