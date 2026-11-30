# Resume-to-JD Scoring Service

A deterministic, privacy-respecting resume-to-job-description matching service that provides explainable ATS-readiness scores.

## Features

- **Deterministic Scoring**: Same inputs + same configuration = identical results every time
- **No LLM Dependency**: Pure rule-based engine, no external API calls for scoring
- **Explainable Results**: Breakdown by skills (50), experience (30), structure (20)
- **Multiple Formats**: Text, Markdown, JSON, and extracted PDF text
- **Security**: Prompt injection detection and exclusion from evidence
- **Privacy-First**: No persistence, no raw content logging, PII redaction
- **Dual Interface**: REST API (`POST /score-resume`) and CLI

## Quick Start

### Installation

```bash
npm install
npm run build
```

### Development

```bash
npm run dev          # Start dev server with hot reload
npm run test         # Run all tests
npm run test:watch   # Watch mode
npm run lint         # Lint code
npm run format       # Format code
```

### API Server

```bash
npm start            # Start production server
# Server runs on http://localhost:4000
```

### CLI Usage

```bash
# Score resume against JD
npm run score -- --resume ./resume.md --jd ./job-description.txt

# JSON output (default)
npm run score -- --resume ./resume.md --jd ./jd.txt --format json

# Different formats
npm run score -- --resume ./resume.json --jd ./jd.txt --resume-format json
npm run score -- --resume ./resume.txt --jd ./jd.md --resume-format text --jd-format markdown
```

## API Endpoints

### POST /score-resume

Score a resume against a job description.

**Request:**
```json
{
  "resume": {
    "format": "markdown",
    "content": "# Jane Doe\n## Skills\nTypeScript, React, Node.js"
  },
  "job_description": {
    "format": "markdown",
    "content": "# Senior Developer\n## Requirements\n- TypeScript (required)\n- React (required)"
  }
}
```

**Response:**
```json
{
  "score_version": "1.0.0",
  "scoreable": true,
  "status": "scored",
  "ats_score": 76,
  "breakdown": {
    "skills_match": {
      "score": 40,
      "max_score": 50,
      "matched_count": 3,
      "required_count": 2,
      "preferred_count": 1
    },
    "experience_project_alignment": {
      "score": 22,
      "max_score": 30,
      "role_title_alignment": 8,
      "responsibility_evidence": 7,
      "project_alignment": 7
    },
    "structure_clarity": {
      "score": 14,
      "max_score": 20,
      "sections_found": ["summary", "skills", "experience", "education"],
      "notes": []
    }
  },
  "matched_skills": ["TypeScript", "React", "Node.js"],
  "missing_skills": ["PostgreSQL"],
  "actionable_suggestions": [
    {
      "priority": "high",
      "category": "skills_match",
      "issue": "The JD requires \"PostgreSQL\" but no supporting evidence was found.",
      "action": "Add a relevant PostgreSQL example only if you have genuinely used it; otherwise, consider a project to gain experience.",
      "evidence": {
        "source": "job_description",
        "reference": "\"PostgreSQL\" appears in the requirements section (required)."
      },
      "ruleId": "missing_required_skill"
    }
  ],
  "warnings": [],
  "security_flags": []
}
```

### GET /health

Health check endpoint.

**Response:**
```json
{
  "status": "ok",
  "version": "1.0.0",
  "uptime": 123.45
}
```

## Supported Formats

| Format | Resume | Job Description |
|--------|--------|-----------------|
| `text` | ✓ | ✓ |
| `markdown` | ✓ | ✓ |
| `json` | ✓ | ✗ |
| `pdf_text` | ✓ | ✗ |

### JSON Resume Schema

```json
{
  "name": "Jane Doe",
  "label": "Full Stack Developer",
  "summary": "Experienced developer...",
  "skills": ["TypeScript", "React", "Node.js"],
  "experience": [
    {
      "name": "Company",
      "position": "Developer",
      "startDate": "2020-01",
      "endDate": "present",
      "summary": "Built applications",
      "highlights": ["Achievement 1", "Achievement 2"]
    }
  ],
  "projects": [
    {
      "name": "Project",
      "description": "Description",
      "keywords": ["TypeScript", "React"]
    }
  ],
  "education": [
    {
      "institution": "University",
      "area": "Computer Science",
      "studyType": "Bachelor",
      "startDate": "2016",
      "endDate": "2020"
    }
  ],
  "certifications": [
    {
      "name": "AWS Certified",
      "date": "2023-01",
      "issuer": "Amazon"
    }
  ]
}
```

## Scoring Model

### Skills & Keywords (50 points)
- Required skills: weight 2.0
- Preferred skills: weight 1.0
- Unclassified: weight 1.0
- Formula: `50 * (sum of matched weights / sum of all JD skill weights)`

### Experience & Project Alignment (30 points)
- Role-title alignment: 10 points
- Responsibility evidence: 10 points
- Project alignment: 10 points

### Structure & Clarity (20 points)
- Recognizable sections: 8 points
- Organization & readability: 6 points
- Parse quality: 6 points

## Edge Cases Handled

| Case | Status | Behavior |
|------|--------|----------|
| Empty/near-empty resume | `invalid_resume` | `scoreable: false`, `ats_score: 0` |
| Garbled/unparseable resume | `invalid_resume` | `scoreable: false`, parsing warning |
| Weak/insufficient JD | `insufficient_jd_signal` | `scoreable: false`, no confident match claim |
| Role mismatch | `role_mismatch` | Normal score + explicit status |
| Prompt injection | `scored` (if parseable) | Flagged, excluded from evidence |

## Configuration

Environment variables (see `.env.example`):

| Variable | Default | Description |
|----------|---------|-------------|
| `NODE_ENV` | `development` | Environment |
| `PORT` | `4000` | HTTP port |
| `MAX_REQUEST_BYTES` | `1048576` | Max request size (1MB) |
| `RATE_LIMIT_WINDOW_MS` | `60000` | Rate limit window |
| `RATE_LIMIT_MAX_REQUESTS` | `30` | Max requests per window |
| `LOG_LEVEL` | `info` | Log level |

Scoring configuration in `src/config/scoring.config.ts`:
- Weights and thresholds
- Skill taxonomy and aliases
- Role family mappings
- Injection detection patterns

## Testing

```bash
npm run test              # All tests
npm run test:watch        # Watch mode
npm run test:coverage     # Coverage report
npm run test:unit         # Unit tests only
npm run test:integration  # Integration tests only
npm run test:repeatability # Repeatability tests
```

## Project Structure

```
src/
├── app.ts                    # Express app factory
├── server.ts                 # HTTP server entry
├── cli.ts                    # CLI entry point
├── config/
│   ├── env.ts               # Environment config
│   └── scoring.config.ts    # Scoring configuration
├── domain/
│   ├── types.ts             # Domain types
│   ├── score-resume.ts      # Main scoring orchestrator
│   ├── scoring/
│   │   ├── skills.scorer.ts
│   │   ├── experience.scorer.ts
│   │   └── structure.scorer.ts
│   └── suggestions/
│       └── suggestion-generator.ts
├── parsing/
│   ├── normalize-text.ts    # Text normalization
│   ├── parse-resume.ts      # Resume parsing
│   ├── parse-job-description.ts
│   ├── section-detector.ts  # Section detection
│   ├── skill-extractor.ts   # Skill extraction
│   ├── role-extractor.ts    # Role family extraction
│   └── injection-detector.ts
├── infrastructure/
│   ├── logger.ts            # Privacy-safe logging
│   └── pdf-text-extractor.ts
├── http/
│   ├── routes/
│   │   └── score-resume.route.ts
│   └── middleware/
│       ├── error-handler.ts
│       └── request-limits.ts
└── shared/
    ├── schemas.ts           # Zod schemas
    └── errors.ts            # Error classes

data/
├── skills.json              # Skill taxonomy
├── role-families.json       # Role family mappings
└── scoring-rules.json       # Scoring rules

tests/
├── fixtures/                # Test input fixtures
├── golden/                  # Golden expected outputs
├── unit/                    # Unit tests
├── integration/             # Integration tests
└── repeatability.test.ts    # Determinism tests
```

## Versioning

Any change affecting score output MUST:
1. Increment `scoreVersion` in `scoring.config.ts`
2. Update golden test fixtures
3. Document rationale in release notes

## Limitations

- Not a proprietary ATS implementation
- No hiring outcome prediction
- No resume rewriting or fabrication
- No OCR for scanned PDFs
- English-centric skill taxonomy
- Heuristic-based, not ML-based

## License

MIT