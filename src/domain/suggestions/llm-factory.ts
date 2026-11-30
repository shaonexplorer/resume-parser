/**
 * LLM Provider Factory.
 * Creates the appropriate provider based on configuration.
 *
 * LLM is optional and disabled by default. When enabled, it only
 * rephrases deterministic suggestions - never modifies scores.
 */

import type { LLMProvider, LLMProviderConfig, LLMContext } from './llm-provider.js';
import type { ActionableSuggestion } from '../domain/types.js';
import { MockLLMProvider, createMockLLMProvider } from './mock-llm-provider.js';
import { OpenAILLMProvider, createOpenAILLMProvider } from './openai-llm-provider.js';
import { AnthropicLLMProvider, createAnthropicLLMProvider } from './anthropic-llm-provider.js';
import { defaultLLMConfig } from './llm-provider.js';
import { getLogger } from '../../infrastructure/logger.js';

/**
 * Create LLM provider based on configuration.
 * Returns mock provider if LLM is disabled or unavailable.
 */
export function createLLMProvider(config: Partial<LLMProviderConfig> = {}): LLMProvider {
  const mergedConfig = { ...defaultLLMConfig, ...config };
  const logger = getLogger();

  // If LLM is not enabled, return mock provider (deterministic templates)
  if (!mergedConfig.enabled) {
    logger.debug({ event: 'llm_provider_disabled' }, 'LLM disabled, using mock provider');
    return createMockLLMProvider(false);
  }

  // Try to create requested provider
  let provider: LLMProvider;

  switch (mergedConfig.provider) {
    case 'openai':
      if (!mergedConfig.apiKey) {
        logger.warn({ event: 'llm_openai_no_key' }, 'OpenAI API key not configured, falling back to mock');
        return createMockLLMProvider(false);
      }
      provider = createOpenAILLMProvider(mergedConfig);
      break;

    case 'anthropic':
      if (!mergedConfig.apiKey) {
        logger.warn({ event: 'llm_anthropic_no_key' }, 'Anthropic API key not configured, falling back to mock');
        return createMockLLMProvider(false);
      }
      provider = createAnthropicLLMProvider(mergedConfig);
      break;

    case 'mock':
    default:
      provider = createMockLLMProvider(true);
      break;
  }

  // Verify provider availability
  if (!provider.isAvailable()) {
    logger.warn({ event: 'llm_provider_unavailable', provider: provider.getName() }, 'LLM provider unavailable, falling back to mock');
    return createMockLLMProvider(false);
  }

  logger.info({ event: 'llm_provider_created', provider: provider.getName() }, 'LLM provider initialized');
  return provider;
}

/**
 * Rephrase suggestions using LLM with deterministic fallback.
 * This is the main entry point for LLM-enhanced suggestions.
 *
 * @param deterministicSuggestions - Suggestions from deterministic rule engine
 * @param context - Resume/JD context for rephrasing
 * @param provider - LLM provider instance
 * @returns Suggestions with potentially improved wording
 */
export async function rephraseSuggestionsWithLLM(
  deterministicSuggestions: ActionableSuggestion[],
  context: LLMContext,
  provider: LLMProvider
): Promise<ActionableSuggestion[]> {
  const logger = getLogger();

  // If provider not available, return deterministic suggestions
  if (!provider.isAvailable()) {
    logger.debug({ event: 'llm_rephrase_skipped', reason: 'provider_unavailable' }, 'Skipping LLM rephrasing');
    return deterministicSuggestions;
  }

  try {
    logger.debug({ event: 'llm_rephrase_start', count: deterministicSuggestions.length }, 'Starting LLM rephrasing');

    const rephrased = await provider.rephraseSuggestions(deterministicSuggestions, context);

    logger.info({
      event: 'llm_rephrase_complete',
      provider: provider.getName(),
      original_count: deterministicSuggestions.length,
      rephrased_count: rephrased.length
    }, 'LLM rephrasing completed');

    return rephrased;

  } catch (error) {
    // Deterministic fallback on ANY error
    logger.warn({
      event: 'llm_rephrase_failed',
      provider: provider.getName(),
      error: error instanceof Error ? error.message : String(error)
    }, 'LLM rephrasing failed, using deterministic fallback');

    return deterministicSuggestions;
  }
}

/**
 * Build LLM context from parsed documents and score result.
 */
export function buildLLMContext(
  parsedResume: { summary: string | null; skills: { canonicalName: string }[] },
  parsedJD: { title: string | null; skills: { canonicalName: string }[] },
  scoreResult: {
    breakdown: {
      skills_match: { score: number; matched_skills: string[]; missing_skills: string[] };
      experience_project_alignment: { score: number };
      structure_clarity: { score: number };
    };
  }
): LLMContext {
  const matchedSkills = scoreResult.breakdown.skills_match.matched_skills;
  const missingSkills = scoreResult.breakdown.skills_match.missing_skills;

  return {
    resumeSummary: parsedResume.summary || 'Not provided',
    jdTitle: parsedJD.title,
    matchedSkills,
    missingSkills,
    scoreBreakdown: {
      skills: scoreResult.breakdown.skills_match.score,
      experience: scoreResult.breakdown.experience_project_alignment.score,
      structure: scoreResult.breakdown.structure_clarity.score,
    },
  };
}