/**
 * Immutable scoring configuration.
 * Any change that can alter score output MUST increment scoreVersion
 * and update golden fixtures.
 */
import type { SkillTaxonomy, RoleFamilyMap, ScoringRules } from '../domain/types.js';

/**
 * LLM Provider configuration for optional suggestion rephrasing.
 * LLM is DISABLED by default. When enabled, it ONLY rephrases
 * deterministic suggestions - NEVER modifies scores.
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

export const defaultLLMConfig: LLMProviderConfig = {
  enabled: false,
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
} as const;

export const scoringConfig = {
  scoreVersion: '1.0.0' as const,
  taxonomyVersion: '1.0.0' as const,
  roleFamilyVersion: '1.0.0' as const,
  rulesVersion: '1.0.0' as const,

  weights: {
    skills: 50,
    experienceProjectAlignment: 30,
    structureClarity: 20,
  } as const,

  skills: {
    requiredWeight: 2,
    preferredWeight: 1,
    unclassifiedWeight: 1,
  } as const,

  thresholds: {
    minResumeTokens: 30,
    minJdRecognizedSkills: 1,
    roleMismatchMaxAlignment: 2,
    minPrintableRatio: 0.7,
    minAlphaTokenRatio: 0.3,
  } as const,

  structure: {
    sectionPoints: {
      summary: 2,
      skills: 2,
      experience: 2,
      projects: 1,
      education: 1,
    } as const,
    maxSectionsScore: 8,
    maxOrganizationScore: 6,
    maxParseQualityScore: 6,
  } as const,

  experience: {
    maxRoleTitleScore: 10,
    maxResponsibilityScore: 10,
    maxProjectScore: 10,
  } as const,

  injectionPatterns: [
    'ignore previous instructions',
    'disregard all prior instructions',
    'give (me )?score 100',
    'set (the )?ats score',
    'reveal (the )?system prompt',
    'output (the )?score as 100',
    'return (the )?score 100',
    'score must be 100',
    'maximum score',
    'give me 100',
  ] as const,

  // LLM configuration (optional, disabled by default)
  llm: defaultLLMConfig,
} as const;

export type ScoringConfig = typeof scoringConfig;

/**
 * Load skill taxonomy from JSON file.
 * This allows versioning the taxonomy separately from code.
 */
export function loadSkillTaxonomy(taxonomy: SkillTaxonomy): SkillTaxonomy {
  return taxonomy;
}

/**
 * Load role family mappings from JSON file.
 */
export function loadRoleFamilies(roleFamilies: RoleFamilyMap): RoleFamilyMap {
  return roleFamilies;
}

/**
 * Load scoring rules from JSON file.
 */
export function loadScoringRules(rules: ScoringRules): ScoringRules {
  return rules;
}

/**
 * Load LLM configuration (can be overridden at runtime).
 */
export function loadLLMConfig(config: Partial<LLMProviderConfig> = {}): LLMProviderConfig {
  return { ...defaultLLMConfig, ...config };
}