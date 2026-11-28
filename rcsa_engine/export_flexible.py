"""RCSA review/export for any unit using the provided bank workbook as a layout.

This exporter does not infer assessments. Every populated cell originates from a saved
risk input, an authoritative Python calculation, or a saved Phase 2C assessment.
Approved eight-risk Syndicated Loans exports continue to use export_official.py.
"""
from __future__ import annotations

import base64
from copy import copy
from html import escape as xml_escape
from io import BytesIO
import json
import os
from pathlib import Path
import re
import sys
import tempfile
import zipfile

try:
    from openpyxl import load_workbook  # type: ignore
    from openpyxl.styles import PatternFill  # type: ignore
except ImportError:
    load_workbook = None
    PatternFill = None

TEMPLATE = Path(__file__).resolve().parents[1] / 'reference_data' / 'binary' / 'Official_RCSA_Template.xlsx'
FIRST_ROW = 8
DATA_COLS = range(3, 32)  # C through AE, as in the supplied official template
RISK_MERGE_COLS = (3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31)
RISK_MERGE_COL_LETTERS = (
    'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L',
    'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z', 'AA', 'AB', 'AC', 'AD', 'AE'
)


OFFICIAL_L1_MAP = {
    'L1-01': '_1_احتيال داخلي',
    'L1-02': '_2_احتيال خارجي',
    'L1-03': '_3_وسائل الاحتيال على بطاقات الائتمان',
    'L1-04': '_4_ممارسات العمالة وأمن مواقع العمل',
    'L1-05': '_5_ عملاء و منتجات',
    'L1-06': '_6_أضرار الأصول المادية',
    'L1-07': '_7_تعطل العمل وفشل النظام',
    'L1-08': '_8_تنفيذ وتوصيل وإدارة العمليات',
}


def format_level1_official(d: dict) -> str | None:
    l1_id = str(d.get('taxonomy_l1_id') or '').strip().upper()
    if l1_id in OFFICIAL_L1_MAP:
        return OFFICIAL_L1_MAP[l1_id]
    l1_ar = str(d.get('taxonomy_l1_ar') or '').strip()
    if not l1_ar:
        return None
    m = re.match(r'^_?([1-8])_', l1_ar)
    if m:
        return OFFICIAL_L1_MAP.get(f'L1-0{m.group(1)}', l1_ar)
    return l1_ar


def normalize_method_en(raw) -> str | None:
    if raw is None:
        return None
    val = str(raw).strip()
    if not val:
        return None
    low = val.lower()
    if 'semi' in low or 'نصف آلي' in val or 'نصف الي' in val or 'شبه آلي' in val or 'شبه آلى' in val or 'شبه الي' in val:
        return 'Semi-Automated'
    if 'manual' in low or 'يدوي' in val or 'يدوى' in val:
        return 'Manual'
    if 'auto' in low or 'آلي' in val or 'آلى' in val or 'الي' in val or 'الى' in val:
        return 'Automated'
    return val


def normalize_control_type_bi(raw) -> str | None:
    if raw is None:
        return None
    val = str(raw).strip()
    if not val:
        return None
    low = val.lower()
    if 'corrective' in low or 'تصحيح' in val:
        return 'ضوابط تصحيحية Corrective'
    if 'detective' in low or 'كاشف' in val:
        return 'ضوابط كاشفة Detective'
    if 'preventive' in low or 'مانع' in val or 'وقائ' in val:
        return 'ضوابط مانعة Preventive'
    return val


def normalize_effectiveness_ar(raw) -> str | None:
    if raw is None:
        return None
    val = str(raw).strip()
    if not val:
        return None
    if 'غير فعال' in val or 'لا يوجد' in val:
        return val if 'لا يوجد' in val else 'ضابط رقابي غير فعال'
    if 'تطوير' in val or 'يحتاج' in val or 'تجويد' in val or 'ضعيف' in val:
        return 'ضابط رقابي يحتاج الى التطوير'
    return val


def _export_stdlib_xml(rows: list, phase2c: dict, unit_name_ar: str | None = None, strategic_objective: str | None = None) -> bytes:
    """Pure Python standard-library exporter preserving the official bank XLSX package, styles, and merges."""
    changed_cells: dict[str, str | int | float | None] = {}
    style_overrides: dict[str, str] = {}
    dynamic_merges: list[str] = []

    all_cols = (
        'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L',
        'M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V',
        'W', 'X', 'Y', 'Z', 'AA', 'AB', 'AC', 'AD', 'AE',
    )
    for r_clear in range(FIRST_ROW, 28):
        for col in all_cols:
            changed_cells[f'{col}{r_clear}'] = None

    if unit_name_ar:
        changed_cells['M3'] = f'نموذج المخاطر الافتراضي "{unit_name_ar}"'
    if strategic_objective:
        changed_cells['H5'] = strategic_objective
    changed_cells['AA6'] = 'التقدير النهائي للمخاطرة ومدى فاعلية الإجراءات الرقابية المطبقة ككل'

    current_row = FIRST_ROW
    for index, risk in enumerate(rows, 1):
        d = risk.get('current_draft_input') or {}
        c = risk.get('calculated_output') or {}
        p = phase2c.get(risk.get('risk_id')) or {}
        inputs = p.get('inputs') or {}
        result = p.get('result') or {}
        nfi = result.get('nfi_dimensions') or {}
        esg = result.get('esg_pillars') or []
        if not isinstance(esg, list):
            esg = []

        ctrls = d.get('controls') or []
        count = max(1, len(ctrls))

        acc_label = result.get('acceptance_label_ar') or d.get('final_risk_acceptance')
        acc_class = result.get('acceptance_class')

        first_values = {
            'C': index,
            'D': d.get('process_name'),
            'E': d.get('strategic_objective'),
            'F': d.get('risk_library_name'),
            'G': d.get('risk_description'),
            'H': 'yes' if result.get('key_risk') == 'YES' else ('no' if result.get('key_risk') == 'NO' else None),
            'I': d.get('expected_frequency_text'),
            'J': c.get('individual_financial_impact_egp'),
            'K': c.get('expected_annual_loss_egp'),
            'L': c.get('annualized_financial_rating'),
            'S': c.get('selected_workbook_rrf_key'),
            'T': c.get('residual_financial_amount_egp'),
            'U': c.get('continuous_residual_rating'),
            'V': nfi.get('service'),
            'W': nfi.get('reputation'),
            'X': nfi.get('regulatory'),
            'Y': nfi.get('legal'),
            'Z': result.get('nfi_overall'),
            'AA': acc_label,
            'AB': (
                inputs.get('corrective_action') or d.get('active_corrective_action_ar') or None
                if acc_class in (3, 4)
                else (
                    (inputs.get('corrective_action') or None)
                    if acc_class == 2
                    else None
                )
            ),
            'AC': d.get('active_rationale_ar') or inputs.get('acceptance_rationale'),
            'AD': format_level1_official(d),
            'AE': ', '.join(esg) if result.get('esg_status') == 'ASSESSED' else (
                'لا توجد صلة موثقة' if result.get('esg_status') in ('NOT_APPLICABLE', 'NO_DOCUMENTED_LINK') else None
            ),
        }
        for col, val in first_values.items():
            if val is not None:
                changed_cells[f'{col}{current_row}'] = val

        # Color-coded style for AA (Final Risk Acceptance)
        if acc_label:
            if acc_class == 4 or 'غير مقبولة' in str(acc_label):
                style_overrides[f'AA{current_row}'] = '241'  # Orange fill in bank template
            elif acc_class in (2, 3) or 'تجويد' in str(acc_label):
                style_overrides[f'AA{current_row}'] = '217'  # Yellow fill in bank template
            else:
                style_overrides[f'AA{current_row}'] = '157'  # Green fill in bank template

        for offset, control in enumerate(ctrls):
            r = current_row + offset
            for col, key in (
                ('M', 'control_description'), ('N', 'control_owner'),
                ('O', 'control_method_raw'), ('P', 'effectiveness_raw'),
                ('Q', 'control_frequency_raw'), ('R', 'control_type_raw'),
            ):
                val = control.get(key)
                if col == 'O':
                    val = normalize_method_en(val)
                elif col == 'P':
                    val = normalize_effectiveness_ar(val)
                elif col == 'R':
                    val = normalize_control_type_bi(val)
                if val is not None:
                    changed_cells[f'{col}{r}'] = val

            eff_val = str(normalize_effectiveness_ar(control.get('effectiveness_raw')) or '')
            if 'غير فعال' in eff_val or 'لا يوجد' in eff_val:
                style_overrides[f'P{r}'] = '241'  # Orange fill in bank template
            elif 'تطوير' in eff_val or 'يحتاج' in eff_val or 'تجويد' in eff_val or 'ضعيف' in eff_val:
                style_overrides[f'P{r}'] = '217'  # Yellow (#FFFF00) fill in bank template
            elif eff_val and 'PENDING' not in eff_val:
                style_overrides[f'P{r}'] = '159'  # Green fill in bank template

        if count > 1:
            end_row = current_row + count - 1
            for mcol in RISK_MERGE_COL_LETTERS:
                dynamic_merges.append(f'{mcol}{current_row}:{mcol}{end_row}')

        current_row += count

    fd, output_path = tempfile.mkstemp(suffix='.xlsx')
    os.close(fd)
    try:
        with zipfile.ZipFile(TEMPLATE) as original:
            source_xml = original.read('xl/worksheets/sheet1.xml').decode('utf-8')
            for address, value in changed_cells.items():
                pattern = re.compile(r'<c\b(?=[^>]*\br="' + re.escape(address) + r'")[^>]*?(?:/>|>.*?</c>)', re.DOTALL)
                match = pattern.search(source_xml)
                if not match:
                    continue
                original_open = match.group(0).split('>', 1)[0].rstrip('/>')
                base = re.sub(r'\s+t="[^"]*"', '', original_open)
                if address in style_overrides:
                    new_s = style_overrides[address]
                    if re.search(r'\bs="[^"]*"', base):
                        base = re.sub(r'\bs="[^"]*"', f's="{new_s}"', base)
                    else:
                        base = f'{base} s="{new_s}"'
                if value is None:
                    replacement_cell = f'{base}/>'
                elif type(value) in (int, float):
                    replacement_cell = f'{base} t="n"><v>{value}</v></c>'
                else:
                    replacement_cell = f'{base} t="inlineStr"><is><t>{xml_escape(str(value), quote=False)}</t></is></c>'
                source_xml = source_xml[:match.start()] + replacement_cell + source_xml[match.end():]

            # Update <mergeCells> in sheet1.xml so row-8..27 hardcoded merges are replaced with dynamic_merges
            merge_block_match = re.search(r'<mergeCells\b[^>]*>.*?</mergeCells>', source_xml, re.DOTALL)
            if merge_block_match:
                existing_merges = re.findall(r'<mergeCell\s+ref="([^"]+)"\s*/>', merge_block_match.group(0))
                kept_merges = []
                for ref in existing_merges:
                    m_rows = [int(n) for n in re.findall(r'\d+', ref)]
                    # Keep header merges (<8) and helper table merges (>100)
                    if all(r_num < FIRST_ROW or r_num > 100 for r_num in m_rows):
                        kept_merges.append(ref)
                final_merges = kept_merges + dynamic_merges
                new_merge_xml = (
                    f'<mergeCells count="{len(final_merges)}">'
                    + ''.join(f'<mergeCell ref="{ref}"/>' for ref in final_merges)
                    + '</mergeCells>'
                )
                source_xml = source_xml[:merge_block_match.start()] + new_merge_xml + source_xml[merge_block_match.end():]

            with zipfile.ZipFile(output_path, 'w') as output:
                for entry in original.infolist():
                    blob = source_xml.encode('utf-8') if entry.filename == 'xl/worksheets/sheet1.xml' else original.read(entry.filename)
                    output.writestr(entry, blob)
        return Path(output_path).read_bytes()
    finally:
        if Path(output_path).exists():
            Path(output_path).unlink()


def export(payload: dict) -> bytes:
    rows = payload.get('risks') or []
    if not rows:
        raise ValueError('لا توجد مخاطر محفوظة للتصدير.')
    if not TEMPLATE.is_file():
        raise FileNotFoundError('Official RCSA workbook template is missing')

    phase2c = payload.get('phase2c') or {}
    unit_name_ar = payload.get('unit_name_ar')
    strategic_objective = payload.get('strategic_objective')

    if load_workbook is None:
        return _export_stdlib_xml(rows, phase2c, unit_name_ar=unit_name_ar, strategic_objective=strategic_objective)

    wb = load_workbook(TEMPLATE)
    ws = wb['Risk Profile']
    if str(ws['AE6'].value).strip() != 'ESG':
        raise ValueError('The template does not include the expected ESG column AE')

    if unit_name_ar:
        ws['M3'] = f'نموذج المخاطر الافتراضي "{unit_name_ar}"'
    if strategic_objective:
        ws['H5'] = strategic_objective
    ws['AA6'] = 'التقدير النهائي للمخاطرة ومدى فاعلية الإجراءات الرقابية المطبقة ككل'

    for merged in list(ws.merged_cells.ranges):
        if merged.min_row >= FIRST_ROW and merged.min_col <= 31:
            ws.unmerge_cells(str(merged))
    base_style = {col: copy(ws.cell(FIRST_ROW, col)._style) for col in DATA_COLS}
    ctrl_style = {col: copy(ws.cell(FIRST_ROW + 1, col)._style) for col in DATA_COLS}
    row_counts = [max(1, len((r.get('current_draft_input') or {}).get('controls') or [])) for r in rows]
    max_row = max(27, FIRST_ROW + sum(row_counts) - 1)
    if max_row >= 850:
        raise ValueError('عدد الصفوف يتجاوز نطاق العرض المدعوم في قالب البنك.')
    for row in ws.iter_rows(min_row=FIRST_ROW, max_row=max_row, min_col=3, max_col=31):
        for cell in row:
            cell.value = None

    current_row = FIRST_ROW
    for index, (risk, count) in enumerate(zip(rows, row_counts), 1):
        d = risk.get('current_draft_input') or {}
        c = risk.get('calculated_output') or {}
        p = phase2c.get(risk.get('risk_id')) or {}
        inputs = p.get('inputs') or {}
        result = p.get('result') or {}
        nfi = result.get('nfi_dimensions') or {}
        esg = result.get('esg_pillars') or []
        if not isinstance(esg, list):
            esg = []
        first_values = {
            'C': index, 'D': d.get('process_name'), 'E': d.get('strategic_objective'),
            'F': d.get('risk_library_name'), 'G': d.get('risk_description'),
            'H': 'yes' if result.get('key_risk') == 'YES' else ('no' if result.get('key_risk') == 'NO' else None),
            'I': d.get('expected_frequency_text'), 'J': c.get('individual_financial_impact_egp'),
            'K': c.get('expected_annual_loss_egp'), 'L': c.get('annualized_financial_rating'),
            'S': c.get('selected_workbook_rrf_key'), 'T': c.get('residual_financial_amount_egp'),
            'U': c.get('continuous_residual_rating'),
            'V': nfi.get('service'), 'W': nfi.get('reputation'),
            'X': nfi.get('regulatory'), 'Y': nfi.get('legal'),
            'Z': result.get('nfi_overall'), 'AA': result.get('acceptance_label_ar'),
            'AB': (
                inputs.get('corrective_action') or d.get('active_corrective_action_ar') or None
                if result.get('acceptance_class') in (3, 4)
                else ((inputs.get('corrective_action') or None) if result.get('acceptance_class') == 2 else None)
            ),
            'AC': d.get('active_rationale_ar') or inputs.get('acceptance_rationale'),
            'AD': format_level1_official(d),
            'AE': ', '.join(esg) if result.get('esg_status') == 'ASSESSED' else
                  ('لا توجد صلة موثقة' if result.get('esg_status') in ('NOT_APPLICABLE', 'NO_DOCUMENTED_LINK') else None),
        }
        for col, value in first_values.items():
            if value is not None:
                cell = ws[f'{col}{current_row}']
                cell.value = value
        acc_label = result.get('acceptance_label_ar') or d.get('final_risk_acceptance')
        acc_class = result.get('acceptance_class')
        if acc_label and PatternFill is not None:
            if acc_class == 4 or 'غير مقبولة' in str(acc_label):
                ws[f'AA{current_row}'].fill = PatternFill('solid', fgColor='F79646')
            elif acc_class in (2, 3) or 'تجويد' in str(acc_label):
                ws[f'AA{current_row}'].fill = PatternFill('solid', fgColor='FFFF00')
            else:
                ws[f'AA{current_row}'].fill = PatternFill('solid', fgColor='99FF99')
        ctrls = d.get('controls') or []
        for offset in range(count):
            r = current_row + offset
            for col in DATA_COLS:
                ws.cell(r, col)._style = copy((base_style if offset == 0 else ctrl_style)[col])
            if offset >= len(ctrls):
                continue
            control = ctrls[offset]
            for col, key in (
                ('M', 'control_description'), ('N', 'control_owner'),
                ('O', 'control_method_raw'), ('P', 'effectiveness_raw'),
                ('Q', 'control_frequency_raw'), ('R', 'control_type_raw'),
            ):
                val = control.get(key)
                if col == 'O':
                    val = normalize_method_en(val)
                elif col == 'P':
                    val = normalize_effectiveness_ar(val)
                elif col == 'R':
                    val = normalize_control_type_bi(val)
                if val is not None:
                    ws[f'{col}{r}'] = val
            eff_val = str(normalize_effectiveness_ar(control.get('effectiveness_raw')) or '')
            if PatternFill is not None:
                if 'غير فعال' in eff_val or 'لا يوجد' in eff_val:
                    ws[f'P{r}'].fill = PatternFill('solid', fgColor='F79646')
                elif 'تطوير' in eff_val or 'يحتاج' in eff_val or 'تجويد' in eff_val or 'ضعيف' in eff_val:
                    ws[f'P{r}'].fill = PatternFill('solid', fgColor='FFFF00')
                elif eff_val and 'PENDING' not in eff_val:
                    ws[f'P{r}'].fill = PatternFill('solid', fgColor='99FF99')
        if count > 1:
            for col in RISK_MERGE_COLS:
                ws.merge_cells(start_row=current_row, start_column=col,
                               end_row=current_row + count - 1, end_column=col)
        current_row += count
    output = BytesIO()
    wb.save(output)
    return output.getvalue()


def main() -> None:
    data = json.load(sys.stdin)
    sys.stdout.write(base64.b64encode(export(data)).decode('ascii'))


if __name__ == '__main__':
    main()
