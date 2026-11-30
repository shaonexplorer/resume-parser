/**
 * CLI entry point for the Resume-to-JD Scoring Service.
 * Reads resume and JD files, invokes the scoring service, outputs JSON.
 */

import { Command } from 'commander';
import * as fs from 'fs/promises';
import * as path from 'path';
import { parseResume } from './parsing/parse-resume.js';
import { parseJobDescription } from './parsing/parse-job-description.js';
import { scoreResume } from './domain/score-resume.js';
import { loadSkillTaxonomy, loadRoleFamilies } from '../config/scoring.config.js';
import * as fsSync from 'fs';

const program = new Command();

program
  .name('score-resume')
  .description('Score a resume against a job description')
  .version('1.0.0')
  .requiredOption('-r, --resume <path>', 'Path to resume file')
  .requiredOption('-j, --jd <path>', 'Path to job description file')
  .option('-f, --format <format>', 'Output format (json)', 'json')
  .option('--resume-format <format>', 'Resume format (text, markdown, json, pdf_text)', 'markdown')
  .option('--jd-format <format>', 'Job description format (text, markdown)', 'markdown')
  .option('--pretty', 'Pretty print JSON output', false);

program.parse(process.argv);

const options = program.opts();

async function main(): Promise<void> {
  try {
    // Load reference data
    const skillsData = await fs.readFile(path.resolve('data/skills.json'), 'utf-8');
    const rolesData = await fs.readFile(path.resolve('data/role-families.json'), 'utf-8');

    const skillTaxonomy = JSON.parse(skillsData);
    const roleFamilies = JSON.parse(rolesData);

    // Read resume file
    const resumeContent = await fs.readFile(options.resume, 'utf-8');
    let resumeData: string | Record<string, unknown> = resumeContent;

    if (options.resumeFormat === 'json') {
      resumeData = JSON.parse(resumeContent);
    }

    // Read JD file
    const jdContent = await fs.readFile(options.jd, 'utf-8');

    // Parse resume
    const parsedResume = parseResume(
      options.resumeFormat,
      resumeData,
      skillTaxonomy,
      roleFamilies
    );

    // Parse job description
    const parsedJD = parseJobDescription(
      options.jdFormat,
      jdContent,
      skillTaxonomy,
      roleFamilies
    );

    // Score
    const result = scoreResume(parsedResume, parsedJD);

    // Output
    const output = options.pretty ? JSON.stringify(result, null, 2) : JSON.stringify(result);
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