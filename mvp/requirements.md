# Requirements Specification: Resume-to-JD Scoring Service

## 1. Purpose and Product Boundary

This document defines the functional, technical, data, security, and operational requirements for the MVP described in `mission.md` and sequenced in `roadmap.md`.

The product is a deterministic resume-to-job-description matching estimate. It is not an official ATS implementation, a hiring decision, or a guarantee of interview selection.

## 2. Users and Use Cases

### Primary user — Candidate
- Submits a resume and a target JD.
- Reviews an overall score and category breakdown.
- Identifies matched and missing skills.
- Uses grounded suggestions to improve the resume truthfully.

### Secondary user — Developer/operator
- Integrates the scoring endpoint.
- Runs the same scoring service locally through the CLI.
- Evaluates changes using fixed fixtures and score versions.

## 3. Scope

### MVP must include
- TypeScript on Node.js LTS.
- Express `POST /score-resume` endpoint and `GET /health`.
- Text and Markdown resume/JD support.
- Allowlisted JSON resume support.
- `pdf_text` support for text already extracted from PDF.
- Optional CLI using the same application service.
- Deterministic parsing, matching, scoring, and suggestions.
- Versioned skill taxonomy, role-family mappings, and scoring rules.
- Empty, garbled, weak-JD, role-mismatch, and prompt-injection handling.
- Validation, size limits, safe errors, rate limiting, privacy-safe logging.
- Unit, integration, repeatability, and regression tests.

### Explicitly excluded from MVP
- Proprietary ATS reverse engineering or compatibility guarantees.
- Interview/hiring outcome prediction.
- Automatic resume rewriting or fabrication of qualifications.
- OCR for image-only/scanned PDFs.
- Accounts, history, payments, team workspaces, or analytics.
- LLM/embedding-generated numeric scoring.
- Custom model training.
- Mandatory database or document persistence.

## 4. Functional Requirements

### FR-01 — Request acceptance and validation
- The API shall accept a JSON request containing `resume` and `job_description`.
- Each document shall declare a supported format and content.
- Resume formats: `text`, `markdown`, `json`, `pdf_text`.
- JD formats: `text`, `markdown`.
- Missing fields, invalid formats, wrong data types, and malformed JSON shall be rejected with actionable validation errors.
- The API shall enforce configurable request-size limits.
- Validation shall distinguish invalid request structure from valid-but-unscoreable document content.

### FR-02 — Input normalization
- Normalize CRLF and CR to LF.
- Normalize repeated whitespace without destroying section and bullet boundaries.
- Remove Markdown presentation syntax for matching while retaining structural cues.
- Flatten JSON only through an explicit field allowlist and fixed field order.
- Ignore unknown JSON fields.
- Normalize case and punctuation consistently while retaining source provenance for evidence references.
- Never execute, evaluate, or interpret document content as code or instructions.

### FR-03 — Resume parsing
- Detect common sections including Summary/Profile, Skills, Experience/Employment, Projects, Education, and Certifications.
- Extract recognized skills using the versioned taxonomy and aliases.
- Retain section and source references for evidence.
- Identify empty, very short, garbled, and low-quality extraction cases using configurable heuristics.
- Avoid treating a missing Projects heading as proof that no relevant project experience exists.

### FR-04 — Job description parsing
- Detect title and common sections such as Responsibilities, Requirements, Qualifications, Preferred, and About the Role.
- Extract recognized skills and classify them as required, preferred, or unclassified.
- Use explicit headings and wording where possible; do not guess when classification is ambiguous.
- Extract responsibility phrases and role-family signals deterministically.
- Expose JD extraction quality and insufficient-signal conditions.

### FR-05 — Deterministic score calculation
For scoreable inputs, the system shall calculate an integer score from 0 through 100 using these fixed component maxima:

| Component | Maximum |
|---|---:|
| Skills and keyword match | 50 |
| Experience and project alignment | 30 |
| Structure and clarity | 20 |
| **Total** | **100** |

Starting sub-rules:
- Skills: required weight 2; preferred and unclassified weight 1.
- Experience/project: role-title alignment 10; responsibility evidence 10; project alignment 10.
- Structure/clarity: recognizable sections 8; organization/readability 6; parse quality 6.

The exact formula, rounding, thresholds, and edge-case policy shall be centralized in versioned configuration. Component scores shall be bounded and sum exactly to `ats_score`. No LLM, randomness, current time, or network service may influence numeric scoring.

### FR-06 — Match details
- Return `matched_skills` and `missing_skills`.
- Skill matching shall use canonical names and aliases with token/phrase boundaries.
- Each match should retain evidence provenance internally and expose safe, useful evidence where included in the response.
- Suspicious lines shall not count as evidence.
- Unrecognized JD terms shall be treated as extraction limitations, not fabricated skills.

### FR-07 — Suggestions
- Return an ordered `actionable_suggestions` list.
- Each suggestion shall identify a priority, category, issue, action, and evidence/reference where available.
- Suggestions shall be based only on missing JD requirements or evidence actually present in the resume.
- Suggestions shall not invent candidate skills, employment, metrics, credentials, or achievements.
- Advice for a missing skill must be conditional and truthful (e.g. add an example only if the candidate has genuinely used it).
- Ordering and deduplication shall be deterministic.

### FR-08 — Domain statuses and edge cases
- Empty/nearly empty resume: `scoreable: false`, explicit invalid/empty status, and `ats_score: 0` only as a documented sentinel.
- Garbled/non-text resume: `scoreable: false` with parsing warning.
- Insufficient JD signal: explicit status; do not imply poor candidate fit when the JD could not be parsed.
- Role mismatch: calculate the normal deterministic score, set `status: "role_mismatch"` when configured threshold is met, and explain the mismatch.
- Prompt-injection-like lines: flag and exclude from evidence matching.
- Valid request with a domain-level non-scoreable result shall return HTTP 200 with an explicit status, not a misleading successful score.

### FR-09 — HTTP interface
- `POST /score-resume`: validate, normalize, parse, score, generate suggestions, validate response, and return JSON.
- `GET /health`: return minimal health status only.
- Use centralized error handling and request IDs.
- Return `400` for malformed/structurally invalid requests, `413` for oversized input, `415` for unsupported media type/format, `429` for rate limiting, and generic `500` for unexpected errors.
- Never return stack traces or raw document contents in errors.

### FR-10 — CLI interface
- Provide a command accepting resume and JD file paths.
- Provide JSON output suitable for scripts.
- Read files only in the CLI adapter; invoke the same application service as the API.
- Write result JSON to stdout and diagnostics to stderr.
- Do not duplicate scoring logic.

### FR-11 — Configuration and versioning
- Centralize scoring weights, thresholds, taxonomy version, role-family data, and score version.
- Initial score version may be `1.0.0`.
- Any change that can alter score output shall increment `score_version` and update golden fixtures.
- Environment configuration shall be validated at startup.

## 5. Non-Functional Requirements

### NFR-01 Determinism
Identical normalized inputs, taxonomy, role mappings, and scoring configuration must produce identical stable result fields.

### NFR-02 Explainability
Every component and suggestion must be traceable to documented rules and source evidence.

### NFR-03 Performance
The text-only MVP shall not make external model calls. Establish latency and throughput targets after benchmarking representative input sizes.

### NFR-04 Reliability
Expected parsing failures shall become explicit statuses/warnings. Unexpected exceptions shall be safely mapped and logged without sensitive payloads.

### NFR-05 Security
- Treat all document content as untrusted data.
- Apply request-size and rate limits.
- Do not use shell execution, dynamic evaluation, unsafe template rendering, or SQL interpolation on input content.
- If a future LLM is enabled, pass only minimal delimited untrusted data, disable tools, validate output, and reject model-proposed scores.

### NFR-06 Privacy
- Do not persist resumes/JDs by default.
- Do not log raw document text, email addresses, phone numbers, or extracted evidence by default.
- Use HTTPS in production and keep secrets out of source control.

### NFR-07 Maintainability
Keep transport, parsing, domain scoring, and infrastructure concerns separate.

### NFR-08 Testability
Inject configuration and keep scoring pure so it can be tested without network access or external services.

## 6. API Contract

### Request example

```json
{
  "resume": {
    "format": "markdown",
    "content": "# Candidate\\n\\n## Skills\\nTypeScript, Node.js"
  },
  "job_description": {
    "format": "text",
    "content": "Looking for a TypeScript developer..."
  }
}
```

### Response contract (conceptual)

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
      "matched_count": 5,
      "required_count": 6,
      "preferred_count": 2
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
      "sections_found": ["summary", "skills", "experience", "projects", "education"],
      "notes": []
    }
  },
  "matched_skills": ["TypeScript", "Node.js"],
  "missing_skills": ["Redis"],
  "actionable_suggestions": [],
  "warnings": [],
  "security_flags": []
}
```

The sample values are illustrative, not expected outputs for arbitrary input. The production schema must define stable enums and required fields for all statuses.

## 7. Status and Error Semantics

| Condition | HTTP | Domain status / behavior |
|---|---:|---|
| Valid scoreable request | 200 | `scored` |
| Valid request, empty/garbled resume | 200 | Non-scoreable; `ats_score: 0` sentinel |
| Valid request, insufficient JD signal | 200 | `insufficient_jd_signal` |
| Valid request, role mismatch | 200 | `role_mismatch`, normal score formula retained |
| Invalid request body/schema | 400 | Validation error |
| Payload exceeds limit | 413 | Request too large |
| Unsupported content type/format | 415 | Unsupported media |
| Rate limit exceeded | 429 | Rate limited |
| Unexpected server failure | 500 | Generic safe error |

## 8. Configuration and Initial Defaults

```ts
export const scoringConfig = {
  scoreVersion: "1.0.0",
  weights: {
    skills: 50,
    experienceProjectAlignment: 30,
    structureClarity: 20
  },
  skills: {
    requiredWeight: 2,
    preferredWeight: 1,
    unclassifiedWeight: 1
  },
  thresholds: {
    minResumeTokens: 30,
    minJdRecognizedSkills: 1,
    roleMismatchMaxAlignment: 2
  }
} as const;
```

These are starting values requiring calibration. Do not present them as empirically validated or universal ATS rules.

## 9. Definition of Ready

A milestone task is ready when:
- Its expected behavior and owning module are clear.
- Input/output types and dependencies are identified.
- Relevant fixtures or acceptance examples are defined.
- Score-affecting changes identify whether a version bump is required.

## 10. Definition of Done

A requirement is done when:
- Implementation is typed and reviewed.
- Relevant unit/integration tests pass.
- Negative and edge cases are covered.
- API/CLI contracts remain aligned.
- No raw document content is added to logs.
- Documentation and golden fixtures are updated where behavior changes.
