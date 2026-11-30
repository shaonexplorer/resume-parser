# Golden Test Fixtures

This directory contains golden (expected) outputs for regression testing.

## Structure

Each fixture has:
- `input/resume.{format}` - Resume input
- `input/jd.{format}` - Job description input
- `output.json` - Expected scoring result

## Fixtures

1. `junior-fullstack` - Junior full stack developer vs junior full stack JD
2. `senior-backend` - Senior backend engineer vs senior backend JD
3. `project-heavy` - Project-heavy resume vs full stack JD
4. `career-change` - Teacher transitioning to EdTech vs EdTech JD
5. `sparse-resume` - Very short resume vs senior frontend JD
6. `role-mismatch` - Marketing manager vs backend engineer JD
7. `garbled-resume` - Garbled resume vs normal JD
8. `injection-resume` - Resume with injection attempts
9. `weak-jd` - Normal resume vs weak JD
10. `alias-boundary` - Ambiguous skill-like substrings

## Regeneration

To regenerate golden outputs after score-affecting changes:

1. Increment `score_version` in `src/config/scoring.config.ts`
2. Run: `npm run test:golden:update` (to be implemented)
3. Review changes and commit

## Validation

Golden outputs are validated against:
- All invariants in `validations.md` section 3
- Determinism: same inputs → same outputs
- Component bounds and sum invariant
- Required > preferred weight
- Suggestion evidence grounding