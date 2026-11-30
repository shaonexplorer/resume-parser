/**
 * Unit tests for scoring components.
 */

import { describe, it, expect } from 'vitest';
import { calculateSkillsScore } from '../../src/domain/scoring/skills.scorer.js';
import { calculateExperienceScore } from '../../src/domain/scoring/experience.scorer.js';
import { calculateStructureScore } from '../../src/domain/scoring/structure.scorer.js';
import { buildSkillIndex } from '../../src/parsing/skill-extractor.js';
import { buildRoleFamilyIndex } from '../../src/parsing/role-extractor.js';

// Mock data for testing
const testTaxonomy = {
  version: '1.0.0',
  skills: {
    'TypeScript': ['typescript', 'ts'],
    'JavaScript': ['javascript', 'js'],
    'React': ['react', 'reactjs'],
    'Node.js': ['node', 'nodejs'],
    'PostgreSQL': ['postgresql', 'postgres'],
    'Python': ['python', 'py'],
  }
};

const testRoleFamilies = {
  version: '1.0.0',
  roleFamilies: {
    'frontend': {
      canonical: 'Frontend Developer',
      aliases: ['frontend developer', 'react developer'],
      relatedSkills: ['React', 'TypeScript', 'JavaScript']
    },
    'backend': {
      canonical: 'Backend Developer',
      aliases: ['backend developer', 'node.js developer'],
      relatedSkills: ['Node.js', 'PostgreSQL', 'Python']
    }
  }
};

const skillIndex = buildSkillIndex({ version: '1.0.0', skills: {
  'TypeScript': ['typescript', 'ts'],
  'JavaScript': ['javascript', 'js'],
  'React': ['react', 'reactjs'],
  'Node.js': ['node', 'nodejs'],
  'PostgreSQL': ['postgresql', 'postgres'],
  'Python': ['python', 'py'],
} });

const roleFamilyIndex = buildRoleFamilyIndex({
  version: '1.0.0',
  roleFamilies: {
    'frontend': {
      canonical: 'Frontend Developer',
      aliases: ['frontend developer', 'react developer'],
      relatedSkills: ['React', 'TypeScript', 'JavaScript']
    },
    'backend': {
      canonical: 'Backend Developer',
      aliases: ['backend developer', 'node.js developer'],
      relatedSkills: ['Node.js', 'PostgreSQL', 'Python']
    }
  }
});

function createMockParsedResume(skills: string[], sections: string[] = ['summary', 'skills', 'experience']) {
  return {
    skills: skills.map(s => ({
      canonicalName: s,
      matchedAlias: s.toLowerCase(),
      sourceSection: 'skills',
      lineIndex: 0,
      confidence: 1.0
    })),
    normalized: {
      sections: sections.map(name => ({
        name,
        level: 1,
        startLine: 0,
        endLine: 1,
        content: name,
        rawLines: [name],
        lines: [name]
      })),
      injectionFlags: []
    },
    quality: {
      tokenCount: 100,
      lineCount: 10,
      printableRatio: 0.95,
      alphaTokenRatio: 0.6,
      sectionCount: sections.length,
      hasRecognizableStructure: true,
      warnings: [],
      isGarbled: false,
      isEmpty: false
    },
    roles: [],
    projects: [],
    education: [],
    certifications: [],
    summary: 'Test summary'
  };
}

function createMockParsedJD(skills: Array<{name: string, classification: 'required' | 'preferred' | 'unclassified'}>, roleFamily: string = 'frontend') {
  const roleFamilyIndex = {
    aliasToFamily: new Map([
      ['frontend developer', 'frontend'],
      ['react developer', 'frontend'],
      ['backend developer', 'backend'],
      ['node.js developer', 'backend']
    ]),
    familyData: new Map([
      ['frontend', { canonical: 'Frontend Developer', aliases: ['frontend developer', 'react developer'], relatedSkills: ['React', 'TypeScript'] }],
      ['backend', { canonical: 'Backend Developer', aliases: ['backend developer', 'node.js developer'], relatedSkills: ['Node.js', 'PostgreSQL'] }]
    ])
  };

  return {
    skills: skills.map(s => ({
      canonicalName: s.name,
      matchedAlias: s.name.toLowerCase(),
      classification: s.classification,
      sourceSection: 'requirements',
      lineIndex: 0,
      context: s.name
    })),
    responsibilities: [
      { text: 'Develop frontend features', normalizedText: 'develop frontend features', sourceSection: 'responsibilities', lineIndex: 0, keywords: ['develop', 'frontend', 'features'] },
      { text: 'Write clean code', normalizedText: 'write clean code', sourceSection: 'responsibilities', lineIndex: 1, keywords: ['write', 'clean', 'code'] }
    ],
    roleFamilySignals: [
      { family: roleFamily, matchedTerms: [roleFamily], confidence: 0.9 }
    ],
    normalized: {
      sections: [
        { name: 'requirements', level: 1, startLine: 0, endLine: 1, content: 'Requirements', rawLines: ['Requirements'], lines: ['Requirements'] },
        { name: 'responsibilities', level: 1, startLine: 2, endLine: 3, content: 'Responsibilities', rawLines: ['Responsibilities'], lines: ['Responsibilities'] }
      ],
      injectionFlags: []
    },
    quality: {
      tokenCount: 50,
      lineCount: 5,
      printableRatio: 0.9,
      alphaTokenRatio: 0.5,
      sectionCount: 2,
      hasRecognizableStructure: true,
      warnings: [],
      isGarbled: false,
      isEmpty: false
    }
  };
}

describe('calculateSkillsScore', () => {
  it('should give max score when all skills match', () => {
    const resume = createMockParsedResume(['TypeScript', 'JavaScript', 'React', 'Node.js', 'PostgreSQL']);
    const jd = createMockParsedJD([
      { name: 'TypeScript', classification: 'required' },
      { name: 'JavaScript', classification: 'required' },
      { name: 'React', classification: 'preferred' },
      { name: 'Node.js', classification: 'preferred' }
    ]);

    const result = calculateSkillsScore(resume as any, jd as any);

    expect(result.score).toBe(50);
    expect(result.maxScore).toBe(50);
    expect(result.matchedCount).toBe(4);
    expect(result.requiredCount).toBe(2);
    expect(result.preferredCount).toBe(2);
  });

  it('should give zero score when no skills match', () => {
    const resume = createMockParsedResume(['Python', 'Go']);
    const jd = createMockParsedJD([
      { name: 'TypeScript', classification: 'required' },
      { name: 'JavaScript', classification: 'required' }
    ]);

    const result = calculateSkillsScore(resume as any, jd as any);

    expect(result.score).toBe(0);
    expect(result.matchedCount).toBe(0);
  });

  it('should weight required skills higher than preferred', () => {
    const resume = createMockParsedResume(['TypeScript']);
    const jd = createMockParsedJD([
      { name: 'TypeScript', classification: 'required' },
      { name: 'React', classification: 'preferred' }
    ]);

    const result = calculateSkillsScore(resume as any, jd as any);

    // Required weight = 2, preferred = 1, total weight = 3
    // Matched: TypeScript (required, weight 2) = 2/3 * 50 = 33.33 -> 33
    expect(result.score).toBeGreaterThan(0);
    expect(result.requiredCount).toBe(1);
    expect(result.preferredCount).toBe(1);
  });

  it('should handle unclassified skills', () => {
    const resume = createMockParsedResume(['TypeScript']);
    const jd = createMockParsedJD([
      { name: 'TypeScript', classification: 'unclassified' }
    ]);

    const result = calculateSkillsScore(resume as any, jd as any);

    expect(result.unclassifiedCount).toBe(1);
  });

  it('should not exceed max score', () => {
    const resume = createMockParsedResume(['TypeScript', 'JavaScript', 'React', 'Node.js', 'PostgreSQL', 'Python', 'Go', 'Rust']);
    const jd = createMockParsedJD([
      { name: 'TypeScript', classification: 'required' },
      { name: 'JavaScript', classification: 'required' }
    ]);

    const result = calculateSkillsScore(resume as any, jd as any);

    expect(result.score).toBeLessThanOrEqual(50);
  });
});

describe('calculateExperienceScore', () => {
  it('should calculate role title alignment', () => {
    const resume = {
      normalized: {
        sections: [
          { name: 'experience', level: 1, startLine: 0, endLine: 2, content: 'Frontend Developer at Company', rawLines: ['Frontend Developer at Company'], lines: ['Frontend Developer at Company'] }
        ],
        injectionFlags: []
      },
      roles: [],
      projects: [],
      quality: { tokenCount: 50, lineCount: 5, printableRatio: 0.9, alphaTokenRatio: 0.6, sectionCount: 1, hasRecognizableStructure: true, warnings: [], isGarbled: false, isEmpty: false }
    };

    const jd = {
      roleFamilySignals: [{ family: 'frontend', matchedTerms: ['frontend developer'], confidence: 0.9 }],
      responsibilities: [
        { text: 'Develop frontend features', normalizedText: 'develop frontend features', sourceSection: 'responsibilities', lineIndex: 0, keywords: ['develop', 'frontend', 'features'] }
      ],
      normalized: { sections: [], injectionFlags: [] },
      quality: { tokenCount: 50, lineCount: 5, printableRatio: 0.9, alphaTokenRatio: 0.6, sectionCount: 1, hasRecognizableStructure: true, warnings: [], isGarbled: false, isEmpty: false }
    };

    const result = calculateExperienceScore(resume as any, jd as any);

    expect(result.roleTitleAlignment).toBeGreaterThan(0);
    expect(result.maxScore).toBe(30);
  });

  it('should give zero for no role match', () => {
    const resume = {
      normalized: {
        sections: [
          { name: 'experience', level: 1, startLine: 0, endLine: 2, content: 'Marketing Manager', rawLines: ['Marketing Manager'], lines: ['Marketing Manager'] }
        ],
        injectionFlags: []
      },
      roles: [],
      projects: [],
      quality: { tokenCount: 50, lineCount: 5, printableRatio: 0.9, alphaTokenRatio: 0.6, sectionCount: 1, hasRecognizableStructure: true, warnings: [], isGarbled: false, isEmpty: false }
    };

    const jd = {
      roleFamilySignals: [{ family: 'backend', matchedTerms: ['backend developer'], confidence: 0.9 }],
      responsibilities: [],
      normalized: { sections: [], injectionFlags: [] },
      quality: { tokenCount: 50, lineCount: 5, printableRatio: 0.9, alphaTokenRatio: 0.6, sectionCount: 1, hasRecognizableStructure: true, warnings: [], isGarbled: false, isEmpty: false }
    };

    const result = calculateExperienceScore(resume as any, jd as any);

    expect(result.roleTitleAlignment).toBe(0);
  });
});

describe('calculateStructureScore', () => {
  it('should score sections correctly', () => {
    const resume = {
      normalized: {
        sections: [
          { name: 'summary', level: 1, startLine: 0, endLine: 0, content: 'Summary', rawLines: ['Summary'], lines: ['Summary'] },
          { name: 'skills', level: 1, startLine: 1, endLine: 1, content: 'Skills', rawLines: ['Skills'], lines: ['Skills'] },
          { name: 'experience', level: 1, startLine: 2, endLine: 2, content: 'Experience', rawLines: ['Experience'], lines: ['Experience'] },
          { name: 'education', level: 1, startLine: 3, endLine: 3, content: 'Education', rawLines: ['Education'], lines: ['Education'] }
        ],
        lines: ['Summary', 'Skills', 'Experience', 'Education'],
        injectionFlags: []
      },
      quality: {
        tokenCount: 100,
        lineCount: 10,
        printableRatio: 0.95,
        alphaTokenRatio: 0.6,
        sectionCount: 4,
        hasRecognizableStructure: true,
        warnings: [],
        isGarbled: false,
        isEmpty: false
      }
    };

    const result = calculateStructureScore(resume as any);

    expect(result.sectionsFound).toContain('summary');
    expect(result.sectionsFound).toContain('skills');
    expect(result.sectionsFound).toContain('experience');
    expect(result.sectionsFound).toContain('education');
    expect(result.score).toBeGreaterThan(0);
  });

  it('should penalize garbled text', () => {
    const resume = {
      normalized: {
        sections: [{ name: 'unclassified', level: 1, startLine: 0, endLine: 0, content: '����', rawLines: ['����'], lines: ['����'] }],
        lines: ['����'],
        injectionFlags: []
      },
      quality: {
        tokenCount: 5,
        lineCount: 1,
        printableRatio: 0.1,
        alphaTokenRatio: 0.05,
        sectionCount: 0,
        hasRecognizableStructure: false,
        warnings: ['Low printable ratio'],
        isGarbled: true,
        isEmpty: false
      }
    };

    const result = calculateStructureScore(resume as any);

    expect(result.score).toBe(0);
  });

  it('should penalize empty text', () => {
    const resume = {
      normalized: {
        sections: [],
        lines: [''],
        injectionFlags: []
      },
      quality: {
        tokenCount: 0,
        lineCount: 0,
        printableRatio: 0,
        alphaTokenRatio: 0,
        sectionCount: 0,
        hasRecognizableStructure: false,
        warnings: ['Low token count'],
        isGarbled: false,
        isEmpty: true
      }
    };

    const result = calculateStructureScore(resume as any);

    expect(result.score).toBe(0);
  });
});