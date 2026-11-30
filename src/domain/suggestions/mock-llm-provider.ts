/**
 * Mock LLM Provider for testing and offline development.
 * Returns deterministic rephrasing templates.
 *
 * This ensures tests are fully deterministic and don't depend on external APIs.
 */

import type {
  LLMProvider,
  LLMContext,
  LLMSuggestionOutput,
  LLMProviderConfig,
} from './llm-provider.js';
import type { ActionableSuggestion } from '../domain/types.js';
import { validateLLMOutput, mergeLLMRephrasing } from './llm-provider.js';

/**
 * Template-based rephrasing for common suggestion types.
 * These are deterministic templates, not actual LLM calls.
 */
const REPHRASING_TEMPLATES: Record<string, { issue: string; action: string }> = {
  missing_required_skill: {
    issue: 'The job description requires "{{skill}}" but your resume doesn\'t show evidence of it.',
    action: 'Add a concrete example of {{skill}} from your experience if you have it; otherwise consider a small project to demonstrate it.',
  },
  missing_preferred_skill: {
    issue: 'The job description lists "{{skill}}" as preferred but it\'s not highlighted in your resume.',
    action: 'If you have {{skill}} experience, add it to strengthen your profile for this role.',
  },
  skill_in_project_not_skills_section: {
    issue: 'You use "{{skill}}" in your projects but don\'t list it in your skills section.',
    action: 'Move {{skill}} to your skills section so ATS and recruiters see it immediately.',
  },
  low_responsibility_evidence: {
    issue: 'Limited evidence in your experience matching the job\'s key responsibilities.',
    action: 'Add specific examples from your work that demonstrate the responsibilities mentioned in the job description.',
  },
  low_project_alignment: {
    issue: 'Your projects don\'t strongly showcase the technologies and responsibilities from the job description.',
    action: 'Enhance project descriptions with specific technologies, your role, actions taken, and measurable outcomes relevant to the target role.',
  },
  missing_projects_section: {
    issue: 'No dedicated Projects section found despite having relevant work experience.',
    action: 'Add a Projects section highlighting key technical projects from your experience with technologies used and outcomes achieved.',
  },
  missing_key_sections: {
    issue: 'Key resume sections are missing: {{sections}}.',
    action: 'Add the missing sections to improve ATS readability and recruiter scanning.',
  },
  low_bullet_ratio: {
    issue: 'Your resume could benefit from more structured bullet points.',
    action: 'Use consistent bullet points for experience and project descriptions to improve readability and ATS parsing.',
  },
  role_mismatch: {
    issue: 'Your background appears to be in a different role family than the target job.',
    action: 'Confirm this is your intended target role. If so, emphasize transferable skills and relevant experience more prominently.',
  },
  poor_parse_quality: {
    issue: 'The resume content appears to be empty, garbled, or unparseable.',
    action: 'Ensure the resume is provided as readable text, Markdown, or valid JSON. Avoid scanned images or corrupted files.',
  },
};

/**
 * Mock LLM Provider - returns template-based rephrasing.
 * No actual API calls, fully deterministic for testing.
 */
export class MockLLMProvider implements LLMProvider {
  private config: LLMProviderConfig;

  constructor(config: LLMProviderConfig = { ...defaultLLMConfig, provider: 'mock' }) {
    this.config = config;
  }

  isAvailable(): boolean {
    return this.config.enabled;
  }

  getName(): string {
    return 'mock';
  }

  async rephraseSuggestions(
    suggestions: ActionableSuggestion[],
    context: LLMContext
  ): Promise<ActionableSuggestion[]> {
    if (!this.config.enabled) {
      return suggestions;
    }

    // Simulate network delay
    await new Promise(resolve => setTimeout(resolve, 10));

    const llmOutput: LLMSuggestionOutput[] = [];

    for (const suggestion of suggestions) {
      const template = REPHRASING_TEMPLATES[suggestion.ruleId];
      if (template) {
        // Fill in template with context
        let issue = template.issue;
        let action = template.action;

        // Replace placeholders
        const skillMatch = suggestion.issue.match(/"([^"]+)"/);
        const skill = skillMatch ? skillMatch[1] : '';
        const missingSectionsMatch = suggestion.issue.match(/missing: (.+)\./);
        const sections = missingSectionsMatch ? missingSectionsMatch[1] : '';

        issue = issue
          .replace(/\{\{skill\}\}/g, skill)
          .replace(/\{\{sections\}\}/g, sections);

        action = action
          .replace(/\{\{skill\}\}/g, skill)
          .replace(/\{\{sections\}\}/g, sections);

        llmOutput.push({
          ruleId: suggestion.ruleId,
          issue,
          action,
        });
      }
    }

    // Validate output
    const validated = validateLLMOutput(llmOutput, this.config.allowedRuleIds);

    // Merge with deterministic suggestions
    return mergeLLMRephrasing(suggestions, validated);
  }
}

/**
 * Create mock provider with default config for testing.
 */
export function createMockLLMProvider(enabled = true): MockLLMProvider {
  return new MockLLMProvider({
    ...defaultLLMConfig,
    enabled,
    provider: 'mock',
  });
}

export { REPHRASING_TEMPLATES };

import { defaultLLMConfig } from './llm-provider.js';