import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';

const TEMPLATE_PATH = path.resolve('reference_data', 'binary', 'Official_RCSA_Template.xlsx');
const FIRST_ROW = 8;

const OFFICIAL_L1_MAP: Record<string, string> = {
  'L1-01': '_1_احتيال داخلي',
  'L1-02': '_2_احتيال خارجي',
  'L1-03': '_3_وسائل الاحتيال على بطاقات الائتمان',
  'L1-04': '_4_ممارسات العمالة وأمن مواقع العمل',
  'L1-05': '_5_ عملاء و منتجات',
  'L1-06': '_6_أضرار الأصول المادية',
  'L1-07': '_7_تعطل العمل وفشل النظام',
  'L1-08': '_8_تنفيذ وتوصيل وإدارة العمليات',
};

const RISK_MERGE_COL_LETTERS = [
  'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L',
  'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z', 'AA', 'AB', 'AC', 'AD', 'AE',
];

const ALL_COLS = [
  'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L',
  'M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V',
  'W', 'X', 'Y', 'Z', 'AA', 'AB', 'AC', 'AD', 'AE',
];

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function formatLevel1Official(d: Record<string, any>): string | null {
  const l1Id = String(d.taxonomy_l1_id || '').trim().toUpperCase();
  if (OFFICIAL_L1_MAP[l1Id]) return OFFICIAL_L1_MAP[l1Id];
  const l1Ar = String(d.taxonomy_l1_ar || '').trim();
  if (!l1Ar) return null;
  const m = l1Ar.match(/^_?([1-8])_/);
  if (m) return OFFICIAL_L1_MAP[`L1-0${m[1]}`] || l1Ar;
  return l1Ar;
}

function normalizeMethodEn(raw: any): string | null {
  if (raw === null || raw === undefined) return null;
  const val = String(raw).trim();
  if (!val) return null;
  const low = val.toLowerCase();
  if (low.includes('semi') || val.includes('نصف آلي') || val.includes('نصف الي') || val.includes('شبه آلي')) {
    return 'Semi-Automated';
  }
  if (low.includes('manual') || val.includes('يدوي') || val.includes('يدوى')) {
    return 'Manual';
  }
  if (low.includes('auto') || val.includes('آلي') || val.includes('آلى') || val.includes('الي')) {
    return 'Automated';
  }
  return val;
}

function normalizeControlTypeBi(raw: any): string | null {
  if (raw === null || raw === undefined) return null;
  const val = String(raw).trim();
  if (!val) return null;
  const low = val.toLowerCase();
  if (low.includes('corrective') || val.includes('تصحيح')) return 'ضوابط تصحيحية Corrective';
  if (low.includes('detective') || val.includes('كاشف')) return 'ضوابط كاشفة Detective';
  if (low.includes('preventive') || val.includes('مانع') || val.includes('وقائ')) return 'ضوابط مانعة Preventive';
  return val;
}

function normalizeEffectivenessAr(raw: any): string | null {
  if (raw === null || raw === undefined) return null;
  const val = String(raw).trim();
  if (!val) return null;
  if (val.includes('غير فعال') || val.includes('لا يوجد')) {
    return val.includes('لا يوجد') ? val : 'ضابط رقابي غير فعال';
  }
  if (val.includes('تطوير') || val.includes('يحتاج') || val.includes('تجويد') || val.includes('ضعيف')) {
    return 'ضابط رقابي يحتاج الى التطوير';
  }
  return val;
}

/**
 * Pure Node.js XLSX exporter using JSZip + the bank's Official_RCSA_Template.xlsx.
 * Used when python3 is absent in the deployed container.
 */
export async function exportRcsaWorkbookInNode(payload: {
  unit_id: string;
  unit_name_ar?: string;
  strategic_objective?: string;
  risks: Array<Record<string, any>>;
  phase2c: Record<string, any>;
}): Promise<Buffer> {
  if (!fs.existsSync(TEMPLATE_PATH)) {
    throw new Error('Official RCSA workbook template is missing');
  }
  const rows = payload.risks || [];
  if (!rows.length) {
    throw new Error('لا توجد مخاطر محفوظة للتصدير.');
  }

  const changedCells: Record<string, string | number | null> = {};
  const styleOverrides: Record<string, string> = {};
  const dynamicMerges: string[] = [];

  for (let rClear = FIRST_ROW; rClear < 28; rClear++) {
    for (const col of ALL_COLS) {
      changedCells[`${col}${rClear}`] = null;
    }
  }

  if (payload.unit_name_ar) {
    changedCells['M3'] = `نموذج المخاطر الافتراضي "${payload.unit_name_ar}"`;
  }
  if (payload.strategic_objective) {
    changedCells['H5'] = payload.strategic_objective;
  }
  changedCells['AA6'] = 'التقدير النهائي للمخاطرة ومدى فاعلية الإجراءات الرقابية المطبقة ككل';

  let currentRow = FIRST_ROW;
  rows.forEach((risk, idx) => {
    const d = risk.current_draft_input || {};
    const c = risk.calculated_output || {};
    const p = (payload.phase2c || {})[risk.risk_id] || {};
    const inputs = p.inputs || {};
    const result = p.result || {};
    const nfi = result.nfi_dimensions || {};
    const esg = Array.isArray(result.esg_pillars) ? result.esg_pillars : [];
    const ctrls: Array<Record<string, any>> = Array.isArray(d.controls) ? d.controls : [];
    const count = Math.max(1, ctrls.length);

    const accLabel = result.acceptance_label_ar || d.final_risk_acceptance || null;
    const accClass = result.acceptance_class;

    const firstValues: Record<string, string | number | null> = {
      C: idx + 1,
      D: d.process_name ?? null,
      E: d.strategic_objective ?? null,
      F: d.risk_library_name ?? null,
      G: d.risk_description ?? null,
      H: result.key_risk === 'YES' ? 'yes' : result.key_risk === 'NO' ? 'no' : null,
      I: d.expected_frequency_text ?? null,
      J: c.individual_financial_impact_egp ?? null,
      K: c.expected_annual_loss_egp ?? null,
      L: c.annualized_financial_rating ?? null,
      S: c.selected_workbook_rrf_key ?? null,
      T: c.residual_financial_amount_egp ?? null,
      U: c.continuous_residual_rating ?? null,
      V: nfi.service ?? null,
      W: nfi.reputation ?? null,
      X: nfi.regulatory ?? null,
      Y: nfi.legal ?? null,
      Z: result.nfi_overall ?? null,
      AA: accLabel,
      AB:
        accClass === 3 || accClass === 4
          ? inputs.corrective_action || d.active_corrective_action_ar || null
          : accClass === 2
            ? inputs.corrective_action || null
            : null,
      AC: d.active_rationale_ar || inputs.acceptance_rationale || null,
      AD: formatLevel1Official(d),
      AE:
        result.esg_status === 'ASSESSED'
          ? esg.join(', ')
          : result.esg_status === 'NOT_APPLICABLE' || result.esg_status === 'NO_DOCUMENTED_LINK'
            ? 'لا توجد صلة موثقة'
            : null,
    };

    for (const [col, val] of Object.entries(firstValues)) {
      if (val !== null && val !== undefined) {
        changedCells[`${col}${currentRow}`] = val;
      }
    }

    if (accLabel) {
      if (accClass === 4 || String(accLabel).includes('غير مقبولة')) {
        styleOverrides[`AA${currentRow}`] = '241';
      } else if (accClass === 2 || accClass === 3 || String(accLabel).includes('تجويد')) {
        styleOverrides[`AA${currentRow}`] = '217';
      } else {
        styleOverrides[`AA${currentRow}`] = '157';
      }
    }

    ctrls.forEach((ctrl, offset) => {
      const r = currentRow + offset;
      const mappings: Array<[string, any]> = [
        ['M', ctrl.control_description],
        ['N', ctrl.control_owner],
        ['O', normalizeMethodEn(ctrl.control_method_raw)],
        ['P', normalizeEffectivenessAr(ctrl.effectiveness_raw)],
        ['Q', ctrl.control_frequency_raw],
        ['R', normalizeControlTypeBi(ctrl.control_type_raw)],
      ];
      for (const [col, val] of mappings) {
        if (val !== null && val !== undefined) {
          changedCells[`${col}${r}`] = val;
        }
      }
      const effVal = String(normalizeEffectivenessAr(ctrl.effectiveness_raw) || '');
      if (effVal.includes('غير فعال') || effVal.includes('لا يوجد')) {
        styleOverrides[`P${r}`] = '241';
      } else if (
        effVal.includes('تطوير') ||
        effVal.includes('يحتاج') ||
        effVal.includes('تجويد') ||
        effVal.includes('ضعيف')
      ) {
        styleOverrides[`P${r}`] = '217';
      } else if (effVal && !effVal.includes('PENDING')) {
        styleOverrides[`P${r}`] = '159';
      }
    });

    if (count > 1) {
      const endRow = currentRow + count - 1;
      for (const mcol of RISK_MERGE_COL_LETTERS) {
        dynamicMerges.push(`${mcol}${currentRow}:${mcol}${endRow}`);
      }
    }
    currentRow += count;
  });

  const templateBytes = fs.readFileSync(TEMPLATE_PATH);
  const zip = await JSZip.loadAsync(templateBytes);
  const sheetFile = zip.file('xl/worksheets/sheet1.xml');
  if (!sheetFile) {
    throw new Error('Official RCSA workbook template sheet1.xml is missing');
  }
  let sourceXml = await sheetFile.async('string');

  for (const [address, value] of Object.entries(changedCells)) {
    const pattern = new RegExp(
      `<c\\b(?=[^>]*\\br="${escapeRegex(address)}")[^>]*?(?:/>|>[\\s\\S]*?</c>)`
    );
    const match = pattern.exec(sourceXml);
    if (!match) continue;
    const originalOpen = match[0].split('>', 1)[0].replace(/\/$/, '');
    let base = originalOpen.replace(/\s+t="[^"]*"/g, '');
    if (address in styleOverrides) {
      const newS = styleOverrides[address];
      if (/\bs="[^"]*"/.test(base)) {
        base = base.replace(/\bs="[^"]*"/, `s="${newS}"`);
      } else {
        base = `${base} s="${newS}"`;
      }
    }
    let replacementCell: string;
    if (value === null) {
      replacementCell = `${base}/>`;
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      replacementCell = `${base} t="n"><v>${value}</v></c>`;
    } else {
      replacementCell = `${base} t="inlineStr"><is><t>${escapeXml(String(value))}</t></is></c>`;
    }
    sourceXml =
      sourceXml.slice(0, match.index) + replacementCell + sourceXml.slice(match.index + match[0].length);
  }

  const mergeBlockMatch = /<mergeCells\b[^>]*>[\s\S]*?<\/mergeCells>/.exec(sourceXml);
  if (mergeBlockMatch) {
    const existingMerges = [...mergeBlockMatch[0].matchAll(/<mergeCell\s+ref="([^"]+)"\s*\/>/g)].map(
      (m) => m[1]
    );
    const keptMerges = existingMerges.filter((ref) => {
      const nums = (ref.match(/\d+/g) || []).map(Number);
      return nums.every((n) => n < FIRST_ROW || n > 100);
    });
    const finalMerges = [...keptMerges, ...dynamicMerges];
    const newMergeXml =
      `<mergeCells count="${finalMerges.length}">` +
      finalMerges.map((ref) => `<mergeCell ref="${ref}"/>`).join('') +
      `</mergeCells>`;
    sourceXml =
      sourceXml.slice(0, mergeBlockMatch.index) +
      newMergeXml +
      sourceXml.slice(mergeBlockMatch.index + mergeBlockMatch[0].length);
  }

  zip.file('xl/worksheets/sheet1.xml', sourceXml);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
