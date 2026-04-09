# QuestionIQ Workspace

## Overview

QuestionIQ is a production-ready full-stack web application for analyzing question papers and identifying repeated/similar questions across documents.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **Frontend**: React + Vite + Tailwind CSS (artifacts/questioniq, at /)
- **API framework**: Express 5 (artifacts/api-server, at /api)
- **Database**: PostgreSQL + Drizzle ORM
- **Auth**: JWT (jsonwebtoken + bcryptjs)
- **File upload**: multer (multipart/form-data)
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)

## Architecture

### Frontend (artifacts/questioniq)
- React + Wouter routing
- JWT stored in localStorage (`questioniq_token`)
- Auth injected via `setAuthTokenGetter` from `@workspace/api-client-react`
- Pages: Login, Register, Dashboard, Documents, Document Detail, Upload, Analysis, Export

### Backend (artifacts/api-server)
- Auth routes: POST /api/auth/register, /api/auth/login, GET /api/auth/me
- Document routes: GET/POST /api/documents, GET/DELETE /api/documents/:id, POST /api/documents/:id/process
- Question routes: GET /api/questions (filterable by documentId, search)
- Analysis routes: POST /api/analysis/run, GET /api/analysis/groups
- Dashboard routes: GET /api/dashboard/stats, GET /api/dashboard/activity
- Export routes: POST /api/export/pdf, POST /api/export/excel

### Database Schema (lib/db/src/schema/)
- users: id, name, email, password_hash, timestamps
- documents: id, userId, name, fileName, fileType, filePath, status, pageCount, questionCount, errorMessage, timestamps
- questions: id, documentId, text, questionNumber, pageNumber, marks, embeddingJson, createdAt
- similarity_results: id, questionId1, questionId2, similarity, type, userId, createdAt

### Similarity Analysis (artifacts/api-server/src/lib/similarity.ts)
- **Hybrid formula (adaptive)**:
  - When BOTH questions have zero concept taxonomy matches (non-Python/general domain): **65% cosine + 35% char-trigram** (domain-agnostic)
  - When at least one question has concept matches (Python domain): **40% cosine + 20% trigram + 40% concept Jaccard** (domain-specific)
- **Python concept taxonomy**: 11 categories (CONTROL_FLOW, LISTS, DICTIONARIES, TUPLES, STRINGS, FUNCTIONS, OOP, EXCEPTIONS, FILE_IO, SCOPE, MODULES) with verified Porter-stemmed keywords
- **Default threshold**: 45% (allows topical similarity detection); slider allows 30-99%
- **Types**: "exact" (identical normalized text) or "similar" (hybrid sim >= threshold)
- **Key design decisions**:
  - Python keywords (while, for, if, elif) NOT in academic stopwords — they carry topic meaning
  - Adaptive weights ensure algorithm works correctly for any subject (Math, Physics, History, etc.)

### AI Analysis Routes (artifacts/api-server/src/routes/aiAnalysis.ts)
- POST /api/analysis/ai-extract — structured question extraction
- POST /api/analysis/ai-repeats — finds repeated/near-identical questions
- POST /api/analysis/ai-topics — groups questions by topic/concept
- POST /api/analysis/ai-studyreport — comprehensive 5-section student study report
- POST /api/analysis/ai-difficulty — classifies each question by difficulty (Easy/Medium/Hard)
- POST /api/analysis/ai-predict — predicts likely exam questions
- POST /api/analysis/ai-checklist — generates must-practice checklist with "- [ ]" checkbox format
- POST /api/analysis/ai-reviseplan — generates week-by-week revision plan with "- [ ]" checkbox format
- All routes use SSE streaming with gpt-5.2
- Study report prompt explicitly blocks AI from adding follow-up offers ("If you want I can also…")
- Checklist and revision plan use "- [ ]" format rendered as interactive checkboxes with progress bar

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks from OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/api-server run dev` — run API server locally
- `pnpm --filter @workspace/questioniq run dev` — run frontend locally

## File Upload
Uploaded files are stored in /uploads directory (local fallback from AWS S3). Max size: 50MB. Supported types: PDF, PNG, JPG, JPEG, TIFF, BMP.
