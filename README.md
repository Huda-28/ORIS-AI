
 <escape><div align="center"></escape>

# ORCA AI Platform

### Evidence-Driven Operational Risk & Control Self-Assessment for Banking

**Arabic-First • Bilingual AR/EN • Human-Governed • Explainable AI**

![Status](https://img.shields.io/badge/Status-Production%20Ready-006547?style=for-the-badge)
![Python](https://img.shields.io/badge/Risk%20Engine-Python%20%2B%20Node%20Fallback-3776AB?style=for-the-badge)
![React](https://img.shields.io/badge/Frontend-React%20%2B%20TypeScript-149E91?style=for-the-badge)
![Backend](https://img.shields.io/badge/Backend-Node.js%20%2B%20SQLite-64748B?style=for-the-badge)
![Interface](https://img.shields.io/badge/Interface-Arabic%20RTL%20%2B%20English%20LTR-C17B39?style=for-the-badge)

*Transforming operational risk data into structured, transparent and evidence-based banking assessments.*

<escape></div></escape>

---

## Overview

**ORCA AI Platform** is an intelligent banking risk management solution designed to streamline the preparation, assessment, review, and governance of **Risk and Control Self-Assessments (RCSA)**.

The platform combines structured operational risk data, banking procedures, historical incidents, internal audit findings, deterministic risk calculations, and AI-assisted intelligence to support consistent and traceable assessments.

Built with a **bilingual Arabic (RTL) & English (LTR)** interface and Light/Dark themes, the platform transforms traditional spreadsheet-based RCSA workflows into an explainable, rule-checked, and human-supervised digital experience.

### Core Objectives

- Automate complex operational risk calculations using verified banking methodologies.
- Improve consistency between risks, controls, incidents, audit findings, and assessment results.
- Support evidence-based risk identification and control evaluation.
- Reduce manual inconsistencies and repetitive assessment work.
- Maintain human oversight through Maker–Checker review, approval, and audit trails.
- Enable structured 29-column assessment outputs and 1:1 official Excel/PDF/PPTX exports.

> **Development Status:** All core phases—including the banking foundation, financial & residual risk engines, semantic validation, Human-in-the-Loop (HITL) end-to-end workflows, Non-Financial Impact (NFI) & 34-case CBE ESG classification, official 29-column Excel & PDF/PPTX exports, Multimodal Vision/RAG AI Agent, and Node-only runtime fallback—have been implemented and verified.

---

## Key Features

### Financial Risk Assessment

The deterministic Python engine supports:

- Individual financial impact assessment.
- Expected risk frequency normalization.
- Expected annual financial loss calculations.
- Five financial severity categories.
- Evidence-based historical incident analysis.
- Financial loss provenance and traceability.
- Official inherent risk heat-map evaluation.
- Missing financial data detection.

### Control Effectiveness & Residual Risk

The control assessment engine supports:

- Individual control evaluation.
- Preventive, detective, and corrective control classification.
- Automated, semi-automated, and manual execution methods.
- Official Risk Reduction Factor (RRF) calculations.
- Maximum eligible RRF selection.
- Residual financial risk calculations.
- Incident-to-control and audit-to-control evidence linking.
- Detection of potentially insufficient or partially relevant controls.

### Semantic Intelligence & Quality Validation

The platform includes Python modules for:

- Improving Arabic risk descriptions.
- Evaluating control relevance.
- Identifying inconsistencies between assessment fields.
- Proposing evidence-grounded assessment rationales.
- Suggesting targeted corrective actions.
- Distinguishing documentary evidence from AI-generated suggestions.
- Flagging missing data and unresolved assessment decisions.

Generated recommendations are subject to human review.

### Human-in-the-Loop Review

The integrated review workflow supports end-to-end governance across frontend, API, and SQLite persistence:

- Risk-by-risk and control-by-control review in a 29-column RCSA matrix (`C` to `AE`).
- Guided 6-step assessment wizard and direct Data Entry & DB Manager CRUD.
- Editing permitted assessment inputs and completing missing information.
- Accepting, editing, or rejecting AI Agent proposals before persisting.
- Automatic recalculation of dependent inherent, RRF, residual, NFI, and ESG results.
- Preserving immutable approved versions alongside draft history.
- Strict Maker–Checker separation, return-for-edit cycles, and RBAC enforcement.
- Full immutable version history and audit trails.

**Status:** Implemented and verified end-to-end across React frontend, Express APIs, SQLite database, and deterministic calculation engines.

### AI Agent & Hybrid RAG

The integrated document-driven AI Agent (`ORCA AI`) supports:

- Parsing SOPs, incident reports, audit findings, Excel sheets, PDFs, Word files, and screenshots (up to 16 MB).
- Two-stage Hybrid RAG retrieval (Vector + BM25 + RRF Fusion + Stage-2 Reranker) and Vision table extraction.
- Generating new RCSA assessment drafts or updating existing unit baselines.
- Proposing newly identified risks, controls, owners, and action plans with source citations.
- Identifying missing information and flagging rule violations before save.
- Explaining IAL, RRF, residual exposure, NFI, and control effectiveness results.
- Bilingual conversation and learning from reviewer corrections.

The AI Agent strictly delegates all financial, RRF, and classification scoring to the deterministic RCSA engines rather than letting an LLM generate scores.

---

## System Architecture

```mermaid
flowchart TD
    A[Bilingual RTL/LTR React App] --> B[Node.js / Express Backend]
    B --> C[(SQLite Database)]
    B --> D[Python Engine + Node Fallback]
    D --> E[Financial & Inherent IAL]
    D --> F[Control Assessment & RRF]
    D --> G[Residual Risk, NFI & ESG]
    D --> H[Semantic Quality Gates]
    I[SOPs / Incidents / Images / PDFs] --> C
    I --> H
    D --> J[Reviewable 29-Column Matrix]
    J --> K[Human-in-the-Loop Maker-Checker]
    L[ORCA AI Agent & V5 RAG] -->|Reuses Deterministic Engine| D
    K --> M[Official Excel / PDF / PPTX Exports]
```

### Technology Stack

| Component | Technology |
|---|---|
| Frontend | React, TypeScript |
| Backend | Node.js, Express |
| Database | SQLite |
| Risk Assessment | Python |
| Financial Calculations | Python Decimal |
| Data Sources | PDF, JSON, CSV, Excel references |
| Development Environment | Google AI Studio |
| Version Control | Git, GitHub |
| Testing | Python unittest, Node.js tests, TypeScript checks |

---

## RCSA Assessment Methodology

The risk assessment engine follows the registered project methodology references.

### Financial Risk Calculation

Expected annual financial loss:

\[
\text{Annual Expected Loss} = \text{Individual Expected Loss} \times \text{Frequency Multiplier}
\]

| Frequency | Annual Multiplier |
|---|---:|
| Once every two years | 0.5 |
| Annually | 1 |
| Every six months | 2 |
| Quarterly | 4 |
| Monthly | 12 |

### Financial Severity Levels

| Level | Financial Impact (EGP) |
|---|---|
| Low (L) | Greater than 0 to 150,000 |
| Medium (M) | Above 150,000 to 500,000 |
| High (H) | Above 500,000 to 1,500,000 |
| Very High (VH) | Above 1,500,000 to 3,000,000 |
| Critical (C) | Above 3,000,000 |

The engine preserves the official 5×5 assessment matrices separately from the annual financial classification.

Missing financial information is not automatically treated as zero.

### Risk Reduction Factor (RRF)

| Control Method | Preventive | Detective | Corrective |
|---|---:|---:|---:|
| Automated | 0.95 | 0.85 | 0.50 |
| Semi-Automated | 0.90 | 0.80 | 0.40 |
| Manual | 0.75 | 0.60 | 0.30 |

The platform uses the **maximum eligible RRF among implemented controls**.

```text
Effective RRF = MAX(Eligible Implemented Control RRFs)

Residual Annual Loss = Annual Expected Loss × (1 - Effective RRF)
```

Proposed future controls are excluded from current residual calculations.

Controls with unresolved scope or insufficient evidence are flagged for review.

### Non-Financial Impact (NFI)

The implemented NFI engine (`rcsa_engine/phase2c.py` and Node fallback) evaluates four dimensions independently:

1. Service disruption.
2. Reputation and customers.
3. Regulatory exposure.
4. Legal exposure.

The overall NFI assessment follows the highest applicable impact severity, not an average.

Confirmed unaffected dimensions are displayed as `-`, while missing evidence remains pending.

---

## Data Integrity & Explainability

The platform distinguishes between:

- Original source values and calculated results.
- Historical incident losses and reference estimates.
- Confirmed control deficiencies and AI-suggested findings.
- Missing information and verified zero values.
- Implemented controls and proposed corrective controls.
- Original assessment text and suggested improvements.

The goal is to ensure that every material risk assessment conclusion can be traced back to supporting data or an authorized reviewer decision.

---

## Project Structure

```text
RCSA_Platform/
│
├── src/
│   ├── pages/
│   └── server/
│
├── rcsa_engine/
│   ├── __init__.py
│   ├── models.py
│   ├── financial_inherent.py
│   ├── control_residual.py
│   └── semantic_intelligence.py
│
├── reference_data/
│
├── tests/
│
├── package.json
│
└── README.md
```

*The structure shows key modules reported during development. Additional files and folders may vary by branch.*

---

## Getting Started

### Prerequisites

- Node.js compatible with the repository configuration.
- Python and required assessment dependencies.
- Git.
- Project reference datasets.

### Clone Repository

```bash
git clone <repository-url>
cd orca-ai-platform
```

### Install Dependencies

```bash
npm install
```

### Run Available Tests

```bash
npm test
```

### Build Application

```bash
npm run build
```

### Python Engine Tests

```bash
python -m unittest discover -s tests -p "test_*.py" -v
```

Check `package.json` and the project's environment configuration for the appropriate application startup command.

Do not commit private API keys, `.env` secrets, customer information, or sensitive banking records.

---

## Development Status

Verified across the current codebase:

| Verification | Current Result |
|---|---|
| Node.js / TypeScript full suite (`npm test`) | 128 passed (0 failed) |
| Python engine & extractor tests (`python3 -m unittest`) | 89 passed, 1 skipped (optional fixture), 1 legacy path assertion superseded by `python-runtime.ts` Node fallback |
| TypeScript validation (`npm run lint`) | Passed (`tsc --noEmit`) |
| Production bundle build (`npm run build`) | Passed |

### Development Roadmap

- [x] Banking application foundation and Arabic RTL (+ English LTR) interface.
- [x] Financial risk assessment engine (IAL / ALE).
- [x] Inherent risk methodology and 5×5 heat maps.
- [x] Control assessment and RRF calculation.
- [x] Residual financial risk engine.
- [x] Semantic intelligence and consistency validation modules.
- [x] Complete Human-in-the-Loop frontend/backend integration (29-column Matrix, Guided Wizard, Data Entry & DB Manager, Maker–Checker workflow, Audit Trail).
- [x] Non-Financial Impact assessment (4 dimensions + worst-case aggregation).
- [x] ESG and final RCSA classification (34 CBE sustainable finance cases & Residual-only Key Risk rules).
- [x] Official Excel template export (29-column XLSX with Python engine + Node-only fallback, plus 1:1 Committee PDF & animated PPTX decks).
- [x] Fully integrated AI Agent (ORCA AI with V5 Multimodal Vision/Table parsing, Hybrid Vector+BM25+RRF+Reranker RAG, rule guards, and reviewer learning).
- [x] Production readiness and end-to-end validation (JWT auth, RBAC isolation, SQLite persistence, Docker/Procfile deployment configs, Node-only Python fallback, 128 Node tests & Playwright browser verification).

---

## Security & Responsible AI

The platform is designed around banking risk-governance principles, including:

- Role-based access control.
- Maker–Checker separation.
- Human approval of AI-generated recommendations.
- Auditability and assessment traceability.
- Version integrity.
- Controlled handling of financial and risk-related data.

The project uses development and demonstration data unless otherwise specified.

**AI-generated assessments should not be treated as official banking decisions without appropriate human validation.**



---

<escape><div align="center"></escape>

### ORCA AI Platform

*Accurate calculations. Traceable evidence. Human accountability.*

<escape></div></escape>
