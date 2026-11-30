/**
 * Unit tests for role extraction.
 */

import { describe, it, expect } from 'vitest';
import { buildRoleFamilyIndex, extractRolesFromExperience, extractJDRoleSignals, calculateRoleTitleAlignment, isRoleMismatch } from '../../src/parsing/role-extractor.js';

const testRoleFamilies = {
  version: '1.0.0',
  roleFamilies: {
    'frontend': {
      canonical: 'Frontend Developer',
      aliases: ['frontend developer', 'react developer', 'ui developer', 'web frontend'],
      relatedSkills: ['React', 'TypeScript', 'JavaScript']
    },
    'backend': {
      canonical: 'Backend Developer',
      aliases: ['backend developer', 'node.js developer', 'api developer', 'server-side developer'],
      relatedSkills: ['Node.js', 'PostgreSQL', 'Python']
    },
    'fullstack': {
      canonical: 'Full Stack Developer',
      aliases: ['fullstack developer', 'full-stack developer', 'software engineer'],
      relatedSkills: ['React', 'Node.js', 'TypeScript']
    },
    'devops': {
      canonical: 'DevOps Engineer',
      aliases: ['devops engineer', 'site reliability engineer', 'sre', 'platform engineer'],
      relatedSkills: ['Docker', 'Kubernetes', 'AWS']
    }
  }
};

describe('buildRoleFamilyIndex', () => {
  it('should build index with aliases', () => {
    const index = buildRoleFamilyIndex(testRoleFamilies);

    expect(index.aliasToFamily.get('frontend developer')).toBe('frontend');
    expect(index.aliasToFamily.get('react developer')).toBe('frontend');
    expect(index.aliasToFamily.get('node.js developer')).toBe('backend');
    expect(index.aliasToFamily.get('devops engineer')).toBe('devops');
  });

  it('should store family data', () => {
    const index = buildRoleFamilyIndex(testRoleFamilies);

    const frontend = index.familyData.get('frontend');
    expect(frontend).toBeDefined();
    expect(frontend!.canonical).toBe('Frontend Developer');
    expect(frontend!.aliases).toContain('frontend developer');
  });
});

describe('extractRolesFromExperience', () => {
  const index = buildRoleFamilyIndex(testRoleFamilies);

  it('should detect role signals from experience content', () => {
    const experienceSection = {
      content: 'Frontend Developer at TechCorp. Built React applications with TypeScript.',
      lines: ['Frontend Developer at TechCorp', 'Built React applications with TypeScript'],
      startLine: 0
    };

    const result = extractRolesFromExperience(experienceSection, index);

    expect(result.roleSignals.some(s => s.family === 'frontend')).toBe(true);
    expect(result.roleSignals.find(s => s.family === 'frontend')!.confidence).toBeGreaterThan(0);
  });

  it('should detect multiple role families', () => {
    const experienceSection = {
      content: 'Full Stack Developer. Worked on React frontend and Node.js backend.',
      lines: ['Full Stack Developer', 'Worked on React frontend and Node.js backend'],
      startLine: 0
    };

    const result = extractRolesFromExperience(experienceSection, index);

    expect(result.roleSignals.some(s => s.family === 'frontend')).toBe(true);
    expect(result.roleSignals.some(s => s.family === 'backend')).toBe(true);
  });

  it('should handle no matching roles', () => {
    const experienceSection = {
      content: 'Marketing Manager at Corp. Managed campaigns and budgets.',
      lines: ['Marketing Manager at Corp', 'Managed campaigns and budgets'],
      startLine: 0
    };

    const result = extractRolesFromExperience(experienceSection, index);

    expect(result.roleSignals).toHaveLength(0);
  });
});

describe('extractJDRoleSignals', () => {
  const index = buildRoleFamilyIndex(testRoleFamilies);

  it('should detect role from title', () => {
    const lines = ['# Frontend Developer', '## Requirements', 'React, TypeScript'];
    const content = lines.join('\n');

    const signals = extractJDRoleSignals(content, lines, index);

    expect(signals.some(s => s.family === 'frontend')).toBe(true);
    const frontend = signals.find(s => s.family === 'frontend');
    expect(frontend!.confidence).toBeGreaterThan(0.5); // Title boost
  });

  it('should detect role from content', () => {
    const lines = ['# Software Engineer', '## Requirements', 'Docker, Kubernetes, AWS'];
    const content = lines.join('\n');

    const signals = extractJDRoleSignals(content, lines, index);

    expect(signals.some(s => s.family === 'devops')).toBe(true);
  });

  it('should prefer title matches', () => {
    const lines = ['# Frontend Developer', '## Requirements', 'Docker, Kubernetes'];
    const content = lines.join('\n');

    const signals = extractJDRoleSignals(content, lines, index);

    const frontend = signals.find(s => s.family === 'frontend');
    const devops = signals.find(s => s.family === 'devops');

    expect(frontend).toBeDefined();
    expect(frontend!.confidence).toBeGreaterThan(devops?.confidence || 0);
  });
});

describe('calculateRoleTitleAlignment', () => {
  it('should give max score for matching families', () => {
    const resumeSignals = [{ family: 'frontend', matchedTerms: ['frontend developer'], confidence: 0.9 }];
    const jdSignals = [{ family: 'frontend', matchedTerms: ['frontend developer'], confidence: 0.9 }];

    const score = calculateRoleTitleAlignment(resumeSignals, jdSignals, 10);

    expect(score).toBe(10);
  });

  it('should give partial score for partial overlap', () => {
    const resumeSignals = [{ family: 'frontend', matchedTerms: ['frontend developer'], confidence: 0.8 }];
    const jdSignals = [
      { family: 'frontend', matchedTerms: ['frontend developer'], confidence: 0.9 },
      { family: 'backend', matchedTerms: ['node.js'], confidence: 0.7 }
    ];

    const score = calculateRoleTitleAlignment(resumeSignals, jdSignals, 10);

    expect(score).toBeGreaterThan(0);
    expect(score).toBeLessThan(10);
  });

  it('should return 0 for no overlap', () => {
    const resumeSignals = [{ family: 'frontend', matchedTerms: ['frontend developer'], confidence: 0.9 }];
    const jdSignals = [{ family: 'backend', matchedTerms: ['node.js developer'], confidence: 0.9 }];

    const score = calculateRoleTitleAlignment(resumeSignals, jdSignals, 10);

    expect(score).toBe(0);
  });

  it('should return 0 for empty signals', () => {
    const score1 = calculateRoleTitleAlignment([], [{ family: 'frontend', matchedTerms: [], confidence: 0.9 }], 10);
    const score2 = calculateRoleTitleAlignment([{ family: 'frontend', matchedTerms: [], confidence: 0.9 }], [], 10);
    const score3 = calculateRoleTitleAlignment([], [], 10);

    expect(score1).toBe(0);
    expect(score2).toBe(0);
    expect(score3).toBe(0);
  });

  it('should weight by confidence', () => {
    const resumeSignals = [{ family: 'frontend', matchedTerms: ['frontend developer'], confidence: 0.5 }];
    const jdSignals = [{ family: 'frontend', matchedTerms: ['frontend developer'], confidence: 0.9 }];

    const score = calculateRoleTitleAlignment(resumeSignals, jdSignals, 10);

    // Average confidence = 0.7, score = 7
    expect(score).toBe(7);
  });
});

describe('isRoleMismatch', () => {
  it('should return true for low alignment', () => {
    const resumeSignals = [{ family: 'frontend', matchedTerms: ['frontend developer'], confidence: 0.5 }];
    const jdSignals = [{ family: 'backend', matchedTerms: ['node.js developer'], confidence: 0.5 }];

    const mismatch = isRoleMismatch(resumeSignals, jdSignals, 2);

    expect(mismatch).toBe(true);
  });

  it('should return false for high alignment', () => {
    const resumeSignals = [{ family: 'frontend', matchedTerms: ['frontend developer'], confidence: 0.9 }];
    const jdSignals = [{ family: 'frontend', matchedTerms: ['frontend developer'], confidence: 0.9 }];

    const mismatch = isRoleMismatch(resumeSignals, jdSignals, 2);

    expect(mismatch).toBe(false);
  });

  it('should return true for no signals', () => {
    const mismatch1 = isRoleMismatch([], [{ family: 'frontend', matchedTerms: ['frontend'], confidence: 0.9 }], 2);
    const mismatch2 = isRoleMismatch([{ family: 'frontend', matchedTerms: ['frontend'], confidence: 0.9 }], [], 2);

    expect(mismatch1).toBe(true);
    expect(mismatch2).toBe(true);
  });
});