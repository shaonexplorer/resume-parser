/**
 * Core domain types for the Resume-to-JD Scoring Service.
 * These types represent the internal domain model, separate from API contracts.
 */

// ============================================================================
// Input Document Types
// ============================================================================

export type ResumeFormat = 'text' | 'markdown' | 'json' | 'pdf_text';
export type JobDescriptionFormat = 'text' | 'markdown';

export interface RawDocumentInput {
  format: ResumeFormat | JobDescriptionFormat;
  content: string | Record<string, unknown>;
}

// ============================================================================
// Normalized & Parsed Document Types
// ============================================================================

export interface NormalizedDocument {
  originalFormat: ResumeFormat | JobDescriptionFormat;
  text: string;
  lines: string[];
  sections: Section[];
  injectionFlags: InjectionFlag[];
}

export interface Section {
  name: string;
  level: number; // heading level (1-6)
  startLine: number;
  endLine: number;
  content: string;
  rawLines: string[];
  lines: string[]; // processed lines for this section
}

export interface InjectionFlag {
  lineIndex: number;
  pattern: string;
  matchedText: string;
}

export interface ParsedResume {
  normalized: NormalizedDocument;
  skills: ExtractedSkill[];
  roles: ExtractedRole[];
  projects: ExtractedProject[];
  education: ExtractedEducation[];
  certifications: ExtractedCertification[];
  summary: string | null;
  quality: ExtractionQuality;
}

export interface ParsedJobDescription {
  normalized: NormalizedDocument;
  title: string | null;
  skills: JDRequirement[];
  responsibilities: ResponsibilityPhrase[];
  roleFamilySignals: RoleFamilySignal[];
  quality: ExtractionQuality;
}

export interface ExtractedSkill {
  canonicalName: string;
  matchedAlias: string;
  sourceSection: string;
  lineIndex: number;
  confidence: number; // 0-1
}

export interface ExtractedRole {
  title: string;
  company: string | null;
  startDate: string | null;
  endDate: string | null;
  description: string;
  bullets: string[];
  sourceSection: string;
  lineRange: [number, number];
}

export interface ExtractedProject {
  name: string;
  description: string;
  technologies: string[];
  bullets: string[];
  sourceSection: string;
  lineRange: [number, number];
}

export interface ExtractedEducation {
  degree: string;
  institution: string;
  field: string | null;
  startDate: string | null;
  endDate: string | null;
  sourceSection: string;
  lineRange: [number, number];
}

export interface ExtractedCertification {
  name: string;
  issuer: string | null;
  date: string | null;
  sourceSection: string;
  lineRange: [number, number];
}

export interface JDRequirement {
  canonicalName: string;
  matchedAlias: string;
  classification: RequirementClassification;
  sourceSection: string;
  lineIndex: number;
  context: string; // surrounding text for evidence
}

export type RequirementClassification = 'required' | 'preferred' | 'unclassified';

export interface ResponsibilityPhrase {
  text: string;
  normalizedText: string;
  sourceSection: string;
  lineIndex: number;
  keywords: string[]; // extracted key terms for matching
}

export interface RoleFamilySignal {
  family: string; // e.g., 'frontend', 'backend', 'fullstack'
  matchedTerms: string[];
  confidence: number; // 0-1
}

export interface ExtractionQuality {
  tokenCount: number;
  lineCount: number;
  printableRatio: number;
  alphaTokenRatio: number;
  sectionCount: number;
  hasRecognizableStructure: boolean;
  warnings: string[];
  isGarbled: boolean;
  isEmpty: boolean;
}

// ============================================================================
// Scoring Types
// ============================================================================

export type ScoreStatus =
  | 'scored'
  | 'role_mismatch'
  | 'invalid_resume'
  | 'insufficient_jd_signal';

export interface ScoreComponent {
  score: number;
  maxScore: number;
}

export interface SkillsMatchBreakdown extends ScoreComponent {
  matchedCount: number;
  requiredCount: number;
  preferredCount: number;
  unclassifiedCount: number;
  matchedSkills: string[];
  missingSkills: string[];
}

export interface ExperienceProjectAlignmentBreakdown extends ScoreComponent {
  roleTitleAlignment: number;
  responsibilityEvidence: number;
  projectAlignment: number;
}

export interface StructureClarityBreakdown extends ScoreComponent {
  sectionsFound: string[];
  notes: string[];
}

export interface ScoreBreakdown {
  skillsMatch: SkillsMatchBreakdown;
  experienceProjectAlignment: ExperienceProjectAlignmentBreakdown;
  structureClarity: StructureClarityBreakdown;
}

// Scoring result types (used by scoring modules)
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

export interface ExperienceScoreResult {
  score: number;
  maxScore: number;
  roleTitleAlignment: number;
  responsibilityEvidence: number;
  projectAlignment: number;
}

export interface StructureScoreResult {
  score: number;
  maxScore: number;
  sectionsFound: string[];
  notes: string[];
}

export interface ActionableSuggestion {
  priority: 'high' | 'medium' | 'low';
  category: 'skills_match' | 'experience_project_alignment' | 'structure_clarity';
  issue: string;
  action: string;
  evidence?: {
    source: 'resume' | 'job_description';
    reference: string;
  };
  ruleId: string;
}

export interface ScoreResult {
  scoreVersion: string;
  scoreable: boolean;
  status: ScoreStatus;
  atsScore: number;
  breakdown: ScoreBreakdown;
  matchedSkills: string[];
  missingSkills: string[];
  actionableSuggestions: ActionableSuggestion[];
  warnings: string[];
  securityFlags: string[];
}

// ============================================================================
// Configuration Types (loaded from JSON)
// ============================================================================

export interface SkillTaxonomy {
  version: string;
  skills: Record<string, string[]>; // canonicalName -> aliases[]
}

export interface RoleFamilyMap {
  version: string;
  roleFamilies: Record<string, RoleFamily>;
}

export interface RoleFamily {
  canonical: string;
  aliases: string[];
  relatedSkills: string[];
}

export interface ScoringRules {
  version: string;
  rules: {
    skills: SkillsScoringRules;
    experience: ExperienceScoringRules;
    structure: StructureScoringRules;
    thresholds: ThresholdRules;
    injectionDetection: InjectionDetectionRules;
  };
}

export interface SkillsScoringRules {
  requiredWeight: number;
  preferredWeight: number;
  unclassifiedWeight: number;
  maxScore: number;
  classification: {
    requiredKeywords: string[];
    preferredKeywords: string[];
    requiredSectionNames: string[];
    preferredSectionNames: string[];
  };
}

export interface ExperienceScoringRules {
  maxScore: number;
  subScores: {
    roleTitleAlignment: { maxScore: number; description: string };
    responsibilityEvidence: { maxScore: number; description: string };
    projectAlignment: { maxScore: number; description: string };
  };
  roleFamilyThreshold: number;
  projectFallbackEnabled: boolean;
}

export interface StructureScoringRules {
  maxScore: number;
  subScores: {
    recognizableSections: { maxScore: number; sectionPoints: Record<string, number>; description: string };
    organizationReadability: { maxScore: number; description: string };
    parseQualityCompleteness: { maxScore: number; description: string };
  };
}

export interface ThresholdRules {
  minResumeTokens: number;
  minJdRecognizedSkills: number;
  roleMismatchMaxAlignment: number;
  minPrintableRatio: number;
  minAlphaTokenRatio: number;
  minLinesForStructure: number;
}

export interface InjectionDetectionRules {
  enabled: boolean;
  patterns: string[];
  caseInsensitive: boolean;
  excludeFromEvidence: boolean;
}