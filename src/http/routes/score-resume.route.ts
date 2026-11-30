/**
 * POST /score-resume route handler.
 */

import { Router, type Request, type Response, type NextFunction } from 'express';
import { ScoreResumeRequestSchema, ScoreResumeResultSchema } from '../../shared/schemas.js';
import { parseResume } from '../../parsing/parse-resume.js';
import { parseJobDescription } from '../../parsing/parse-job-description.js';
import { scoreResume, initializeLLMFromConfig } from '../../domain/score-resume.js';
import { loadSkillTaxonomy, loadRoleFamilies, loadLLMConfig } from '../../config/scoring.config.js';
import * as fs from 'fs/promises';
import * as path from 'path';
import { getLogger } from '../../infrastructure/logger.js';
import { ValidationError, InternalError } from '../../shared/errors.js';

const router = Router();

// Load taxonomy and role families at startup
let skillTaxonomy: Awaited<ReturnType<typeof loadSkillTaxonomy>>;
let roleFamilies: Awaited<ReturnType<typeof loadRoleFamilies>>;

// Initialize LLM provider (optional)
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

  try {
    // Load LLM config from environment (disabled by default)
    const llmConfig = {
      enabled: process.env.LLM_ENABLED === 'true',
      provider: (process.env.LLM_PROVIDER as 'openai' | 'anthropic' | 'mock') || 'mock',
      apiKey: process.env.LLM_API_KEY,
      model: process.env.LLM_MODEL,
      maxTokens: process.env.LLM_MAX_TOKENS ? parseInt(process.env.LLM_MAX_TOKENS, 10) : undefined,
      temperature: process.env.LLM_TEMPERATURE ? parseFloat(process.env.LLM_TEMPERATURE) : undefined,
      timeoutMs: process.env.LLM_TIMEOUT_MS ? parseInt(process.env.LLM_TIMEOUT_MS, 10) : undefined,
    };

    // Dynamic import to avoid circular dependency
    const { initializeLLMFromConfig } = await import('../../domain/score-resume.js');
    initializeLLMFromConfig(llmConfig);
    llmInitialized = true;
  } catch {
    // LLM initialization failed - continue without LLM
    // Deterministic scoring still works
  }
}

// Initialize on module load
Promise.all([loadReferenceData(), initializeLLM()]).catch((err) => {
  console.error('Failed to initialize:', err);
  process.exit(1);
});

/**
 * POST /score-resume
 * Score a resume against a job description.
 */
router.post('/score-resume', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  const logger = getLogger();
  const requestId = (req as any).requestId;
  const startTime = Date.now();

  try {
    // Validate request body
    const validationResult = ScoreResumeRequestSchema.safeParse(req.body);

    if (!validationResult.success) {
      throw new ValidationError('Invalid request body', validationResult.error.errors.map((e) => ({
        field: e.path.join('.'),
        message: e.message,
        code: 'VALIDATION_ERROR',
      })));
    }

    const { resume, job_description } = validationResult.data;

    logger.info({
      event: 'score_request_start',
      request_id: requestId,
      resume_format: resume.format,
      resume_length: typeof resume.content === 'string' ? resume.content.length : JSON.stringify(resume.content).length,
      jd_format: job_description.format,
      jd_length: job_description.content.length,
    }, 'Score request received');

    // Parse resume
    const parsedResume = parseResume(
      resume.format,
      resume.content,
      skillTaxonomy,
      roleFamilies
    );

    // Parse job description
    const parsedJD = parseJobDescription(
      job_description.format,
      job_description.content,
      skillTaxonomy,
      roleFamilies
    );

    // Score (async for optional LLM rephrasing)
    const result = await scoreResume(parsedResume, parsedJD);

    // Validate response
    const responseValidation = ScoreResumeResultSchema.safeParse(result);
    if (!responseValidation.success) {
      logger.error({
        event: 'response_validation_failed',
        request_id: requestId,
        errors: responseValidation.error.errors,
      }, 'Response validation failed');
      throw new InternalError('Internal scoring error: invalid response format');
    }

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

    res.json(result);
  } catch (error) {
    next(error);
  }
});

export default router;