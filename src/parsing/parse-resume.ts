/**
 * Resume parsing: extract sections, skills, roles, projects, education, certifications.
 */

import type {
  ParsedResume,
  ExtractedSkill,
  ExtractedRole,
  ExtractedProject,
  ExtractedEducation,
  ExtractedCertification,
  ExtractionQuality,
  NormalizedDocument,
} from '../domain/types.js';
import { normalizeDocument, calculateExtractionQuality, flattenJsonResume } from './normalize-text.js';
import { buildSkillIndex, extractSkills, extractSkillsFromSection } from './skill-extractor.js';
import { buildRoleFamilyIndex, extractRolesFromExperience } from './role-extractor.js';
import { detectInjection, filterInjectionLines } from './injection-detector.js';
import type { SkillTaxonomy, RoleFamilyMap } from '../domain/types.js';

/**
 * Parse a resume document.
 */
export function parseResume(
  format: string,
  content: string | Record<string, unknown>,
  skillTaxonomy: SkillTaxonomy,
  roleFamilies: RoleFamilyMap
): ParsedResume {
  let text: string;
  let originalFormat: string;

  // Handle JSON format
  if (format === 'json' && typeof content === 'object') {
    text = flattenJsonResume(content as Record<string, unknown>);
    originalFormat = 'json';
  } else {
    text = content as string;
    originalFormat = format;
  }

  // Normalize
  const { text: normalizedText, lines, sections } = normalizeDocument(originalFormat, text);

  // Detect injection
  const injectionFlags = detectInjection(lines);
  const { cleanText, cleanLines } = filterInjectionLines(normalizedText, lines, injectionFlags);

  // Re-normalize clean text
  const { text: cleanTextFinal, lines: cleanLinesFinal, sections: cleanSections } = normalizeDocument('text', cleanText);

  // Build indices
  const skillIndex = buildSkillIndex(skillTaxonomy);
  const roleFamilyIndex = buildRoleFamilyIndex(roleFamilies);

  // Extract skills from all sections (excluding injection-flagged lines)
  const skills = extractSkills(cleanTextFinal, cleanLinesFinal, skillIndex, 'full_document', 0);

  // Extract section-specific skills for better evidence tracking
  const sectionSkills: ExtractedSkill[] = [];
  for (const section of cleanSections) {
    if (section.name === 'unclassified') continue;
    const sectionSkillsFound = extractSkillsFromSection(
      section.content,
      section.rawLines,
      skillIndex,
      section.name,
      section.startLine
    );
    // Filter out injection-flagged lines
    const filtered = sectionSkillsFound.filter(
      (s) => !injectionFlags.some((f) => f.lineIndex === s.lineIndex)
    );
    sectionSkills.push(...filtered);
  }

  // Merge and deduplicate skills (section skills take precedence for evidence)
  const allSkills = [...sectionSkills, ...skills];
  const uniqueSkills = deduplicateSkills(allSkills);

  // Extract experience/roles
  const experienceSection = cleanSections.find((s) => s.name === 'experience');
  let roles: ExtractedRole[] = [];
  let roleSignals: ReturnType<typeof extractRolesFromExperience>['roleSignals'] = [];

  if (experienceSection) {
    const result = extractRolesFromExperience(
      {
        content: experienceSection.content,
        lines: experienceSection.rawLines,
        startLine: experienceSection.startLine,
      },
      roleFamilyIndex
    );
    roles = result.roles;
    roleSignals = result.roleSignals;
  }

  // Extract projects
  const projects = extractProjects(cleanSections, injectionFlags);

  // Extract education
  const education = extractEducation(cleanSections, injectionFlags);

  // Extract certifications
  const certifications = extractCertifications(cleanSections, injectionFlags);

  // Extract summary
  const summary = extractSummary(cleanSections);

  // Calculate quality
  const quality = calculateExtractionQuality(cleanTextFinal, cleanLinesFinal, cleanSections);

  // Attach role signals to parsed resume for scoring
  const parsedResume: ParsedResume = {
    normalized: {
      originalFormat: originalFormat as 'text' | 'markdown' | 'json' | 'pdf_text',
      text: cleanTextFinal,
      lines: cleanLinesFinal,
      sections: cleanSections,
      injectionFlags,
    },
    skills: uniqueSkills,
    roles,
    projects,
    education,
    certifications,
    summary,
    quality,
  };

  // Add role signals as non-enumerable property for scoring
  Object.defineProperty(parsedResume, 'roleSignals', {
    value: roleSignals,
    enumerable: false,
    configurable: true,
    writable: true,
  });

  return parsedResume;
}

/**
 * Deduplicate skills by canonical name, preferring section-specific evidence.
 */
function deduplicateSkills(skills: ExtractedSkill[]): ExtractedSkill[] {
  const byCanonical = new Map<string, ExtractedSkill>();

  for (const skill of skills) {
    const existing = byCanonical.get(skill.canonicalName);
    if (!existing) {
      byCanonical.set(skill.canonicalName, skill);
    } else {
      // Prefer skill with more specific source section (not 'full_document')
      if (existing.sourceSection === 'full_document' && skill.sourceSection !== 'full_document') {
        byCanonical.set(skill.canonicalName, skill);
      }
    }
  }

  return Array.from(byCanonical.values());
}

/**
 * Extract projects from resume sections.
 */
function extractProjects(
  sections: { name: string; content: string; rawLines: string[]; startLine: number; endLine: number }[],
  injectionFlags: { lineIndex: number }[]
): ExtractedProject[] {
  const projects: ExtractedProject[] = [];

  for (const section of sections) {
    if (section.name !== 'projects') continue;

    // Simple heuristic: each bullet or paragraph could be a project
    const lines = section.rawLines;
    let currentProject: Partial<ExtractedProject> | null = null;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]?.trim();
      if (!line) continue;

      const globalLineIndex = section.startLine + i;
      if (injectionFlags.some((f) => f.lineIndex === globalLineIndex)) continue;

      // Check if this looks like a project title (heading-like)
      const isProjectTitle = /^[A-Z][a-z]+(\s+[A-Z][a-z]+)*/.test(line) &&
        !/^(and|or|the|with|using|built|developed|created)/i.test(line);

      if (isProjectTitle && currentProject) {
        projects.push(currentProject as ExtractedProject);
        currentProject = null;
      }

      if (!currentProject) {
        currentProject = {
          name: line,
          description: '',
          technologies: [],
          bullets: [],
          sourceSection: section.name,
          lineRange: [globalLineIndex, globalLineIndex],
        };
      } else {
        currentProject.description += (currentProject.description ? ' ' : '') + line;
        currentProject.bullets!.push(line);
        currentProject.lineRange![1] = globalLineIndex;

        // Extract technologies from line
        const techs = extractTechnologies(line);
        currentProject.technologies!.push(...techs);
      }
    }

    if (currentProject) {
      projects.push(currentProject as ExtractedProject);
    }
  }

  return projects;
}

/**
 * Extract education from resume sections.
 */
function extractEducation(
  sections: { name: string; content: string; rawLines: string[]; startLine: number; endLine: number }[],
  injectionFlags: { lineIndex: number }[]
): ExtractedEducation[] {
  const education: ExtractedEducation[] = [];

  for (const section of sections) {
    if (section.name !== 'education') continue;

    const lines = section.rawLines;
    let currentEdu: Partial<ExtractedEducation> | null = null;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]?.trim();
      if (!line) continue;

      const globalLineIndex = section.startLine + i;
      if (injectionFlags.some((f) => f.lineIndex === globalLineIndex)) continue;

      // Simple heuristic for degree/institution
      const isDegree = /^(bachelor|master|phd|doctorate|associate|diploma|certificate|bs|ms|ba|ma|b\.s\.|m\.s\.|b\.a\.|m\.a\.)/i.test(line);

      if (isDegree && currentEdu) {
        education.push(currentEdu as ExtractedEducation);
        currentEdu = null;
      }

      if (!currentEdu) {
        currentEdu = {
          degree: line,
          institution: '',
          field: null,
          startDate: null,
          endDate: null,
          sourceSection: section.name,
          lineRange: [globalLineIndex, globalLineIndex],
        };
      } else {
        // Try to extract institution
        if (!currentEdu.institution && /university|college|institute|school/i.test(line)) {
          currentEdu.institution = line;
        } else if (!currentEdu.field && /(computer|science|engineering|mathematics|business|arts)/i.test(line)) {
          currentEdu.field = line;
        }
        currentEdu.lineRange![1] = globalLineIndex;
      }
    }

    if (currentEdu) {
      education.push(currentEdu as ExtractedEducation);
    }
  }

  return education;
}

/**
 * Extract certifications from resume sections.
 */
function extractCertifications(
  sections: { name: string; content: string; rawLines: string[]; startLine: number; endLine: number }[],
  injectionFlags: { lineIndex: number }[]
): ExtractedCertification[] {
  const certifications: ExtractedCertification[] = [];

  for (const section of sections) {
    if (section.name !== 'certifications') continue;

    const lines = section.rawLines;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]?.trim();
      if (!line) continue;

      const globalLineIndex = section.startLine + i;
      if (injectionFlags.some((f) => f.lineIndex === globalLineIndex)) continue;

      certifications.push({
        name: line,
        issuer: null,
        date: null,
        sourceSection: section.name,
        lineRange: [globalLineIndex, globalLineIndex],
      });
    }
  }

  return certifications;
}

/**
 * Extract summary from resume sections.
 */
function extractSummary(
  sections: { name: string; content: string }[]
): string | null {
  const summarySection = sections.find((s) => s.name === 'summary');
  if (summarySection) {
    return summarySection.content.trim();
  }
  return null;
}

/**
 * Extract technology mentions from text.
 */
function extractTechnologies(text: string): string[] {
  const commonTechs = [
    'react', 'vue', 'angular', 'next.js', 'nextjs', 'nuxt', 'svelte',
    'node.js', 'nodejs', 'express', 'nest', 'nestjs', 'fastify', 'koa',
    'python', 'django', 'flask', 'fastapi', 'spring', 'spring boot',
    'java', 'kotlin', 'scala', 'go', 'golang', 'rust', 'c#', '.net',
    'postgresql', 'postgres', 'mysql', 'mongodb', 'redis', 'sqlite',
    'docker', 'kubernetes', 'k8s', 'aws', 'gcp', 'azure', 'vercel', 'netlify',
    'typescript', 'javascript', 'html', 'css', 'tailwind', 'sass', 'less',
    'graphql', 'rest', 'grpc', 'kafka', 'rabbitmq', 'elasticsearch',
    'git', 'github', 'gitlab', 'ci/cd', 'jenkins', 'circleci', 'github actions',
    'jest', 'vitest', 'cypress', 'playwright', 'testing library',
    'prisma', 'typeorm', 'sequelize', 'mongoose', 'sqlalchemy',
  ];

  const found: string[] = [];
  const textLower = text.toLowerCase();

  for (const tech of commonTechs) {
    // Use word boundary matching
    const regex = new RegExp(`\\b${tech.replace(/[.+*?^${}()|[\]\\]/g, '\\$')}\\b`, 'i');
    if (regex.test(textLower)) {
      found.push(tech);
    }
  }

  return found;
}