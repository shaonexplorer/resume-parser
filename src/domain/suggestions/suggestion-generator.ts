/**
 * Deterministic, evidence-based suggestion generator.
 */

import type {
  ParsedResume,
  ParsedJobDescription,
  ActionableSuggestion,
  SkillsScoreResult,
  ExperienceScoreResult,
  StructureScoreResult,
} from '../../domain/types.js';
import { scoringConfig } from '../../config/scoring.config.js';

/**
 * Generate actionable suggestions from scoring results and parsed documents.
 */
export function generateSuggestions(
  parsedResume: ParsedResume,
  parsedJD: ParsedJobDescription,
  skillsResult: SkillsScoreResult,
  experienceResult: ExperienceScoreResult,
  structureResult: StructureScoreResult,
  roleMismatch: boolean
): ActionableSuggestion[] {
  const suggestions: ActionableSuggestion[] = [];

  // 1. Missing required skills (high priority)
  for (const skill of skillsResult.missingSkills) {
    const req = parsedJD.skills.find((s) => s.canonicalName === skill);
    if (req && req.classification === 'required') {
      suggestions.push({
        priority: 'high',
        category: 'skills_match',
        issue: `The JD requires "${skill}" but no supporting evidence was found in the resume.`,
        action: `Add a relevant ${skill} example only if you have genuinely used it; otherwise, consider a project to gain experience.`,
        evidence: {
          source: 'job_description',
          reference: `"${skill}" appears in the ${req.sourceSection} section (${req.classification}).`,
        },
        ruleId: 'missing_required_skill',
      });
    }
  }

  // 2. Missing preferred skills (medium priority)
  for (const skill of skillsResult.missingSkills) {
    const req = parsedJD.skills.find((s) => s.canonicalName === skill);
    if (req && req.classification === 'preferred') {
      suggestions.push({
        priority: 'medium',
        category: 'skills_match',
        issue: `The JD lists "${skill}" as preferred but no evidence was found.`,
        action: `Consider adding a ${skill} example if you have experience with it; this would strengthen your profile.`,
        evidence: {
          source: 'job_description',
          reference: `"${skill}" appears in the ${req.sourceSection} section (${req.classification}).`,
        },
        ruleId: 'missing_preferred_skill',
      });
    }
  }

  // 3. Skills in projects but not in skills section
  const projectSkills = new Set<string>();
  for (const project of parsedResume.projects) {
    for (const tech of project.technologies) {
      projectSkills.add(tech.toLowerCase());
    }
  }
  const resumeSkillsLower = new Set(parsedResume.skills.map((s) => s.canonicalName.toLowerCase()));

  for (const skill of projectSkills) {
    if (!resumeSkillsLower.has(skill)) {
      // Find canonical name
      const canonical = findCanonicalSkill(skill, parsedResume.skills);
      if (canonical) {
        suggestions.push({
          priority: 'medium',
          category: 'skills_match',
          issue: `"${canonical}" appears in your project descriptions but is not listed in your skills section.`,
          action: `Add "${canonical}" to your skills section to make it more visible to ATS and recruiters.`,
          evidence: {
            source: 'resume',
            reference: `Found in project(s): ${findProjectsWithSkill(skill, parsedResume.projects).join(', ')}.`,
          },
          ruleId: 'skill_in_project_not_skills_section',
        });
      }
    }
  }

  // 4. Low responsibility evidence
  if (experienceResult.responsibilityEvidence < scoringConfig.experience.maxResponsibilityScore * 0.5) {
    suggestions.push({
      priority: 'high',
      category: 'experience_project_alignment',
      issue: 'Limited evidence in your experience matching the JD responsibilities.',
      action: 'Add specific examples from your work experience that demonstrate the key responsibilities mentioned in the JD. Use action verbs and quantify impact where possible.',
      evidence: {
        source: 'job_description',
        reference: `Only ${experienceResult.responsibilityEvidence}/${scoringConfig.experience.maxResponsibilityScore} responsibility evidence points earned.`,
      },
      ruleId: 'low_responsibility_evidence',
    });
  }

  // 5. Low project alignment
  if (experienceResult.projectAlignment < scoringConfig.experience.maxProjectScore * 0.5 && parsedResume.projects.length > 0) {
    suggestions.push({
      priority: 'medium',
      category: 'experience_project_alignment',
      issue: 'Your projects do not strongly demonstrate the technologies and responsibilities from the JD.',
      action: 'Enhance project descriptions with specific technologies, your role, actions taken, and measurable outcomes relevant to the JD.',
      evidence: {
        source: 'resume',
        reference: `Project alignment score: ${experienceResult.projectAlignment}/${scoringConfig.experience.maxProjectScore}.`,
      },
      ruleId: 'low_project_alignment',
    });
  }

  // 6. Missing projects section but relevant experience exists
  if (parsedResume.projects.length === 0 && parsedResume.roles.length > 0) {
    suggestions.push({
      priority: 'medium',
      category: 'experience_project_alignment',
      issue: 'No dedicated projects section found, but you have relevant work experience.',
      action: 'Consider adding a Projects section highlighting key technical projects from your work experience, including technologies used and outcomes achieved.',
      evidence: {
        source: 'resume',
        reference: `${parsedResume.roles.length} work experience entries found without a Projects section.`,
      },
      ruleId: 'missing_projects_section',
    });
  }

  // 7. Structure issues
  const structureMaxScore = scoringConfig.structure.maxSectionsScore + scoringConfig.structure.maxOrganizationScore + scoringConfig.structure.maxParseQualityScore;
  if (structureResult.score < structureMaxScore * 0.6) {
    const missingSections = getMissingKeySections(parsedResume);
    if (missingSections.length > 0) {
      suggestions.push({
        priority: 'medium',
        category: 'structure_clarity',
        issue: `Missing key resume sections: ${missingSections.join(', ')}.`,
        action: `Add ${missingSections.join(', ')} section(s) to improve structure and ATS readability.`,
        evidence: {
          source: 'resume',
          reference: `Structure score: ${structureResult.score}/${structureMaxScore}. Found sections: ${structureResult.sectionsFound.join(', ')}.`,
        },
        ruleId: 'missing_key_sections',
      });
    }
  }

  // 8. Organization/readability issues
  if (structureResult.notes.length > 0) {
    for (const note of structureResult.notes) {
      if (note.includes('bullet') || note.includes('structured')) {
        suggestions.push({
          priority: 'low',
          category: 'structure_clarity',
          issue: 'Resume could benefit from more structured bullet points.',
          action: 'Use consistent bullet points for experience and project descriptions to improve readability and ATS parsing.',
          evidence: {
            source: 'resume',
            reference: note,
          },
          ruleId: 'low_bullet_ratio',
        });
        break; // Only one bullet-related suggestion
      }
    }
  }

  // 9. Role mismatch
  if (roleMismatch) {
    suggestions.push({
      priority: 'high',
      category: 'experience_project_alignment',
      issue: 'Your resume background appears to be in a different role family than the target JD.',
      action: 'Confirm that the selected JD is your intended target. If so, emphasize transferable skills and relevant experience more prominently.',
      evidence: {
        source: 'job_description',
        reference: 'Role family mismatch detected between resume and JD.',
      },
      ruleId: 'role_mismatch',
    });
  }

  // 10. Low parse quality
  if (parsedResume.quality.isGarbled || parsedResume.quality.isEmpty) {
    suggestions.push({
      priority: 'high',
      category: 'structure_clarity',
      issue: 'The resume content appears to be empty, garbled, or unparseable.',
      action: 'Ensure the resume is provided as readable text, Markdown, or valid JSON. Avoid scanned images or corrupted files.',
      evidence: {
        source: 'resume',
        reference: parsedResume.quality.warnings.join('; '),
      },
      ruleId: 'poor_parse_quality',
    });
  }

  // Sort by priority (high > medium > low) then by ruleId for determinism
  const priorityOrder = { high: 0, medium: 1, low: 2 };
  suggestions.sort((a, b) => {
    const priorityDiff = priorityOrder[a.priority] - priorityOrder[b.priority];
    if (priorityDiff !== 0) return priorityDiff;
    return a.ruleId.localeCompare(b.ruleId);
  });

  // Deduplicate by ruleId (keep first/highest priority)
  const seenRules = new Set<string>();
  return suggestions.filter((s) => {
    if (seenRules.has(s.ruleId)) return false;
    seenRules.add(s.ruleId);
    return true;
  });
}

/**
 * Find canonical skill name from partial match.
 */
function findCanonicalSkill(partial: string, skills: { canonicalName: string }[]): string | null {
  for (const skill of skills) {
    if (skill.canonicalName.toLowerCase().includes(partial) || partial.includes(skill.canonicalName.toLowerCase())) {
      return skill.canonicalName;
    }
  }
  return null;
}

/**
 * Find project names that mention a skill.
 */
function findProjectsWithSkill(skill: string, projects: { name: string; technologies: string[] }[]): string[] {
  return projects
    .filter((p) => p.technologies.some((t) => t.toLowerCase() === skill))
    .map((p) => p.name);
}

/**
 * Get missing key sections.
 */
function getMissingKeySections(parsedResume: ParsedResume): string[] {
  const foundSections = new Set(parsedResume.normalized.sections.map((s) => s.name));
  const keySections = ['summary', 'skills', 'experience', 'education'];
  return keySections.filter((s) => !foundSections.has(s));
}