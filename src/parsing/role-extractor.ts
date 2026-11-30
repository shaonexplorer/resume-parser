/**
 * Role extraction and role-family mapping for title alignment scoring.
 */

import type { ExtractedRole, RoleFamilySignal, RoleFamilyMap, RoleFamily } from '../domain/types.js';

/**
 * Build role family index for fast lookup.
 */
export interface RoleFamilyIndex {
  aliasToFamily: Map<string, string>;
  familyData: Map<string, RoleFamily>;
}

export function buildRoleFamilyIndex(roleFamilies: RoleFamilyMap): RoleFamilyIndex {
  const aliasToFamily = new Map<string, string>();
  const familyData = new Map<string, RoleFamily>();

  for (const [familyKey, family] of Object.entries(roleFamilies.roleFamilies)) {
    familyData.set(familyKey, family);
    for (const alias of family.aliases) {
      aliasToFamily.set(alias.toLowerCase().trim(), familyKey);
    }
  }

  return { aliasToFamily, familyData };
}

/**
 * Extract role titles from resume experience section.
 */
export function extractRolesFromExperience(
  experienceSection: { content: string; lines: string[]; startLine: number },
  roleFamilyIndex: RoleFamilyIndex
): { roles: ExtractedRole[]; roleSignals: RoleFamilySignal[] } {
  const roles: ExtractedRole[] = [];
  const roleSignals: RoleFamilySignal[] = [];

  // Simple heuristic: look for lines that look like job titles
  // In a real implementation, this would be more sophisticated
  const lines = experienceSection.lines;

  // For now, extract signals from the content
  const contentLower = experienceSection.content.toLowerCase();
  const familyMatches = new Map<string, Set<string>>();

  for (const [alias, familyKey] of roleFamilyIndex.aliasToFamily.entries()) {
    if (contentLower.includes(alias.toLowerCase())) {
      if (!familyMatches.has(familyKey)) {
        familyMatches.set(familyKey, new Set());
      }
      familyMatches.get(familyKey)!.add(alias);
    }
  }

  for (const [familyKey, matchedTerms] of familyMatches.entries()) {
    const family = roleFamilyIndex.familyData.get(familyKey);
    if (family) {
      roleSignals.push({
        family: familyKey,
        matchedTerms: Array.from(matchedTerms),
        confidence: Math.min(matchedTerms.size / 3, 1.0), // Heuristic confidence
      });
    }
  }

  return { roles, roleSignals };
}

/**
 * Extract role-family signals from JD content.
 */
export function extractJDRoleSignals(
  jdContent: string,
  jdLines: string[],
  roleFamilyIndex: RoleFamilyIndex
): RoleFamilySignal[] {
  const contentLower = jdContent.toLowerCase();
  const familyMatches = new Map<string, Set<string>>();

  // Check title area (first few lines) more carefully
  const titleLines = jdLines.slice(0, 10).join(' ').toLowerCase();

  // Search in both title and full content
  for (const [alias, familyKey] of roleFamilyIndex.aliasToFamily.entries()) {
    const aliasLower = alias.toLowerCase();
    let foundInTitle = false;
    let foundInContent = false;

    if (titleLines.includes(aliasLower)) {
      foundInTitle = true;
    }
    if (contentLower.includes(aliasLower)) {
      foundInContent = true;
    }

    if (foundInTitle || foundInContent) {
      if (!familyMatches.has(familyKey)) {
        familyMatches.set(familyKey, new Set());
      }
      familyMatches.get(familyKey)!.add(alias);
    }
  }

  const signals: RoleFamilySignal[] = [];
  for (const [familyKey, matchedTerms] of familyMatches.entries()) {
    const family = roleFamilyIndex.familyData.get(familyKey);
    if (family) {
      // Higher confidence if found in title
      const titleBoost = familyKey === 'frontend' || familyKey === 'backend' || familyKey === 'fullstack' ? 0.2 : 0;
      signals.push({
        family: familyKey,
        matchedTerms: Array.from(matchedTerms),
        confidence: Math.min(matchedTerms.size / 3 + titleBoost, 1.0),
      });
    }
  }

  return signals;
}

/**
 * Calculate role-title alignment score between resume and JD.
 * Returns 0-10 score based on role family overlap.
 */
export function calculateRoleTitleAlignment(
  resumeSignals: RoleFamilySignal[],
  jdSignals: RoleFamilySignal[],
  maxScore: number = 10
): number {
  if (resumeSignals.length === 0 || jdSignals.length === 0) {
    return 0;
  }

  const resumeFamilies = new Set(resumeSignals.map((s) => s.family));
  const jdFamilies = new Set(jdSignals.map((s) => s.family));

  // Find intersection
  const intersection = new Set([...resumeFamilies].filter((f) => jdFamilies.has(f)));

  if (intersection.size === 0) {
    return 0;
  }

  // Score based on overlap and confidence
  let totalScore = 0;
  for (const family of intersection) {
    const resumeSignal = resumeSignals.find((s) => s.family === family)!;
    const jdSignal = jdSignals.find((s) => s.family === family)!;

    // Weight by confidence
    const combinedConfidence = (resumeSignal.confidence + jdSignal.confidence) / 2;
    totalScore += combinedConfidence * maxScore;
  }

  // Average across matched families, cap at maxScore
  return Math.min(Math.round(totalScore / intersection.size), maxScore);
}

/**
 * Check if there's a role mismatch (low alignment).
 */
export function isRoleMismatch(
  resumeSignals: RoleFamilySignal[],
  jdSignals: RoleFamilySignal[],
  threshold: number = 2
): boolean {
  const alignment = calculateRoleTitleAlignment(resumeSignals, jdSignals, 10);
  return alignment <= threshold;
}