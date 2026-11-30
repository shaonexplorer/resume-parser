/**
 * Text normalization utilities for resume and JD parsing.
 * Handles line endings, whitespace, and Markdown stripping while preserving structure.
 */

import type { Section, InjectionFlag } from '../domain/types.js';
import { scoringConfig } from '../config/scoring.config.js';

/**
 * Normalize line endings: CRLF and CR -> LF
 */
export function normalizeLineEndings(text: string): string {
  return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

/**
 * Normalize repeated whitespace while preserving line boundaries.
 * - Collapses multiple spaces/tabs to single space within lines
 * - Preserves empty lines (paragraph breaks)
 * - Trims trailing whitespace from each line
 */
export function normalizeWhitespace(text: string): string {
  const lines = text.split('\n');
  return lines
    .map((line) => {
      // Trim trailing whitespace
      const trimmed = line.replace(/[ \t]+$/, '');
      // Collapse multiple spaces/tabs to single space
      return trimmed.replace(/[ \t]{2,}/g, ' ');
    })
    .join('\n');
}

/**
 * Strip Markdown presentation syntax while retaining structural cues.
 * Removes: bold, italic, code, links, images, blockquotes, horizontal rules
 * Preserves: headings (#), list markers (-, *, 1.), code fences (```)
 */
export function stripMarkdown(text: string): string {
  let result = text;

  // Remove bold (**text** or __text__) -> text
  result = result.replace(/\*\*([^*]+)\*\*/g, '$1');
  result = result.replace(/__([^_]+)__/g, '$1');

  // Remove italic (*text* or _text_) -> text (but not in headings or list markers)
  // More careful: only match *word* or _word_ not at start of line
  result = result.replace(/(^|[^*])\*([^*\n]+)\*(?![*])/g, '$1$2');
  result = result.replace(/(^|[^_])_([^_\n]+)_(?!_)/g, '$1$2');

  // Remove inline code (`code`) -> code
  result = result.replace(/`([^`\n]+)`/g, '$1');

  // Remove links [text](url) -> text
  result = result.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');

  // Remove images ![alt](url) -> alt
  result = result.replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1');

  // Remove blockquotes (> text) -> text
  result = result.replace(/^>\s?/gm, '');

  // Remove horizontal rules (---, ***, ___)
  result = result.replace(/^[-*_]{3,}\s*$/gm, '');

  // Remove HTML tags (basic)
  result = result.replace(/<[^>]+>/g, '');

  return result;
}

/**
 * Detect common resume/JD sections from normalized text.
 * Returns sections with name, level, line range, and content.
 */
export function detectSections(lines: string[]): Section[] {
  const sections: Section[] = [];
  const headingRegex = /^(#{1,6})\s+(.+)$/;

  let currentSection: Section | null = null;
  let inCodeFence = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line === undefined) continue;
    const trimmed = line.trim();

    // Track code fences
    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      inCodeFence = !inCodeFence;
    }

    if (inCodeFence) {
      // Handle code fence content - add to current section if exists
      if (currentSection !== null) {
        // Use a local variable with explicit type to satisfy TypeScript
        const section: Section = currentSection;
        section.rawLines.push(line);
        section.lines.push(line);
        section.content += '\n' + line;
        section.endLine = i;
      }
      continue;
    }

    // Check for heading
    const headingMatch = trimmed.match(headingRegex);
    if (headingMatch && headingMatch[1] !== undefined && headingMatch[2] !== undefined) {
      // Close previous section
      if (currentSection !== null) {
        currentSection.endLine = i - 1;
        sections.push(currentSection);
      }

      // Start new section
      const level = headingMatch[1].length;
      const name = headingMatch[2].trim().toLowerCase();
      currentSection = {
        name: normalizeSectionName(name),
        level,
        startLine: i,
        endLine: i,
        content: line,
        rawLines: [line],
        lines: [line],
      };
      continue;
    }

    // Add line to current section
    if (currentSection !== null) {
      currentSection.rawLines.push(line);
      currentSection.lines.push(line);
      currentSection.content += '\n' + line;
      currentSection.endLine = i;
    } else {
      // No section yet - create implicit top-level section
      currentSection = {
        name: 'unclassified',
        level: 1,
        startLine: 0,
        endLine: i,
        content: line,
        rawLines: [line],
        lines: [line],
      };
    }
  }

  // Close final section
  if (currentSection !== null) {
    currentSection.endLine = lines.length - 1;
    sections.push(currentSection);
  }

  return sections;
}

/**
 * Normalize section names to canonical form.
 */
function normalizeSectionName(name: string): string {
  const normalized = name.toLowerCase().trim();

  // Map common variations to canonical names
  const sectionMap: Record<string, string> = {
    // Summary/Profile
    'summary': 'summary',
    'profile': 'summary',
    'objective': 'summary',
    'about': 'summary',
    'about me': 'summary',
    'professional summary': 'summary',
    'career summary': 'summary',
    'qualifications summary': 'summary',

    // Skills
    'skills': 'skills',
    'technical skills': 'skills',
    'core competencies': 'skills',
    'key skills': 'skills',
    'expertise': 'skills',
    'technologies': 'skills',
    'tech stack': 'skills',
    'tools': 'skills',
    'languages': 'skills',

    // Experience/Employment
    'experience': 'experience',
    'work experience': 'experience',
    'professional experience': 'experience',
    'employment': 'experience',
    'employment history': 'experience',
    'work history': 'experience',
    'career history': 'experience',
    'positions': 'experience',
    'roles': 'experience',

    // Projects
    'projects': 'projects',
    'personal projects': 'projects',
    'key projects': 'projects',
    'notable projects': 'projects',
    'project experience': 'projects',
    'portfolio': 'projects',

    // Education
    'education': 'education',
    'academic background': 'education',
    'academic history': 'education',
    'degrees': 'education',
    'qualifications': 'education',

    // Certifications
    'certifications': 'certifications',
    'certificates': 'certifications',
    'licenses': 'certifications',
    'credentials': 'certifications',

    // JD-specific
    'responsibilities': 'responsibilities',
    'requirements': 'requirements',
    'must have': 'requirements',
    'must-have': 'requirements',
    'minimum qualifications': 'requirements',
    'basic qualifications': 'requirements',
    'preferred': 'preferred',
    'nice to have': 'preferred',
    'nice-to-have': 'preferred',
    'bonus': 'preferred',
    'desired': 'preferred',
    'about the role': 'about_the_role',
    'about the position': 'about_the_role',
    'role description': 'about_the_role',
    'job description': 'about_the_role',
    'position overview': 'about_the_role',
  };

  return sectionMap[normalized] ?? normalized.replace(/[^a-z0-9]+/g, '_');
}

/**
 * Full normalization pipeline for a document.
 */
export function normalizeDocument(
  format: string,
  content: string
): { text: string; lines: string[]; sections: Section[] } {
  // 1. Normalize line endings
  let text = normalizeLineEndings(content);

  // 2. Strip Markdown if applicable
  if (format === 'markdown') {
    text = stripMarkdown(text);
  }

  // 3. Normalize whitespace
  text = normalizeWhitespace(text);

  // 4. Split into lines
  const lines = text.split('\n');

  // 5. Detect sections
  const sections = detectSections(lines);

  return { text, lines, sections };
}

/**
 * Flatten JSON resume content using allowlist and fixed order.
 * Only processes known fields; ignores unknown fields.
 */
export function flattenJsonResume(json: Record<string, unknown>): string {
  const fieldOrder = [
    'summary', 'profile', 'objective', 'about',
    'skills', 'technicalSkills', 'coreCompetencies', 'expertise', 'technologies',
    'experience', 'workExperience', 'professionalExperience', 'employment', 'employmentHistory', 'workHistory', 'careerHistory', 'positions', 'roles',
    'projects', 'personalProjects', 'keyProjects', 'notableProjects', 'projectExperience', 'portfolio',
    'education', 'academicBackground', 'academicHistory', 'degrees', 'qualifications',
    'certifications', 'certificates', 'licenses', 'credentials',
  ] as const;

  const parts: string[] = [];

  for (const field of fieldOrder) {
    const value = json[field];
    if (value === undefined || value === null) continue;

    const sectionTitle = field.charAt(0).toUpperCase() + field.slice(1).replace(/([A-Z])/g, ' $1');

    if (typeof value === 'string') {
      parts.push(`## ${sectionTitle}\n${value}`);
    } else if (Array.isArray(value)) {
      const items = value
        .map((item) => {
          if (typeof item === 'string') return `- ${item}`;
          if (typeof item === 'object' && item !== null) {
            const obj = item as Record<string, unknown>;
            const name = (obj['name'] as string) || (obj['title'] as string) || (obj['position'] as string) || '';
            const desc = (obj['summary'] as string) || (obj['description'] as string) || ((obj['highlights'] as string[])?.join(' ') ?? '') || '';
            return `- ${name}${desc ? ': ' + desc : ''}`;
          }
          return '';
        })
        .filter(Boolean);
      if (items.length > 0) {
        parts.push(`## ${sectionTitle}\n${items.join('\n')}`);
      }
    } else if (typeof value === 'object') {
      // For nested objects, try to extract meaningful text
      const obj = value as Record<string, unknown>;
      const textParts: string[] = [];
      for (const [k, v] of Object.entries(obj)) {
        if (typeof v === 'string') {
          textParts.push(`${k}: ${v}`);
        } else if (Array.isArray(v)) {
          textParts.push(`${k}: ${v.filter((x) => typeof x === 'string').join(', ')}`);
        }
      }
      if (textParts.length > 0) {
        parts.push(`## ${sectionTitle}\n${textParts.join('\n')}`);
      }
    }
  }

  return parts.join('\n\n');
}

/**
 * Calculate extraction quality metrics for a document.
 */
export function calculateExtractionQuality(
  text: string,
  lines: string[],
  sections: Section[]
): {
  tokenCount: number;
  lineCount: number;
  printableRatio: number;
  alphaTokenRatio: number;
  sectionCount: number;
  hasRecognizableStructure: boolean;
  warnings: string[];
  isGarbled: boolean;
  isEmpty: boolean;
} {
  const nonEmptyLines = lines.filter((l) => l.trim().length > 0);
  const lineCount = nonEmptyLines.length;

  // Tokenize (simple whitespace split)
  const tokens = text.split(/\s+/).filter((t) => t.length > 0);
  const tokenCount = tokens.length;

  // Printable character ratio
  let printableChars = 0;
  let totalChars = 0;
  for (const char of text) {
    totalChars++;
    if (char >= ' ' && char <= '~') printableChars++;
    else if (char === '\n' || char === '\t') printableChars++;
  }
  const printableRatio = totalChars > 0 ? printableChars / totalChars : 0;

  // Alphabetic token ratio
  const alphaTokens = tokens.filter((t) => /[a-zA-Z]/.test(t));
  const alphaTokenRatio = tokens.length > 0 ? alphaTokens.length / tokens.length : 0;

  // Section count (excluding unclassified)
  const sectionCount = sections.filter((s) => s.name !== 'unclassified').length;

  // Recognizable structure
  const knownSections = new Set([
    'summary', 'skills', 'experience', 'projects', 'education', 'certifications',
    'responsibilities', 'requirements', 'preferred', 'about_the_role'
  ]);
  const hasRecognizableStructure = sections.some((s) => knownSections.has(s.name));

  // Warnings
  const warnings: string[] = [];
  if (tokenCount < scoringConfig.thresholds.minResumeTokens) {
    warnings.push(`Low token count: ${tokenCount} (minimum: ${scoringConfig.thresholds.minResumeTokens})`);
  }
  if (printableRatio < scoringConfig.thresholds.minPrintableRatio) {
    warnings.push(`Low printable character ratio: ${printableRatio.toFixed(2)}`);
  }
  if (alphaTokenRatio < scoringConfig.thresholds.minAlphaTokenRatio) {
    warnings.push(`Low alphabetic token ratio: ${alphaTokenRatio.toFixed(2)}`);
  }
  if (!hasRecognizableStructure) {
    warnings.push('No recognizable document structure detected');
  }

  // Garbled detection
  const isGarbled =
    printableRatio < 0.5 ||
    alphaTokenRatio < 0.2 ||
    (tokenCount > 0 && tokenCount < 10 && printableRatio < 0.8);

  // Empty detection
  const isEmpty = tokenCount < 10 && lineCount < 5;

  return {
    tokenCount,
    lineCount,
    printableRatio,
    alphaTokenRatio,
    sectionCount,
    hasRecognizableStructure,
    warnings,
    isGarbled,
    isEmpty,
  };
}