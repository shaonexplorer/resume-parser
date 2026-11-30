/**
 * Unit tests for text normalization utilities.
 */

import { describe, it, expect } from 'vitest';
import {
  normalizeLineEndings,
  normalizeWhitespace,
  stripMarkdown,
  detectSections,
  normalizeDocument,
  flattenJsonResume,
  calculateExtractionQuality,
} from '../../src/parsing/normalize-text.js';

describe('normalizeLineEndings', () => {
  it('should convert CRLF to LF', () => {
    expect(normalizeLineEndings('line1\r\nline2')).toBe('line1\nline2');
  });

  it('should convert CR to LF', () => {
    expect(normalizeLineEndings('line1\rline2')).toBe('line1\nline2');
  });

  it('should leave LF unchanged', () => {
    expect(normalizeLineEndings('line1\nline2')).toBe('line1\nline2');
  });

  it('should handle mixed line endings', () => {
    expect(normalizeLineEndings('line1\r\nline2\rline3\nline4')).toBe('line1\nline2\nline3\nline4');
  });
});

describe('normalizeWhitespace', () => {
  it('should collapse multiple spaces', () => {
    expect(normalizeWhitespace('hello    world')).toBe('hello world');
  });

  it('should collapse multiple tabs', () => {
    expect(normalizeWhitespace('hello\t\tworld')).toBe('hello world');
  });

  it('should preserve empty lines', () => {
    expect(normalizeWhitespace('line1\n\nline2')).toBe('line1\n\nline2');
  });

  it('should trim trailing whitespace', () => {
    expect(normalizeWhitespace('line1   \nline2')).toBe('line1\nline2');
  });

  it('should handle mixed whitespace', () => {
    expect(normalizeWhitespace('  hello \t\t world  \n\n  foo \t bar  ')).toBe('hello world\n\nfoo bar');
  });
});

describe('stripMarkdown', () => {
  it('should remove bold markup', () => {
    expect(stripMarkdown('**bold**')).toBe('bold');
    expect(stripMarkdown('__bold__')).toBe('bold');
  });

  it('should remove italic markup', () => {
    expect(stripMarkdown('*italic*')).toBe('italic');
    expect(stripMarkdown('_italic_')).toBe('italic');
  });

  it('should remove inline code', () => {
    expect(stripMarkdown('`code`')).toBe('code');
  });

  it('should remove links', () => {
    expect(stripMarkdown('[link](url)')).toBe('link');
  });

  it('should remove images', () => {
    expect(stripMarkdown('![alt](url)')).toBe('alt');
  });

  it('should remove blockquotes', () => {
    expect(stripMarkdown('> quote')).toBe('quote');
  });

  it('should remove horizontal rules', () => {
    expect(stripMarkdown('---')).toBe('');
    expect(stripMarkdown('***')).toBe('');
    expect(stripMarkdown('___')).toBe('');
  });

  it('should preserve headings', () => {
    expect(stripMarkdown('# Heading')).toBe('# Heading');
    expect(stripMarkdown('## Subheading')).toBe('## Subheading');
  });

  it('should preserve list markers', () => {
    expect(stripMarkdown('- item')).toBe('- item');
    expect(stripMarkdown('* item')).toBe('* item');
    expect(stripMarkdown('1. item')).toBe('1. item');
  });

  it('should handle complex markdown', () => {
    const input = '# Title\n\n**Bold** and *italic* with `code` and [link](url).\n\n- Item 1\n- Item 2';
    const expected = '# Title\n\nBold and italic with code and link.\n\n- Item 1\n- Item 2';
    expect(stripMarkdown(input)).toBe(expected);
  });
});

describe('detectSections', () => {
  it('should detect heading sections', () => {
    const lines = ['# Summary', 'Content here', '## Skills', 'Skill content'];
    const sections = detectSections(lines);

    expect(sections).toHaveLength(2);
    expect(sections[0].name).toBe('summary');
    expect(sections[1].name).toBe('skills');
  });

  it('should normalize section names', () => {
    const lines = ['# Professional Summary', '## Technical Skills', '### Work Experience'];
    const sections = detectSections(lines);

    expect(sections[0].name).toBe('summary');
    expect(sections[1].name).toBe('skills');
    expect(sections[2].name).toBe('experience');
  });

  it('should handle JD section names', () => {
    const lines = ['# Requirements', '## Must Have', '## Nice to Have', '## About the Role'];
    const sections = detectSections(lines);

    expect(sections[0].name).toBe('requirements');
    expect(sections[1].name).toBe('requirements');
    expect(sections[2].name).toBe('preferred');
    expect(sections[3].name).toBe('about_the_role');
  });

  it('should track line ranges', () => {
    const lines = ['# Summary', 'Line 1', 'Line 2', '## Skills', 'Skill 1'];
    const sections = detectSections(lines);

    expect(sections[0].startLine).toBe(0);
    expect(sections[0].endLine).toBe(2);
    expect(sections[1].startLine).toBe(3);
    expect(sections[1].endLine).toBe(4);
  });

  it('should handle code fences', () => {
    const lines = ['# Summary', '```', 'code here', '```', '## Skills'];
    const sections = detectSections(lines);

    expect(sections).toHaveLength(2);
    expect(sections[0].name).toBe('summary');
    expect(sections[1].name).toBe('skills');
  });
});

describe('normalizeDocument', () => {
  it('should normalize text format', () => {
    const result = normalizeDocument('text', 'Hello\r\nWorld');
    expect(result.text).toBe('Hello\nWorld');
  });

  it('should strip markdown for markdown format', () => {
    const result = normalizeDocument('markdown', '# Hello\n\n**World**');
    expect(result.text).toBe('# Hello\n\nWorld');
  });

  it('should detect sections', () => {
    const result = normalizeDocument('text', '# Summary\nContent\n## Skills\nSkill 1');
    expect(result.sections).toHaveLength(2);
    expect(result.sections[0].name).toBe('summary');
    expect(result.sections[1].name).toBe('skills');
  });
});

describe('flattenJsonResume', () => {
  it('should flatten basic JSON resume', () => {
    const json = {
      summary: 'Test summary',
      skills: ['JavaScript', 'TypeScript'],
      experience: [
        { name: 'Company', position: 'Developer', summary: 'Did work' }
      ],
      education: [
        { institution: 'University', area: 'CS', studyType: 'Bachelor' }
      ]
    };

    const result = flattenJsonResume(json);
    expect(result).toContain('## Summary');
    expect(result).toContain('Test summary');
    expect(result).toContain('## Skills');
    expect(result).toContain('JavaScript');
    expect(result).toContain('## Experience');
    expect(result).toContain('Company');
    expect(result).toContain('## Education');
    expect(result).toContain('University');
  });

  it('should ignore unknown fields', () => {
    const json = {
      summary: 'Test',
      unknownField: 'should be ignored',
      skills: ['JavaScript']
    };

    const result = flattenJsonResume(json);
    expect(result).toContain('Test');
    expect(result).toContain('JavaScript');
    expect(result).not.toContain('unknownField');
  });

  it('should handle nested objects', () => {
    const json = {
      skills: [
        { name: 'JavaScript', level: 'Expert' },
        { name: 'TypeScript', level: 'Advanced' }
      ]
    };

    const result = flattenJsonResume(json);
    expect(result).toContain('JavaScript');
    expect(result).toContain('TypeScript');
  });
});

describe('calculateExtractionQuality', () => {
  it('should calculate quality for normal text', () => {
    const text = 'This is a normal resume with multiple lines and words.';
    const lines = text.split('\n');
    const sections = [{ name: 'summary', level: 1, startLine: 0, endLine: 0, content: text, rawLines: [text], lines: [text] }];

    const quality = calculateExtractionQuality(text, lines, sections);

    expect(quality.tokenCount).toBeGreaterThan(0);
    expect(quality.lineCount).toBeGreaterThan(0);
    expect(quality.printableRatio).toBeCloseTo(1, 1);
    expect(quality.alphaTokenRatio).toBeGreaterThan(0.5);
    expect(quality.hasRecognizableStructure).toBe(true);
    expect(quality.isGarbled).toBe(false);
    expect(quality.isEmpty).toBe(false);
  });

  it('should detect empty text', () => {
    const text = '';
    const lines = [''];
    const sections = [{ name: 'unclassified', level: 1, startLine: 0, endLine: 0, content: '', rawLines: [''], lines: [''] }];

    const quality = calculateExtractionQuality(text, lines, sections);

    expect(quality.tokenCount).toBe(0);
    expect(quality.isEmpty).toBe(true);
  });

  it('should detect garbled text', () => {
    const text = '����������������';
    const lines = [text];
    const sections = [{ name: 'unclassified', level: 1, startLine: 0, endLine: 0, content: text, rawLines: [text], lines: [text] }];

    const quality = calculateExtractionQuality(text, lines, sections);

    expect(quality.printableRatio).toBeLessThan(0.5);
    expect(quality.isGarbled).toBe(true);
  });

  it('should generate warnings for low quality', () => {
    const text = 'Short';
    const lines = ['Short'];
    const sections = [{ name: 'unclassified', level: 1, startLine: 0, endLine: 0, content: 'Short', rawLines: ['Short'], lines: ['Short'] }];

    const quality = calculateExtractionQuality(text, lines, sections);

    expect(quality.warnings.length).toBeGreaterThan(0);
    expect(quality.warnings.some(w => w.includes('Low token count'))).toBe(true);
  });
});