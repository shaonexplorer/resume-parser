/**
 * Deterministic scoring (100 points total).
 * Pure function - same inputs always produce same output.
 * No LLM involved in scoring.
 */

import type { JdExtract, ResumeExtract } from './schemas.js';
import { canon, canonArray } from './skills.js';

// Adjacent role families for partial alignment
const ADJACENT: Record<string, string[]> = {
  fullstack: ['frontend', 'backend'],
  frontend: ['fullstack'],
  backend: ['fullstack', 'devops'],
  data: ['ml_ai'],
  ml_ai: ['data'],
  devops: ['backend'],
  mobile: ['frontend'],
  qa: ['backend', 'devops'],
  design: ['frontend'],
  product: ['fullstack'],
  sales_marketing: ['product'],
};

export interface ScoreInput {
  jd: JdExtract;
  resume: ResumeExtract;
  verifiedSkills: Array<{ name: string; evidence: string; in_experience_or_projects: boolean }>;
  resumeText: string;
}

export interface ScoreOutput {
  ats_score: number;
  breakdown: {
    skills_match: { score: number; max: 50 };
    experience_alignment: { score: number; max: 30 };
    structure_clarity: { score: number; max: 20 };
  };
  matched_skills: string[];
  missing_skills: string[];
  status: 'ok' | 'role_mismatch';
  warnings: string[];
}

/**
 * Compute the deterministic ATS score.
 */
export function computeScore(input: ScoreInput): ScoreOutput {
  const { jd, resume, verifiedSkills, resumeText } = input;

  // Build lookup of verified skills
  const have = new Map(verifiedSkills.map((s) => [canon(s.name), s]));

  // Normalize JD skills
  const req = [...new Set(jd.required_skills.map(canon))];
  const pref = [...new Set(jd.preferred_skills.map(canon))];

  // Match skills
  const matchedReq = req.filter((s) => have.has(s));
  const matchedPref = pref.filter((s) => have.has(s));

  // Coverage ratios
  const reqCov = req.length ? matchedReq.length / req.length : 0;
  const prefCov = pref.length ? matchedPref.length / pref.length : 0;

  // Skills score: 40 * required_coverage + 10 * preferred_coverage (max 50)
  const skillsScore = 40 * reqCov + 10 * prefCov;

  // Experience alignment (max 30)
  // Role family match: 12 exact, 6 adjacent, 0 mismatch
  let roleScore = 0;
  if (resume.role_family === jd.role_family) {
    roleScore = 12;
  } else if (ADJACENT[jd.role_family]?.includes(resume.role_family)) {
    roleScore = 6;
  }

  // Years experience: 10 * min(candidate_years / required_years, 1)
  const yearsScore = jd.min_years_experience
    ? 10 * Math.min((resume.total_years_experience ?? 0) / jd.min_years_experience, 1)
    : 10;

  // Project/experience evidence: 8 * (matched required skills with in_experience_or_projects / total required)
  const applied = matchedReq.filter((s) => have.get(s)!.in_experience_or_projects).length;
  const projScore = req.length ? 8 * (applied / req.length) : 0;

  const experienceScore = roleScore + yearsScore + projScore;

  // Structure & clarity (max 20) - pure rules, no LLM
  let structureScore = 0;
  const sec = new Set(resume.sections_present);

  // Recognizable sections (3 pts each for core 3, max 9)
  structureScore += (['experience', 'education', 'skills'] as const).filter((s) => sec.has(s)).length * 3;

  // Contact info (email) - 3 pts
  structureScore += /[\w.+-]+@[\w-]+\.[\w.]+/.test(resumeText) ? 3 : 0;

  // Bullet points - 3 pts if >=5, 1.5 if >0
  const bullets = (resumeText.match(/^\s*[-•*]\s+/gm) ?? []).length;
  structureScore += bullets >= 5 ? 3 : bullets > 0 ? 1.5 : 0;

  // Quantified metrics - 3 pts
  structureScore += /\d+%|\$\d+|\b\d{2,}\+?\s*(users|clients|requests|ms)/i.test(resumeText) ? 3 : 0;

  // Reasonable length - 2 pts
  const words = resumeText.split(/\s+/).length;
  structureScore += words >= 200 && words <= 1200 ? 2 : 0;

  // Cap structure at 20
  structureScore = Math.min(structureScore, 20);

  // Total
  let total = skillsScore + experienceScore + structureScore;
  const warnings: string[] = [];
  let status: 'ok' | 'role_mismatch' = 'ok';

  // Role mismatch cap: if no role alignment AND low required coverage, cap at 35
  if (roleScore === 0 && reqCov < 0.25) {
    total = Math.min(total, 35);
    status = 'role_mismatch';
    warnings.push(`Resume role (${resume.role_family}) doesn't match JD role (${jd.role_family}); score capped.`);
  }

  return {
    ats_score: Math.round(total),
    breakdown: {
      skills_match: { score: +skillsScore.toFixed(1), max: 50 as const },
      experience_alignment: { score: +experienceScore.toFixed(1), max: 30 as const },
      structure_clarity: { score: +structureScore.toFixed(1), max: 20 as const },
    },
    matched_skills: matchedReq.concat(matchedPref),
    missing_skills: req.filter((s) => !have.has(s)),
    status,
    warnings,
  };
}