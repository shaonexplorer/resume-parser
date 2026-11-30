/**
 * Zod schemas - the contract between LLM extraction and deterministic scoring.
 * The LLM only fills these schemas; it NEVER outputs scores.
 */

import { z } from 'zod';

// ============================================================================
// Role Families
// ============================================================================

export const ROLE_FAMILIES = [
  'frontend',
  'backend',
  'fullstack',
  'mobile',
  'data',
  'ml_ai',
  'devops',
  'qa',
  'design',
  'product',
  'sales_marketing',
  'other',
] as const;

export type RoleFamily = (typeof ROLE_FAMILIES)[number];

// ============================================================================
// JD Extraction Schema
// ============================================================================

export const JdSchema = z.object({
  role_family: z.enum(ROLE_FAMILIES),
  required_skills: z.array(z.string()).max(25),
  preferred_skills: z.array(z.string()).max(25),
  min_years_experience: z.number().min(0).max(30).nullable(),
});

export type JdExtract = z.infer<typeof JdSchema>;

// ============================================================================
// Resume Extraction Schema
// ============================================================================

export const ResumeSkillSchema = z.object({
  name: z.string(),
  evidence: z.string().describe('Exact verbatim substring from the resume (≤150 chars)'),
  in_experience_or_projects: z.boolean(),
});

export const ResumeSchema = z.object({
  role_family: z.enum(ROLE_FAMILIES),
  total_years_experience: z.number().min(0).max(50).nullable(),
  skills: z.array(ResumeSkillSchema),
  sections_present: z.array(z.enum([
    'contact',
    'summary',
    'experience',
    'education',
    'skills',
    'projects',
  ])),
});

export type ResumeExtract = z.infer<typeof ResumeSchema>;
export type ResumeSkillExtract = z.infer<typeof ResumeSkillSchema>;

// ============================================================================
// Final Result Schema (validated after deterministic scoring)
// ============================================================================

export const SuggestionSchema = z.object({
  suggestion: z.string(),
  resume_reference: z.string().describe('Verbatim quote from the resume, or a section name'),
});

export const BreakdownSchema = z.object({
  skills_match: z.object({ score: z.number(), max: z.literal(50) }),
  experience_alignment: z.object({ score: z.number(), max: z.literal(30) }),
  structure_clarity: z.object({ score: z.number(), max: z.literal(20) }),
});

export const ResultSchema = z.object({
  ats_score: z.number().int().min(0).max(100),
  breakdown: BreakdownSchema,
  matched_skills: z.array(z.string()),
  missing_skills: z.array(z.string()),
  actionable_suggestions: z.array(SuggestionSchema).max(6),
  warnings: z.array(z.string()),
  status: z.enum(['ok', 'rejected_input', 'role_mismatch', 'integrity_flag', 'extraction_failed']),
});

export type Result = z.infer<typeof ResultSchema>;
export type Suggestion = z.infer<typeof SuggestionSchema>;
export type Breakdown = z.infer<typeof BreakdownSchema>;