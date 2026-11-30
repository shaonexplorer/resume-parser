/**
 * POST /score-resume route handler using the new LangChain + OpenRouter pipeline.
 */

import {
  Router,
  type Request,
  type Response,
  type NextFunction,
} from "express";
import multer from "multer";
import { scoreResume } from "../../pipeline.js";
import {
  extractPDFText,
  validatePDFFile,
} from "../../infrastructure/pdf-text-extractor.js";
import { getLogger } from "../../infrastructure/logger.js";
import { ValidationError, InternalError } from "../../shared/errors.js";

const router = Router();

/**
 * Transform camelCase object keys to snake_case for API response.
 */
function toSnakeCase(obj: unknown): unknown {
  if (obj === null || obj === undefined || typeof obj !== "object") {
    return obj;
  }

  if (Array.isArray(obj)) {
    return obj.map(toSnakeCase);
  }

  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    const snakeKey = key.replace(/([A-Z])/g, "_$1").toLowerCase();
    result[snakeKey] = toSnakeCase(value);
  }
  return result;
}

// Configure multer for PDF file uploads
const pdfUpload = multer({
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB max file size
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype === "application/pdf") {
      cb(null, true);
    } else {
      cb(new Error("Only PDF files are allowed"));
    }
  },
});

/**
 * POST /score-resume
 * Score a resume against a job description.
 * Supports JSON body and multipart/form-data with PDF file upload.
 */
router.post(
  "/score-resume",
  pdfUpload.single("resume"),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const logger = getLogger();
    const requestId = (req as any).requestId;
    const startTime = Date.now();

    try {
      const isMultipart = req.is("multipart/form-data");
      const pdfFile = (req as any).file as Express.Multer.File | undefined;

      let resumeText: string;
      let resumeFormat: "text" | "markdown" | "json" | "pdf_text" = "markdown";
      let jobDescriptionText: string;

      if (isMultipart && pdfFile) {
        // Handle multipart/form-data with PDF file upload
        logger.info(
          {
            event: "pdf_upload_received",
            request_id: requestId,
            file_size: pdfFile.size,
            file_name: pdfFile.originalname,
          },
          "PDF file upload received",
        );

        const pdfValidation = validatePDFFile(pdfFile.buffer, 10 * 1024 * 1024);
        if (!pdfValidation.valid) {
          throw new ValidationError("Invalid PDF file", [
            {
              field: "resume",
              message: pdfValidation.error || "Invalid PDF file",
              code: "INVALID_PDF",
            },
          ]);
        }

        const pdfResult = await extractPDFText(pdfFile.buffer);
        if (!pdfResult.success) {
          throw new ValidationError("PDF text extraction failed", [
            {
              field: "resume",
              message: pdfResult.error || "Failed to extract text from PDF",
              code: "PDF_EXTRACTION_FAILED",
            },
          ]);
        }

        if (!pdfResult.text || pdfResult.text.trim().length === 0) {
          throw new ValidationError("PDF contains no extractable text", [
            {
              field: "resume",
              message:
                "The PDF file appears to be empty or contains no selectable text",
              code: "PDF_EMPTY",
            },
          ]);
        }

        resumeText = pdfResult.text;
        resumeFormat = "pdf_text";

        // Parse job_description from form fields
        const jdContent =
          req.body.job_description_content || req.body.job_description;
        if (!jdContent) {
          throw new ValidationError("Missing job_description", [
            {
              field: "job_description",
              message: "Job description is required",
              code: "VALIDATION_ERROR",
            },
          ]);
        }
        jobDescriptionText =
          typeof jdContent === "string" ? jdContent : JSON.stringify(jdContent);
      } else {
        // Handle JSON body
        const { resume, job_description } = req.body;

        if (!resume || !job_description) {
          throw new ValidationError("Missing required fields", [
            {
              field: "body",
              message: "Both resume and job_description are required",
              code: "VALIDATION_ERROR",
            },
          ]);
        }

        if (resume.format === "pdf") {
          throw new ValidationError(
            "PDF format requires multipart/form-data file upload",
            [
              {
                field: "resume.format",
                message:
                  'Use multipart/form-data with "resume" file field for PDF uploads',
                code: "INVALID_FORMAT",
              },
            ],
          );
        }

        resumeFormat = resume.format as
          "text" | "markdown" | "json" | "pdf_text";
        resumeText =
          typeof resume.content === "string"
            ? resume.content
            : JSON.stringify(resume.content);
        jobDescriptionText = job_description.content;
      }

      logger.info(
        {
          event: "score_request_start",
          request_id: requestId,
          resume_format: resumeFormat,
          resume_length: resumeText.length,
          jd_length: jobDescriptionText.length,
        },
        "Score request received",
      );

      // Use the new pipeline
      const result = await scoreResume({
        resumeRaw: resumeText,
        jdRaw: jobDescriptionText,
        resumeFormat,
      });

      console.log({ result });

      const durationMs = Date.now() - startTime;
      logger.info(
        {
          event: "score_request_complete",
          request_id: requestId,
          duration_ms: durationMs,
          status: result.status,
          scoreable: result.ats_score > 0 || result.status !== "rejected_input",
          ats_score: result.ats_score,
        },
        "Score request completed",
      );

      // Transform to snake_case for API response
      const apiResponse = toSnakeCase(result);
      res.json(apiResponse);
    } catch (error) {
      next(error);
    }
  },
);

export default router;
