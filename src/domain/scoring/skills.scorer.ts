/**
 * Skills and keyword match scorer (max 50 points).
 * Required skills weight 2, preferred/unclassified weight 1.
 */

import type { ParsedResume, ParsedJobDescription } from '../../domain/types.js';
import { scoringConfig } from '../../config/scoring.config.js';

export interface SkillsScoreResult {
  score: number;
  maxScore: number;
  matchedCount: number;
  requiredCount: number;
  preferredCount: number;
  unclassifiedCount: number;
  matchedSkills: string[];
  missingSkills: string[];
}

/**
 * Calculate skills match score.
 */
export function calculateSkillsScore(
  parsedResume: ParsedResume,
  parsedJD: ParsedJobDescription
): SkillsScoreResult {
  const maxScore = scoringConfig.weights.skills;
  const requiredWeight = scoringConfig.skills.requiredWeight;
  const preferredWeight = scoringConfig.skills.preferredWeight;
  const unclassifiedWeight = scoringConfig.skills.unclassifiedWeight;

  // Get resume skills as a set of canonical names
  const resumeSkills = new Set(parsedResume.skills.map((s) => s.canonicalName.toLowerCase()));

  // Count JD skills by classification
  let totalWeight = 0;
  let matchedWeight = 0;
  let requiredCount = 0;
  let preferredCount = 0;
  let unclassifiedCount = 0;
  const matchedSkills: string[] = [];
  const missingSkills: string[] = [];

  for (const req of parsedJD.skills) {
    const canonical = req.canonicalName.toLowerCase();
    const isMatched = resumeSkills.has(canonical);

    let weight: number;
    switch (req.classification) {
      case 'required':
        weight = requiredWeight;
        requiredCount++;
        break;
      case 'preferred':
        weight = preferredWeight;
        preferredCount++;
        break;
      case 'unclassified':
        weight = unclassifiedWeight;
        unclassifiedCount++;
        break;
    }

    totalWeight += weight;

    if (isMatched) {
      matchedWeight += weight;
      matchedSkills.push(req.canonicalName);
    } else {
      missingSkills.push(req.canonicalName);
    }
  }

  // Calculate score
  let score = 0;
  if (totalWeight > 0) {
    score = Math.round((matchedWeight / totalWeight) * maxScore);
  }

  // Clamp to max
  score = Math.min(score, maxScore);

  // Sort for deterministic output
  matchedSkills.sort();
  missingSkills.sort();

  return {
    score,
    maxScore,
    matchedCount: matchedSkills.length,
    requiredCount,
    preferredCount,
    unclassifiedCount,
    matchedSkills,
    missingSkills,
  };
}

/**
 * Get skill coverage ratio (0-1) for reporting.
 */
export function getSkillCoverage(parsedResume: ParsedResume, parsedJD: ParsedJobDescription): number {
  const resumeSkills = new Set(parsedResume.skills.map((s) => s.canonicalName.toLowerCase()));
  if (parsedJD.skills.length === 0) return 0;

  let matched = 0;
  for (const req of parsedJD.skills) {
    if (resumeSkills.has(req.canonicalName.toLowerCase())) {
      matched++;
    }
  }

  return matched / parsedJD.skills.length;
}