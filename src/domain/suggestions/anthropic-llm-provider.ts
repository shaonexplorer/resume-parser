/**
 * Anthropic LLM Provider for suggestion rephrasing.
 *
 * IMPORTANT: Only rephrases deterministic suggestions.
 * Never modifies scores. Strict schema validation.
 * Deterministic fallback on any error.
 */

import type {
  LLMProvider,
  LLMContext,
  LLMProviderConfig,
  LLMSuggestionOutput,
} from './llm-provider.js';
import type { ActionableSuggestion } from '../domain/types.js';
import { validateLLMOutput, mergeLLMRephrasing, LLMError } from './llm-provider.js';

/**
 * Build the system prompt for Anthropic.
 */
function buildSystemPrompt(allowedRuleIds: string[]): string {
  return `You are a resume improvement assistant. Your task is to rephrase the "issue" and "action" fields of deterministic resume suggestions to be more natural and helpful, while preserving their exact meaning and evidence grounding.

STRICT RULES:
1. Only output JSON array of objects with: ruleId, issue, action
2. ruleId MUST be one of: ${allowedRuleIds.join(', ')}
3. Do NOT change ruleId, priority, category, evidence, or any other fields
4. Do NOT add new suggestions or remove existing ones
5. Keep the same factual meaning - only improve clarity and tone
6. Do NOT invent new skills, experience, or qualifications
7. Do NOT make claims about the candidate that aren't in the evidence
8. Keep issue/action concise (max 2 sentences each)

CONTEXT:
- Resume summary: {{resumeSummary}}
- Job title: {{jdTitle}}
- Matched skills: {{matchedSkills}}
- Missing skills: {{missingSkills}}
- Score breakdown: Skills {{skills}}/50, Experience {{experience}}/30, Structure {{structure}}/20`;
}

/**
 * Build user prompt with current suggestions.
 */
function buildUserPrompt(suggestions: ActionableSuggestion[]): string {
  const simplified = suggestions.map(s => ({
    ruleId: s.ruleId,
    issue: s.issue,
    action: s.action,
  }));
  return `Rephrase these suggestions. Return ONLY a JSON array:\n${JSON.stringify(simplified, null, 2)}`;
}

/**
 * Anthropic LLM Provider for suggestion rephrasing.
 */
export class AnthropicLLMProvider implements LLMProvider {
  private config: LLMProviderConfig;
  private client: any; // Anthropic client

  constructor(config: LLMProviderConfig) {
    this.config = config;
    this.client = null; // Lazy initialization
  }

  isAvailable(): boolean {
    return this.config.enabled && !!this.config.apiKey;
  }

  getName(): string {
    return 'anthropic';
  }

  /**
   * Lazy initialize Anthropic client.
   */
  private async getClient(): Promise<any> {
    if (this.client) return this.client;

    const { Anthropic } = await import('@anthropic-ai/sdk');
    this.client = new Anthropic({
      apiKey: this.config.apiKey,
      timeout: this.config.timeoutMs,
    });
    return this.client;
  }

  async rephraseSuggestions(
    suggestions: ActionableSuggestion[],
    context: LLMContext
  ): Promise<ActionableSuggestion[]> {
    if (!this.isAvailable()) {
      return suggestions;
    }

    if (suggestions.length === 0) {
      return suggestions;
    }

    try {
      const client = await this.getClient();

      const systemPrompt = buildSystemPrompt(this.config.allowedRuleIds)
        .replace('{{resumeSummary}}', context.resumeSummary || 'Not provided')
        .replace('{{jdTitle}}', context.jdTitle || 'Not provided')
        .replace('{{matchedSkills}}', context.matchedSkills.join(', ') || 'None')
        .replace('{{missingSkills}}', context.missingSkills.join(', ') || 'None')
        .replace('{{skills}}', String(context.scoreBreakdown.skills))
        .replace('{{experience}}', String(context.scoreBreakdown.experience))
        .replace('{{structure}}', String(context.scoreBreakdown.structure));

      const userPrompt = buildUserPrompt(suggestions);

      const message = await client.messages.create({
        model: this.config.model || 'claude-3-haiku-20240307',
        max_tokens: this.config.maxTokens || 500,
        temperature: this.config.temperature ?? 0.3,
        system: systemPrompt,
        messages: [
          { role: 'user', content: userPrompt },
        ],
      });

      const content = message.content[0];
      if (!content || content.type !== 'text') {
        throw new LLMError('Empty response from Anthropic', 'api_error');
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(content.text);
      } catch {
        throw new LLMError('Invalid JSON from Anthropic', 'invalid_output');
      }

      // Validate output against strict schema
      const validated = validateLLMOutput(parsed, this.config.allowedRuleIds);

      // Merge with deterministic suggestions (preserves all deterministic fields)
      return mergeLLMRephrasing(suggestions, validated);

    } catch (error) {
      if (error instanceof LLMError) {
        throw error;
      }
      const err = error as Error;
      if (err.name === 'TimeoutError' || err.message.includes('timeout')) {
        throw new LLMError('Anthropic request timeout', 'timeout', err);
      }
      throw new LLMError(`Anthropic API error: ${err.message}`, 'api_error', err);
    }
  }
}

/**
 * Create Anthropic provider from config.
 */
export function createAnthropicLLMProvider(config: LLMProviderConfig): AnthropicLLMProvider {
  return new AnthropicLLMProvider(config);
}