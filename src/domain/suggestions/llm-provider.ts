/**
 * LLM Provider Interface for suggestion rephrasing.
 *
 * IMPORTANT: LLM must NEVER choose or modify the numeric score.
 * It only rephrases deterministic suggestions with evidence allowlist.
 * Deterministic fallback is used on any error/refusal/timeout.
 */

import type { ActionableSuggestion } from '../domain/types.js';

export interface LLMProvider {
  /**
   * Rephrase suggestions using LLM.
   * @param suggestions - Deterministic suggestions from rule engine
   * @param context - Resume/JD context for rephrasing
   * @returns Rephrased suggestions (same structure, improved wording)
   */
  rephraseSuggestions(
    suggestions: ActionableSuggestion[],
    context: LLMContext
  ): Promise<ActionableSuggestion[]>;

  /**
   * Check if provider is available.
   */
  isAvailable(): boolean;

  /**
   * Get provider name for logging.
   */
  getName(): string;
}

export interface LLMContext {
  resumeSummary: string;
  jdTitle: string | null;
  matchedSkills: string[];
  missingSkills: string[];
  scoreBreakdown: {
    skills: number;
    experience: number;
    structure: number;
  };
}

/**
 * Strict schema for LLM output validation.
 * Only allows rephrasing of existing suggestion fields.
 */
export interface LLMSuggestionOutput {
  ruleId: string;
  issue: string;
  action: string;
}

/**
 * Configuration for LLM provider.
 */
export interface LLMProviderConfig {
  enabled: boolean;
  provider: 'openai' | 'anthropic' | 'mock';
  apiKey?: string;
  model?: string;
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  // Evidence allowlist - only these ruleIds can be rephrased
  allowedRuleIds: string[];
}

/**
 * Default configuration - LLM enabled by default (mandatory).
 */
export const defaultLLMConfig: LLMProviderConfig = {
  enabled: true,
  provider: 'mock',
  model: 'gpt-4o-mini',
  maxTokens: 500,
  temperature: 0.3,
  timeoutMs: 5000,
  allowedRuleIds: [
    'missing_required_skill',
    'missing_preferred_skill',
    'skill_in_project_not_skills_section',
    'low_responsibility_evidence',
    'low_project_alignment',
    'missing_projects_section',
    'missing_key_sections',
    'low_bullet_ratio',
    'role_mismatch',
    'poor_parse_quality',
  ],
};

/**
 * Error types for LLM operations.
 */
export class LLMError extends Error {
  constructor(
    message: string,
    public readonly code: 'timeout' | 'refusal' | 'invalid_output' | 'api_error' | 'unavailable',
    public readonly originalError?: Error
  ) {
    super(message);
    this.name = 'LLMError';
  }
}

/**
 * Validate LLM output against strict schema.
 * Only allows rephrasing of issue/action fields, preserves ruleId.
 */
export function validateLLMOutput(
  output: unknown,
  allowedRuleIds: string[]
): LLMSuggestionOutput[] {
  if (!Array.isArray(output)) {
    throw new LLMError('LLM output must be an array', 'invalid_output');
  }

  const validated: LLMSuggestionOutput[] = [];

  for (const item of output) {
    if (!item || typeof item !== 'object') {
      throw new LLMError('Each suggestion must be an object', 'invalid_output');
    }

    const { ruleId, issue, action } = item as Record<string, unknown>;

    if (typeof ruleId !== 'string') {
      throw new LLMError('ruleId must be a string', 'invalid_output');
    }

    if (!allowedRuleIds.includes(ruleId)) {
      throw new LLMError(`ruleId "${ruleId}" not in allowlist`, 'invalid_output');
    }

    if (typeof issue !== 'string' || issue.trim().length === 0) {
      throw new LLMError('issue must be a non-empty string', 'invalid_output');
    }

    if (typeof action !== 'string' || action.trim().length === 0) {
      throw new LLMError('action must be a non-empty string', 'invalid_output');
    }

    validated.push({
      ruleId,
      issue: issue.trim(),
      action: action.trim(),
    });
  }

  return validated;
}

/**
 * Merge LLM rephrased content with deterministic suggestions.
 * Preserves all deterministic fields (priority, category, evidence, ruleId).
 * Only replaces issue and action with LLM versions.
 */
export function mergeLLMRephrasing(
  deterministic: ActionableSuggestion[],
  llmOutput: LLMSuggestionOutput[]
): ActionableSuggestion[] {
  const llmMap = new Map(llmOutput.map(item => [item.ruleId, item]));

  return deterministic.map(suggestion => {
    const llmVersion = llmMap.get(suggestion.ruleId);
    if (llmVersion) {
      return {
        ...suggestion,
        issue: llmVersion.issue,
        action: llmVersion.action,
      };
    }
    return suggestion;
  });
}