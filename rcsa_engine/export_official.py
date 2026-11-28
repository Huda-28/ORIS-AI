"""Preserve the supplied official template while exporting a reviewed Syndicated Loans RCSA.

Run with JSON on stdin and output base64-encoded XLSX on stdout.
Uses only the Python standard library and fails closed for unapproved inputs.
"""
from __future__ import annotations
import base64
import json
import os
from pathlib import Path
import sys
import tempfile
import zipfile
import re
from html import escape as xml_escape


TEMPLATE = Path(__file__).resolve().parents[1] / "reference_data" / "binary" / "Official_RCSA_Template.xlsx"


OFFICIAL_L1_MAP = {
    "L1-01": "_1_احتيال داخلي",
    "L1-02": "_2_احتيال خارجي",
    "L1-03": "_3_وسائل الاحتيال على بطاقات الائتمان",
    "L1-04": "_4_ممارسات العمالة وأمن مواقع العمل",
    "L1-05": "_5_ عملاء و منتجات",
    "L1-06": "_6_أضرار الأصول المادية",
    "L1-07": "_7_تعطل العمل وفشل النظام",
    "L1-08": "_8_تنفيذ وتوصيل وإدارة العمليات",
}


def format_level1_official(d: dict) -> str | None:
    l1_id = str(d.get("taxonomy_l1_id") or "").strip().upper()
    if l1_id in OFFICIAL_L1_MAP:
        return OFFICIAL_L1_MAP[l1_id]
    l1_ar = str(d.get("taxonomy_l1_ar") or "").strip()
    if not l1_ar:
        return None
    m = re.match(r"^_?([1-8])_", l1_ar)
    if m:
        return OFFICIAL_L1_MAP.get(f"L1-0{m.group(1)}", l1_ar)
    return l1_ar


def normalize_method_en(raw) -> str | None:
    if raw is None:
        return None
    val = str(raw).strip()
    if not val:
        return None
    low = val.lower()
    if "semi" in low or "نصف آلي" in val or "نصف الي" in val or "شبه آلي" in val or "شبه آلى" in val or "شبه الي" in val:
        return "Semi-Automated"
    if "manual" in low or "يدوي" in val or "يدوى" in val:
        return "Manual"
    if "auto" in low or "آلي" in val or "آلى" in val or "الي" in val or "الى" in val:
        return "Automated"
    return val


def normalize_control_type_bi(raw) -> str | None:
    if raw is None:
        return None
    val = str(raw).strip()
    if not val:
        return None
    low = val.lower()
    if "corrective" in low or "تصحيح" in val:
        return "ضوابط تصحيحية Corrective"
    if "detective" in low or "كاشف" in val:
        return "ضوابط كاشفة Detective"
    if "preventive" in low or "مانع" in val or "وقائ" in val:
        return "ضوابط مانعة Preventive"
    return val


def normalize_effectiveness_ar(raw) -> str | None:
    if raw is None:
        return None
    val = str(raw).strip()
    if not val:
        return None
    if "غير فعال" in val or "لا يوجد" in val:
        return val if "لا يوجد" in val else "ضابط رقابي غير فعال"
    if "تطوير" in val or "يحتاج" in val or "تجويد" in val or "ضعيف" in val:
        return "ضابط رقابي يحتاج الى التطوير"
    return val


def export(payload: dict) -> bytes:
    if payload.get("unit_id") != "BU-SYNDICATED":
        raise ValueError("تصدير التنسيق المرجعي المتاح مخصص حاليًا للقروض المشتركة؛ ملف القالب لهذه الوحدة الأخرى غير متوفر.")
    risks = payload.get("risks") or []
    if len(risks) != 8:
        raise ValueError("لا يمكن تصدير القالب المرجعي: يلزم مطابقة المخاطر الثماني الخاصة بالقروض المشتركة.")
    phase2c = payload.get("phase2c") or {}
    for r in risks:
        entry = phase2c.get(r["risk_id"])
        if not entry or not entry.get("result", {}).get("ready_for_export"):
            raise ValueError(f"يجب استكمال NFI وESG وتصنيف القبول قبل التصدير: {r['risk_id']}")
    if not TEMPLATE.is_file():
        raise FileNotFoundError("Original official Excel template is missing")
    rows_used = set()
    changed_cells: dict[str, str | int | float] = {}
    style_overrides: dict[str, str] = {}

    def write_cell(address: str, value):
        if not re.fullmatch(r"(?:[A-Z]{1,2})(?:[1-9][0-9]*)", address):
            raise ValueError("Invalid cell reference")
        if not isinstance(value, (str, int, float)) or isinstance(value, bool):
            raise ValueError("Unsupported exported cell value")
        changed_cells[address] = value

    write_cell("AA6", "التقدير النهائي للمخاطرة ومدى فاعلية الإجراءات الرقابية المطبقة ككل")

    for risk in risks:
        row = risk.get("excel_row")
        if not isinstance(row, int) or row < 8 or row > 27 or row in rows_used:
            raise ValueError("Invalid or duplicate historical risk row; cannot safely write the official template")
        rows_used.add(row)
        d = risk.get("current_draft_input") or {}
        c = risk.get("calculated_output") or {}
        meta = phase2c[risk["risk_id"]]
        f = meta["inputs"]
        v = meta["result"]
        source = risk.get("original_source") or {}
        ctrl_rows = source.get("control_rows") or [row]
        ctrls = d.get("controls") or []
        if len(ctrl_rows) < len(ctrls):
            raise ValueError("More controls than source template has rows; refusing to overwrite other risks")
        values = {
            "D": d.get("process_name"), "E": d.get("strategic_objective"),
            "F": d.get("risk_library_name"), "G": d.get("risk_description"),
            "H": "yes" if v["key_risk"] == "YES" else "no" if v["key_risk"] == "NO" else None,
            "I": d.get("expected_frequency_text"),
            "J": c.get("individual_financial_impact_egp"), "K": c.get("expected_annual_loss_egp"),
            "L": c.get("annualized_financial_rating"),
            "S": c.get("selected_workbook_rrf_key"), "T": c.get("residual_financial_amount_egp"),
            "U": c.get("continuous_residual_rating"),
            "V": v["nfi_dimensions"]["service"], "W": v["nfi_dimensions"]["reputation"],
            "X": v["nfi_dimensions"]["regulatory"], "Y": v["nfi_dimensions"]["legal"],
            "Z": v["nfi_overall"], "AA": v["acceptance_label_ar"],
            "AB": f.get("corrective_action") if v["acceptance_class"] in (3, 4) else None,
            "AC": d.get("active_rationale_ar") or f.get("acceptance_rationale"),
            "AD": format_level1_official(d),
            "AE": ", ".join(v["esg_pillars"]) if v["esg_status"] == "ASSESSED" else "لا توجد صلة موثقة",
        }
        for col, value in values.items():
            if value is not None:
                write_cell(f"{col}{row}", value)
        acc_label = v.get("acceptance_label_ar") or ""
        acc_class = v.get("acceptance_class")
        if acc_label:
            if acc_class == 4 or "غير مقبولة" in str(acc_label):
                style_overrides[f"AA{row}"] = "241"
            elif acc_class in (2, 3) or "تجويد" in str(acc_label):
                style_overrides[f"AA{row}"] = "217"
            else:
                style_overrides[f"AA{row}"] = "157"
        for idx, control in enumerate(ctrls):
            control_row = int(ctrl_rows[idx])
            if control_row < 8 or control_row > 27:
                raise ValueError("Control row out of original template range")
            for col, key in (("M", "control_description"), ("N", "control_owner"),
                             ("O", "control_method_raw"), ("P", "effectiveness_raw"),
                             ("Q", "control_frequency_raw"), ("R", "control_type_raw")):
                value = control.get(key)
                if col == "O":
                    value = normalize_method_en(value)
                elif col == "P":
                    value = normalize_effectiveness_ar(value)
                elif col == "R":
                    value = normalize_control_type_bi(value)
                if value is not None:
                    write_cell(f"{col}{control_row}", value)
            eff_val = str(normalize_effectiveness_ar(control.get("effectiveness_raw")) or "")
            if "غير فعال" in eff_val or "لا يوجد" in eff_val:
                style_overrides[f"P{control_row}"] = "241"
            elif "تطوير" in eff_val or "يحتاج" in eff_val or "تجويد" in eff_val or "ضعيف" in eff_val:
                style_overrides[f"P{control_row}"] = "217"
            elif eff_val and "PENDING" not in eff_val:
                style_overrides[f"P{control_row}"] = "159"
    fd, output_path = tempfile.mkstemp(suffix=".xlsx")
    os.close(fd)
    try:
        # Preserve the bank workbook XML package, including styles, merges,
        # formulas, helper tables and all unrelated worksheets unchanged.
        with zipfile.ZipFile(TEMPLATE) as original:
            source_xml = original.read('xl/worksheets/sheet1.xml').decode('utf-8')
            for address, value in changed_cells.items():
                pattern = re.compile(r'<c\b(?=[^>]*\br="' + re.escape(address) + r'")[^>]*?(?:/>|>.*?</c>)', re.DOTALL)
                match = pattern.search(source_xml)
                if not match:
                    raise ValueError(f"Missing original template cell {address}; cannot preserve structure")
                original_open = match.group(0).split('>', 1)[0].rstrip('/>')
                base = re.sub(r'\s+t="[^"]*"', '', original_open)
                if address in style_overrides:
                    new_s = style_overrides[address]
                    if re.search(r'\bs="[^"]*"', base):
                        base = re.sub(r'\bs="[^"]*"', f's="{new_s}"', base)
                    else:
                        base = f'{base} s="{new_s}"'
                if type(value) in (int, float):
                    replacement_cell = f'{base} t="n"><v>{value}</v></c>'
                else:
                    replacement_cell = f'{base} t="inlineStr"><is><t>{xml_escape(str(value), quote=False)}</t></is></c>'
                source_xml = source_xml[:match.start()] + replacement_cell + source_xml[match.end():]
            with zipfile.ZipFile(output_path, 'w') as output:
                for entry in original.infolist():
                    blob = source_xml.encode('utf-8') if entry.filename == 'xl/worksheets/sheet1.xml' else original.read(entry.filename)
                    output.writestr(entry, blob)
        return Path(output_path).read_bytes()
    finally:
        if Path(output_path).exists():
            Path(output_path).unlink()


def main():
    data = json.load(sys.stdin)
    out = export(data)
    sys.stdout.write(base64.b64encode(out).decode("ascii"))


if __name__ == "__main__":
    main()
