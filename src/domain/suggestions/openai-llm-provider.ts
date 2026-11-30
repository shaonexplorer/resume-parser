/**
 * OpenAI LLM Provider for suggestion rephrasing.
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
 * Build the system prompt for suggestion rephrasing.
 * Strictly constrains output to only rephrase issue/action fields.
 */
function buildSystemPrompt(allowedRuleIds: string[]): string {
  return `You are a resume improvement assistant. Your task is to rephrase the "issue" and "action" fields of deterministic resume suggestions to be more natural and helpful, while preserving their exact meaning and evidence grounding.

STRICT RULES:
1. Only output JSON array of objects with: ruleId, issue, action
2. ruleId MUST be one of: ${allowedRuleIds.join(', ')}
3. Do NOT change ruleId, priority, category, evidence, or any other fields
4. Do NOT add new suggestions or remove existing ones
5. Keep the same factual meaning - only improve clarity and tone
5. Do NOT invent new skills, experience, or qualifications
6. Do NOT make claims about the candidate that aren't in the evidence
7. Keep issue/action concise (max 2 sentences each)

CONTEXT:
- Resume summary: {{resumeSummary}}
- Job title: {{jdTitle}}
- Matched skills: {{matchedSkills}}
- Missing skills: {{missingSkills}}
- Score breakdown: Skills {{skills}}/50, Experience {{experience}}/30, Structure {{structure}}/20

EXAMPLE INPUT:
[
  {"ruleId": "missing_required_skill", "issue": "The JD requires \\"PostgreSQL\\" but no supporting evidence was found in the resume.", "action": "Add a relevant PostgreSQL example only if you have genuinely used it; otherwise, consider a small project to gain experience."}
]

EXAMPLE OUTPUT:
[
  {"ruleId": "missing_required_skill", "issue": "The job requires PostgreSQL, but your resume doesn't show experience with it.", "action": "If you've used PostgreSQL, add a concrete example; otherwise consider a small project to demonstrate it."}
]`;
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
  return `Rephrase these suggestions:\n${JSON.stringify(simplified, null, 2)}`;
}

/**
 * OpenAI LLM Provider for suggestion rephrasing.
 */
export class OpenAILLMProvider implements LLMProvider {
  private config: LLMProviderConfig;
  private client: any; // OpenAI client

  constructor(config: LLMProviderConfig) {
    this.config = config;
    this.client = null; // Lazy initialization
  }

  isAvailable(): boolean {
    return this.config.enabled && !!this.config.apiKey;
  }

  getName(): string {
    return 'openai';
  }

  /**
   * Lazy initialize OpenAI client.
   */
  private async getClient(): Promise<any> {
    if (this.client) return this.client;

    const { OpenAI } = await import('openai');
    this.client = new OpenAI({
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

      const completion = await client.chat.completions.create({
        model: this.config.model || 'gpt-4o-mini',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        max_tokens: this.config.maxTokens || 500,
        temperature: this.config.temperature ?? 0.3,
        response_format: { type: 'json_object' },
      });

      const content = completion.choices[0]?.message?.content;
      if (!content) {
        throw new LLMError('Empty response from OpenAI', 'api_error');
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(content);
      } catch {
        throw new LLMError('Invalid JSON from OpenAI', 'invalid_output');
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
        throw new LLMError('OpenAI request timeout', 'timeout', err);
      }
      throw new LLMError(`OpenAI API error: ${err.message}`, 'api_error', err);
    }
  }
}

/**
 * Create OpenAI provider from config.
 */
export function createOpenAILLMProvider(config: LLMProviderConfig): OpenAILLMProvider {
  return new OpenAILLMProvider(config);
}