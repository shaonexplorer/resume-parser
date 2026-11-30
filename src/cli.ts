/**
 * CLI entry point using the new LangChain + OpenRouter pipeline.
 * LLM is MANDATORY for extraction and suggestions.
 */

import { Command } from 'commander';
import * as fs from 'fs/promises';
import * as path from 'path';
import { scoreResume } from './pipeline.js';
import { extractPDFText, validatePDFFile } from './infrastructure/pdf-text-extractor.js';

const program = new Command();

program
  .name('score-resume')
  .description('Score a resume against a job description (LLM mandatory via OpenRouter)')
  .version('1.0.0')
  .requiredOption('-r, --resume <path>', 'Path to resume file')
  .requiredOption('-j, --jd <path>', 'Path to job description file')
  .option('-f, --format <format>', 'Output format (json)', 'json')
  .option('--resume-format <format>', 'Resume format (text, markdown, json, pdf_text, pdf)', 'markdown')
  .option('--jd-format <format>', 'Job description format (text, markdown)', 'markdown')
  .option('--pretty', 'Pretty print JSON output', false);

program.parse(process.argv);

const options = program.opts<{ resume: string; jd: string; format: string; resumeFormat: string; jdFormat: string; pretty: boolean }>();

async function main(): Promise<void> {
  try {
    // Read resume file
    const resumeBuffer = await fs.readFile(options['resume']);
    let resumeText: string;
    let resumeFormat = options['resumeFormat'] as 'text' | 'markdown' | 'json' | 'pdf_text' | 'pdf';

    // Handle PDF file
    if (resumeFormat === 'pdf' || options['resume'].endsWith('.pdf')) {
      const pdfValidation = validatePDFFile(resumeBuffer, 10 * 1024 * 1024);
      if (!pdfValidation.valid) {
        throw new Error(`Invalid PDF file: ${pdfValidation.error}`);
      }
      const pdfResult = await extractPDFText(resumeBuffer);
      if (!pdfResult.success) {
        throw new Error(`PDF extraction failed: ${pdfResult.error}`);
      }
      if (!pdfResult.text || pdfResult.text.trim().length === 0) {
        throw new Error('PDF contains no extractable text');
      }
      resumeText = pdfResult.text;
      resumeFormat = 'pdf_text';
    } else {
      resumeText = resumeBuffer.toString('utf-8');
      if (resumeFormat === 'json') {
        // Validate JSON
        JSON.parse(resumeText);
      }
    }

    // Read JD file
    const jdText = (await fs.readFile(options['jd'], 'utf-8')).toString();

    // Score using pipeline
    const result = await scoreResume({
      resumeRaw: resumeText,
      jdRaw: jdText,
      resumeFormat,
    });

    // Output
    const output = options['pretty'] ? JSON.stringify(result, null, 2) : JSON.stringify(result);
    console.log(output);

  } catch (error) {
    const err = error as Error;
    console.error(JSON.stringify({
      error: {
        code: 'CLI_ERROR',
        message: err.message,
      }
    }, null, 2));
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(JSON.stringify({
    error: {
      code: 'CLI_ERROR',
      message: error instanceof Error ? error.message : 'Unknown error',
    }
  }, null, 2));
  process.exit(1);
});