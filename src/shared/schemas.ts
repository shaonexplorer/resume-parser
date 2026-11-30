import { z } from 'zod';

/**
 * Zod schemas for API request/response validation.
 * Separate from domain types to keep validation concerns isolated.
 */

// ============================================================================
// Request Schemas
// ============================================================================

export const ResumeFormatSchema = z.enum(['text', 'markdown', 'pdf_text']);
export const JobDescriptionFormatSchema = z.enum(['text', 'markdown']);

// Text-based resume formats (text, markdown, pdf_text)
export const TextResumeInputSchema = z.object({
  format: ResumeFormatSchema,
  content: z.string(),
});

// JSON resume format
export const JsonResumeInputSchema = z.object({
  format: z.literal('json'),
  content: z.record(z.unknown()),
});

// Discriminated union for resume input - each variant has a unique literal format value
export const ResumeInputSchema = z.discriminatedUnion('format', [
  TextResumeInputSchema,
  JsonResumeInputSchema,
]);

// Job description only accepts text/markdown (no json or pdf_text)
export const JobDescriptionInputSchema = z.object({
  format: JobDescriptionFormatSchema,
  content: z.string(),
});

export const ScoreResumeRequestSchema = z.object({
  resume: ResumeInputSchema,
  job_description: JobDescriptionInputSchema,
});

export type ScoreResumeRequest = z.infer<typeof ScoreResumeRequestSchema>;

// ============================================================================
// Response Schemas
// ============================================================================

export const ScoreStatusSchema = z.enum([
  'scored',
  'role_mismatch',
  'invalid_resume',
  'insufficient_jd_signal',
]);

export const PrioritySchema = z.enum(['high', 'medium', 'low']);
export const SuggestionCategorySchema = z.enum([
  'skills_match',
  'experience_project_alignment',
  'structure_clarity',
]);
export const EvidenceSourceSchema = z.enum(['resume', 'job_description']);

export const ScoreComponentSchema = z.object({
  score: z.number().int().min(0),
  max_score: z.number().int().positive(),
});

export const SkillsMatchBreakdownSchema = ScoreComponentSchema.extend({
  matched_count: z.number().int().min(0),
  required_count: z.number().int().min(0),
  preferred_count: z.number().int().min(0),
});

export const ExperienceProjectAlignmentBreakdownSchema = ScoreComponentSchema.extend({
  role_title_alignment: z.number().int().min(0),
  responsibility_evidence: z.number().int().min(0),
  project_alignment: z.number().int().min(0),
});

export const StructureClarityBreakdownSchema = ScoreComponentSchema.extend({
  sections_found: z.array(z.string()),
  notes: z.array(z.string()),
});

export const ScoreBreakdownSchema = z.object({
  skills_match: SkillsMatchBreakdownSchema,
  experience_project_alignment: ExperienceProjectAlignmentBreakdownSchema,
  structure_clarity: StructureClarityBreakdownSchema,
});

export const ActionableSuggestionSchema = z.object({
  priority: PrioritySchema,
  category: SuggestionCategorySchema,
  issue: z.string().min(1),
  action: z.string().min(1),
  evidence: z
    .object({
      source: EvidenceSourceSchema,
      reference: z.string().min(1),
    })
    .optional(),
});

export const ScoreResumeResultSchema = z.object({
  score_version: z.string().min(1),
  scoreable: z.boolean(),
  status: ScoreStatusSchema,
  ats_score: z.number().int().min(0).max(100),
  breakdown: ScoreBreakdownSchema,
  matched_skills: z.array(z.string()),
  missing_skills: z.array(z.string()),
  actionable_suggestions: z.array(ActionableSuggestionSchema),
  warnings: z.array(z.string()),
  security_flags: z.array(z.string()),
});

export type ScoreResumeResult = z.infer<typeof ScoreResumeResultSchema>;

// ============================================================================
// Error Response Schemas
// ============================================================================

export const ValidationErrorSchema = z.object({
  field: z.string(),
  message: z.string(),
  code: z.string(),
});

export const ErrorResponseSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.array(ValidationErrorSchema).optional(),
    request_id: z.string().optional(),
  }),
});

export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;

// ============================================================================
// Health Check Schema
// ============================================================================

export const HealthResponseSchema = z.object({
  status: z.literal('ok'),
  version: z.string(),
  uptime: z.number(),
});

export type HealthResponse = z.infer<typeof HealthResponseSchema>;