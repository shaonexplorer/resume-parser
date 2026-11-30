/**
 * Unit tests for suggestion generator.
 */

import { describe, it, expect } from 'vitest';
import { generateSuggestions } from '../../src/domain/suggestions/suggestion-generator.js';
import { buildSkillIndex } from '../../src/parsing/skill-extractor.js';
import { buildRoleFamilyIndex } from '../../src/parsing/role-extractor.js';
import { scoringConfig } from '../../src/config/scoring.config.js';

const testTaxonomy = {
  version: '1.0.0',
  skills: {
    'TypeScript': ['typescript', 'ts'],
    'JavaScript': ['javascript', 'js'],
    'React': ['react', 'reactjs'],
    'Node.js': ['node', 'nodejs'],
    'PostgreSQL': ['postgresql', 'postgres'],
    'Redis': ['redis'],
    'Docker': ['docker'],
    'AWS': ['aws'],
  }
};

const testRoleFamilies = {
  version: '1.0.0',
  roleFamilies: {
    'frontend': {
      canonical: 'Frontend Developer',
      aliases: ['frontend developer', 'react developer'],
      relatedSkills: ['React', 'TypeScript', 'JavaScript']
    }
  }
};

function createMockParsedResume(overrides: any = {}) {
  const skillIndex = buildSkillIndex(testTaxonomy);

  return {
    skills: (overrides.skills || ['TypeScript', 'React', 'Node.js']).map(s => ({
      canonicalName: s,
      matchedAlias: s.toLowerCase(),
      sourceSection: 'skills',
      lineIndex: 0,
      confidence: 1.0
    })),
    normalized: {
      sections: (overrides.sections || ['summary', 'skills', 'experience']).map(name => ({
        name,
        level: 1,
        startLine: 0,
        endLine: 1,
        content: name,
        rawLines: [name],
        lines: [name]
      })),
      lines: (overrides.sections || ['summary', 'skills', 'experience']),
      injectionFlags: []
    },
    projects: overrides.projects || [],
    roles: [],
    education: [],
    certifications: [],
    summary: 'Test developer',
    quality: {
      tokenCount: 100,
      lineCount: 10,
      printableRatio: 0.95,
      alphaTokenRatio: 0.6,
      sectionCount: 3,
      hasRecognizableStructure: true,
      warnings: [],
      isGarbled: false,
      isEmpty: false
    }
  };
}

function createMockParsedJD(overrides: any = {}) {
  const jdSkills = overrides.skills || [
    { name: 'TypeScript', classification: 'required' },
    { name: 'React', classification: 'required' },
    { name: 'Node.js', classification: 'preferred' },
    { name: 'PostgreSQL', classification: 'unclassified' }
  ];

  return {
    skills: jdSkills.map(s => ({
      canonicalName: s.name,
      matchedAlias: s.name.toLowerCase(),
      classification: s.classification,
      sourceSection: 'requirements',
      lineIndex: 0,
      context: s.name
    })),
    responsibilities: overrides.responsibilities || [
      { text: 'Develop React features', normalizedText: 'develop react features', sourceSection: 'responsibilities', lineIndex: 0, keywords: ['develop', 'react', 'features'] },
      { text: 'Write TypeScript code', normalizedText: 'write typescript code', sourceSection: 'responsibilities', lineIndex: 1, keywords: ['write', 'typescript', 'code'] }
    ],
    roleFamilySignals: overrides.roleFamilySignals || [{ family: 'frontend', matchedTerms: ['frontend developer'], confidence: 0.9 }],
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

describe('generateSuggestions', () => {
  it('should suggest missing required skills', () => {
    const resume = createMockParsedResume({ skills: ['TypeScript', 'React'] });
    const jd = createMockParsedJD({ skills: [
      { name: 'TypeScript', classification: 'required' },
      { name: 'React', classification: 'required' },
      { name: 'PostgreSQL', classification: 'required' }
    ]});

    const skillsResult = { score: 33, maxScore: 50, matchedCount: 2, requiredCount: 3, preferredCount: 0, unclassifiedCount: 0, matchedSkills: ['TypeScript', 'React'], missingSkills: ['PostgreSQL'] };
    const experienceResult = { score: 20, maxScore: 30, roleTitleAlignment: 8, responsibilityEvidence: 7, projectAlignment: 5 };
    const structureResult = { score: 15, maxScore: 20, sectionsFound: ['summary', 'skills', 'experience'], notes: [] };

    const suggestions = generateSuggestions(
      resume as any,
      jd as any,
      skillsResult,
      experienceResult,
      structureResult,
      false
    );

    const pgSuggestion = suggestions.find(s => s.ruleId === 'missing_required_skill' && s.issue.includes('PostgreSQL'));
    expect(pgSuggestion).toBeDefined();
    expect(pgSuggestion!.priority).toBe('high');
    expect(pgSuggestion!.category).toBe('skills_match');
    expect(pgSuggestion!.evidence?.source).toBe('job_description');
  });

  it('should suggest missing preferred skills with medium priority', () => {
    const resume = createMockParsedResume({ skills: ['TypeScript', 'React'] });
    const jd = createMockParsedJD({ skills: [
      { name: 'TypeScript', classification: 'required' },
      { name: 'React', classification: 'required' },
      { name: 'Redis', classification: 'preferred' }
    ]});

    const skillsResult = { score: 40, maxScore: 50, matchedCount: 2, requiredCount: 2, preferredCount: 1, unclassifiedCount: 0, matchedSkills: ['TypeScript', 'React'], missingSkills: ['Redis'] };
    const experienceResult = { score: 20, maxScore: 30, roleTitleAlignment: 8, responsibilityEvidence: 7, projectAlignment: 5 };
    const structureResult = { score: 15, maxScore: 20, sectionsFound: ['summary', 'skills', 'experience'], notes: [] };

    const suggestions = generateSuggestions(
      resume as any,
      jd as any,
      skillsResult,
      experienceResult,
      structureResult,
      false
    );

    const redisSuggestion = suggestions.find(s => s.ruleId === 'missing_preferred_skill' && s.issue.includes('Redis'));
    expect(redisSuggestion).toBeDefined();
    expect(redisSuggestion!.priority).toBe('medium');
  });

  it('should suggest adding project skills to skills section', () => {
    const resume = createMockParsedResume({
      skills: ['TypeScript', 'React'],
      projects: [{ name: 'Project', technologies: ['PostgreSQL'], description: '', bullets: [] }]
    });
    const jd = createMockParsedJD({ skills: [
      { name: 'TypeScript', classification: 'required' },
      { name: 'React', classification: 'required' }
    ]});

    const skillsResult = { score: 40, maxScore: 50, matchedCount: 2, requiredCount: 2, preferredCount: 0, unclassifiedCount: 0, matchedSkills: ['TypeScript', 'React'], missingSkills: [] };
    const experienceResult = { score: 20, maxScore: 30, roleTitleAlignment: 8, responsibilityEvidence: 7, projectAlignment: 5 };
    const structureResult = { score: 15, maxScore: 20, sectionsFound: ['summary', 'skills', 'experience'], notes: [] };

    const suggestions = generateSuggestions(
      resume as any,
      jd as any,
      skillsResult,
      experienceResult,
      structureResult,
      false
    );

    const pgSuggestion = suggestions.find(s => s.ruleId === 'skill_in_project_not_skills_section' && s.issue.includes('PostgreSQL'));
    expect(pgSuggestion).toBeDefined();
    expect(pgSuggestion!.priority).toBe('medium');
    expect(pgSuggestion!.evidence?.source).toBe('resume');
  });

  it('should suggest low responsibility evidence', () => {
    const resume = createMockParsedResume();
    const jd = createMockParsedJD();

    const skillsResult = { score: 40, maxScore: 50, matchedCount: 3, requiredCount: 2, preferredCount: 1, unclassifiedCount: 1, matchedSkills: ['TypeScript', 'React', 'Node.js'], missingSkills: ['PostgreSQL'] };
    const experienceResult = { score: 10, maxScore: 30, roleTitleAlignment: 8, responsibilityEvidence: 3, projectAlignment: 5 }; // Low responsibility
    const structureResult = { score: 15, maxScore: 20, sectionsFound: ['summary', 'skills', 'experience'], notes: [] };

    const suggestions = generateSuggestions(
      resume as any,
      jd as any,
      skillsResult,
      experienceResult,
      structureResult,
      false
    );

    const respSuggestion = suggestions.find(s => s.ruleId === 'low_responsibility_evidence');
    expect(respSuggestion).toBeDefined();
    expect(respSuggestion!.priority).toBe('high');
    expect(respSuggestion!.category).toBe('experience_project_alignment');
  });

  it('should suggest missing projects section', () => {
    const resume = createMockParsedResume({
      projects: [],
      roles: [{ title: 'Developer', company: 'Corp', description: '', bullets: [] }]
    });
    const jd = createMockParsedJD();

    const skillsResult = { score: 40, maxScore: 50, matchedCount: 3, requiredCount: 2, preferredCount: 1, unclassifiedCount: 1, matchedSkills: ['TypeScript', 'React', 'Node.js'], missingSkills: ['PostgreSQL'] };
    const experienceResult = { score: 20, maxScore: 30, roleTitleAlignment: 8, responsibilityEvidence: 7, projectAlignment: 5 };
    const structureResult = { score: 15, maxScore: 20, sectionsFound: ['summary', 'skills', 'experience'], notes: [] };

    const suggestions = generateSuggestions(
      resume as any,
      jd as any,
      skillsResult,
      experienceResult,
      structureResult,
      false
    );

    const projSuggestion = suggestions.find(s => s.ruleId === 'missing_projects_section');
    expect(projSuggestion).toBeDefined();
    expect(projSuggestion!.priority).toBe('medium');
  });

  it('should suggest missing key sections', () => {
    const resume = createMockParsedResume({ sections: ['summary'] }); // Missing skills, experience, education
    const jd = createMockParsedJD();

    const skillsResult = { score: 20, maxScore: 50, matchedCount: 1, requiredCount: 2, preferredCount: 1, unclassifiedCount: 1, matchedSkills: ['TypeScript'], missingSkills: ['React', 'Node.js', 'PostgreSQL'] };
    const experienceResult = { score: 10, maxScore: 30, roleTitleAlignment: 5, responsibilityEvidence: 3, projectAlignment: 2 };
    const structureResult = { score: 5, maxScore: 20, sectionsFound: ['summary'], notes: [] };

    const suggestions = generateSuggestions(
      resume as any,
      jd as any,
      skillsResult,
      experienceResult,
      structureResult,
      false
    );

    const sectionSuggestion = suggestions.find(s => s.ruleId === 'missing_key_sections');
    expect(sectionSuggestion).toBeDefined();
    expect(sectionSuggestion!.issue).toContain('skills');
    expect(sectionSuggestion!.issue).toContain('experience');
    expect(sectionSuggestion!.issue).toContain('education');
  });

  it('should suggest role mismatch', () => {
    const resume = createMockParsedResume();
    const jd = createMockParsedJD();

    const skillsResult = { score: 40, maxScore: 50, matchedCount: 3, requiredCount: 2, preferredCount: 1, unclassifiedCount: 1, matchedSkills: ['TypeScript', 'React', 'Node.js'], missingSkills: ['PostgreSQL'] };
    const experienceResult = { score: 20, maxScore: 30, roleTitleAlignment: 8, responsibilityEvidence: 7, projectAlignment: 5 };
    const structureResult = { score: 15, maxScore: 20, sectionsFound: ['summary', 'skills', 'experience'], notes: [] };

    const suggestions = generateSuggestions(
      resume as any,
      jd as any,
      skillsResult,
      experienceResult,
      structureResult,
      true // roleMismatch = true
    );

    const mismatchSuggestion = suggestions.find(s => s.ruleId === 'role_mismatch');
    expect(mismatchSuggestion).toBeDefined();
    expect(mismatchSuggestion!.priority).toBe('high');
    expect(mismatchSuggestion!.category).toBe('experience_project_alignment');
  });

  it('should suggest poor parse quality', () => {
    const resume = createMockParsedResume();
    resume.quality.isGarbled = true;
    resume.quality.warnings = ['Low printable ratio'];
    const jd = createMockParsedJD();

    const skillsResult = { score: 0, maxScore: 50, matchedCount: 0, requiredCount: 2, preferredCount: 1, unclassifiedCount: 1, matchedSkills: [], missingSkills: ['TypeScript', 'React', 'Node.js', 'PostgreSQL'] };
    const experienceResult = { score: 0, maxScore: 30, roleTitleAlignment: 0, responsibilityEvidence: 0, projectAlignment: 0 };
    const structureResult = { score: 0, maxScore: 20, sectionsFound: [], notes: ['Low printable ratio'] };

    const suggestions = generateSuggestions(
      resume as any,
      jd as any,
      skillsResult,
      experienceResult,
      structureResult,
      false
    );

    const qualitySuggestion = suggestions.find(s => s.ruleId === 'poor_parse_quality');
    expect(qualitySuggestion).toBeDefined();
    expect(qualitySuggestion!.priority).toBe('high');
  });

  it('should sort by priority and deduplicate', () => {
    const resume = createMockParsedResume({ skills: ['TypeScript'] });
    const jd = createMockParsedJD({ skills: [
      { name: 'TypeScript', classification: 'required' },
      { name: 'React', classification: 'required' },
      { name: 'Node.js', classification: 'required' },
      { name: 'PostgreSQL', classification: 'required' }
    ]});

    const skillsResult = { score: 12, maxScore: 50, matchedCount: 1, requiredCount: 4, preferredCount: 0, unclassifiedCount: 0, matchedSkills: ['TypeScript'], missingSkills: ['React', 'Node.js', 'PostgreSQL'] };
    const experienceResult = { score: 5, maxScore: 30, roleTitleAlignment: 2, responsibilityEvidence: 1, projectAlignment: 2 };
    const structureResult = { score: 5, maxScore: 20, sectionsFound: ['summary'], notes: ['Low bullet/structured content ratio'] };

    const suggestions = generateSuggestions(
      resume as any,
      jd as any,
      skillsResult,
      experienceResult,
      structureResult,
      false
    );

    // Should have high priority first
    const highPriority = suggestions.filter(s => s.priority === 'high');
    const mediumPriority = suggestions.filter(s => s.priority === 'medium');
    const lowPriority = suggestions.filter(s => s.priority === 'low');

    // High priority suggestions should come first
    expect(highPriority.length).toBeGreaterThan(0);
    // Check ordering
    for (let i = 1; i < suggestions.length; i++) {
      const prevPriority = suggestions[i-1].priority;
      const currPriority = suggestions[i].priority;
      const priorityOrder = { high: 0, medium: 1, low: 2 };
      expect(priorityOrder[prevPriority]).toBeLessThanOrEqual(priorityOrder[currPriority]);
    }

    // Should not have duplicate ruleIds
    const ruleIds = suggestions.map(s => s.ruleId);
    const uniqueRuleIds = new Set(ruleIds);
    expect(ruleIds.length).toBe(uniqueRuleIds.size);
  });
});