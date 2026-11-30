/**
 * Main scoring orchestrator - pure domain service.
 * Receives parsed inputs and configuration, returns score result.
 * No I/O, no network, no time, no LLM (for scoring).
 *
 * LLM integration for suggestion rephrasing only (MANDATORY).
 * LLM NEVER modifies scores - only rephrases deterministic suggestions.
 */

import type {
  ParsedResume,
  ParsedJobDescription,
  ScoreResult,
  ScoreStatus,
  SkillsScoreResult,
  ExperienceScoreResult,
  StructureScoreResult,
  ActionableSuggestion,
  SkillsMatchBreakdown,
  ExperienceProjectAlignmentBreakdown,
  StructureClarityBreakdown,
} from '../domain/types.js';
import { scoringConfig, type LLMProviderConfig } from '../config/scoring.config.js';
import { calculateSkillsScore } from './scoring/skills.scorer.js';
import { calculateExperienceScore, checkRoleMismatch } from './scoring/experience.scorer.js';
import { calculateStructureScore } from './scoring/structure.scorer.js';
import { generateSuggestions } from './suggestions/suggestion-generator.js';
import { hasSufficientJDSignal } from '../parsing/parse-job-description.js';
import { getSafeSecurityFlags } from '../parsing/injection-detector.js';
import { createLLMProvider, rephraseSuggestionsWithLLM, buildLLMContext } from './suggestions/llm-factory.js';
import type { LLMProvider } from './suggestions/llm-provider.js';

/**
 * LLM provider for suggestion rephrasing (MANDATORY).
 * Must be initialized via initializeLLMFromConfig() at application startup.
 * LLM NEVER modifies scores - only rephrases suggestion wording.
 */
let llmProvider: LLMProvider | null = null;

/**
 * Set the LLM provider for suggestion rephrasing.
 * Call this at application startup. LLM is MANDATORY.
 */
export function setLLMProvider(provider: LLMProvider): void {
  if (!provider) {
    throw new Error('LLM provider is mandatory and cannot be null');
  }
  llmProvider = provider;
}

/**
 * Get the current LLM provider.
 * Throws if not initialized.
 */
export function getLLMProvider(): LLMProvider {
  if (!llmProvider) {
    throw new Error('LLM provider not initialized. Call initializeLLMFromConfig() at startup.');
  }
  return llmProvider;
}

/**
 * Initialize LLM provider from configuration.
 * Call at application startup. LLM is MANDATORY - throws if not configured.
 */
export async function initializeLLMFromConfig(config?: Partial<LLMProviderConfig>): Promise<LLMProvider> {
  const { createLLMProvider } = await import('./suggestions/llm-factory.js');
  llmProvider = createLLMProvider(config);
  return llmProvider;
}

/**
 * Main scoring function - pure and deterministic for scoring.
 * LLM rephrasing for suggestions (MANDATORY).
 *
 * @param parsedResume - Parsed resume document
 * @param parsedJD - Parsed job description
 * @param llmProviderOverride - Optional LLM provider override for this call
 * @returns Score result with deterministic scoring, LLM-rephrased suggestions
 * @throws Error if LLM provider is not available or fails
 */
export async function scoreResume(
  parsedResume: ParsedResume,
  parsedJD: ParsedJobDescription,
  llmProviderOverride?: LLMProvider
): Promise<ScoreResult> {
  // Check for non-scoreable conditions
  const scoreableChecks = checkScoreability(parsedResume, parsedJD);
  if (!scoreableChecks.scoreable) {
    return buildNonScoreableResult(scoreableChecks.status, scoreableChecks.warnings, parsedResume);
  }

  // Calculate component scores (pure deterministic)
  const skillsResult = calculateSkillsScore(parsedResume, parsedJD);
  const experienceResult = calculateExperienceScore(parsedResume, parsedJD);
  const structureResult = calculateStructureScore(parsedResume);

  // Check role mismatch
  const roleMismatch = checkRoleMismatch(parsedResume, parsedJD);
  const status: ScoreStatus = roleMismatch ? 'role_mismatch' : 'scored';

  // Calculate total score
  const atsScore = skillsResult.score + experienceResult.score + structureResult.score;

  // Generate deterministic suggestions
  const suggestions = generateSuggestions(
    parsedResume,
    parsedJD,
    skillsResult,
    experienceResult,
    structureResult,
    roleMismatch
  );

  // Collect warnings
  const warnings = [
    ...parsedResume.quality.warnings,
    ...parsedJD.quality.warnings,
  ];

  // Security flags
  const securityFlags = [
    ...getSafeSecurityFlags(parsedResume.normalized.injectionFlags),
    ...getSafeSecurityFlags(parsedJD.normalized.injectionFlags),
  ];

  const skillsBreakdown: SkillsMatchBreakdown = {
    score: skillsResult.score,
    maxScore: skillsResult.maxScore,
    matchedCount: skillsResult.matchedCount,
    requiredCount: skillsResult.requiredCount,
    preferredCount: skillsResult.preferredCount,
    unclassifiedCount: skillsResult.unclassifiedCount,
    matchedSkills: skillsResult.matchedSkills,
    missingSkills: skillsResult.missingSkills,
  };

  const experienceBreakdown: ExperienceProjectAlignmentBreakdown = {
    score: experienceResult.score,
    maxScore: experienceResult.maxScore,
    roleTitleAlignment: experienceResult.roleTitleAlignment,
    responsibilityEvidence: experienceResult.responsibilityEvidence,
    projectAlignment: experienceResult.projectAlignment,
  };

  const structureBreakdown: StructureClarityBreakdown = {
    score: structureResult.score,
    maxScore: structureResult.maxScore,
    sectionsFound: structureResult.sectionsFound,
    notes: structureResult.notes,
  };

  // Build base result with deterministic suggestions
  let result: ScoreResult = {
    scoreVersion: scoringConfig.scoreVersion,
    scoreable: true,
    status,
    atsScore: Math.min(atsScore, 100),
    breakdown: {
      skillsMatch: skillsBreakdown,
      experienceProjectAlignment: experienceBreakdown,
      structureClarity: structureBreakdown,
    },
    matchedSkills: skillsResult.matchedSkills,
    missingSkills: skillsResult.missingSkills,
    actionableSuggestions: suggestions,
    warnings,
    securityFlags,
  };

  // MANDATORY LLM rephrasing - throws if provider not available or fails
  const provider = llmProviderOverride ?? getLLMProvider();
  const context = buildLLMContext(parsedResume, parsedJD, result);
  const rephrased = await rephraseSuggestionsWithLLM(
    result.actionableSuggestions,
    context,
    provider
  );
  result = {
    ...result,
    actionableSuggestions: rephrased,
  };

  return result;
}

/**
 * Check if inputs are scoreable.
 */
function checkScoreability(
  parsedResume: ParsedResume,
  parsedJD: ParsedJobDescription
): { scoreable: boolean; status: ScoreStatus; warnings: string[] } {
  const warnings: string[] = [];

  // Empty/garbled resume
  if (parsedResume.quality.isEmpty) {
    return { scoreable: false, status: 'invalid_resume', warnings: ['Resume appears empty or near-empty'] };
  }
  if (parsedResume.quality.isGarbled) {
    return { scoreable: false, status: 'invalid_resume', warnings: ['Resume content appears garbled or unparseable'] };
  }

  // Insufficient JD signal
  if (!hasSufficientJDSignal(parsedJD, scoringConfig.thresholds.minJdRecognizedSkills)) {
    return { scoreable: false, status: 'insufficient_jd_signal', warnings: ['Job description has insufficient recognizable skill signals'] };
  }

  // Low resume quality but still scoreable
  if (parsedResume.quality.tokenCount < scoringConfig.thresholds.minResumeTokens) {
    warnings.push(`Resume has low token count: ${parsedResume.quality.tokenCount}`);
  }

  return { scoreable: true, status: 'scored', warnings };
}

/**
 * Build result for non-scoreable inputs.
 */
function buildNonScoreableResult(
  status: ScoreStatus,
  warnings: string[],
  parsedResume: ParsedResume
): ScoreResult {
  return {
    scoreVersion: scoringConfig.scoreVersion,
    scoreable: false,
    status,
    atsScore: 0,
    breakdown: {
      skillsMatch: { score: 0, maxScore: 50, matchedCount: 0, requiredCount: 0, preferredCount: 0, unclassifiedCount: 0, matchedSkills: [], missingSkills: [] },
      experienceProjectAlignment: { score: 0, maxScore: 30, roleTitleAlignment: 0, responsibilityEvidence: 0, projectAlignment: 0 },
      structureClarity: { score: 0, maxScore: 20, sectionsFound: [], notes: warnings },
    },
    matchedSkills: [],
    missingSkills: [],
    actionableSuggestions: [],
    warnings,
    securityFlags: getSafeSecurityFlags(parsedResume.normalized.injectionFlags),
  };
}