/**
 * Shared test fixtures for unit and integration tests.
 */

export const testTaxonomy = {
  version: '1.0.0',
  skills: {
    'TypeScript': ['typescript', 'ts'],
    'JavaScript': ['javascript', 'js'],
    'React': ['react', 'reactjs'],
    'Node.js': ['node', 'nodejs'],
    'PostgreSQL': ['postgresql', 'postgres'],
    'Python': ['python', 'py'],
    'Redis': ['redis'],
    'Docker': ['docker'],
    'AWS': ['aws', 'amazon web services'],
    'Kubernetes': ['kubernetes', 'k8s'],
    'Go': ['go', 'golang'],
    'Rust': ['rust'],
  }
};

export const testRoleFamilies = {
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