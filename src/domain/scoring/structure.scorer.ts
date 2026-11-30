/**
 * Structure and clarity scorer (max 20 points).
 * Sub-scores: recognizable sections (8), organization/readability (6), parse quality (6).
 */

import type { ParsedResume, ExtractionQuality } from '../../domain/types.js';
import { scoringConfig } from '../../config/scoring.config.js';

export interface StructureScoreResult {
  score: number;
  maxScore: number;
  sectionsFound: string[];
  notes: string[];
}

/**
 * Calculate structure and clarity score.
 */
export function calculateStructureScore(parsedResume: ParsedResume): StructureScoreResult {
  const maxScore = scoringConfig.weights.structureClarity;
  const structure = scoringConfig.structure;

  const notes: string[] = [];
  const sectionsFound: string[] = [];

  // 1. Recognizable sections (max 8)
  const sectionPoints = structure.sectionPoints;
  let sectionsScore = 0;

  for (const section of parsedResume.normalized.sections) {
    if (section.name === 'unclassified') continue;

    const points = sectionPoints[section.name as keyof typeof sectionPoints];
    if (points) {
      sectionsScore += points;
      if (!sectionsFound.includes(section.name)) {
        sectionsFound.push(section.name);
      }
    }
  }

  // Cap at max sections score
  sectionsScore = Math.min(sectionsScore, structure.maxSectionsScore);

  // 2. Organization and readability (max 6)
  const orgScore = calculateOrganizationScore(parsedResume, notes);

  // 3. Parse quality and completeness (max 6)
  const qualityScore = calculateParseQualityScore(parsedResume.quality, notes);

  const score = sectionsScore + orgScore + qualityScore;

  return {
    score: Math.min(score, maxScore),
    maxScore,
    sectionsFound: sectionsFound.sort(),
    notes,
  };
}

/**
 * Calculate organization and readability score.
 */
function calculateOrganizationScore(
  parsedResume: ParsedResume,
  notes: string[]
): number {
  const maxScore = scoringConfig.structure.maxOrganizationScore;
  let score = 0;

  const { lines, sections } = parsedResume.normalized;

  // Non-empty line ratio
  const nonEmptyLines = lines.filter((l) => l.trim().length > 0);
  const nonEmptyRatio = lines.length > 0 ? nonEmptyLines.length / lines.length : 0;

  if (nonEmptyRatio > 0.7) {
    score += 2;
  } else if (nonEmptyRatio > 0.4) {
    score += 1;
  } else {
    notes.push('Low non-empty line ratio');
  }

  // Heading separation (headings not crowded)
  let headingSeparation = true;
  for (let i = 1; i < lines.length; i++) {
    const prev = lines[i - 1]?.trim();
    const curr = lines[i]?.trim();
    if (prev?.startsWith('#') && curr?.startsWith('#') && !prev.endsWith(':') && !curr.endsWith(':')) {
      headingSeparation = false;
      break;
    }
  }
  if (headingSeparation) {
    score += 1;
  } else {
    notes.push('Headings not well separated');
  }

  // Bullet/line organization
  const bulletLines = lines.filter((l) => /^[\s]*[-*+•]\s+/.test(l.trim()) || /^[\s]*\d+\.\s+/.test(l.trim()));
  const bulletRatio = nonEmptyLines.length > 0 ? bulletLines.length / nonEmptyLines.length : 0;

  if (bulletRatio > 0.3) {
    score += 2;
  } else if (bulletRatio > 0.1) {
    score += 1;
  } else {
    notes.push('Low bullet/structured content ratio');
  }

  // Reasonable text length
  const totalChars = lines.join('\n').length;
  if (totalChars > 500 && totalChars < 10000) {
    score += 1;
  } else if (totalChars <= 500) {
    notes.push('Document very short');
  } else {
    notes.push('Document very long');
  }

  return Math.min(score, maxScore);
}

/**
 * Calculate parse quality and completeness score.
 */
function calculateParseQualityScore(
  quality: ExtractionQuality,
  notes: string[]
): number {
  const maxScore = scoringConfig.structure.maxParseQualityScore;
  let score = 0;

  // Printable character ratio
  if (quality.printableRatio > 0.9) {
    score += 2;
  } else if (quality.printableRatio > 0.7) {
    score += 1;
  } else {
    notes.push(`Low printable ratio: ${quality.printableRatio.toFixed(2)}`);
  }

  // Alphabetic token ratio
  if (quality.alphaTokenRatio > 0.5) {
    score += 2;
  } else if (quality.alphaTokenRatio > 0.3) {
    score += 1;
  } else {
    notes.push(`Low alphabetic token ratio: ${quality.alphaTokenRatio.toFixed(2)}`);
  }

  // Extraction success (has recognizable structure)
  if (quality.hasRecognizableStructure) {
    score += 2;
  } else {
    notes.push('No recognizable structure');
  }

  // Section count
  if (quality.sectionCount >= 3) {
    score += 1;
  }

  // Garbled/empty penalties
  if (quality.isGarbled) {
    score = 0;
    notes.push('Document appears garbled');
  }
  if (quality.isEmpty) {
    score = 0;
    notes.push('Document appears empty');
  }

  return Math.min(score, maxScore);
}