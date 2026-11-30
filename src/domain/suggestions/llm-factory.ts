/**
 * LLM Provider Factory.
 * Creates the appropriate provider based on configuration.
 *
 * LLM is MANDATORY and enabled by default. When configured with a real provider,
 * it rephrases deterministic suggestions - never modifies scores.
 * Falls back to mock provider only when explicitly set to 'mock'.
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
 * Throws if real provider is requested but not properly configured.
 * Only falls back to mock when explicitly set to 'mock' provider.
 */
export function createLLMProvider(config: Partial<LLMProviderConfig> = {}): LLMProvider {
  const mergedConfig = { ...defaultLLMConfig, ...config };
  const logger = getLogger();

  // LLM is mandatory - if disabled, throw error
  if (!mergedConfig.enabled) {
    throw new Error('LLM is mandatory but disabled in configuration. Set enabled: true or provide valid provider config.');
  }

  // Try to create requested provider
  let provider: LLMProvider;

  switch (mergedConfig.provider) {
    case 'openai':
      if (!mergedConfig.apiKey) {
        throw new Error('OpenAI provider requested but LLM_API_KEY not configured. Set LLM_API_KEY or use provider: "mock"');
      }
      provider = createOpenAILLMProvider(mergedConfig);
      break;

    case 'anthropic':
      if (!mergedConfig.apiKey) {
        throw new Error('Anthropic provider requested but LLM_API_KEY not configured. Set LLM_API_KEY or use provider: "mock"');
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
    throw new Error(`LLM provider "${provider.getName()}" is not available. Check configuration and API keys.`);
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
      skillsMatch: { score: number; matchedSkills: string[]; missingSkills: string[] };
      experienceProjectAlignment: { score: number };
      structureClarity: { score: number };
    };
  }
): LLMContext {
  const matchedSkills = scoreResult.breakdown.skillsMatch.matchedSkills;
  const missingSkills = scoreResult.breakdown.skillsMatch.missingSkills;

  return {
    resumeSummary: parsedResume.summary || 'Not provided',
    jdTitle: parsedJD.title,
    matchedSkills,
    missingSkills,
    scoreBreakdown: {
      skills: scoreResult.breakdown.skillsMatch.score,
      experience: scoreResult.breakdown.experienceProjectAlignment.score,
      structure: scoreResult.breakdown.structureClarity.score,
    },
  };
}