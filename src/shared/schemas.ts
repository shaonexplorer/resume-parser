import { z } from 'zod';

/**
 * Zod schemas for API request/response validation.
 * Separate from domain types to keep validation concerns isolated.
 */

// ============================================================================
// Request Schemas
// ============================================================================

export const ResumeFormatSchema = z.enum(['text', 'markdown', 'pdf_text', 'pdf']);
export const JobDescriptionFormatSchema = z.enum(['text', 'markdown']);

// Text-based resume formats (text, markdown, pdf_text)
export const TextResumeInputSchema = z.object({
  format: ResumeFormatSchema.exclude(['pdf']), // Exclude 'pdf' for text-based formats
  content: z.string(),
});

// PDF file upload format
export const PdfResumeInputSchema = z.object({
  format: z.literal('pdf'),
  // content is not used for pdf format - file is handled via multipart/form-data
  content: z.string().optional(),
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
  PdfResumeInputSchema,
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
  maxScore: z.number().int().positive(),
});

export const SkillsMatchBreakdownSchema = ScoreComponentSchema.extend({
  matchedCount: z.number().int().min(0),
  requiredCount: z.number().int().min(0),
  preferredCount: z.number().int().min(0),
  unclassifiedCount: z.number().int().min(0),
  matchedSkills: z.array(z.string()),
  missingSkills: z.array(z.string()),
});

export const ExperienceProjectAlignmentBreakdownSchema = ScoreComponentSchema.extend({
  roleTitleAlignment: z.number().int().min(0),
  responsibilityEvidence: z.number().int().min(0),
  projectAlignment: z.number().int().min(0),
});

export const StructureClarityBreakdownSchema = ScoreComponentSchema.extend({
  sectionsFound: z.array(z.string()),
  notes: z.array(z.string()),
});

export const ScoreBreakdownSchema = z.object({
  skillsMatch: SkillsMatchBreakdownSchema,
  experienceProjectAlignment: ExperienceProjectAlignmentBreakdownSchema,
  structureClarity: StructureClarityBreakdownSchema,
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
  ruleId: z.string().min(1),
});

export const ScoreResumeResultSchema = z.object({
  scoreVersion: z.string().min(1),
  scoreable: z.boolean(),
  status: ScoreStatusSchema,
  atsScore: z.number().int().min(0).max(100),
  breakdown: ScoreBreakdownSchema,
  matchedSkills: z.array(z.string()),
  missingSkills: z.array(z.string()),
  actionableSuggestions: z.array(ActionableSuggestionSchema),
  warnings: z.array(z.string()),
  securityFlags: z.array(z.string()),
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