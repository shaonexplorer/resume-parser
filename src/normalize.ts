/**
 * Input normalization pipeline.
 * Text/Markdown: use as-is after normalization.
 * JSON: flatten values.
 * PDF: extract text first (handled at API boundary).
 */

export const normalize = (t: string): string =>
  t
    .normalize('NFKC') // Unicode normalization
    .replace(/[​-‏⁠﻿]/g, '') // Strip zero-width and control chars
    .replace(/[^\S\n]+/g, ' ') // Collapse horizontal whitespace (keep newlines)
    .replace(/\n{3,}/g, '\n\n') // Collapse excessive newlines
    .trim()
    .slice(0, 20000); // Cap length

/**
 * Flatten JSON resume into text for LLM processing.
 * Only includes known fields in fixed order.
 */
export function flattenJsonResume(json: Record<string, unknown>): string {
  const fieldOrder = [
    'summary',
    'profile',
    'objective',
    'about',
    'skills',
    'technicalSkills',
    'coreCompetencies',
    'expertise',
    'technologies',
    'experience',
    'workExperience',
    'professionalExperience',
    'employment',
    'employmentHistory',
    'workHistory',
    'careerHistory',
    'positions',
    'roles',
    'projects',
    'personalProjects',
    'keyProjects',
    'notableProjects',
    'projectExperience',
    'portfolio',
    'education',
    'academicBackground',
    'academicHistory',
    'degrees',
    'qualifications',
    'certifications',
    'certificates',
    'licenses',
    'credentials',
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