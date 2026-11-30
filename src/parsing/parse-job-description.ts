/**
 * Job Description parsing: extract title, skills, requirements, responsibilities.
 */

import type {
  ParsedJobDescription,
  JDRequirement,
  ResponsibilityPhrase,
  RoleFamilySignal,
  ExtractionQuality,
  RequirementClassification,
} from '../domain/types.js';
import { normalizeDocument, calculateExtractionQuality } from './normalize-text.js';
import { buildSkillIndex, extractSkills } from './skill-extractor.js';
import { buildRoleFamilyIndex, extractJDRoleSignals } from './role-extractor.js';
import { detectInjection, filterInjectionLines, getSafeSecurityFlags } from './injection-detector.js';
import { scoringConfig } from '../config/scoring.config.js';
import type { SkillTaxonomy, RoleFamilyMap } from '../domain/types.js';

/**
 * Classification rules for required/preferred/unclassified.
 */
const REQUIRED_KEYWORDS = [
  'required', 'must have', 'must-have', 'mandatory', 'essential',
  'minimum qualifications', 'minimum requirements', 'basic qualifications',
  'you must', 'candidate must', 'we require',
];

const PREFERRED_KEYWORDS = [
  'preferred', 'nice to have', 'nice-to-have', 'bonus', 'plus',
  'advantage', 'desirable', 'ideally', 'would be great', 'good to have',
];

const REQUIRED_SECTION_NAMES = [
  'requirements', 'qualifications', 'must have', 'must-have',
  'mandatory', 'essential', 'minimum qualifications', 'basic qualifications',
];

const PREFERRED_SECTION_NAMES = [
  'preferred', 'nice to have', 'nice-to-have', 'bonus', 'additional',
  'desirable', 'pluses',
];

/**
 * Classify a skill requirement based on section and context.
 */
function classifyRequirement(
  sectionName: string,
  context: string
): RequirementClassification {
  const sectionLower = sectionName.toLowerCase();
  const contextLower = context.toLowerCase();

  // Check section name first
  for (const reqSection of REQUIRED_SECTION_NAMES) {
    if (sectionLower.includes(reqSection)) {
      return 'required';
    }
  }
  for (const prefSection of PREFERRED_SECTION_NAMES) {
    if (sectionLower.includes(prefSection)) {
      return 'preferred';
    }
  }

  // Check context/keywords
  for (const keyword of REQUIRED_KEYWORDS) {
    if (contextLower.includes(keyword)) {
      return 'required';
    }
  }
  for (const keyword of PREFERRED_KEYWORDS) {
    if (contextLower.includes(keyword)) {
      return 'preferred';
    }
  }

  return 'unclassified';
}

/**
 * Extract responsibility phrases from JD sections.
 */
function extractResponsibilities(
  sections: { name: string; content: string; lines: string[]; startLine: number; endLine: number }[],
  injectionFlags: { lineIndex: number }[]
): ResponsibilityPhrase[] {
  const responsibilities: ResponsibilityPhrase[] = [];

  for (const section of sections) {
    // Focus on responsibilities, duties, role description sections
    const relevantSections = ['responsibilities', 'duties', 'about_the_role', 'role_description', 'position_overview', 'job_description'];
    if (!relevantSections.includes(section.name)) continue;

    // Extract bullet points and sentences
    for (let i = 0; i < section.lines.length; i++) {
      const line = section.lines[i]?.trim();
      if (!line) continue;

      // Check if line is injection-flagged
      const globalLineIndex = section.startLine + i;
      if (injectionFlags.some((f) => f.lineIndex === globalLineIndex)) continue;

      // Look for bullet points or action-oriented sentences
      const isBullet = /^[-*+•]\s+/.test(line) || /^\d+\.\s+/.test(line);
      const hasActionVerb = /^(develop|build|design|implement|create|maintain|lead|manage|collaborate|optimize|architect|write|participate|deploy|monitor|mentor|analyze|improve)\b/i.test(line);

      if (isBullet || hasActionVerb || line.length > 30) {
        // Extract keywords from the responsibility
        const keywords = extractKeywords(line);

        responsibilities.push({
          text: line,
          normalizedText: line.toLowerCase(),
          sourceSection: section.name,
          lineIndex: globalLineIndex,
          keywords,
        });
      }
    }
  }

  return responsibilities;
}

/**
 * Simple keyword extraction from text.
 */
function extractKeywords(text: string): string[] {
  const stopWords = new Set([
    'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by',
    'from', 'as', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had',
    'do', 'does', 'did', 'will', 'would', 'could', 'should', 'may', 'might', 'must', 'can',
    'this', 'that', 'these', 'those', 'we', 'you', 'your', 'our', 'their', 'his', 'her',
    'it', 'its', 'they', 'them', 'i', 'me', 'my', 'mine', 'us', 'ours',
  ]);

  // Extract words, filter stop words, keep meaningful terms
  const words = text.toLowerCase()
    .replace(/[.,;:!?()[\]{}"'`]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !stopWords.has(w));

  // Return unique keywords
  return [...new Set(words)];
}

/**
 * Extract and classify JD skill requirements.
 */
function extractJDRequirements(
  sections: { name: string; content: string; lines: string[]; startLine: number; endLine: number }[],
  skillIndex: ReturnType<typeof buildSkillIndex>,
  injectionFlags: { lineIndex: number }[]
): JDRequirement[] {
  const requirements: JDRequirement[] = [];

  for (const section of sections) {
    // Get context for classification
    const context = section.content;

    for (let i = 0; i < section.lines.length; i++) {
      const line = section.lines[i]?.trim();
      if (!line) continue;

      const globalLineIndex = section.startLine + i;
      if (injectionFlags.some((f) => f.lineIndex === globalLineIndex)) continue;

      // Extract skills from this line
      const skills = extractSkills(line, [line], skillIndex, section.name, globalLineIndex);

      for (const skill of skills) {
        const classification = classifyRequirement(section.name, context);
        requirements.push({
          canonicalName: skill.canonicalName,
          matchedAlias: skill.matchedAlias,
          classification,
          sourceSection: section.name,
          lineIndex: globalLineIndex,
          context: line,
        });
      }
    }
  }

  // Deduplicate by canonical name, keeping highest priority classification
  const byCanonical = new Map<string, JDRequirement>();
  const priorityOrder: RequirementClassification[] = ['required', 'preferred', 'unclassified'];

  for (const req of requirements) {
    const existing = byCanonical.get(req.canonicalName);
    if (!existing) {
      byCanonical.set(req.canonicalName, req);
    } else {
      const existingPriority = priorityOrder.indexOf(existing.classification);
      const newPriority = priorityOrder.indexOf(req.classification);
      if (newPriority < existingPriority) {
        byCanonical.set(req.canonicalName, req);
      }
    }
  }

  return Array.from(byCanonical.values());
}

/**
 * Parse a job description document.
 */
export function parseJobDescription(
  format: string,
  content: string,
  skillTaxonomy: SkillTaxonomy,
  roleFamilies: RoleFamilyMap
): ParsedJobDescription {
  // Normalize
  const { text, lines, sections } = normalizeDocument(format, content);

  // Detect injection
  const injectionFlags = detectInjection(lines);
  const { cleanText, cleanLines } = filterInjectionLines(text, lines, injectionFlags);

  // Re-normalize clean text
  const { text: cleanTextFinal, lines: cleanLinesFinal, sections: cleanSections } = normalizeDocument('text', cleanText);

  // Build indices
  const skillIndex = buildSkillIndex(skillTaxonomy);
  const roleFamilyIndex = buildRoleFamilyIndex(roleFamilies);

  // Extract title (first heading or first line)
  const titleSection = cleanSections.find((s) => s.level === 1);
  const title = titleSection
    ? titleSection.rawLines[0]?.replace(/^#+\s*/, '').trim() ?? null
    : cleanLinesFinal[0]?.trim() ?? null;

  // Extract skills/requirements
  const requirements = extractJDRequirements(cleanSections, skillIndex, injectionFlags);

  // Extract responsibilities
  const responsibilities = extractResponsibilities(cleanSections, injectionFlags);

  // Extract role-family signals
  const roleFamilySignals = extractJDRoleSignals(cleanTextFinal, cleanLinesFinal, roleFamilyIndex);

  // Calculate quality
  const quality = calculateExtractionQuality(cleanTextFinal, cleanLinesFinal, cleanSections);

  return {
    normalized: {
      originalFormat: format as 'text' | 'markdown',
      text: cleanTextFinal,
      lines: cleanLinesFinal,
      sections: cleanSections,
      injectionFlags,
    },
    title,
    skills: requirements,
    responsibilities,
    roleFamilySignals,
    quality,
  };
}

/**
 * Check if JD has sufficient signal for scoring.
 */
export function hasSufficientJDSignal(parsedJD: ParsedJobDescription, minSkills: number = 1): boolean {
  return parsedJD.skills.length >= minSkills;
}

/**
 * Count required/preferred/unclassified skills in JD.
 */
export function countJDSkillsByClassification(parsedJD: ParsedJobDescription): {
  required: number;
  preferred: number;
  unclassified: number;
} {
  let required = 0;
  let preferred = 0;
  let unclassified = 0;

  for (const skill of parsedJD.skills) {
    switch (skill.classification) {
      case 'required':
        required++;
        break;
      case 'preferred':
        preferred++;
        break;
      case 'unclassified':
        unclassified++;
        break;
    }
  }

  return { required, preferred, unclassified };
}