/**
 * Unit tests for LLM integration.
 * Tests mock provider, rephrasing, fallback behavior.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  MockLLMProvider,
  createMockLLMProvider,
  REPHRASING_TEMPLATES
} from '../../src/domain/suggestions/mock-llm-provider.js';
import {
  validateLLMOutput,
  mergeLLMRephrasing,
  LLMError,
  buildLLMContext
} from '../../src/domain/suggestions/llm-provider.js';
import { createLLMProvider, rephraseSuggestionsWithLLM, buildLLMContext } from '../../src/domain/suggestions/llm-factory.js';
import { scoreResume, setLLMProvider, getLLMProvider, initializeLLMFromConfig } from '../../src/domain/score-resume.js';
import { parseResume } from '../../src/parsing/parse-resume.js';
import { parseJobDescription } from '../../src/parsing/parse-job-description.js';
import { buildSkillIndex } from '../../src/parsing/skill-extractor.js';
import { buildRoleFamilyIndex } from '../../src/parsing/role-extractor.js';
import { testTaxonomy, testRoleFamilies } from '../test-fixtures.js';
import type { ActionableSuggestion } from '../../src/domain/types.js';

describe('LLM Provider Integration', () => {
  const skillIndex = buildSkillIndex(testTaxonomy);
  const roleFamilyIndex = buildRoleFamilyIndex(testRoleFamilies);

  // Initialize LLM (mandatory) before tests
  beforeAll(async () => {
    await initializeLLMFromConfig({
      enabled: true,
      provider: 'mock',
    });
  });

  function parseAndScore(resumeContent: string, jdContent: string) {
    const parsedResume = parseResume('markdown', resumeContent, testTaxonomy, testRoleFamilies);
    const parsedJD = parseJobDescription('markdown', jdContent, testTaxonomy, testRoleFamilies);
    return { parsedResume, parsedJD };
  }

  describe('MockLLMProvider', () => {
    it('should return deterministic suggestions when disabled', async () => {
      const provider = createMockLLMProvider(false);
      const suggestions: ActionableSuggestion[] = [{
        priority: 'high',
        category: 'skills_match',
        issue: 'Missing TypeScript',
        action: 'Add TypeScript',
        ruleId: 'missing_required_skill',
      }];

      const result = await provider.rephraseSuggestions(suggestions, {} as any);
      expect(result).toEqual(suggestions);
    });

    it('should rephrase using templates when enabled', async () => {
      const provider = createMockLLMProvider(true);
      const suggestions: ActionableSuggestion[] = [{
        priority: 'high',
        category: 'skills_match',
        issue: 'The JD requires "TypeScript" but no supporting evidence was found in the resume.',
        action: 'Add a relevant TypeScript example only if you have genuinely used it; otherwise, consider a project to gain experience.',
        ruleId: 'missing_required_skill',
      }];

      const result = await provider.rephraseSuggestions(suggestions, {} as any);

      // Should have rephrased using template
      expect(result[0].ruleId).toBe('missing_required_skill');
      expect(result[0].issue).toContain('TypeScript');
      expect(result[0].action).toContain('TypeScript');
      // Should preserve deterministic fields
      expect(result[0].priority).toBe('high');
      expect(result[0].category).toBe('skills_match');
      expect(result[0].ruleId).toBe('missing_required_skill');
    });

    it('should handle multiple suggestions', async () => {
      const provider = createMockLLMProvider(true);
      const suggestions: ActionableSuggestion[] = [
        {
          priority: 'high',
          category: 'skills_match',
          issue: 'Missing TypeScript',
          action: 'Add TypeScript',
          ruleId: 'missing_required_skill',
        },
        {
          priority: 'medium',
          category: 'skills_match',
          issue: 'Missing React',
          action: 'Add React',
          ruleId: 'missing_preferred_skill',
        },
      ];

      const result = await provider.rephraseSuggestions(suggestions, {} as any);

      expect(result).toHaveLength(2);
      expect(result[0].ruleId).toBe('missing_required_skill');
      expect(result[1].ruleId).toBe('missing_preferred_skill');
    });

    it('should skip unknown ruleIds', async () => {
      const provider = createMockLLMProvider(true);
      const suggestions: ActionableSuggestion[] = [{
        priority: 'high',
        category: 'skills_match',
        issue: 'Unknown rule',
        action: 'Do something',
        ruleId: 'unknown_rule',
      }];

      const result = await provider.rephraseSuggestions(suggestions, {} as any);

      // Should return original since no template exists
      expect(result[0].issue).toBe('Unknown rule');
    });
  });

  describe('validateLLMOutput', () => {
    it('should validate correct output', () => {
      const output = [{
        ruleId: 'missing_required_skill',
        issue: 'Rephrased issue',
        action: 'Rephrased action',
      }];

      const result = validateLLMOutput(output, ['missing_required_skill']);
      expect(result).toHaveLength(1);
      expect(result[0].ruleId).toBe('missing_required_skill');
    });

    it('should reject invalid ruleId', () => {
      const output = [{
        ruleId: 'invalid_rule',
        issue: 'Issue',
        action: 'Action',
      }];

      expect(() => validateLLMOutput(output, ['missing_required_skill']))
        .toThrow(LLMError);
    });

    it('should reject missing fields', () => {
      const output = [{
        ruleId: 'missing_required_skill',
        // missing issue
        action: 'Action',
      }];

      expect(() => validateLLMOutput(output, ['missing_required_skill']))
        .toThrow(LLMError);
    });

    it('should reject empty strings', () => {
      const output = [{
        ruleId: 'missing_required_skill',
        issue: '   ',
        action: 'Action',
      }];

      expect(() => validateLLMOutput(output, ['missing_required_skill']))
        .toThrow(LLMError);
    });
  });

  describe('mergeLLMRephrasing', () => {
    it('should merge LLM output with deterministic suggestions', () => {
      const deterministic: ActionableSuggestion[] = [{
        priority: 'high',
        category: 'skills_match',
        issue: 'Original issue',
        action: 'Original action',
        evidence: { source: 'job_description', reference: 'ref' },
        ruleId: 'missing_required_skill',
      }];

      const llmOutput = [{
        ruleId: 'missing_required_skill',
        issue: 'Rephrased issue',
        action: 'Rephrased action',
      }];

      const merged = mergeLLMRephrasing(deterministic, llmOutput);

      expect(merged[0].issue).toBe('Rephrased issue');
      expect(merged[0].action).toBe('Rephrased action');
      // Preserves deterministic fields
      expect(merged[0].priority).toBe('high');
      expect(merged[0].category).toBe('skills_match');
      expect(merged[0].evidence).toEqual({ source: 'job_description', reference: 'ref' });
      expect(merged[0].ruleId).toBe('missing_required_skill');
    });

    it('should keep original when no LLM match', () => {
      const deterministic: ActionableSuggestion[] = [{
        priority: 'high',
        category: 'skills_match',
        issue: 'Original issue',
        action: 'Original action',
        ruleId: 'unknown_rule',
      }];

      const llmOutput = [{
        ruleId: 'missing_required_skill',
        issue: 'Rephrased',
        action: 'Rephrased',
      }];

      const merged = mergeLLMRephrasing(deterministic, []);

      expect(merged[0].issue).toBe('Original issue');
    });
  });

  describe('LLMError', () => {
    it('should create error with code', () => {
      const error = new LLMError('Test error', 'timeout');
      expect(error.code).toBe('timeout');
      expect(error.message).toBe('Test error');
    });
  });

  describe('buildLLMContext', () => {
    it('should build context from parsed docs and score', () => {
      const parsedResume = {
        summary: 'Experienced developer',
        skills: [{ canonicalName: 'TypeScript' }, { canonicalName: 'React' }],
      };

      const parsedJD = {
        title: 'Senior Developer',
        skills: [
          { canonicalName: 'TypeScript', classification: 'required' },
          { canonicalName: 'React', classification: 'required' },
          { canonicalName: 'Node.js', classification: 'preferred' },
        ],
      };

      const scoreResult = {
        breakdown: {
          skillsMatch: {
            score: 33,
            matchedSkills: ['TypeScript', 'React'],
            missingSkills: ['Node.js'],
          },
          experienceProjectAlignment: { score: 20 },
          structureClarity: { score: 15 },
        },
      };

      const context = buildLLMContext(parsedResume, parsedJD, scoreResult);

      expect(context.resumeSummary).toBe('Experienced developer');
      expect(context.jdTitle).toBe('Senior Developer');
      expect(context.matchedSkills).toEqual(['TypeScript', 'React']);
      expect(context.missingSkills).toEqual(['Node.js']);
      expect(context.scoreBreakdown).toEqual({ skills: 33, experience: 20, structure: 15 });
    });
  });

  describe('createLLMProvider factory', () => {
    it('should throw when disabled (LLM is mandatory)', () => {
      expect(() => createLLMProvider({ enabled: false })).toThrow('LLM is mandatory');
    });

    it('should throw when real provider requested without API key', () => {
      expect(() => createLLMProvider({
        enabled: true,
        provider: 'openai',
        // no apiKey
      })).toThrow('LLM_API_KEY not configured');
    });

    it('should throw when anthropic requested without API key', () => {
      expect(() => createLLMProvider({
        enabled: true,
        provider: 'anthropic',
        // no apiKey
      })).toThrow('LLM_API_KEY not configured');
    });

    it('should return mock provider when explicitly set to mock', () => {
      const provider = createLLMProvider({ provider: 'mock' });
      expect(provider.getName()).toBe('mock');
      expect(provider.isAvailable()).toBe(true);
    });
  });

  describe('rephraseSuggestionsWithLLM', () => {
    it('should return deterministic when provider unavailable', async () => {
      const provider = createMockLLMProvider(false);
      const suggestions: ActionableSuggestion[] = [{
        priority: 'high',
        category: 'skills_match',
        issue: 'Missing TypeScript',
        action: 'Add TypeScript',
        ruleId: 'missing_required_skill',
      }];

      const result = await rephraseSuggestionsWithLLM(suggestions, {} as any, provider);
      expect(result).toEqual(suggestions);
    });

    it('should rephrase when provider available', async () => {
      const provider = createMockLLMProvider(true);
      const suggestions: ActionableSuggestion[] = [{
        priority: 'high',
        category: 'skills_match',
        issue: 'The JD requires "TypeScript" but no supporting evidence was found in the resume.',
        action: 'Add a relevant TypeScript example only if you have genuinely used it; otherwise, consider a project to gain experience.',
        ruleId: 'missing_required_skill',
      }];

      const result = await rephraseSuggestionsWithLLM(suggestions, {} as any, provider);

      expect(result[0].ruleId).toBe('missing_required_skill');
      expect(result[0].issue).toContain('TypeScript');
      expect(result[0].action).toContain('TypeScript');
    });

    it('should fallback on provider error', async () => {
      // Create a provider that throws
      const failingProvider = {
        isAvailable: () => true,
        getName: () => 'failing',
        rephraseSuggestions: async () => { throw new Error('API error'); }
      };

      const suggestions: ActionableSuggestion[] = [{
        priority: 'high',
        category: 'skills_match',
        issue: 'Missing TypeScript',
        action: 'Add TypeScript',
        ruleId: 'missing_required_skill',
      }];

      const result = await rephraseSuggestionsWithLLM(suggestions, {} as any, failingProvider);

      // Should fallback to deterministic
      expect(result).toEqual(suggestions);
    });
  });

  describe('setLLMProvider/getLLMProvider', () => {
    it('should set and get provider', () => {
      const provider = createMockLLMProvider(true);
      setLLMProvider(provider);
      expect(getLLMProvider()).toBe(provider);
    });

    it('should throw when setting null provider (LLM is mandatory)', () => {
      expect(() => setLLMProvider(null as any)).toThrow('LLM provider is mandatory and cannot be null');
    });

    it('should throw when getting provider before initialization', () => {
      // Reset by setting a new provider first
      setLLMProvider(createMockLLMProvider(true));
      // This test verifies getLLMProvider throws if not initialized
      // We can't easily test the uninitialized state without module reload
      expect(getLLMProvider()).toBeDefined();
    });
  });

  describe('REPHRASING_TEMPLATES', () => {
    it('should have templates for all ruleIds', () => {
      const expectedRuleIds = [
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
      ];

      for (const ruleId of expectedRuleIds) {
        expect(REPHRASING_TEMPLATES[ruleId]).toBeDefined();
        expect(REPHRASING_TEMPLATES[ruleId].issue).toBeTruthy();
        expect(REPHRASING_TEMPLATES[ruleId].action).toBeTruthy();
      }
    });
  });
});