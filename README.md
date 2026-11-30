# Resume-to-JD Scoring Service

A deterministic, privacy-respecting resume-to-job-description matching service that provides explainable ATS-readiness scores. Uses **LangChain + OpenRouter for LLM-powered extraction** (mandatory) combined with a **pure rule-based deterministic scoring engine**.

## Features

- **LLM-Powered Extraction (Mandatory)**: Uses OpenRouter via LangChain for structured extraction of skills, roles, and experience from both resume and JD. No extraction = no score.
- **Deterministic Scoring**: Same inputs + same configuration = identical results every time. Scoring is 100% rule-based with no LLM involvement.
- **Evidence Verification**: Every LLM-extracted skill must have verbatim evidence in the resume. Hallucinated skills are dropped automatically.
- **Explainable Results**: Breakdown by skills (50), experience (30), structure (20)
- **Multiple Formats**: Text, Markdown, JSON, and PDF (via multipart upload or extracted text)
- **Security**: Prompt injection detection and exclusion from evidence
- **Privacy-First**: No persistence, no raw content logging, PII redaction
- **Dual Interface**: REST API (`POST /score-resume`) and CLI (`npm run score`)
- **Grounded Suggestions**: LLM generates actionable improvements validated against resume text; falls back to code-generated suggestions if validation fails

## Quick Start

### Prerequisites

- Node.js >= 20.0.0
- OpenRouter API key (required - get one at https://openrouter.ai/)

### Installation

```bash
npm install
cp .env.example .env
# Edit .env and add your OPENROUTER_API_KEY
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
# Score resume against JD (markdown files)
npm run score -- --resume ./resume.md --jd ./job-description.txt

# JSON output (default)
npm run score -- --resume ./resume.md --jd ./jd.txt --format json

# Different resume formats
npm run score -- --resume ./resume.json --jd ./jd.txt --resume-format json
npm run score -- --resume ./resume.txt --jd ./jd.md --resume-format text --jd-format markdown

# PDF upload (via multipart - use API directly) or pre-extracted PDF text
npm run score -- --resume ./resume.txt --jd ./jd.txt --resume-format pdf_text

# Pretty print
npm run score -- --resume ./resume.md --jd ./jd.txt --pretty
```

## API Endpoints

### POST /score-resume

Score a resume against a job description. Supports both JSON body and multipart/form-data with PDF file upload.

#### JSON Request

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

#### Multipart/Form-Data Request (PDF Upload)

```bash
curl -X POST http://localhost:4000/score-resume \
  -F "resume=@resume.pdf" \
  -F "job_description_content=# Senior Developer\n## Requirements\n- TypeScript (required)"
```

#### Response

```json
{
  "ats_score": 76,
  "breakdown": {
    "skills_match": { "score": 40.0, "max": 50 },
    "experience_alignment": { "score": 22.0, "max": 30 },
    "structure_clarity": { "score": 14.0, "max": 20 }
  },
  "matched_skills": ["TypeScript", "React", "Node.js"],
  "missing_skills": ["PostgreSQL"],
  "actionable_suggestions": [
    {
      "suggestion": "Add evidence of \"PostgreSQL\" to your resume if you have experience with it; otherwise consider a small project to gain familiarity.",
      "resume_reference": "skills"
    }
  ],
  "warnings": [],
  "status": "ok"
}
```

**Response fields:**
- `ats_score`: Total score 0-100
- `breakdown`: Three categories with score and max
- `matched_skills`: Skills found in both resume and JD
- `missing_skills`: Required skills from JD not found in resume
- `actionable_suggestions`: Up to 6 grounded improvement suggestions
- `warnings`: Non-blocking issues (e.g., prompt injection detected, role mismatch)
- `status`: One of `ok`, `rejected_input`, `role_mismatch`, `integrity_flag`, `extraction_failed`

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

| Format | Resume | Job Description | Notes |
|--------|--------|-----------------|-------|
| `text` | ✓ | ✓ | Plain text |
| `markdown` | ✓ | ✓ | Default |
| `json` | ✓ | ✗ | JSON Resume schema |
| `pdf_text` | ✓ | ✗ | Pre-extracted PDF text |
| `pdf` (file) | ✓ | ✗ | Multipart upload only |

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

## Architecture

```
Input → Normalize → Preflight → LLM Extraction → Evidence Verification → Deterministic Scoring → Grounded Suggestions → Validated Output
```

### 1. Normalize
- Text cleaning, Unicode normalization
- JSON Resume → flat text conversion

### 2. Preflight (Cheap, Before LLM)
- Rejects empty/short (<50 words), garbled, or repetitive resumes
- Detects and strips prompt injection patterns
- Validates JD minimum length (20 words)

### 3. LLM Extraction (Parallel, Mandatory)
- **JD Extraction**: role_family, required_skills, preferred_skills, min_years_experience
- **Resume Extraction**: role_family, total_years_experience, skills[] (with evidence quotes), sections_present
- Uses OpenRouter via LangChain ChatOpenAI (configurable model, default: `openai/gpt-4o-mini`)
- Temperature 0, structured output (Zod schemas), system guard against injection
- 30s timeout (configurable via `LLM_TIMEOUT_MS`)

### 4. Evidence Verification
- Every LLM-extracted skill must have `evidence` as verbatim substring (≤150 chars) of resume
- Skills without matching evidence are dropped (kills hallucination)
- `in_experience_or_projects` flag indicates skill appears in job/project description vs. skills list

### 5. Deterministic Scoring (Pure Function, No LLM)
**Total: 100 points**

| Category | Max | Calculation |
|----------|-----|-------------|
| **Skills Match** | 50 | `40 × required_coverage + 10 × preferred_coverage` |
| **Experience Alignment** | 30 | Role match (12/6/0) + Years (10) + Applied skills (8) |
| **Structure & Clarity** | 20 | Sections (9) + Contact (3) + Bullets (3) + Metrics (3) + Length (2) |

**Role Mismatch Cap**: If role_score=0 AND required_coverage < 25%, total capped at 35 with `status: "role_mismatch"`

### 6. Grounded Suggestions
- LLM generates suggestions targeting missing skills, weak bullets, missing metrics, structure gaps
- Each suggestion validated: `resume_reference` must be verbatim resume substring OR valid section name
- Fallback to code-generated suggestions if <2 valid LLM suggestions
- Max 6 suggestions

## Edge Cases Handled

| Case | Status | Behavior |
|------|--------|----------|
| Empty/near-empty resume | `rejected_input` | `ats_score: 0`, immediate rejection |
| Garbled/unparseable resume | `rejected_input` | `ats_score: 0`, alpha ratio < 0.5 |
| Repetitive/garbage text | `rejected_input` | `ats_score: 0`, unique word ratio < 0.2 |
| Weak/insufficient JD | `rejected_input` | `ats_score: 0`, < 20 words |
| Role mismatch | `role_mismatch` | Normal score but capped at 35, explicit status |
| Prompt injection | `integrity_flag` | Flagged, injected lines stripped, warning added |
| LLM extraction failure | `extraction_failed` | `ats_score: 0`, timeout/model error detected |

## Configuration

### Environment Variables (see `.env.example`)

| Variable | Default | Description |
|----------|---------|-------------|
| `NODE_ENV` | `development` | Environment |
| `PORT` | `4000` | HTTP port |
| `MAX_REQUEST_BYTES` | `1048576` | Max request size (1MB) |
| `RATE_LIMIT_WINDOW_MS` | `60000` | Rate limit window |
| `RATE_LIMIT_MAX_REQUESTS` | `30` | Max requests per window |
| `LOG_LEVEL` | `info` | Log level (debug, info, warn, error) |
| `OPENROUTER_API_KEY` | **required** | OpenRouter API key |
| `OPENROUTER_MODEL` | `openai/gpt-4o-mini` | OpenRouter model (must support structured output) |
| `LLM_TIMEOUT_MS` | `30000` | LLM call timeout in ms |

### Skill Aliases (`src/skills.ts`)

Canonical skill names with common aliases (e.g., `javascript` ← `js`, `ecmascript`, `es6`). Extend as needed.

### Role Families (`src/schemas.ts`)

24 role families: `frontend`, `backend`, `fullstack`, `mobile`, `data`, `ml_ai`, `devops`, `qa`, `design`, `product`, `sales_marketing`, `other`, etc.

### Adjacent Role Mapping (`src/score.ts`)

Partial role alignment scores (e.g., `fullstack` adjacent to `frontend` and `backend` = 6/12 points).

## Testing

```bash
npm run test              # All tests
npm run test:watch        # Watch mode
npm run test:coverage     # Coverage report
npm run test:unit         # Unit tests only
npm run test:integration  # Integration tests only
npm run test:repeatability # Determinism/repeatability tests
```

### Test Structure

```
tests/
├── fixtures/                 # Test input fixtures (resume + JD pairs)
├── golden/                   # Golden expected outputs
├── unit/                     # Unit tests per module
├── integration/              # API integration tests
├── repeatability.test.ts     # Determinism tests
└── test-fixtures.ts          # Fixture loader
```

## Project Structure

```
src/
├── app.ts                    # Express app factory
├── server.ts                 # HTTP server entry
├── cli.ts                    # CLI entry point
├── config/
│   └── env.ts               # Environment config
├── domain/
│   └── types.ts             # Domain types (legacy)
├── http/
│   ├── routes/
│   │   └── score-resume.route.ts
│   └── middleware/
│       ├── error-handler.ts
│       └── request-limits.ts
├── infrastructure/
│   ├── logger.ts            # Privacy-safe logging (Pino)
│   └── pdf-text-extractor.ts
├── parsing/
│   ├── normalize-text.ts    # Text normalization
│   ├── injection-detector.ts
│   ├── parse-resume.ts      # Legacy parser (unused)
│   └── parse-job-description.ts
├── shared/
│   ├── schemas.ts           # Zod schemas (legacy)
│   └── errors.ts            # Error classes
├── pipeline.ts              # Main pipeline orchestration
├── extract.ts               # LLM extraction chains (JD + Resume)
├── score.ts                 # Deterministic scoring (pure)
├── suggest.ts               # Grounded suggestions + validation
├── preflight.ts             # Pre-LLM input validation
├── skills.ts                # Skill alias normalization & verification
├── normalize.ts             # Text/JSON normalization
├── llm.ts                   # OpenRouter/LangChain client
├── schemas.ts               # Zod schemas for extraction & results
└── preflight.ts             # Preflight checks

data/
├── skills.json              # (unused - aliases in skills.ts)
├── role-families.json       # (unused - in schemas.ts)
└── scoring-rules.json       # (unused - rules in score.ts)
```

**Note**: The `data/` JSON files are legacy; current config lives in TypeScript modules.

## Versioning

Any change affecting score output MUST:
1. Increment version in `package.json` and `src/schemas.ts` if schema changes
2. Update golden test fixtures
3. Document rationale in release notes

## Requirements

- **OpenRouter API Key** (mandatory) - Get at https://openrouter.ai/
- Node.js >= 20.0.0
- The default model `openai/gpt-4o-mini` supports structured output via tool calling

## Limitations

- Not a proprietary ATS implementation
- No hiring outcome prediction
- No resume rewriting or fabrication
- No OCR for scanned PDFs (requires selectable text)
- English-centric skill taxonomy and role families
- Heuristic-based scoring, not ML-based
- Requires LLM API for extraction (no offline mode)

## License

MIT