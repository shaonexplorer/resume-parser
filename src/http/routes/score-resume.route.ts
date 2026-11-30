/**
 * POST /score-resume route handler.
 */

import { Router, type Request, type Response, type NextFunction } from 'express';
import multer from 'multer';
import { ScoreResumeRequestSchema, ScoreResumeResultSchema } from '../../shared/schemas.js';
import { parseResume } from '../../parsing/parse-resume.js';
import { parseJobDescription } from '../../parsing/parse-job-description.js';
import { scoreResume } from '../../domain/score-resume.js';
import { loadSkillTaxonomy, loadRoleFamilies } from '../../config/scoring.config.js';
import * as fs from 'fs/promises';
import * as path from 'path';
import { getLogger } from '../../infrastructure/logger.js';
import { ValidationError, InternalError } from '../../shared/errors.js';
import { extractPDFText, validatePDFFile } from '../../infrastructure/pdf-text-extractor.js';

/**
 * Transform camelCase object keys to snake_case for API response.
 * The internal domain uses camelCase but the API contract expects snake_case.
 */
function toSnakeCase(obj: unknown): unknown {
  if (obj === null || obj === undefined || typeof obj !== 'object') {
    return obj;
  }

  if (Array.isArray(obj)) {
    return obj.map(toSnakeCase);
  }

  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    const snakeKey = key.replace(/([A-Z])/g, '_$1').toLowerCase();
    result[snakeKey] = toSnakeCase(value);
  }
  return result;
}

const router = Router();

// Load taxonomy and role families at startup
let skillTaxonomy: Awaited<ReturnType<typeof loadSkillTaxonomy>>;
let roleFamilies: Awaited<ReturnType<typeof loadRoleFamilies>>;

// LLM initialization flag
let llmInitialized = false;

async function loadReferenceData(): Promise<void> {
  const dataDir = path.resolve(process.cwd(), 'data');

  try {
    const [skillsData, rolesData] = await Promise.all([
      fs.readFile(path.join(dataDir, 'skills.json'), 'utf-8'),
      fs.readFile(path.join(dataDir, 'role-families.json'), 'utf-8'),
    ]);

    skillTaxonomy = loadSkillTaxonomy(JSON.parse(skillsData));
    roleFamilies = loadRoleFamilies(JSON.parse(rolesData));
  } catch (error) {
    throw new InternalError('Failed to load reference data (skills.json, role-families.json)');
  }
}

async function initializeLLM(): Promise<void> {
  if (llmInitialized) return;

  // Load LLM config from environment (MANDATORY)
  const llmConfig = {
    enabled: true, // LLM is mandatory
    provider: (process.env['LLM_PROVIDER'] as 'openai' | 'anthropic' | 'mock') || 'mock',
    apiKey: process.env['LLM_API_KEY'],
    model: process.env['LLM_MODEL'],
    maxTokens: process.env['LLM_MAX_TOKENS'] ? parseInt(process.env['LLM_MAX_TOKENS'], 10) : undefined,
    temperature: process.env['LLM_TEMPERATURE'] ? parseFloat(process.env['LLM_TEMPERATURE']) : undefined,
    timeoutMs: process.env['LLM_TIMEOUT_MS'] ? parseInt(process.env['LLM_TIMEOUT_MS'], 10) : undefined,
  };

  // Validate real provider configuration
  if (llmConfig.provider !== 'mock' && !llmConfig.apiKey) {
    throw new Error(`LLM_PROVIDER is set to "${llmConfig.provider}" but LLM_API_KEY is not configured. Set LLM_API_KEY or use LLM_PROVIDER=mock`);
  }

  // Dynamic import to avoid circular dependency
  const { initializeLLMFromConfig } = await import('../../domain/score-resume.js');
  await initializeLLMFromConfig(llmConfig);
  llmInitialized = true;
}

// Initialize on module load - fail fast if LLM initialization fails
Promise.all([loadReferenceData(), initializeLLM()]).catch((err) => {
  console.error('Failed to initialize:', err);
  process.exit(1);
});

// Configure multer for PDF file uploads
const pdfUpload = multer({
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB max file size
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    // Only allow PDF files
    if (file.mimetype === 'application/pdf') {
      cb(null, true);
    } else {
      cb(new Error('Only PDF files are allowed'));
    }
  },
});

/**
 * POST /score-resume
 * Score a resume against a job description.
 * Supports both JSON body and multipart/form-data with PDF file upload.
 */
router.post('/score-resume', pdfUpload.single('resume'), async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  const logger = getLogger();
  const requestId = (req as any).requestId;
  const startTime = Date.now();

  try {
    // Determine if this is a multipart request with PDF file
    const isMultipart = req.is('multipart/form-data');
    const pdfFile = (req as any).file as Express.Multer.File | undefined;

    let resumeData: { format: string; content: string | Record<string, unknown> };
    let jobDescriptionData: { format: string; content: string };

    if (isMultipart && pdfFile) {
      // Handle multipart/form-data with PDF file upload
      logger.info({
        event: 'pdf_upload_received',
        request_id: requestId,
        file_size: pdfFile.size,
        file_name: pdfFile.originalname,
      }, 'PDF file upload received');

      // Validate PDF file
      const pdfValidation = validatePDFFile(pdfFile.buffer, 10 * 1024 * 1024);
      if (!pdfValidation.valid) {
        throw new ValidationError('Invalid PDF file', [{
          field: 'resume',
          message: pdfValidation.error || 'Invalid PDF file',
          code: 'INVALID_PDF',
        }]);
      }

      // Extract text from PDF
      const pdfResult = await extractPDFText(pdfFile.buffer);
      if (!pdfResult.success) {
        throw new ValidationError('PDF text extraction failed', [{
          field: 'resume',
          message: pdfResult.error || 'Failed to extract text from PDF',
          code: 'PDF_EXTRACTION_FAILED',
        }]);
      }

      if (!pdfResult.text || pdfResult.text.trim().length === 0) {
        throw new ValidationError('PDF contains no extractable text', [{
          field: 'resume',
          message: 'The PDF file appears to be empty or contains no selectable text',
          code: 'PDF_EMPTY',
        }]);
      }

      // Build resume object from extracted PDF text
      resumeData = {
        format: 'pdf_text',
        content: pdfResult.text,
      };

      // Parse job_description from form fields (could be JSON string or individual fields)
      const jdFormat = req.body.job_description_format || 'markdown';
      const jdContent = req.body.job_description_content || req.body.job_description;

      if (!jdContent) {
        throw new ValidationError('Missing job_description', [{
          field: 'job_description',
          message: 'Job description is required',
          code: 'VALIDATION_ERROR',
        }]);
      }

      jobDescriptionData = {
        format: jdFormat,
        content: typeof jdContent === 'string' ? jdContent : JSON.stringify(jdContent),
      };
    } else {
      // Handle JSON body (existing behavior)
      const validationResult = ScoreResumeRequestSchema.safeParse(req.body);

      if (!validationResult.success) {
        throw new ValidationError('Invalid request body', validationResult.error.errors.map((e) => ({
          field: e.path.join('.'),
          message: e.message,
          code: 'VALIDATION_ERROR',
        })));
      }

      const { resume, job_description } = validationResult.data;

      // Handle PDF format in JSON (user provides already extracted text)
      if (resume.format === 'pdf') {
        throw new ValidationError('PDF format requires multipart/form-data file upload', [{
          field: 'resume.format',
          message: 'Use multipart/form-data with "resume" file field for PDF uploads',
          code: 'INVALID_FORMAT',
        }]);
      }

      resumeData = resume;
      jobDescriptionData = job_description;
    }

    logger.info({
      event: 'score_request_start',
      request_id: requestId,
      resume_format: resumeData.format,
      resume_length: typeof resumeData.content === 'string' ? resumeData.content.length : JSON.stringify(resumeData.content).length,
      jd_format: jobDescriptionData.format,
      jd_length: jobDescriptionData.content.length,
    }, 'Score request received');

    // Parse resume
    const parsedResume = parseResume(
      resumeData.format,
      resumeData.content,
      skillTaxonomy,
      roleFamilies
    );

    // Parse job description
    const parsedJD = parseJobDescription(
      jobDescriptionData.format,
      jobDescriptionData.content,
      skillTaxonomy,
      roleFamilies
    );

    // Score (async for optional LLM rephrasing)
    const result = await scoreResume(parsedResume, parsedJD);

    // Validate response (against internal camelCase schema)
    const responseValidation = ScoreResumeResultSchema.safeParse(result);
    if (!responseValidation.success) {
      logger.error({
        event: 'response_validation_failed',
        request_id: requestId,
        errors: responseValidation.error.errors,
      }, 'Response validation failed');
      throw new InternalError('Internal scoring error: invalid response format');
    }

    // Transform to snake_case for API response
    const apiResponse = toSnakeCase(result);

    const durationMs = Date.now() - startTime;
    logger.info({
      event: 'score_request_complete',
      request_id: requestId,
      duration_ms: durationMs,
      status: result.status,
      scoreable: result.scoreable,
      ats_score: result.scoreable ? result.atsScore : null,
      score_version: result.scoreVersion,
    }, 'Score request completed');

    res.json(apiResponse);
  } catch (error) {
    next(error);
  }
});

export default router;