/**
 * Skill extraction using versioned taxonomy with token/phrase boundary matching.
 */

import type { ExtractedSkill, SkillTaxonomy } from '../domain/types.js';

/**
 * Build a search index for skills: alias -> canonical name.
 * Also computes token boundaries for each alias to avoid substring false positives.
 */
export interface SkillIndex {
  aliasToCanonical: Map<string, string>;
  aliasTokens: Map<string, string[]>;
  multiWordAliases: Set<string>;
}

export function buildSkillIndex(taxonomy: SkillTaxonomy): SkillIndex {
  const aliasToCanonical = new Map<string, string>();
  const aliasTokens = new Map<string, string[]>();
  const multiWordAliases = new Set<string>();

  for (const [canonical, aliases] of Object.entries(taxonomy.skills)) {
    for (const alias of aliases) {
      const normalized = alias.toLowerCase().trim();
      aliasToCanonical.set(normalized, canonical);

      // Tokenize alias for boundary matching
      const tokens = normalized.split(/\s+/).filter((t) => t.length > 0);
      aliasTokens.set(normalized, tokens);

      if (tokens.length > 1) {
        multiWordAliases.add(normalized);
      }
    }
  }

  return { aliasToCanonical, aliasTokens, multiWordAliases };
}

/**
 * Check if a token sequence matches at a given position in text tokens.
 * Uses word boundaries to avoid substring false positives.
 */
function matchTokensAtPosition(
  textTokens: string[],
  aliasTokens: string[],
  startIndex: number
): boolean {
  if (startIndex + aliasTokens.length > textTokens.length) {
    return false;
  }

  for (let i = 0; i < aliasTokens.length; i++) {
    const textToken = textTokens[startIndex + i];
    if (textToken === undefined || textToken.toLowerCase() !== aliasTokens[i]) {
      return false;
    }
  }

  return true;
}

/**
 * Safe getter for Map that returns value (assumes key exists in valid index).
 */
function getAliasTokens(index: SkillIndex, alias: string): string[] {
  const tokens = index.aliasTokens.get(alias);
  if (tokens === undefined) {
    throw new Error(`Alias tokens not found: ${alias}`);
  }
  return tokens;
}

function getCanonicalName(index: SkillIndex, alias: string): string {
  const canonical = index.aliasToCanonical.get(alias);
  if (canonical === undefined) {
    throw new Error(`Canonical name not found: ${alias}`);
  }
  return canonical;
}

/**
 * Extract skills from text using the skill index.
 * Returns ExtractedSkill objects with canonical names and evidence.
 */
export function extractSkills(
  text: string,
  lines: string[],
  skillIndex: SkillIndex,
  sourceSection: string,
  lineOffset: number = 0
): ExtractedSkill[] {
  const skills: ExtractedSkill[] = [];
  const seenCanonical = new Set<string>();

  // Tokenize text preserving positions
  const textTokens = text.toLowerCase().split(/\s+/).filter((t) => t.length > 0);

  // First pass: match multi-word aliases (phrases)
  for (const alias of skillIndex.multiWordAliases) {
    const aliasTokens = getAliasTokens(skillIndex, alias);
    const canonical = getCanonicalName(skillIndex, alias);

    if (seenCanonical.has(canonical)) continue;

    // Search for phrase in text tokens
    for (let i = 0; i <= textTokens.length - aliasTokens.length; i++) {
      if (matchTokensAtPosition(textTokens, aliasTokens, i)) {
        // Find which line this appears in for evidence
        const lineIndex = findLineForTokenPosition(text, lines, i, aliasTokens.length);
        skills.push({
          canonicalName: canonical,
          matchedAlias: alias,
          sourceSection,
          lineIndex: lineIndex + lineOffset,
          confidence: 1.0,
        });
        seenCanonical.add(canonical);
        break; // Only need one match per canonical skill
      }
    }
  }

  // Second pass: match single-word aliases
  for (const [alias, canonical] of skillIndex.aliasToCanonical.entries()) {
    if (seenCanonical.has(canonical)) continue;

    const aliasTokens = skillIndex.aliasTokens.get(alias)!;
    // Skip if already handled multi-word
    if (aliasTokens.length !== 1) continue;

    const token = aliasTokens[0];
    // Find exact token match in text tokens
    for (let i = 0; i < textTokens.length; i++) {
      if (textTokens[i] === token) {
        const lineIndex = findLineForTokenPosition(text, lines, i, 1);
        skills.push({
          canonicalName: canonical,
          matchedAlias: alias,
          sourceSection,
          lineIndex: lineIndex + lineOffset,
          confidence: 1.0,
        });
        seenCanonical.add(canonical);
        break;
      }
    }
  }

  return skills;
}

/**
 * Find which line a token position corresponds to.
 */
function findLineForTokenPosition(
  text: string,
  lines: string[],
  tokenIndex: number,
  tokenCount: number
): number {
  // Simple approximation: find character position of token and map to line
  const textLower = text.toLowerCase();
  const tokens = textLower.split(/\s+/);
  let charPos = 0;

  for (let i = 0; i < tokenIndex; i++) {
    const token = tokens[i];
    if (token !== undefined) {
      charPos += token.length + 1; // +1 for whitespace
    }
  }

  // Find which line this character position falls in
  let currentPos = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line === undefined) continue;
    const lineLength = line.length + 1; // +1 for newline
    if (charPos < currentPos + lineLength) {
      return i;
    }
    currentPos += lineLength;
  }

  return Math.min(lines.length - 1, 0);
}

/**
 * Extract skills from a specific section's content.
 */
export function extractSkillsFromSection(
  sectionContent: string,
  sectionLines: string[],
  skillIndex: SkillIndex,
  sectionName: string,
  lineOffset: number
): ExtractedSkill[] {
  return extractSkills(sectionContent, sectionLines, skillIndex, sectionName, lineOffset);
}