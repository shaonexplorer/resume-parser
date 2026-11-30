/**
 * Skill alias normalization and evidence verification.
 * - canon(): maps aliases to canonical skill names
 * - verifySkills(): drops skills whose evidence quote isn't in the resume
 */

// Alias map: canonical -> [aliases]
const ALIASES: Record<string, string[]> = {
  javascript: ['js', 'ecmascript', 'es6'],
  typescript: ['ts'],
  react: ['react.js', 'reactjs'],
  'node.js': ['node', 'nodejs'],
  postgresql: ['postgres', 'psql'],
  mongodb: ['mongo'],
  'next.js': ['nextjs', 'next'],
  express: ['express.js', 'expressjs'],
  python: ['py'],
  'c#': ['csharp', 'dotnet'],
  '.net': ['dotnet', 'asp.net', 'aspnet'],
  aws: ['amazon web services'],
  gcp: ['google cloud platform', 'google cloud'],
  kubernetes: ['k8s', 'kube'],
  ci_cd: ['ci/cd', 'continuous integration', 'continuous deployment', 'github actions', 'gitlab ci', 'jenkins'],
  rest_api: ['rest', 'restful', 'restful api'],
  graphql: ['graph ql'],
  ml_ai: ['machine learning', 'ml', 'ai', 'artificial intelligence', 'deep learning'],
  data_structures: ['data structures', 'algorithms', 'algo'],
  // Add more as needed
};

// Build canonical lookup map
const toCanon = new Map<string, string>();
for (const [canonical, aliases] of Object.entries(ALIASES)) {
  toCanon.set(canonical.toLowerCase().trim(), canonical);
  for (const alias of aliases) {
    toCanon.set(alias.toLowerCase().trim(), canonical);
  }
}

/**
 * Normalize a skill name to its canonical form.
 * Unknown skills are returned as-is (lowercased).
 */
export function canon(skill: string): string {
  const key = skill.toLowerCase().trim();
  return toCanon.get(key) ?? key;
}

/**
 * Normalize an array of skill names.
 */
export function canonArray(skills: string[]): string[] {
  return [...new Set(skills.map(canon))];
}

/**
 * Verify that each skill's evidence quote actually exists in the resume text.
 * Drops skills with hallucinated/missing evidence.
 */
export function verifySkills(
  resumeText: string,
  skills: Array<{ name: string; evidence: string; in_experience_or_projects: boolean }>
): Array<{ name: string; evidence: string; in_experience_or_projects: boolean }> {
  // Normalize text for fuzzy matching: lowercase, collapse whitespace
  const squash = (s: string) => s.toLowerCase().replace(/\s+/g, ' ');
  const hay = squash(resumeText);

  return skills.filter((s) => hay.includes(squash(s.evidence)));
}

/**
 * Verify skills from LLM extraction output.
 */
export function verifyResumeSkills(
  resumeText: string,
  resumeExtract: { skills: Array<{ name: string; evidence: string; in_experience_or_projects: boolean }> }
): Array<{ name: string; evidence: string; in_experience_or_projects: boolean }> {
  return verifySkills(resumeText, resumeExtract.skills);
}