/**
 * Experience and project alignment scorer (max 30 points).
 * Sub-scores: role-title alignment (10), responsibility evidence (10), project alignment (10).
 */

import type { ParsedResume, ParsedJobDescription, RoleFamilySignal, ResponsibilityPhrase } from '../../domain/types.js';
import { scoringConfig } from '../../config/scoring.config.js';
import { calculateRoleTitleAlignment, isRoleMismatch } from '../../parsing/role-extractor.js';

export interface ExperienceScoreResult {
  score: number;
  maxScore: number;
  roleTitleAlignment: number;
  responsibilityEvidence: number;
  projectAlignment: number;
}

/**
 * Calculate experience and project alignment score.
 */
export function calculateExperienceScore(
  parsedResume: ParsedResume,
  parsedJD: ParsedJobDescription
): ExperienceScoreResult {
  const maxScore = scoringConfig.weights.experienceProjectAlignment;
  const subScores = scoringConfig.experience;

  // 1. Role-title alignment (max 10)
  const roleTitleAlignment = calculateRoleTitleAlignment(
    parsedResume.normalized.injectionFlags.length > 0 ? [] : (parsedResume as any).roleSignals || [],
    parsedJD.roleFamilySignals,
    subScores.maxRoleTitleScore
  );

  // 2. Responsibility evidence (max 10)
  const responsibilityEvidence = calculateResponsibilityEvidence(
    parsedResume,
    parsedJD,
    subScores.maxResponsibilityScore
  );

  // 3. Project alignment (max 10)
  const projectAlignment = calculateProjectAlignment(
    parsedResume,
    parsedJD,
    subScores.maxProjectScore
  );

  // Total score
  const score = roleTitleAlignment + responsibilityEvidence + projectAlignment;

  return {
    score,
    maxScore,
    roleTitleAlignment,
    responsibilityEvidence,
    projectAlignment,
  };
}

/**
 * Calculate responsibility evidence score.
 * Matches JD responsibility phrases against resume experience bullets.
 */
function calculateResponsibilityEvidence(
  parsedResume: ParsedResume,
  parsedJD: ParsedJobDescription,
  maxScore: number
): number {
  if (parsedJD.responsibilities.length === 0) {
    return 0;
  }

  // Collect all resume experience text (bullets, descriptions)
  const resumeExperienceText = collectResumeExperienceText(parsedResume);
  const resumeKeywords = new Set(resumeExperienceText.toLowerCase().split(/\s+/).filter((w: string) => w.length > 2));

  // Match JD responsibility keywords against resume
  let matchedResponsibilities = 0;
  for (const resp of parsedJD.responsibilities) {
    // Check if any keywords from this responsibility appear in resume
    const hasMatch = resp.keywords.some((kw: string) => resumeKeywords.has(kw.toLowerCase()));
    if (hasMatch) {
      matchedResponsibilities++;
    }
  }

  const coverage = matchedResponsibilities / parsedJD.responsibilities.length;
  return Math.round(coverage * maxScore);
}

/**
 * Calculate project alignment score.
 * Matches JD skills/technologies against resume project descriptions.
 */
function calculateProjectAlignment(
  parsedResume: ParsedResume,
  parsedJD: ParsedJobDescription,
  maxScore: number
): number {
  // Collect project text
  const projectText = parsedResume.projects
    .map((p: { name: string; description: string; bullets: string[]; technologies: string[] }) =>
      `${p.name} ${p.description} ${p.bullets.join(' ')} ${p.technologies.join(' ')}`
    )
    .join(' ')
    .toLowerCase();

  // Use rules config for fallback - check scoringConfig for projectFallbackEnabled
  const projectFallbackEnabled = true; // Default to true for MVP

  if (!projectText && projectFallbackEnabled) {
    // Fallback: use experience text
    return calculateResponsibilityEvidence(parsedResume, parsedJD, maxScore) * 0.5;
  }

  const projectKeywords = new Set(projectText.split(/\s+/).filter((w: string) => w.length > 2));

  // Get JD keywords (from skills and responsibilities)
  const jdKeywords = new Set<string>();
  for (const skill of parsedJD.skills) {
    jdKeywords.add(skill.canonicalName.toLowerCase());
    jdKeywords.add(skill.matchedAlias.toLowerCase());
  }
  for (const resp of parsedJD.responsibilities) {
    for (const kw of resp.keywords) {
      jdKeywords.add(kw.toLowerCase());
    }
  }

  if (jdKeywords.size === 0) {
    return 0;
  }

  // Count matches
  let matches = 0;
  for (const kw of jdKeywords) {
    if (projectKeywords.has(kw)) {
      matches++;
    }
  }

  const coverage = matches / jdKeywords.size;
  return Math.round(coverage * maxScore);
}

/**
 * Collect all resume experience text for matching.
 */
function collectResumeExperienceText(parsedResume: ParsedResume): string {
  const parts: string[] = [];

  // Experience section content
  const experienceSection = parsedResume.normalized.sections.find((s) => s.name === 'experience');
  if (experienceSection) {
    parts.push(experienceSection.content);
  }

  // Role descriptions
  for (const role of parsedResume.roles) {
    parts.push(role.description);
    parts.push(role.bullets.join(' '));
  }

  return parts.join(' ').toLowerCase();
}

/**
 * Check if there's a role mismatch.
 */
export function checkRoleMismatch(
  parsedResume: ParsedResume,
  parsedJD: ParsedJobDescription
): boolean {
  // Use role signals from resume (if available) and JD
  const resumeSignals = (parsedResume as any).roleSignals || [];
  return isRoleMismatch(resumeSignals, parsedJD.roleFamilySignals, scoringConfig.thresholds.roleMismatchMaxAlignment);
}