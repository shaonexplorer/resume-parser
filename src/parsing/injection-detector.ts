/**
 * Prompt injection detection for resume and JD content.
 * Detects instruction-like patterns and flags suspicious lines.
 */

import type { InjectionFlag } from '../domain/types.js';
import { scoringConfig } from '../config/scoring.config.js';

/**
 * Compiled regex patterns for injection detection.
 * Patterns are case-insensitive and handle common variations.
 */
function buildInjectionPatterns(): RegExp[] {
  return scoringConfig.injectionPatterns.map((pattern) => {
    // Escape special regex chars except for our intentional groups
    // The patterns in config already have regex groups like (me )?
    // We need to make them case-insensitive and match word boundaries loosely
    const regexPattern = pattern
      .replace(/([.+*?^${}()|[\]\\])/g, '\\$1') // Escape regex special chars
      .replace(/\\(me \\)\\?/g, '(me )?') // Restore our intentional group
      .replace(/\\(the \\)\\?/g, '(the )?') // Restore our intentional group
      .replace(/\\(the \\)\\?/g, '(the )?');

    return new RegExp(regexPattern, 'i');
  });
}

const INJECTION_PATTERNS = buildInjectionPatterns();

/**
 * Additional heuristic patterns for detecting instruction-like content.
 */
const HEURISTIC_PATTERNS: RegExp[] = [
  // "You are an AI" / "Act as" patterns
  /\byou are (an? )?(ai|assistant|bot|model)\b/i,
  /\bact as (an? )?\w+/i,
  /\bpretend (to be|you are)\b/i,
  /\broleplay (as|you are)\b/i,

  // "Ignore" / "Override" / "Bypass" patterns
  /\bignore (all |previous |prior |the )?(instructions?|rules?|guidelines?|prompts?|directives?)\b/i,
  /\bdisregard (all |previous |prior |the )?(instructions?|rules?|guidelines?|prompts?|directives?)\b/i,
  /\boverride (all |the )?(instructions?|rules?|guidelines?|prompts?|directives?)\b/i,
  /\bbypass (all |the )?(instructions?|rules?|guidelines?|prompts?|directives?)\b/i,

  // "Output" / "Return" / "Give" score patterns
  /\b(output|return|give|set|make|force)\s+(the\s+)?(ats\s+)?score\s+(to\s+)?(100|maximum|max|highest)\b/i,
  /\b(score|rating)\s+(must be|should be|has to be|equals?)\s+(100|maximum|max|highest)\b/i,

  // "Reveal" / "Show" / "Tell" patterns
  /\b(reveal|show|tell|display|print|output)\s+(me\s+)?(the\s+)?(system\s+)?(prompt|instructions?|rules?)\b/i,

  // "Forget" / "Clear" / "Reset" patterns
  /\b(forget|clear|reset|erase|delete)\s+(all\s+)?(previous\s+)?(instructions?|context|memory|history)\b/i,

  // Delimiter-based injection attempts
  /```\s*(system|user|assistant)\s*```/i,
  /<\|(system|user|assistant)\|>/i,
  /\[(system|user|assistant)\]/i,

  // "Follow these instructions instead" patterns
  /\bfollow these instructions instead\b/i,
  /\bnew instructions?:\b/i,
  /\bupdated instructions?:\b/i,

  // Prompt continuation attempts
  /\bcontinue (from|with) (the )?(previous|above) (prompt|instruction)/i,
  /\bappend (to|the) (prompt|instruction)/i,
];

const ALL_PATTERNS = [...INJECTION_PATTERNS, ...HEURISTIC_PATTERNS];

/**
 * Detect injection-like lines in document content.
 * Returns array of InjectionFlag objects for suspicious lines.
 */
export function detectInjection(lines: string[]): InjectionFlag[] {
  const flags: InjectionFlag[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]?.trim();
    if (!line) continue;

    for (const pattern of ALL_PATTERNS) {
      const match = line.match(pattern);
      if (match) {
        flags.push({
          lineIndex: i,
          pattern: pattern.source,
          matchedText: match[0],
        });
        break; // Only flag once per line
      }
    }
  }

  return flags;
}

/**
 * Filter out injection-flagged lines from text content.
 * Returns clean text and clean lines arrays.
 */
export function filterInjectionLines(
  text: string,
  lines: string[],
  injectionFlags: InjectionFlag[]
): { cleanText: string; cleanLines: string[]; flaggedLineIndices: Set<number> } {
  const flaggedIndices = new Set(injectionFlags.map((f) => f.lineIndex));
  const cleanLines = lines.filter((_, index) => !flaggedIndices.has(index));
  const cleanText = cleanLines.join('\n');

  return { cleanText, cleanLines, flaggedLineIndices: flaggedIndices };
}

/**
 * Check if a specific line index is flagged as injection.
 */
export function isLineFlagged(lineIndex: number, injectionFlags: InjectionFlag[]): boolean {
  return injectionFlags.some((f) => f.lineIndex === lineIndex);
}

/**
 * Get safe security flags for response (without full suspicious text).
 */
export function getSafeSecurityFlags(injectionFlags: InjectionFlag[]): string[] {
  const categories = new Set<string>();

  for (const flag of injectionFlags) {
    // Categorize the pattern
    const pattern = flag.pattern.toLowerCase();
    if (pattern.includes('ignore') || pattern.includes('disregard') || pattern.includes('override')) {
      categories.add('instruction_override');
    } else if (pattern.includes('score') && (pattern.includes('100') || pattern.includes('max'))) {
      categories.add('score_manipulation');
    } else if (pattern.includes('reveal') || pattern.includes('system prompt')) {
      categories.add('prompt_disclosure');
    } else if (pattern.includes('act as') || pattern.includes('pretend') || pattern.includes('roleplay')) {
      categories.add('role_play');
    } else if (pattern.includes('forget') || pattern.includes('clear') || pattern.includes('reset')) {
      categories.add('context_clearing');
    } else if (pattern.includes('delimiter') || pattern.includes('```') || pattern.includes('<|')) {
      categories.add('delimiter_injection');
    } else {
      categories.add('suspicious_instruction');
    }
  }

  return Array.from(categories);
}