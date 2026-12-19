# BriefReady — AI-Powered Project Discovery & Requirement Clarification Platform

**Tagline:** *From vague ideas to clear project briefs.*  
**Team:** Team ZAN (Zoya Alina Jalal, Zulekha Zeeshan, Nida Arfa)  
**Live App:** https://briefready-kf2d.onrender.com

BriefReady bridges the communication gap between non-technical clients and software developers. Clients can explore an idea through guided questions in simple terms, while freelancers and developers can paste a messy message, upload a PDF/Word brief, or pull benchmarks from a reference website URL — and immediately see what is **Confirmed** (backed by exact verbatim wording), **Unclear**, and **Missing**, alongside an interactive **Visual Project Map**, **Shareable Client Review Links with Mutual Sign-Off**, **Branded PDF Export**, and **Before-vs-After Version Diffing**.

---

## Shipped Features (Round 3 — Final Product)

### 1. Guided Project Discovery (`/discover`) — For Clients
- 7-step guided questionnaire in simple terms for non-technical clients.
- **Category-adaptive questioning:** Step 3 adapts dynamically to 7 project categories (Online Store, Portfolio, Booking Platform, Business Website, Internal Dashboard, Mobile/Web App, Other).
- **"I'm not sure" helper:** Explains questions in simple terms, provides clickable everyday examples, and tracks skipped decisions transparently.
- **Optional AI feature suggestions** (`POST /api/discovery/suggestions`): Tailored feature cards where users explicitly **Accept**, **Edit**, or **Reject** each suggestion (plus add custom features).
- **Live Visual Style Picker (Round 3 Improvement #1):** Choosing vague design terms (*Modern*, *Simple*, *Attractive*, *Professional*, *User-friendly*) shows interactive mini-UI browser & colour-palette preview cards so clients click concrete visual styles instead of guessing through text alone.
- **Editable description & Analyser handoff** (`POST /api/discovery/generate` → `POST /api/analyse`): Drafts an editable project description and opens Brief Studio in **Client View**.

### 2. Multi-Source Requirement Analyser (`/analyse`) — Core Developer Workflow
- **Three input sources (Round 3 Improvement #3):**
  1. **Paste Text** (10–8,000 characters with frontend & backend Zod validation + 4 one-click sample requests)
  2. **Upload Document** (`POST /api/ingest/document` — extracts clean text from `.pdf`, `.docx`, `.txt`, and `.md` files up to 5 MB)
  3. **Reference Website URL** (`POST /api/ingest/url` — SSRF-safe public URL fetcher that extracts page title, headings, and content highlights as a benchmark)
- Uses the Google Gemini API (`@google/genai` Interactions API with structured JSON Schema output, `store: false` for privacy, `minimal`/`low` thinking latency, and instant 5-model failover across `gemini-3.5-flash-lite` → `gemini-3.1-flash-lite` → `gemini-3.6-flash` → `gemini-3.8-flash` → `gemini-4-hydrogen`).
- **Programmatic Backend Evidence Verification (`verificationService.js`):**
  - Verifies every evidence quote against the original text (exact, normalized, and ordered fragment matching) and automatically downgrades any unsupported `Confirmed` item out of Confirmed.
  - Deduplicates near-identical items via Jaccard similarity, detects scope-vs-timeline and simple-vs-complex contradictions, safeguards `Requested` vs. `Suggested` deliverables, ranks Clarification Questions strictly `HIGH → MEDIUM → LOW`, and guarantees a normalized `projectMap` (sitemap + user flow).
- Opens Brief Studio directly in **Developer View**.

### 3. Brief and Clarification Studio (`/studio` & `/review/:token`) — For Both Users
- **Interactive Visual Project Map (Round 3 Improvement #1):** Auto-generated clickable visual sitemap (Confirm/Include, Add, or Remove pages + screen element spotlight) and connected step-by-step **User Journey Flow** diagram.
- **Live Style Picker inside Unclear Items (Round 3 Improvement #1):** Design-related unclear terms include a one-click **Pick visual style** live preview gallery right inside the card.
- **Persistent Shareable Review Links & Mutual Sign-Off (Round 3 Improvement #2):**
  - Opt-in persistence via `POST /api/briefs/share`, `GET/PATCH/DELETE /api/briefs/:token`, and `POST /api/briefs/:token/signoff`.
  - Uses **Supabase PostgreSQL** (`backend/supabase/schema.sql`) when `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` are configured, with an automatic zero-config local persistent fallback store for effortless local cloning and testing.
  - Generates separate **Client Review Link** (`/review/:token?view=client`) and **Developer Review Link** (`/review/:token?view=developer`) with 7/14/30-day expiry, live **Save latest edits**, **Revoke link**, and **Client + Developer Mutual Sign-Off** (`In Review` → `Waiting on Client/Developer` → `Mutually Approved`).
- **Closed-Loop Inline Answering & Before-vs-After Version Diffing (Round 3 Improvement #3):** Answer items inline across Clarification Questions, Unclear Requirements, and Missing Information and click **Create updated brief** to re-run the verified pipeline, auto-save to any active share link, and inspect a live **Version Diff Panel** showing clarity progression, newly confirmed items, and resolved uncertainties.
- **Branded PDF Export & Live Copy (Round 3 Improvement #3):** Download a multi-page branded PDF brief (`jsPDF`, reflecting live edits, answers, visual map, version diff, and mutual sign-off) or copy any section / full brief to clipboard.
- **Distinct Client View & Developer View:** Client View explains everything in simple terms with friendly priority labels; Developer View shows the Verification & Scope Diagnostics Strip, verified quote badges, tech notes, contradictions, Technical Considerations, and Backend Verification Report.

---

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React 18 (Vite 6), Tailwind CSS 3, React Router 6, Lucide Icons, `jsPDF` |
| Backend | Node.js 20+ (ESM), Express 4, Helmet, CORS, Express Rate Limit, `multer`, `pdf-parse`, `mammoth` |
| AI | Google Gemini API (`@google/genai`, `gemini-3.5-flash-lite` primary + 5-model instant failover, `store: false`) |
| ML Classifier | Python 3 + `scikit-learn` (`TfidfVectorizer` + `LinearSVC`, two-stage `.joblib` pipelines invoked via Node `child_process`) |
| Persistence (Opt-In) | Supabase PostgreSQL REST API (`backend/supabase/schema.sql`) + automatic zero-config local file fallback |
| Validation & Testing | Zod + Node.js built-in test runner (`node --test`) |

---

## Local Setup & Running (Reproducible in 2 Minutes)

### Prerequisites
- Node.js 20+
- Python 3 with `scikit-learn` and `joblib` (for the two-stage ML requirement classifier; if unavailable, Gemini analysis continues normally)
- A Google Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey)

### 1. Install all dependencies
```bash
npm run install:all
```

### 2. Configure backend environment
```bash
cp backend/.env.example backend/.env
```
Edit `backend/.env` and set your `GEMINI_API_KEY`:
```env
GEMINI_API_KEY=your_real_gemini_api_key
GEMINI_MODEL=gemini-3.5-flash-lite
PORT=5000
FRONTEND_URL=http://localhost:5173

# Optional: enable hosted Supabase PostgreSQL for shareable review links
# (leave blank to use the built-in local persistent store automatically)
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
```

*(Optional Supabase setup: run [`backend/supabase/schema.sql`](backend/supabase/schema.sql) once in your Supabase SQL Editor and add `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` to `backend/.env` or Render Environment Variables.)*

### 3. Run in development
Terminal 1 (Backend):
```bash
npm run dev:backend
```
Terminal 2 (Frontend):
```bash
npm run dev:frontend
```
Open `http://localhost:5173`.

### 4. Run production single-server build
```bash
npm run build
npm start
```
Open `http://localhost:5000` (Express serves both `/api/*` and the built React SPA).

### 5. Run automated backend tests
```bash
npm run test:backend
```

---

## AIML Extension: Two-Stage Software Requirement Classification

BriefReady includes a supervised two-stage NLP/ML requirement classifier trained offline and integrated additively into the Express backend without altering the UI, evidence verification, or clarity/ambiguity analysis.

### Architecture & Separation of Concerns
1. **Stage 1 (Binary Classification):** Classifies each requirement statement as **Functional Requirement** (`FR` + `F`) or **Non-Functional Requirement** (`NFR` + 11 NFR subcategories).
2. **Stage 2 (12-Class NFR Subtype Classification):** When Stage 1 predicts `Non-Functional Requirement`, Stage 2 identifies the subtype: `Security`, `Performance`, `Usability`, `Availability`, `Operational`, `Look & Feel`, `Scalability`, `Maintainability`, `Legal`, `Fault Tolerance`, `Portability`, or `Generic NFR`.
3. **Backend Integration:**
   - Pretrained pipelines ([`backend/ml/models/stage1_fr_nfr_pipeline.joblib`](backend/ml/models/stage1_fr_nfr_pipeline.joblib) and [`backend/ml/models/stage2_nfr_subtype_pipeline.joblib`](backend/ml/models/stage2_nfr_subtype_pipeline.joblib)) are loaded at inference time by [`backend/ml/predict.py`](backend/ml/predict.py) using paths relative to the script's own directory.
   - [`backend/services/mlClassifierService.js`](backend/services/mlClassifierService.js) invokes Python via `spawn` with sanitized environment variables (no API keys exposed) and graceful fallback.
   - **Additive Analysis Hook:** `POST /api/analyse` attaches `mlClassification` alongside the unchanged Gemini analysis and programmatic verification report.
   - **Standalone Endpoint:** `POST /api/ml/classify` accepts `{ "text": "..." }` and returns `{ requirementType, nfrSubtype, stage1, stage2, modelInfo }` (without fabricating probabilities from `LinearSVC` decision margins).

### Dataset & Training Setup
- **Dataset:** `iamvaibhav100/software-requirements-dataset` (`software_requirements_extended.csv`, **CC0: Public Domain**)
- **Records:** 977 raw rows (`Type`, `Requirement`), cleaned to **972 unique rows** after removing 1 non-requirement header artifact (`"Fit Criterion"`) and 4 duplicate/conflicting rows to prevent train/test leakage.
- **Split & Features:** Stratified 70/30 split (**680** train / **292** test overall; **317** train / **135** test for Stage 2 NFR subtypes so all 12 classes including 2-sample `Portability` are represented in both splits) using `TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True, max_features=10000)` inside `sklearn` `Pipeline` objects.
- **Class Imbalance Handling:** `class_weight='balanced'` for Logistic Regression and Linear SVM (no synthetic samples fabricated).

### Model Comparison Results (Held-Out Test Set)

**Stage 1 — Functional vs. Non-Functional (`n = 292`)**

| Model | Accuracy | Macro Precision | Macro Recall | Macro F1 | Weighted F1 |
|---|---:|---:|---:|---:|---:|
| **Linear SVM (`LinearSVC`, selected)** | **0.8870** | **0.8870** | **0.8892** | **0.8868** | **0.8871** |
| Multinomial Naive Bayes | 0.8699 | 0.8694 | 0.8686 | 0.8690 | 0.8698 |
| Logistic Regression | 0.8664 | 0.8670 | 0.8690 | 0.8663 | 0.8666 |

**Stage 2 — 12-Class NFR Subtypes (`n = 135`)**

| Model | Accuracy | Macro Precision | Macro Recall | Macro F1 | Weighted F1 |
|---|---:|---:|---:|---:|---:|
| **Linear SVM (`LinearSVC`, selected)** | **0.7481** | **0.7155** | **0.6749** | **0.6772** | **0.7384** |
| Logistic Regression | 0.7333 | 0.7145 | 0.6372 | 0.6460 | 0.7193 |
| Multinomial Naive Bayes | 0.5111 | 0.3735 | 0.2645 | 0.2672 | 0.4539 |

**End-to-End Two-Stage Test Evaluation (`n = 292`):** Accuracy **0.7774**, Macro F1 **0.6130**, Weighted F1 **0.7773**.

---

## Post-Hackathon Product Roadmap (Credible Next Steps)

1. **Workspace Accounts & Project History (Month 1):** Optional Google/email login via Supabase Auth so agencies can manage multiple client briefs, track sign-off status across projects, and filter by clarity state.
2. **Real-Time Collaborative Editing & Inline Comments (Month 2):** Upgrade shared `/review/:token` links with Supabase Realtime subscriptions so clients and developers can see answers, checklist updates, and sign-offs live without manual save/refresh.
3. **Project Tool Integrations & Effort Estimation Assist (Month 3):** One-click export of mutually approved deliverables and user flows into Jira, Linear, Trello, or GitHub Issues, plus range-based complexity sizing derived strictly from confirmed scope.

---

## Disclosure of AI Tools & Open-Source Libraries
- **Runtime AI:** Google Gemini API (`@google/genai` SDK), always constrained by Zod schemas and programmatic backend quote verification.
- **Open-Source Libraries:** React, Vite, Tailwind CSS, React Router, Lucide React, jsPDF, Express, Helmet, CORS, Express Rate Limit, Zod, Multer, pdf-parse, Mammoth.
- **Development Assistance:** AI coding assistant tools were used during the official hackathon window for scaffolding, debugging, optimization, and testing.
