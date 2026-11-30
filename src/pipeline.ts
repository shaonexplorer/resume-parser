/**
 * Pipeline orchestration - wires together all steps.
 * Single entry point for scoring a resume against a JD.
 */

import { normalize, flattenJsonResume } from './normalize.js';
import { preflight, validateJD } from './preflight.js';
import { extractJdSafe, extractResumeSafe } from './extract.js';
import { verifyResumeSkills } from './skills.js';
import { computeScore, type ScoreOutput } from './score.js';
import { safeSuggest } from './suggest.js';
import { ResultSchema, type Result } from './schemas.js';

export interface PipelineInput {
  resumeRaw: string;
  jdRaw: string;
  resumeFormat?: 'text' | 'markdown' | 'json' | 'pdf_text';
}

export interface PipelineResult extends Result {}

/**
 * Main pipeline function.
 * Input -> Normalize -> Preflight -> LLM Extraction -> Verification -> Scoring -> Suggestions -> Validated Output
 */
export async function scoreResume(input: PipelineInput): Promise<PipelineResult> {
  const { resumeRaw, jdRaw, resumeFormat = 'markdown' } = input;

  // 1. Normalize inputs
  let resumeText: string;
  if (resumeFormat === 'json') {
    try {
      const json = JSON.parse(resumeRaw);
      resumeText = normalize(flattenJsonResume(json));
    } catch {
      resumeText = normalize(resumeRaw);
    }
  } else {
    resumeText = normalize(resumeRaw);
  }
  const jdText = normalize(jdRaw);

  // 2. Preflight checks (before any LLM call)
  const pf = preflight(resumeText);
  if (pf.reject) {
    return emptyResult('rejected_input', [pf.reject]);
  }

  const jdCheck = validateJD(jdText);
  if (jdCheck.reject) {
    return emptyResult('rejected_input', [jdCheck.reject]);
  }

  // 3. LLM Extraction (parallel)
  const [jdData, resData] = await Promise.all([
    extractJdSafe(jdText),
    extractResumeSafe(pf.clean),
  ]);

  // 3b. Detect extraction failure (timeout, model error, etc.)
  // If both role_family is 'other' AND no skills extracted, extraction likely failed
  const extractionFailed =
    resData.role_family === 'other' && resData.skills.length === 0;
  if (extractionFailed) {
    return emptyResult('extraction_failed', [
      'LLM extraction failed - timeout or model error. Please retry or check model configuration.',
    ]);
  }

  // 4. Evidence verification (kills hallucination)
  const verified = verifyResumeSkills(pf.clean, resData);

  // 5. Deterministic scoring
  const scored = computeScore({
    jd: jdData,
    resume: resData,
    verifiedSkills: verified,
    resumeText: pf.clean,
  });

  // 6. Grounded suggestions (with validation & fallback)
  const suggestions = await safeSuggest(scored, pf.clean, jdText);

  // 7. Build final result with Zod validation
  const result = ResultSchema.parse({
    ...scored,
    status: pf.injected ? 'integrity_flag' : scored.status,
    warnings: [...pf.warnings, ...scored.warnings],
    actionable_suggestions: suggestions,
  });

  return result;
}

/**
 * Create empty result for non-scoreable inputs.
 */
function emptyResult(
  status: 'rejected_input' | 'role_mismatch' | 'integrity_flag' | 'extraction_failed',
  warnings: string[]
): PipelineResult {
  return {
    ats_score: 0,
    breakdown: {
      skills_match: { score: 0, max: 50 },
      experience_alignment: { score: 0, max: 30 },
      structure_clarity: { score: 0, max: 20 },
    },
    matched_skills: [],
    missing_skills: [],
    actionable_suggestions: [],
    warnings,
    status,
  };
}

/**
 * Cache key for extraction results (optional optimization).
 * Same extraction in, same score out.
 */
export function getCacheKey(resumeClean: string, jd: string): string {
  // Simple hash for caching - in production use crypto.createHash('sha256')
  let hash = 0;
  const str = resumeClean + '\n---\n' + jd;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash) + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash).toString(16);
}