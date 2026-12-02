import React from 'react';
import {
  ShieldCheck,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  FileText,
  Bot,
  UserCheck,
  Building2,
  History,
  FileSpreadsheet,
  Sparkles,
  Clock,
} from 'lucide-react';
import type { DemoSlide } from '../data/demoSlides.js';
import { ROLE_MATRIX_SUMMARY_EN } from '../data/demoSlidesLocalized.js';

const stagger = (index: number): React.CSSProperties =>
  ({ '--stagger-i': index } as React.CSSProperties);

export const ExecutiveSlidesEnBody: React.FC<{ slide: DemoSlide }> = ({ slide }) => {
  switch (slide.layout) {
    case 'cover':
      return (
        <div className="space-y-6 text-left" dir="ltr">
          <div
            style={stagger(0)}
            className="nbe-stagger-item bg-[#09331F] text-white rounded-2xl p-6 sm:p-9 border border-[#006547] relative overflow-hidden"
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="space-y-4 max-w-2xl">
                <div className="inline-flex items-center gap-2 text-xs font-bold text-[#F79C1E] tracking-wide">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>Updated Executive Walkthrough · Non-Technical Banking Edition</span>
                </div>
                <h2 className="text-2xl sm:text-3xl font-extrabold leading-snug text-white">
                  {slide.title}
                </h2>
                <p className="text-sm sm:text-base text-emerald-100/90 leading-relaxed">
                  {slide.subtitle}
                </p>
              </div>

              <div className="shrink-0 bg-[#074723] border border-white/15 rounded-2xl p-5 flex flex-col items-center justify-center min-w-[210px]">
                <img
                  src="/assets/aistudio/WhatsApp_Image_2026-11-29_at_19.20.26_c7618600.jpeg"
                  alt="ORCA AI Platform"
                  className="h-16 w-auto aspect-[16/9] object-contain rounded-lg mb-3"
                />
                <div className="text-xs font-bold text-emerald-100">ORCA AI Platform</div>
                <div className="text-[11px] text-[#F79C1E] mt-0.5 font-mono tabular-nums">
                  Operational Risk RCSA · 2026
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-7 pt-6 border-t border-white/15">
              {[
                { num: '29', unit: 'Official Columns', desc: 'Standard NBE Workbook C to AE' },
                { num: '84', unit: 'Basel Taxonomy Nodes', desc: 'Full L1 / L2 / L3 Risk Hierarchy' },
                { num: '34', unit: 'Sustainability Cases', desc: 'CBE Environmental, Social & Governance' },
                { num: '16 MB', unit: 'Images & Files', desc: 'PDF · Word · Excel · Screenshots' },
              ].map((stat, idx) => (
                <div
                  key={stat.unit}
                  style={stagger(idx + 1)}
                  className="nbe-stagger-item bg-[#062315]/75 border border-white/15 rounded-xl p-3.5"
                >
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl font-extrabold font-mono tabular-nums text-[#F79C1E]">
                      {stat.num}
                    </span>
                    <span className="text-xs font-bold text-white">{stat.unit}</span>
                  </div>
                  <p className="text-[11px] text-emerald-100/80 mt-1 leading-relaxed">
                    {stat.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              {
                title: 'Plain Guidance & Rule Protection',
                body: 'Assistant explains uploaded policies simply, checks dependency and Key Risk rules on edits, and learns from your choices.',
              },
              {
                title: '6-Chart Executive Dashboard & Data Manager',
                body: 'Interactive NBE analytics charts alongside a dedicated workspace for direct data entry, deleting files, and editing draft records.',
              },
              {
                title: '1:1 Official Green Report Preview',
                body: 'Exact visual parity with the bank green committee report, preserving English standard column values and bilingual Light/Dark themes.',
              },
            ].map((card, idx) => (
              <div
                key={card.title}
                style={stagger(idx + 5)}
                className="nbe-stagger-item bg-[#F8F8F6] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-700 rounded-xl p-4"
              >
                <div className="text-sm font-extrabold text-[#09331F] dark:text-emerald-200">{card.title}</div>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">{card.body}</p>
              </div>
            ))}
          </div>
        </div>
      );

    case 'comparison':
      return (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-left" dir="ltr">
          <div style={stagger(0)} className="nbe-stagger-item bg-rose-50/50 border border-rose-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-rose-200 pb-3">
              <div>
                <div className="text-[11px] font-bold text-rose-700">Previous Manual Workflow</div>
                <h3 className="text-base font-extrabold text-rose-950 mt-0.5">
                  Scattered Offline Excel Workbooks
                </h3>
              </div>
              <XCircle className="w-6 h-6 text-rose-600 shrink-0" />
            </div>
            <ul className="space-y-3 text-xs text-slate-800">
              {[
                {
                  head: 'Silent Formula Breaks',
                  text: 'Accidental edits to an Excel cell or formula can shift an inherent or residual risk rating without warning.',
                },
                {
                  head: 'Manual Retyping from Images & Scans',
                  text: 'Transcribing tables from screenshots and scanned policy memos consumed hours of manual effort.',
                },
                {
                  head: 'Inconsistent Unit Classifications',
                  text: 'Aligning dozens of departments around Basel L1–L3 and CBE ESG standards manually led to divergence.',
                },
                {
                  head: 'Heavy Management Consolidation',
                  text: 'Building bank-wide 5×5 heatmaps, ESG/NFI charts, and cycle comparisons took days of manual aggregation.',
                },
              ].map((item) => (
                <li key={item.head} className="bg-white border border-rose-100 rounded-xl p-3">
                  <div className="font-bold text-rose-900">{item.head}</div>
                  <div className="text-slate-600 mt-1 leading-relaxed">{item.text}</div>
                </li>
              ))}
            </ul>
          </div>

          <div style={stagger(1)} className="nbe-stagger-item bg-emerald-50/50 border border-[#006547]/30 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#006547]/20 pb-3">
              <div>
                <div className="text-[11px] font-bold text-[#006547]">Updated Platform Today</div>
                <h3 className="text-base font-extrabold text-[#09331F] mt-0.5">
                  Centralized NBE RCSA Governance Platform
                </h3>
              </div>
              <CheckCircle2 className="w-6 h-6 text-[#006547] shrink-0" />
            </div>
            <ul className="space-y-3 text-xs text-slate-800">
              {[
                {
                  head: '100% Standardized Banking Formulas',
                  text: 'Computes Inherent EAL, control RRF reductions, Residual risk, and Key Risk deterministically with zero drift.',
                },
                {
                  head: 'Reads Screenshots, PDFs & Direct Data Entry',
                  text: 'Ingests images (up to 16 MB) and policy files, plus offers direct data entry, file cleanup, and draft record editing.',
                },
                {
                  head: 'Continuous Learning & Dependency Guards',
                  text: 'Learns from approved corrections and prompts users to update root drivers before changing derived ratings.',
                },
                {
                  head: '6-Chart Dashboard & 1:1 Official Previews',
                  text: 'Live NBE analytics charts, Light/Dark & AR/EN themes, and exact 1:1 previews before Excel and PDF export.',
                },
              ].map((item) => (
                <li
                  key={item.head}
                  className="bg-white border border-emerald-200/80 rounded-xl p-3"
                >
                  <div className="font-bold text-[#09331F]">{item.head}</div>
                  <div className="text-slate-600 mt-1 leading-relaxed">{item.text}</div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      );

    case 'workflow':
      return (
        <div className="space-y-5 text-left" dir="ltr">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
            {[
              {
                step: '01',
                title: 'Select Unit & Source',
                role: 'Maker',
                desc: 'Pick the unit and launch from new documents/images, an approved prior cycle, dual sources, or direct Data Entry.',
              },
              {
                step: '02',
                title: 'Read Files & Images',
                role: 'Assistant + Maker',
                desc: 'Upload policies or table screenshots; review clean explanations, remove outdated files, and accept or refine proposals.',
              },
              {
                step: '03',
                title: 'Controls, NFI & Scoring',
                role: 'NBE Banking Rules',
                desc: 'Complete financial impact, 3×3 control ratings, 4×5 NFI dimensions, CBE ESG tags, and run automated calculations.',
              },
              {
                step: '04',
                title: 'Independent Review',
                role: 'Checker',
                desc: 'Inspect baseline vs. draft diffs and action plans, then approve or return with a mandatory written reason.',
              },
              {
                step: '05',
                title: 'Lock & 1:1 Export',
                role: 'Outputs & Audit',
                desc: 'Seal the approved cycle immutably and export the 1:1 official green PDF and 29-column Excel workbook.',
              },
            ].map((item, idx) => (
              <div
                key={item.step}
                style={stagger(idx)}
                className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-4 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-3 pb-2 border-b border-[#EFECE6]">
                    <span className="text-xl font-extrabold font-mono tabular-nums text-[#006547]">
                      {item.step}
                    </span>
                    <span className="text-[11px] font-bold text-[#9A5B00]">
                      {item.role}
                    </span>
                  </div>
                  <h4 className="text-sm font-extrabold text-[#09331F] leading-snug">
                    {item.title}
                  </h4>
                  <p className="text-xs text-slate-600 mt-2 leading-relaxed">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>

          <div style={stagger(5)} className="nbe-stagger-item bg-[#F8F8F6] border border-[#DCDAD5] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-slate-700 leading-relaxed">
              <strong className="text-[#09331F]">Key Reviewer Safeguard:</strong> An approved cycle can never be altered retroactively. Starting a new cycle automatically creates an <strong>independent editable draft</strong> linked to the locked baseline.
            </div>
            <div className="text-xs font-bold font-mono tabular-nums text-[#006547] shrink-0">
              DRAFT → IN_REVIEW → APPROVED (Locked)
            </div>
          </div>
        </div>
      );

    case 'roles':
      return (
        <div className="space-y-4 text-left" dir="ltr">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {ROLE_MATRIX_SUMMARY_EN.map((role, idx) => (
              <div
                key={role.roleEn}
                style={stagger(idx)}
                className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-4 sm:p-5 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#EFECE6]">
                    <div>
                      <h3 className="text-base font-extrabold text-[#09331F]">{role.roleAr}</h3>
                      <div className="text-xs text-slate-500 mt-0.5">
                        Demo Account: <strong className="text-slate-800">{role.demoUser}</strong> ·{' '}
                        <span className="font-mono tabular-nums text-[#006547]">
                          {role.employeeId}
                        </span>
                      </div>
                    </div>
                    <span className="text-xs font-mono font-bold text-[#09331F] bg-[#F8F8F6] border border-[#DCDAD5] px-2.5 py-1 rounded-lg shrink-0">
                      {role.roleEn}
                    </span>
                  </div>

                  <div className="text-xs text-[#006547] font-bold mt-3">
                    Scope: {role.scope}
                  </div>

                  <ul className="mt-2.5 space-y-1.5 text-xs text-slate-700">
                    {role.permissions.map((perm) => (
                      <li key={perm} className="flex items-start gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#006547] shrink-0 mt-0.5" />
                        <span>{perm}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-4 pt-2.5 border-t border-rose-100 text-[11px] font-bold text-rose-800 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-rose-700 shrink-0" />
                  <span>Governance Control: {role.restriction}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      );

    case 'dashboard':
      return (
        <div className="space-y-5 text-left" dir="ltr">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {[
              { label: 'Corrective Actions', desc: 'Total open and planned remediation actions across units.', color: 'border-[#006547]/40 bg-emerald-50/50' },
              { label: 'Total Controls', desc: 'Implemented and proposed controls protecting operations.', color: 'border-emerald-300 bg-emerald-50/40' },
              { label: 'Key Risks (Residual)', desc: 'Strictly residual financial or NFI risks rated H / VH / C.', color: 'border-rose-300 bg-rose-50/50' },
              { label: 'Total Risks Tracked', desc: 'Complete operational risk inventory across authorized units.', color: 'border-amber-300 bg-amber-50/50' },
              { label: 'Risk Profiles & EAL', desc: 'Unit profiles plus Inherent vs. Residual EGP exposure reduction.', color: 'border-[#F79C1E]/50 bg-[#FEF5E7]' },
            ].map((kpi, idx) => (
              <div
                key={kpi.label}
                style={stagger(idx)}
                className={`nbe-stagger-item border rounded-xl p-3.5 ${kpi.color}`}
              >
                <div className="text-[11px] font-mono font-bold text-[#006547] tabular-nums">
                  KPI 0{idx + 1}
                </div>
                <div className="text-xs font-extrabold text-[#09331F] mt-1 leading-snug">
                  {kpi.label}
                </div>
                <p className="text-[11px] text-slate-600 mt-1.5 leading-relaxed">{kpi.desc}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div style={stagger(5)} className="nbe-stagger-item lg:col-span-2 bg-white border border-[#DCDAD5] rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-extrabold text-[#09331F]">
                6 NBE Visual Analytics Charts + Interactive 5×5 Risk Heatmap
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Includes Control Method, ESG Risks (E/S/G), Control Rating, Non-Financial Impact (4 dimensions), Overall Control Effectiveness, and Control Types (Preventive / Detective / Corrective) alongside the 5×5 Inherent vs. Residual matrix.
              </p>
              <div className="grid grid-cols-5 gap-1.5 pt-1 text-center text-[11px] font-bold">
                {[
                  { code: 'L', color: 'bg-emerald-50 border-emerald-200 text-emerald-900', label: 'Low' },
                  { code: 'M', color: 'bg-amber-50 border-amber-300 text-amber-950', label: 'Medium' },
                  { code: 'H', color: 'bg-orange-100 border-orange-300 text-orange-950', label: 'High' },
                  { code: 'VH', color: 'bg-rose-100 border-rose-300 text-rose-950', label: 'Very High' },
                  { code: 'C', color: 'bg-red-100 border-red-400 text-red-950', label: 'Critical' },
                ].map((cell) => (
                  <div key={cell.code} className={`rounded-lg border p-2.5 ${cell.color}`}>
                    <div className="font-mono">{cell.code}</div>
                    <div className="text-[10px] font-semibold mt-0.5">{cell.label}</div>
                  </div>
                ))}
              </div>
            </div>

            <div style={stagger(6)} className="nbe-stagger-item bg-amber-50/60 border border-amber-300 rounded-2xl p-5 flex flex-col justify-between space-y-3">
              <div>
                <div className="flex items-center gap-2 text-amber-900 font-extrabold text-sm">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>Historical Loss Calibration Alerts</span>
                </div>
                <p className="text-xs text-slate-700 mt-2 leading-relaxed">
                  Automatically compares unit annual loss estimates against actual historical losses recorded in the bank incident registry.
                </p>
              </div>
              <div className="bg-white border border-amber-200 rounded-xl p-3 text-xs text-slate-700 leading-relaxed">
                <strong>Practical Benefit:</strong> Whenever an estimate drops below 75% of real historical losses, the system raises an immediate visual warning for the Checker.
              </div>
            </div>
          </div>
        </div>
      );

    case 'sources':
      return (
        <div className="space-y-5 text-left" dir="ltr">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              {
                badge: 'Option 1',
                title: 'New Documents & Screenshots',
                when: 'When assessing a newly launched product, SOP, or table screenshot with no prior cycle.',
                steps: 'Upload policies or images and let the platform construct a structured editable draft from scratch.',
              },
              {
                badge: 'Option 2',
                title: 'Continue Approved Cycle',
                when: 'During annual or quarterly periodic refreshes for an established business unit.',
                steps: 'Clones the latest approved cycle into an independent editable draft while keeping the approved baseline locked.',
              },
              {
                badge: 'Option 3 · Data Entry & DB Manager',
                title: 'Direct Data Entry & File Cleanup',
                when: 'When adding risks/controls/incidents directly, deleting uploaded files, or editing non-locked records.',
                steps: 'Manage all unit files, add new records directly via forms, and edit or delete non-approved database rows with audit logging.',
              },
            ].map((mode, idx) => (
              <div
                key={mode.title}
                style={stagger(idx)}
                className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-5 flex flex-col justify-between space-y-3"
              >
                <div>
                  <div className="text-xs font-extrabold text-[#006547]">{mode.badge}</div>
                  <h3 className="text-base font-extrabold text-[#09331F] mt-1">{mode.title}</h3>
                  <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                    <strong className="text-slate-800">When to use: </strong>
                    {mode.when}
                  </p>
                </div>
                <div className="bg-[#F8F8F6] border border-[#EFECE6] rounded-xl p-3 text-xs text-slate-700 leading-relaxed">
                  {mode.steps}
                </div>
              </div>
            ))}
          </div>

          <div style={stagger(3)} className="nbe-stagger-item bg-[#09331F] text-white rounded-2xl p-4 sm:p-5">
            <div className="text-xs font-bold text-[#F79C1E] mb-3">
              6-Step Guided Assessment Wizard (Zero Missing Fields):
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-center text-xs">
              {[
                '1. Unit & Data Source',
                '2. Upload Files & Images',
                '3. Review Risks & Controls',
                '4. Fill Missing Fields',
                '5. Automated Scoring',
                '6. Open 29-Col Matrix',
              ].map((step) => (
                <div
                  key={step}
                  className="bg-white/10 border border-white/15 rounded-xl px-2.5 py-2.5 font-bold"
                >
                  {step}
                </div>
              ))}
            </div>
          </div>
        </div>
      );

    case 'agent':
      return (
        <div className="space-y-5 text-left" dir="ltr">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div style={stagger(0)} className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-[#09331F] font-extrabold text-sm">
                <FileText className="w-4 h-4 text-[#006547]" />
                <span>1. Reads Files &amp; Images (Up to 16 MB)</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Supports daily banking files, scanned PDFs, and table screenshots seamlessly:
              </p>
              <div className="text-xs font-bold text-[#09331F] bg-[#F8F8F6] border border-[#DCDAD5] rounded-xl p-3 leading-relaxed">
                PDF · Word · Excel · PowerPoint · Images &amp; Screenshots (PNG · JPG · WebP)
              </div>
              <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-2.5 leading-relaxed">
                <strong>Accuracy Guard:</strong> Extracts tables from scanned documents and alerts staff immediately when human review is advised.
              </p>
            </div>

            <div style={stagger(1)} className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-[#09331F] font-extrabold text-sm">
                <Bot className="w-4 h-4 text-[#006547]" />
                <span>2. Clear Answers + Continuous Learning</span>
              </div>
              <div className="space-y-2.5 text-xs">
                <div className="bg-[#F8F8F6] border border-[#DCDAD5] rounded-xl p-3">
                  <div className="font-extrabold text-[#09331F]">Plain Banking Explanations</div>
                  <div className="text-slate-600 mt-1">
                    Answers questions cleanly from uploaded policies with exact file &amp; page citations without overwhelming tables.
                  </div>
                </div>
                <div className="bg-emerald-50/70 border border-[#006547]/30 rounded-xl p-3">
                  <div className="font-extrabold text-[#09331F]">Learns &amp; Enforces Catalogues</div>
                  <div className="text-slate-600 mt-1">
                    Improves from your approved edits while binding strictly to <strong>84 Basel</strong>, <strong>34 ESG</strong>, and Key Risk rules.
                  </div>
                </div>
              </div>
            </div>

            <div style={stagger(2)} className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-5 space-y-3 flex flex-col justify-between">
              <div className="space-y-2.5">
                <div className="flex items-center gap-2 text-[#09331F] font-extrabold text-sm">
                  <UserCheck className="w-4 h-4 text-[#006547]" />
                  <span>3. Rule &amp; Dependency Guards (Your Decision)</span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Rejects unsupported rule overrides and guides you to edit underlying drivers first; nothing enters the draft without your decision:
                </p>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center text-xs font-extrabold">
                <div className="bg-emerald-50 border border-emerald-300 text-emerald-900 rounded-xl py-2.5">
                  Accept
                </div>
                <div className="bg-amber-50 border border-amber-300 text-amber-900 rounded-xl py-2.5">
                  Modify
                </div>
                <div className="bg-rose-50 border border-rose-300 text-rose-900 rounded-xl py-2.5">
                  Reject
                </div>
              </div>
            </div>
          </div>
        </div>
      );

    case 'calculations':
      return (
        <div className="space-y-5 text-left" dir="ltr">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div style={stagger(0)} className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-5 space-y-2.5">
              <div className="text-xs font-mono font-bold text-[#006547]">Stage 1 · Inherent Risk</div>
              <h3 className="text-sm font-extrabold text-[#09331F]">Expected Annual Loss (EAL)</h3>
              <div className="bg-[#F8F8F6] border border-[#DCDAD5] rounded-xl p-3 text-xs font-bold text-[#09331F]">
                Inherent Loss = Avg Financial Impact × Annual Frequency
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Automatically maps onto the <strong>5×5 matrix</strong> (<span className="font-mono">L, M, H, VH, C</span>) per NBE thresholds.
              </p>
            </div>

            <div style={stagger(1)} className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-5 space-y-2.5">
              <div className="text-xs font-mono font-bold text-[#006547]">Stage 2 · 3×3 Controls Matrix</div>
              <h3 className="text-sm font-extrabold text-[#09331F]">Highest Eligible Reduction (MAX RRF)</h3>
              <div className="bg-[#F8F8F6] border border-[#DCDAD5] rounded-xl p-3 text-xs text-slate-700 leading-relaxed">
                Applies the <strong>highest single implemented control</strong> matching design × execution effectiveness.
              </div>
              <p className="text-xs text-rose-800 font-bold leading-relaxed">
                Strict Rule: Any control marked &quot;Proposed&quot; receives 0% credit until verified as implemented.
              </p>
            </div>

            <div style={stagger(2)} className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-5 space-y-2.5">
              <div className="text-xs font-mono font-bold text-[#006547]">Stage 3 · Residual Risk</div>
              <h3 className="text-sm font-extrabold text-[#09331F]">Residual Exposure &amp; Action Plan</h3>
              <div className="bg-emerald-50 border border-[#006547]/30 rounded-xl p-3 text-xs font-bold text-[#09331F]">
                Residual Loss = Inherent Loss × (1 − MAX RRF)
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                If residual exposure stays above bank appetite, the system prompts for a corrective <strong>Action Plan</strong>.
              </p>
            </div>
          </div>

          <div style={stagger(3)} className="nbe-stagger-item bg-[#09331F] text-white rounded-2xl p-5">
            <div className="text-xs font-bold text-[#F79C1E] mb-3">
              Simple Banking Numeric Example:
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
              <div className="bg-white/10 border border-white/15 rounded-xl p-3">
                <div className="text-emerald-200">1. Inputs</div>
                <div className="font-bold mt-1 font-mono tabular-nums">
                  200,000 EGP × 3 / year
                </div>
              </div>
              <div className="bg-white/10 border border-white/15 rounded-xl p-3">
                <div className="text-emerald-200">2. Inherent EAL</div>
                <div className="font-bold mt-1 font-mono tabular-nums text-[#F79C1E]">
                  600,000 EGP / yr
                </div>
              </div>
              <div className="bg-white/10 border border-white/15 rounded-xl p-3">
                <div className="text-emerald-200">3. Implemented Control</div>
                <div className="font-bold mt-1 font-mono tabular-nums">
                  Effective Semi-Auto = 90% RRF
                </div>
              </div>
              <div className="bg-[#006547] border border-[#F79C1E]/60 rounded-xl p-3">
                <div className="text-emerald-100">4. Residual Loss</div>
                <div className="font-extrabold mt-1 font-mono tabular-nums text-white">
                  60,000 EGP / yr only
                </div>
              </div>
            </div>
          </div>
        </div>
      );

    case 'nfi_esg':
      return (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-left" dir="ltr">
          <div style={stagger(0)} className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-extrabold text-[#09331F]">
              1. Non-Financial Impact Matrix (NFI · 4×5)
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Rates <strong>4 independent dimensions</strong> from <span className="font-mono">1</span> to{' '}
              <span className="font-mono">5</span>, plus <strong>&quot;-&quot;</strong> when not applicable:
            </p>
            <div className="grid grid-cols-2 gap-2 text-xs font-bold text-[#09331F]">
              <div className="bg-[#F8F8F6] border border-[#DCDAD5] rounded-lg p-2.5">Service Delivery</div>
              <div className="bg-[#F8F8F6] border border-[#DCDAD5] rounded-lg p-2.5">Reputation &amp; Customers</div>
              <div className="bg-[#F8F8F6] border border-[#DCDAD5] rounded-lg p-2.5">Regulators&apos; Observations</div>
              <div className="bg-[#F8F8F6] border border-[#DCDAD5] rounded-lg p-2.5">Legal Proceedings</div>
            </div>
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs text-emerald-950 leading-relaxed">
              <strong>Prudent Worst-Case Rule:</strong> Composite NFI score takes the highest applicable dimension rating.
            </div>
          </div>

          <div style={stagger(1)} className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-extrabold text-[#09331F]">
              2. Sustainability Risks (CBE ESG · 34 Cases)
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Maps every operational risk to one of the three Central Bank of Egypt pillars:
            </p>
            <div className="space-y-2 text-xs">
              <div className="bg-[#F8F8F6] border border-[#DCDAD5] rounded-xl p-2.5">
                <strong className="text-[#006547]">Environmental (E):</strong> Climate exposure, energy efficiency &amp; green finance.
              </div>
              <div className="bg-[#F8F8F6] border border-[#DCDAD5] rounded-xl p-2.5">
                <strong className="text-[#006547]">Social (S):</strong> Customer rights, inclusion &amp; workplace safety.
              </div>
              <div className="bg-[#F8F8F6] border border-[#DCDAD5] rounded-xl p-2.5">
                <strong className="text-[#006547]">Governance (G):</strong> Transparency, ethics &amp; regulatory compliance.
              </div>
            </div>
          </div>

          <div style={stagger(2)} className="nbe-stagger-item bg-[#09331F] text-white rounded-2xl p-5 flex flex-col justify-between space-y-4">
            <div className="space-y-2.5">
              <div className="text-xs font-bold text-[#F79C1E]">
                3. Strict Key Risk Rule
              </div>
              <h3 className="text-base font-extrabold leading-snug">
                Evaluated Strictly from Residual Impact Only
              </h3>
              <p className="text-xs text-emerald-100/90 leading-relaxed">
                Inherent ratings never trigger Key Risk status. It evaluates to <strong>&quot;Yes&quot;</strong> if and only if:
              </p>
            </div>
            <div className="space-y-2 text-xs">
              <div className="bg-white/10 border border-white/15 rounded-xl p-3 font-bold">
                1) Residual Financial Impact = H, VH, or C
              </div>
              <div className="bg-white/10 border border-white/15 rounded-xl p-3 font-bold">
                2) Or Any Applicable NFI Dimension = H, VH, or C
              </div>
            </div>
          </div>
        </div>
      );

    case 'matrix':
      return (
        <div className="space-y-5 text-left" dir="ltr">
          <div style={stagger(0)} className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#EFECE6]">
              <h3 className="text-sm font-extrabold text-[#09331F]">
                Five Visual Provenance Badges Inside the 29-Column Matrix
              </h3>
              <span className="text-xs font-mono font-bold text-[#006547]">Columns C → AE</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
              {[
                {
                  badge: 'Original Baseline',
                  tone: 'bg-slate-100 border-slate-300 text-slate-900',
                  desc: 'Imported directly from Excel or the prior approved cycle.',
                },
                {
                  badge: 'Smart Proposal',
                  tone: 'bg-amber-50 border-amber-300 text-amber-900',
                  desc: 'Extracted from policies or screenshots and confirmed by Maker.',
                },
                {
                  badge: 'Draft Edit',
                  tone: 'bg-sky-50 border-sky-300 text-sky-900',
                  desc: 'Modified manually by Maker or via Data Manager and flagged for Checker.',
                },
                {
                  badge: 'Auto-Calculated',
                  tone: 'bg-emerald-50 border-emerald-300 text-emerald-950',
                  desc: 'Deterministic EGP figure or rating computed by bank formulas.',
                },
                {
                  badge: 'Checker Approved',
                  tone: 'bg-[#09331F] border-[#09331F] text-white',
                  desc: 'Sealed in an immutable audited cycle by an independent Checker.',
                },
              ].map((tag, idx) => (
                <div key={tag.badge} style={stagger(idx + 1)} className="nbe-stagger-item bg-[#F8F8F6] border border-[#DCDAD5] rounded-xl p-3 space-y-2">
                  <div className={`inline-block px-2.5 py-1 rounded-md border font-bold text-[11px] ${tag.tone}`}>
                    {tag.badge}
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed">{tag.desc}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div style={stagger(6)} className="nbe-stagger-item bg-[#F8F8F6] border border-[#DCDAD5] rounded-xl p-4">
              <div className="font-extrabold text-[#09331F]">Stale-Calculation Safeguard</div>
              <p className="text-slate-600 mt-1.5 leading-relaxed">
                Any financial or control edit flips the row to <strong>&quot;Needs Recalculation&quot;</strong> and blocks submission or export until refreshed.
              </p>
            </div>
            <div style={stagger(7)} className="nbe-stagger-item bg-[#F8F8F6] border border-[#DCDAD5] rounded-xl p-4">
              <div className="font-extrabold text-[#09331F]">&quot;Other&quot; Flexibility Across Dropdowns</div>
              <p className="text-slate-600 mt-1.5 leading-relaxed">
                Every dropdown (Basel, Control Type/Status, NFI, ESG) includes an <strong>&quot;Other&quot;</strong> option with custom text entry for emerging cases.
              </p>
            </div>
          </div>
        </div>
      );

    case 'governance':
      return (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-left" dir="ltr">
          <div style={stagger(0)} className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-[#09331F] font-extrabold text-sm">
              <UserCheck className="w-4 h-4 text-[#006547]" />
              <span>Independent Checker Inbox</span>
            </div>
            <ul className="space-y-2 text-xs text-slate-700 leading-relaxed">
              <li>• Displays all submitted unit drafts cleanly sorted by business unit.</li>
              <li>• Highlights baseline vs. modified cells and evidence justifications side by side.</li>
              <li>• Requires a written reason whenever returning a draft to the Maker.</li>
            </ul>
          </div>

          <div style={stagger(1)} className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-[#09331F] font-extrabold text-sm">
              <Building2 className="w-4 h-4 text-[#006547]" />
              <span>Business Units &amp; Cycle Comparison</span>
            </div>
            <ul className="space-y-2 text-xs text-slate-700 leading-relaxed">
              <li>• Inspects every banking unit (Syndicated Loans, Account Opening, POS, Branches, Trading).</li>
              <li>• Tracks historical approved versions with Maker, Checker, and approval timestamps.</li>
              <li>• Compares any two cycles to surface newly added or shifted risks.</li>
            </ul>
          </div>

          <div style={stagger(2)} className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-[#09331F] font-extrabold text-sm">
              <History className="w-4 h-4 text-[#006547]" />
              <span>Central Before / After Audit Trail</span>
            </div>
            <ul className="space-y-2 text-xs text-slate-700 leading-relaxed">
              <li>• Captures creation, edits, recalculations, file uploads/deletions, DB edits, and approvals.</li>
              <li>• Preserves exact before and after states for every changed field.</li>
              <li>• Filterable by employee, unit, entity type, or action for Internal Audit.</li>
            </ul>
          </div>
        </div>
      );

    case 'outputs':
      return (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-left" dir="ltr">
          <div style={stagger(0)} className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-[#09331F] font-extrabold text-sm">
              <FileSpreadsheet className="w-5 h-5 text-[#006547]" />
              <span>1:1 Official Preview &amp; Standard English Values</span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Live preview matches the official green NBE report layout while preserving <strong>standardized English column codes</strong> alongside full 29-column Excel export (<span className="font-mono font-bold">C–AE</span>).
            </p>
          </div>

          <div style={stagger(1)} className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-[#09331F] font-extrabold text-sm">
              <FileText className="w-5 h-5 text-[#006547]" />
              <span>Light / Dark Mode &amp; Bilingual AR / EN</span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Top-bar switcher toggles the entire platform—including interactive charts and both presentation decks—between <strong>Light &amp; Dark</strong> and <strong>Arabic (RTL) &amp; English (LTR)</strong>.
            </p>
          </div>

          <div style={stagger(2)} className="nbe-stagger-item bg-emerald-50/60 border border-[#006547]/30 rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-[#09331F] font-extrabold text-sm">
              <Sparkles className="w-5 h-5 text-[#F79C1E]" />
              <span>Calm UI + Instant (?) Hover Guides</span>
            </div>
            <p className="text-xs text-slate-700 leading-relaxed">
              Clean hierarchy across screens with <strong>(?)</strong> hover tooltips explaining banking terms (EAL, RRF, NFI, Key Risk) in plain language.
            </p>
          </div>
        </div>
      );

    case 'walkthrough':
      return (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-left" dir="ltr">
          <div style={stagger(0)} className="nbe-stagger-item lg:col-span-7 bg-white border border-[#DCDAD5] rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-[#09331F] font-extrabold text-sm pb-2 border-b border-[#EFECE6]">
              <Clock className="w-4 h-4 text-[#006547]" />
              <span>10-Minute Live Demo Agenda</span>
            </div>
            <div className="space-y-2.5 text-xs">
              {[
                {
                  time: 'Mins 1–2',
                  account: 'Tarek Radwan (EMP-9009 · Risk Admin)',
                  action: 'Inspect the 5 KPIs, 6 colorful analytics charts, 5×5 heatmap, and Light/Dark + AR/EN switchers.',
                },
                {
                  time: 'Mins 3–5',
                  account: 'Ahmed Mahmoud (EMP-1001 · Maker)',
                  action: 'Upload a policy/screenshot, test Data Entry & File Manager (add/edit/delete records), and verify rule protection.',
                },
                {
                  time: 'Mins 6–8',
                  account: '29-Column Matrix Workbench',
                  action: 'Adjust NFI or a control, trigger recalculation, and verify 1:1 preview parity with the green official report.',
                },
                {
                  time: 'Mins 9–10',
                  account: 'Sara Ibrahim (EMP-2002) → Hoda Samy (EMP-8008)',
                  action: 'Approve independently as Checker, then review the immutable before/after Audit Trail as Internal Auditor.',
                },
              ].map((step) => (
                <div
                  key={step.time}
                  className="bg-[#F8F8F6] border border-[#DCDAD5] rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="space-y-0.5">
                    <div className="font-extrabold text-[#09331F]">
                      {step.time} · <span className="text-[#006547]">{step.account}</span>
                    </div>
                    <div className="text-slate-600 leading-relaxed">{step.action}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div style={stagger(1)} className="nbe-stagger-item lg:col-span-5 bg-[#09331F] text-white rounded-2xl p-5 flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="text-xs font-bold text-[#F79C1E]">
                Quick Answers for Bank Reviewers
              </div>
              <div className="space-y-2.5 text-xs">
                <div className="bg-white/10 border border-white/15 rounded-xl p-3">
                  <div className="font-bold text-white">Does the assistant ever override bank rules?</div>
                  <div className="text-emerald-100/85 mt-1">
                    Never. It cites evidence, blocks unsupported rule overrides, and leaves final approval to human Checkers.
                  </div>
                </div>
                <div className="bg-white/10 border border-white/15 rounded-xl p-3">
                  <div className="font-bold text-white">Are approved versions safe from database edits?</div>
                  <div className="text-emerald-100/85 mt-1">
                    Yes. Locked approved cycles cannot be edited or deleted—even in the Database Manager; changes require cloning to a new draft.
                  </div>
                </div>
                <div className="bg-white/10 border border-white/15 rounded-xl p-3">
                  <div className="font-bold text-white">Does the preview match official PDF &amp; Excel exports?</div>
                  <div className="text-emerald-100/85 mt-1">
                    Yes, 1:1 in official NBE colors and standardized English column codes.
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-white/15 text-[11px] text-emerald-100/90 flex items-center justify-between">
              <span>Demo Password for All Accounts:</span>
              <span className="font-mono font-bold text-[#F79C1E]" dir="ltr">
                NBE@2026!
              </span>
            </div>
          </div>
        </div>
      );

    default:
      return null;
  }
};
