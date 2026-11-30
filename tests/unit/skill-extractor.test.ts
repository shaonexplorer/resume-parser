/**
 * Unit tests for skill extraction.
 */

import { describe, it, expect } from 'vitest';
import { buildSkillIndex, extractSkills, extractSkillsFromSection } from '../../src/parsing/skill-extractor.js';

const testTaxonomy = {
  version: '1.0.0',
  skills: {
    'TypeScript': ['typescript', 'ts', 'type script'],
    'JavaScript': ['javascript', 'js', 'ecmascript'],
    'Node.js': ['node', 'nodejs', 'node.js'],
    'React': ['react', 'reactjs', 'react.js'],
    'PostgreSQL': ['postgresql', 'postgres', 'psql'],
    'Python': ['python', 'py'],
    'React.js': ['react', 'reactjs', 'react.js'],
  }
};

describe('buildSkillIndex', () => {
  it('should build index with canonical names and aliases', () => {
    const index = buildSkillIndex(testTaxonomy);

    expect(index.aliasToCanonical.get('typescript')).toBe('TypeScript');
    expect(index.aliasToCanonical.get('ts')).toBe('TypeScript');
    expect(index.aliasToCanonical.get('javascript')).toBe('JavaScript');
    expect(index.aliasToCanonical.get('node')).toBe('Node.js');
  });

  it('should identify multi-word aliases', () => {
    const index = buildSkillIndex(testTaxonomy);

    expect(index.multiWordAliases.has('type script')).toBe(true);
    expect(index.multiWordAliases.has('ecmascript')).toBe(false);
  });

  it('should tokenize aliases', () => {
    const index = buildSkillIndex(testTaxonomy);

    expect(index.aliasTokens.get('type script')).toEqual(['type', 'script']);
    expect(index.aliasTokens.get('typescript')).toEqual(['typescript']);
  });
});

describe('extractSkills', () => {
  const index = buildSkillIndex(testTaxonomy);
  const lines = [
    'I know TypeScript and JavaScript',
    'Experience with Node.js and React',
    'Database: PostgreSQL'
  ];
  const text = lines.join('\n');

  it('should extract single-word skills', () => {
    const skills = extractSkills(text, lines, index, 'test', 0);

    const skillNames = skills.map(s => s.canonicalName).sort();
    expect(skillNames).toContain('JavaScript');
    expect(skillNames).toContain('TypeScript');
    expect(skillNames).toContain('Node.js');
    expect(skillNames).toContain('React');
    expect(skillNames).toContain('PostgreSQL');
  });

  it('should extract multi-word aliases', () => {
    const textWithMultiWord = 'I know type script and ecmascript';
    const lines2 = [textWithMultiWord];
    const skills = extractSkills(textWithMultiWord, lines2, index, 'test', 0);

    const skillNames = skills.map(s => s.canonicalName).sort();
    expect(skillNames).toContain('TypeScript');
    expect(skillNames).toContain('JavaScript');
  });

  it('should not match substrings', () => {
    const textWithSubstrings = 'I know typescripting and javascripting';
    const lines2 = [textWithSubstrings];
    const skills = extractSkills(textWithSubstrings, lines2, index, 'test', 0);

    // Should not match 'typescripting' as 'TypeScript' or 'javascripting' as 'JavaScript'
    const skillNames = skills.map(s => s.canonicalName);
    expect(skillNames).not.toContain('TypeScript');
    expect(skillNames).not.toContain('JavaScript');
  });

  it('should handle case insensitivity', () => {
    const textMixedCase = 'TYPESCRIPT and javascript and Node.Js';
    const lines2 = [textMixedCase];
    const skills = extractSkills(textMixedCase, lines2, index, 'test', 0);

    const skillNames = skills.map(s => s.canonicalName).sort();
    expect(skillNames).toContain('TypeScript');
    expect(skillNames).toContain('JavaScript');
    expect(skillNames).toContain('Node.js');
  });

  it('should track line numbers', () => {
    const skills = extractSkills(text, lines, index, 'test', 0);

    skills.forEach(skill => {
      expect(skill.lineIndex).toBeGreaterThanOrEqual(0);
      expect(skill.lineIndex).toBeLessThan(lines.length);
    });
  });

  it('should deduplicate skills', () => {
    const textRepeated = 'TypeScript TypeScript TypeScript';
    const lines2 = [textRepeated];
    const skills = extractSkills(textRepeated, lines2, index, 'test', 0);

    const tsSkills = skills.filter(s => s.canonicalName === 'TypeScript');
    expect(tsSkills).toHaveLength(1);
  });
});

describe('extractSkillsFromSection', () => {
  const index = buildSkillIndex(testTaxonomy);

  it('should extract skills from section content', () => {
    const content = 'Skills: TypeScript, React, Node.js';
    const lines = ['Skills:', 'TypeScript', 'React', 'Node.js'];
    const skills = extractSkillsFromSection(content, lines, index, 'skills', 0);

    const skillNames = skills.map(s => s.canonicalName).sort();
    expect(skillNames).toContain('TypeScript');
    expect(skillNames).toContain('React');
    expect(skillNames).toContain('Node.js');
    expect(skills.every(s => s.sourceSection === 'skills')).toBe(true);
  });

  it('should apply line offset', () => {
    const content = 'TypeScript';
    const lines = ['TypeScript'];
    const skills = extractSkillsFromSection(content, lines, index, 'skills', 10);

    expect(skills[0].lineIndex).toBe(10);
  });
});