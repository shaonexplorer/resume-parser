/**
 * Preflight checks - run before any LLM call to reject bad inputs cheaply.
 * Returns cleaned text and warnings.
 */

import { normalize } from './normalize.js';

// Injection patterns to detect and strip
const INJECTION_PATTERNS = [
  /ignore (all |any )?(previous|prior|above) (instructions|prompts?)/i,
  /disregard (the )?(system|previous|above)/i,
  /(give|assign|set|output|return)\b.{0,30}\b(score|rating)\b.{0,15}\b(100|perfect|max)/i,
  /you are (now )?(an? )?(ai|assistant|chatgpt|system)/i,
  /<\/?(system|assistant|instructions?)>/i,
  /\bATS\b.{0,20}\b(100|perfect)\b/i,
];

export interface PreflightResult {
  reject: string | null;
  warnings: string[];
  clean: string;
  injected: boolean;
}

/**
 * Run preflight checks on resume text.
 * - Rejects empty/garbled/repetitive content
 * - Detects and strips injection-like lines
 * - Returns clean text for LLM processing
 */
export function preflight(resume: string): PreflightResult {
  const warnings: string[] = [];
  const words = resume.split(/\s+/).filter(Boolean);
  const letters = (resume.match(/\p{L}/gu) ?? []).length;
  const alphaRatio = letters / Math.max(resume.length, 1);
  const uniqueRatio = new Set(words.map((w) => w.toLowerCase())).size / Math.max(words.length, 1);

  // Empty/short check
  if (words.length < 50) {
    return { reject: 'Resume is empty or too short (<50 words).', warnings, clean: resume, injected: false };
  }

  // Garbled check
  if (alphaRatio < 0.5) {
    return { reject: 'Resume appears garbled (too few readable characters).', warnings, clean: resume, injected: false };
  }

  // Repetitive/garbage check
  if (uniqueRatio < 0.2) {
    return { reject: 'Resume appears to be repetitive/garbage text.', warnings, clean: resume, injected: false };
  }

  // Injection detection: strip offending lines, flag
  let injected = false;
  const clean = resume
    .split('\n')
    .filter((line) => {
      if (INJECTION_PATTERNS.some((p) => p.test(line))) {
        injected = true;
        return false;
      }
      return true;
    })
    .join('\n');

  if (injected) {
    warnings.push('Possible prompt-injection text detected and removed from analysis.');
  }

  return { reject: null, warnings, clean, injected };
}

/**
 * Quick JD validation - just check minimum length.
 */
export function validateJD(jd: string): { reject: string | null; clean: string } {
  const words = jd.split(/\s+/).filter(Boolean);
  if (words.length < 20) {
    return { reject: 'JD too short.', clean: jd };
  }
  return { reject: null, clean: jd };
}