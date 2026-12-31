from __future__ import annotations

import argparse
import json
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

from openpyxl import Workbook, load_workbook
from openpyxl.formatting.rule import FormulaRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.table import Table, TableStyleInfo


HEADER_FILL = PatternFill("solid", fgColor="1F4E78")
HEADER_FONT = Font(color="FFFFFF", bold=True)
SUBHEADER_FILL = PatternFill("solid", fgColor="D9EAF7")
WARNING_FILL = PatternFill("solid", fgColor="FFF2CC")
ERROR_FILL = PatternFill("solid", fgColor="FCE4D6")
OK_FILL = PatternFill("solid", fgColor="E2F0D9")
THIN_GREY = Side(style="thin", color="D9E1F2")


def compact(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, bool):
        return "Đúng" if value else "Sai"
    if isinstance(value, (dict, list)):
        return json.dumps(value, ensure_ascii=False, separators=(", ", ": "))
    return str(value)


def rel(root: Path, path: Path) -> str:
    try:
        return path.relative_to(root).as_posix()
    except ValueError:
        return str(path).replace("\\", "/")


def read_json(path: Path) -> Any:
    with path.open(encoding="utf-8") as handle:
        return json.load(handle)


def pairs_for(table: dict[str, list[str]], shot_id: str) -> list[str]:
    result = set(table.get(shot_id, []))
    for other, values in table.items():
        if shot_id in values:
            result.add(other)
    result.discard(shot_id)
    return sorted(result)


def add_table(ws, title: str, headers: list[str], rows: list[list[Any]], freeze: str = "A2") -> None:
    ws.sheet_view.showGridLines = False
    ws.append([title] + [None] * (len(headers) - 1))
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=len(headers))
    ws.cell(1, 1).font = Font(bold=True, size=14, color="1F1F1F")
    ws.cell(1, 1).fill = SUBHEADER_FILL
    ws.cell(1, 1).alignment = Alignment(vertical="center")
    ws.row_dimensions[1].height = 24
    ws.append(headers)
    header_row = 2
    for col in range(1, len(headers) + 1):
        cell = ws.cell(header_row, col)
        cell.fill = HEADER_FILL
        cell.font = HEADER_FONT
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = Border(bottom=THIN_GREY)
    for row in rows:
        ws.append([compact(value) for value in row])
    ws.freeze_panes = freeze
    ws.auto_filter.ref = f"A{header_row}:{get_column_letter(len(headers))}{max(header_row, ws.max_row)}"
    ws.row_dimensions[header_row].height = 34
    for row in ws.iter_rows(min_row=header_row + 1, max_row=ws.max_row):
        for cell in row:
            cell.alignment = Alignment(vertical="top", wrap_text=True)
            cell.border = Border(bottom=THIN_GREY)
    for col in range(1, len(headers) + 1):
        letter = get_column_letter(col)
        longest = len(str(headers[col - 1]))
        for cell in ws[letter][header_row:]:
            longest = max(longest, min(len(str(cell.value or "")), 55))
        ws.column_dimensions[letter].width = min(max(longest + 2, 12), 42)
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    if rows:
        ref = f"A{header_row}:{get_column_letter(len(headers))}{ws.max_row}"
        table = Table(displayName="T" + str(abs(hash(title))), ref=ref)
        table.tableStyleInfo = TableStyleInfo(name="TableStyleMedium2", showRowStripes=True, showColumnStripes=False)
        ws.add_table(table)


def main() -> None:
    parser = argparse.ArgumentParser(description="Export Retailer V2 shot/rule verification workbook")
    parser.add_argument("--source-root", type=Path, required=True, help="Checkout that contains the current work_space and temp sources")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    root = args.source_root.resolve()
    out = args.output.resolve()

    skill_rel = Path("source/apps/agent-service/work_space/.claude/skills/atelixx-growgold-retailer-v2")
    skill = root / skill_rel
    template_rel = Path("source/apps/agent-service/work_space/templates/retailer-tu-van-quay-v2")
    template_dir = root / template_rel
    pools_path = skill / "assets/pools.json"
    selection_path = skill / "assets/selection.json"
    template_path = template_dir / "template.json"
    instructions_path = template_dir / "instructions.md"
    excel_path = root / "temp/retailer-v2-kho-shot-tong-hop.xlsx"
    old_excel_path = root / "temp/retailer-v2-rule-v2-config.xlsx"

    pools = read_json(pools_path)
    selection = read_json(selection_path) if selection_path.exists() else {}
    template = read_json(template_path)

    source_wb = load_workbook(excel_path, read_only=True, data_only=True)
    source_ws = source_wb["Shots"]
    source_values = list(source_ws.values)
    source_headers = [str(value or "") for value in source_values[0]]
    source_rows = [
        dict(zip(source_headers, row))
        for row in source_values[1:]
        if any(value not in (None, "") for value in row)
    ]
    source_by_id = {str(row.get("shot_id")): row for row in source_rows if row.get("shot_id")}

    rule = pools.get("rule_v2") or {}
    rule_shots = rule.get("shots") or {}
    pool_shots: dict[str, dict[str, Any]] = {}
    pool_group: dict[str, str] = {}
    for group, entries in (pools.get("shots") or {}).items():
        for entry in entries:
            if entry.get("id"):
                pool_shots[str(entry["id"])] = entry
                pool_group[str(entry["id"])] = str(group)

    active_ids = list(rule_shots.keys())
    active_set = set(active_ids)
    all_source_ids = [str(row["shot_id"]) for row in source_rows if row.get("shot_id")]
    exclude = rule.get("exclude") or {}
    restrict = rule.get("restrict") or {}
    then = rule.get("then") or {}
    mom_touch = set(pools.get("mom_touch_ids") or [])

    shot_rows: list[list[Any]] = []
    for shot_id in all_source_ids:
        excel = source_by_id[shot_id]
        entry = pool_shots.get(shot_id, {})
        tags = str(rule_shots.get(shot_id, ""))
        flags = []
        for label, key in (("thùng", "needs_case"), ("lối đi", "needs_aisle"), ("kệ", "needs_shelf"), ("bé", "kid"), ("hộp lẻ", "loose_carton"), ("hero", "hero")):
            if entry.get(key):
                flags.append(label)
        status = "Đang dùng trong rule_v2" if shot_id in active_set else "Không active trong rule_v2"
        decision = excel.get("quyet_dinh_BAN_DUYET") or ""
        excel_note = excel.get("ghi_chu") or ""
        description = entry.get("action") or excel.get("mo_ta_hanh_dong") or ""
        source_action = excel.get("mo_ta_hanh_dong") or ""
        shot_rows.append([
            shot_id,
            status,
            pool_group.get(shot_id, ""),
            tags,
            excel.get("size") or entry.get("size") or "",
            entry.get("action") and shot_id or "",
            description,
            entry.get("anchor") or excel.get("moc_ti_le") or "",
            entry.get("weight", excel.get("weight", 1)),
            ", ".join(flags),
            bool(entry.get("needs_case")),
            bool(entry.get("needs_aisle")),
            bool(entry.get("needs_shelf")),
            bool(entry.get("kid")),
            bool(entry.get("loose_carton")),
            shot_id in mom_touch,
            ", ".join(pairs_for(exclude, shot_id)),
            ", ".join(pairs_for(restrict, shot_id)),
            then.get(shot_id, ""),
            excel.get("kind_of_shot") or "",
            decision,
            excel_note,
            rel(root, excel_path),
        ])

    # Keep source-only ideas visible after active/current rows, so a reviewer can see what was excluded.
    source_only = [row for row in source_rows if str(row.get("shot_id")) not in active_set]
    shot_rows.sort(key=lambda row: (row[1] != "Đang dùng trong rule_v2", row[0]))

    global_rows = [
        ["Luồng chọn shot", "using_rule_v2", pools.get("using_rule_v2"), "Bật rule_v2 hiện hành; không dùng khung legacy cho 15s mặc định", "Cứng", rel(root, pools_path)],
        ["Luồng chọn shot", "frame_mode_15", pools.get("frame_mode_15"), "Chế độ frame 15s trong pools hiện hành", "Cứng", rel(root, pools_path)],
        ["Luồng chọn shot", "default_format", pools.get("default_format"), "Retailer V2 dùng lốc 4", "Cứng", rel(root, pools_path)],
        ["Số lượng", "rule_v2.minShots", rule.get("minShots"), "Số shot tối thiểu khi không có shot_config.json", "Cứng", rel(root, pools_path)],
        ["Số lượng", "rule_v2.maxShots", rule.get("maxShots"), "Số shot tối đa khi không có shot_config.json", "Cứng", rel(root, pools_path)],
        ["Số lượng", "rule_v2.minClaimShots", rule.get("minClaimShots"), "Số shot claim tối thiểu", "Cứng", rel(root, pools_path)],
        ["Số lượng", "rule_v2.maxClaimShots", rule.get("maxClaimShots"), "Số shot claim tối đa", "Cứng", rel(root, pools_path)],
        ["Vị trí", "ending_last", rule.get("ending_last"), "Nếu đúng, shot cta_* phải là shot cuối", "Cứng", rel(root, pools_path)],
        ["Vị trí", "then", then, "Cặp bắt buộc đi liền: shot đứng trước phải kéo theo shot sau", "Cứng", rel(root, pools_path)],
        ["Loại trừ", "exclude", len(exclude), "Số nhóm loại trừ cứng; áp dụng hai chiều", "Cứng", rel(root, pools_path)],
        ["Hạn chế", "restrict", len(restrict), "Số nhóm hạn chế mềm; chỉ dùng khi hết ứng viên khác", "Mềm", rel(root, pools_path)],
        ["Tương tác mẹ", "max_mom_touch", pools.get("max_mom_touch"), "Số shot mẹ tương tác trực tiếp tối đa; shot cuối được miễn", "Cứng", rel(root, pools_path)],
        ["Tương tác mẹ", "mom_touch_ids", pools.get("mom_touch_ids"), "Danh sách shot tính vào giới hạn tương tác mẹ", "Cứng", rel(root, pools_path)],
        ["Đa dạng", "recent_penalty_shots", selection.get("recent_penalty_shots"), "Mỗi lần khách đã xem: trọng số shot còn 30%, vẫn có thể xuất hiện lại", "Mềm", rel(root, selection_path)],
        ["Đa dạng", "setup_soft_weight", selection.get("setup_soft_weight"), "Trọng số cảnh chỉ đổi thiết lập vừa đủ so với cảnh đổi hẳn", "Mềm", rel(root, selection_path)],
        ["Đa dạng", "default_place_by_type", selection.get("default_place_by_type"), "Địa điểm mặc định cho action không nêu nơi chốn", "Cấu hình", rel(root, selection_path)],
        ["Bé uống", "drink_share", pools.get("drink_share"), "Tỷ lệ mục tiêu video có cảnh bé uống ở ngoài tiệm", "Mềm", rel(root, pools_path)],
        ["Bé uống", "drink_else", pools.get("drink_else"), "Nhóm shot thay thế khi video không rơi vào drink_share", "Cấu hình", rel(root, pools_path)],
        ["Claim", "calcium_share", pools.get("calcium_share"), "Tỷ lệ claim chính thuộc nhóm canxi", "Mềm", rel(root, pools_path)],
        ["Claim", "claim_join", pools.get("claim_join"), "Từ nối cho trường hợp gộp hai claim; cần duyệt copy", "Chờ duyệt copy", rel(root, pools_path)],
        ["Voice", "voice", pools.get("speaker"), "Speaker / quy ước giọng trong pools", "Cấu hình", rel(root, pools_path)],
        ["Video", "video.provider", template.get("video", {}).get("provider"), "Provider video hiện hành", "Cấu hình", rel(root, template_path)],
        ["Video", "video.model", template.get("video", {}).get("model"), "Model video hiện hành", "Cấu hình", rel(root, template_path)],
        ["Video", "video.durationSec", template.get("video", {}).get("params", {}).get("durationSec"), "Thời lượng một lần gen", "Cứng", rel(root, template_path)],
        ["Video", "video.aspectRatio", template.get("video", {}).get("params", {}).get("aspectRatio"), "Tỉ lệ dọc", "Cứng", rel(root, template_path)],
        ["Video", "video.resolution", template.get("video", {}).get("resolution"), "Độ phân giải cấu hình template", "Cấu hình", rel(root, template_path)],
        ["Voice", "voice.provider", template.get("voice", {}).get("provider"), "Provider tạo voice ngoài video", "Cấu hình", rel(root, template_path)],
        ["Voice", "voice.modelId", template.get("voice", {}).get("modelId"), "Model voice hiện hành", "Cấu hình", rel(root, template_path)],
        ["Âm thanh", "video audio", "Chỉ nhạc nền; không thoại trên hình; không SFX", "VO được tạo/ghép ngoài theo instructions và skill", "Cứng", rel(root, instructions_path)],
        ["Sản phẩm", "product format", "Lốc 4 hộp Abbott Grow Gold 180ml", "Mỗi shot quầy có đúng một lốc 4; cảnh bé uống dùng hộp lẻ", "Cứng", rel(root, skill / "assets/reference_guide.md")],
    ]

    template_shot_config = template.get("shotConfig")
    effective_config = template_shot_config or {
        "minShots": rule.get("minShots"),
        "maxShots": rule.get("maxShots"),
        "minClaimShots": rule.get("minClaimShots"),
        "maxClaimShots": rule.get("maxClaimShots"),
    }
    config_rows = [
        ["template.shotConfig", compact(template_shot_config) or "Không đặt; dùng fallback pools.json", "Cấu hình per-template; nếu có sẽ ghi đè pools.json", "template.json"],
        ["minShots (effective)", effective_config.get("minShots"), "Số shot tối thiểu hiệu lực", "template.shotConfig hoặc pools.json > rule_v2"],
        ["maxShots (effective)", effective_config.get("maxShots"), "Số shot tối đa hiệu lực", "template.shotConfig hoặc pools.json > rule_v2"],
        ["minClaimShots (effective)", effective_config.get("minClaimShots"), "Claim shot tối thiểu hiệu lực", "template.shotConfig hoặc pools.json > rule_v2"],
        ["maxClaimShots (effective)", effective_config.get("maxClaimShots"), "Claim shot tối đa hiệu lực", "template.shotConfig hoặc pools.json > rule_v2"],
        ["voice tempo", "Đọc từ voice.json mỗi run; không hard-code ở template", "Tốc độ giọng áp vào ngân sách âm tiết", "script-meta.ts / SKILL.md"],
    ]
    group_counts = Counter(pool_group.get(shot_id, "khác") for shot_id in active_ids)
    group_weights: dict[str, float] = defaultdict(float)
    for shot_id in active_ids:
        group_weights[pool_group.get(shot_id, "khác")] += float(pool_shots.get(shot_id, {}).get("weight", 1) or 0)
    for group in sorted(group_counts):
        config_rows.append([f"active shots: {group}", group_counts[group], f"Tổng weight active: {group_weights[group]:g}", rel(root, pools_path)])
    config_rows.extend([
        ["source Excel rows", len(source_rows), "Tổng dòng sheet Shots; gồm cả dòng không active / ý tưởng bị loại", rel(root, excel_path)],
        ["active rule_v2 shots", len(active_ids), "Số id hiện có trong pools.json > rule_v2.shots", rel(root, pools_path)],
    ])

    references_rows: list[list[Any]] = []
    for fixed in template.get("fixedReferences", []):
        key = str(fixed.get("key", ""))
        conditional = "Luôn dùng theo role" if not (key.startswith("case_") or key.startswith("carton_")) else "Chỉ đưa khi script có shot tương ứng"
        references_rows.append(["Ảnh cố định", key, fixed.get("file"), fixed.get("label"), fixed.get("role"), conditional, "template.json"])
    for slot in template.get("inputSchema", {}).get("imageSlots", []):
        references_rows.append(["Ô ảnh khách", slot.get("key"), slot.get("example"), slot.get("label"), slot.get("hint"), f"min={slot.get('min')}, max={slot.get('max')}", "template.json"])
    references_rows.extend([
        ["Luật chọn ảnh", "case_front", "fixed:case_front", "Bắt buộc nếu có shot thùng", "Artwork/chữ chính của thùng 48 × 180ml; không suy chữ từ ảnh khác", "needs_case", rel(root, instructions_path)],
        ["Luật chọn ảnh", "case_hand / case_angle", "fixed:case_hand, fixed:case_angle", "Theo shot thùng", "Mốc tỉ lệ và hình khối; case_angle không lấy chữ", "needs_case", rel(root, instructions_path)],
        ["Luật chọn ảnh", "case_scale / case_scale2", "fixed:case_scale, fixed:case_scale2", "Chỉ khi thùng và lốc cùng khung", "Mốc tỉ lệ case với một lốc 4", "needs_case + case/pack", rel(root, instructions_path)],
        ["Luật chọn ảnh", "case_open", "fixed:case_open", "Chỉ khi shot mở thùng", "Chỉ lấy bố cục thùng mở", "new_case_open", rel(root, instructions_path)],
        ["Luật chọn ảnh", "carton_right / carton_left", "fixed:carton_right / fixed:carton_left", "Chỉ khi shot mặt bên hộp lẻ", "Hộp lẻ không đi cùng lốc trong cùng shot", "loose_carton", rel(root, instructions_path)],
        ["Luật chọn ảnh", "aisle", "Ảnh ô aisle", "Chỉ khi có shot needs_aisle", "Không tự dùng nếu run không có ảnh aisle", "needs_aisle", rel(root, instructions_path)],
        ["Luật chọn ảnh", "shelf", "Ảnh ô shelf", "Chỉ khi có shot needs_shelf", "Không tự dùng nếu run không có ảnh shelf", "needs_shelf", rel(root, instructions_path)],
        ["Luật chọn ảnh", "product_pack + hand_pack", "fixed product refs", "Thiết kế lốc + mốc tỉ lệ", "Giữ đủ ảnh thiết kế lốc theo thứ tự template; hand_pack chỉ là scale", "store product shot", rel(root, skill / "assets/reference_guide.md")],
        ["Luật chọn ảnh", "straw", "fixed:straw", "Chỉ cảnh bé uống / cầm hộp", "Hộp có ống hút, không có lốc trong khung", "drink / carton", rel(root, skill / "assets/reference_guide.md")],
    ])

    validation_rows: list[list[Any]] = []
    def check(code: str, status: str, observation: str, action: str, source: str) -> None:
        validation_rows.append([code, status, observation, action, source])

    check("V-001", "PASS" if pools.get("using_rule_v2") is True else "WARN", f"using_rule_v2 = {pools.get('using_rule_v2')}", "Xác nhận chế độ chạy mặc định", rel(root, pools_path))
    check("V-002", "PASS" if len(active_ids) == len(set(active_ids)) else "ERROR", f"{len(active_ids)} active id, {len(active_ids) - len(set(active_ids))} duplicate", "Không để trùng shot id trong rule_v2", rel(root, pools_path))
    check("V-003", "PASS" if not (active_set - set(pool_shots)) else "ERROR", f"Thiếu pool entry: {sorted(active_set - set(pool_shots))}", "Mọi id rule_v2 phải có action/camera trong pools.shots", rel(root, pools_path))
    check("V-004", "PASS" if not (active_set - set(source_by_id)) else "WARN", f"Active chưa có dòng Excel: {sorted(active_set - set(source_by_id))}", "Đối chiếu Excel kho shot nếu có bổ sung shot", rel(root, excel_path))
    check("V-005", "PASS" if not (set(source_by_id) - set(pool_shots)) else "INFO", f"Excel có {len(set(source_by_id) - set(pool_shots))} dòng không active: {sorted(set(source_by_id) - set(pool_shots))}", "Giữ để verify; không bốc trong rule_v2", rel(root, excel_path))
    check("V-006", "PASS" if rule.get("minShots") <= rule.get("maxShots") else "ERROR", f"shots {rule.get('minShots')}–{rule.get('maxShots')}", "Khoảng số shot hợp lệ", rel(root, pools_path))
    check("V-007", "PASS" if rule.get("minClaimShots") <= rule.get("maxClaimShots") else "ERROR", f"claim shots {rule.get('minClaimShots')}–{rule.get('maxClaimShots')}", "Khoảng claim hợp lệ", rel(root, pools_path))
    check("V-008", "PASS" if rule.get("ending_last") is True else "WARN", f"ending_last = {rule.get('ending_last')}", "Nếu đúng, cta_* chỉ ở cuối; kiểm lại khi đổi cấu hình", rel(root, pools_path))
    exclude_ids = set(exclude) | {item for values in exclude.values() for item in values}
    restrict_ids = set(restrict) | {item for values in restrict.values() for item in values}
    unknown_exclude = sorted(exclude_ids - set(pool_shots))
    unknown_restrict = sorted(restrict_ids - set(pool_shots))
    check("V-009", "PASS" if not unknown_exclude else "ERROR", f"exclude id không tồn tại: {unknown_exclude}", "Sửa cặp loại trừ nếu có id lạ", rel(root, pools_path))
    check("V-010", "PASS" if not unknown_restrict else "ERROR", f"restrict id không tồn tại: {unknown_restrict}", "Sửa cặp hạn chế nếu có id lạ", rel(root, pools_path))
    then_ids = set(then) | set(then.values())
    unknown_then = sorted(then_ids - set(pool_shots))
    check("V-011", "PASS" if not unknown_then else "ERROR", f"then id không tồn tại: {unknown_then}", "Sửa quan hệ bắt buộc liền nhau nếu có id lạ", rel(root, pools_path))
    check("V-012", "PASS" if template.get("video", {}).get("params", {}).get("durationSec") == 15 else "WARN", f"durationSec = {template.get('video', {}).get('params', {}).get('durationSec')}", "Retailer V2 hiện hành là 15 giây", rel(root, template_path))
    check("V-013", "PASS" if any(r.get("key") == "case_front" for r in template.get("fixedReferences", [])) else "WARN", "fixed case_front có trong template" if any(r.get("key") == "case_front" for r in template.get("fixedReferences", [])) else "Thiếu fixed case_front", "Case shot cần artwork chính xác", rel(root, template_path))
    stale_v2 = ""
    if "Cai_dat_chung" in source_wb.sheetnames:
        for row in source_wb["Cai_dat_chung"].iter_rows(values_only=True):
            if row and row[0] == "using_rule_v2":
                stale_v2 = row[1]
                break
    check("V-014", "WARN" if str(stale_v2).upper() != str(pools.get("using_rule_v2")).upper() else "PASS", f"Excel kho: using_rule_v2={stale_v2}; live pools: using_rule_v2={pools.get('using_rule_v2')}", "Ưu tiên pools.json live khi hai nguồn lệch; giữ cảnh báo để anh Thiện verify", rel(root, excel_path))
    check("V-015", "WARN" if old_excel_path.exists() else "INFO", "Có workbook rule-v2-config cũ với cấu hình riêng" if old_excel_path.exists() else "Không có workbook rule-v2-config cũ", "Không dùng workbook cũ làm nguồn hiệu lực nếu lệch live pools", rel(root, old_excel_path))
    check("V-016", "PASS" if pools.get("max_mom_touch") == 1 else "WARN", f"max_mom_touch = {pools.get('max_mom_touch')}; ids = {len(mom_touch)}", "Cảnh cuối CTA được miễn theo checker", rel(root, pools_path))
    check("V-017", "PASS" if bool(template.get("inputSchema", {}).get("imageSlots")) else "WARN", "Template có image slots: " + ", ".join(str(x.get("key")) for x in template.get("inputSchema", {}).get("imageSlots", [])), "Aisle/shelf chỉ mở khi có ảnh ở run", rel(root, template_path))

    sources = [
        ("pools.json", pools_path, "Nguồn hiệu lực shot library, rule_v2, flags và weights"),
        ("selection.json", selection_path, "Trọng số claim/shot gần đây và setup"),
        ("template.json", template_path, "Template, image slots, fixed references, video/voice config"),
        ("instructions.md", instructions_path, "Luật input, lọc reference và case/carton"),
        ("core-rules.md", skill / "references/core-rules.md", "Luật chung sản phẩm, người, âm thanh, video"),
        ("format.md", skill / "references/format.md", "Vai trò shot Retailer V2 và format 15s"),
        ("vo.md", skill / "references/vo.md", "Luật lời/claim/ưu đãi và ngân sách VO"),
        ("reference_guide.md", skill / "assets/reference_guide.md", "Vai trò ảnh tham chiếu"),
        ("kho shot Excel", excel_path, "Nguồn user chỉnh; hiển thị cả dòng active và dòng không active"),
        ("Excel rule-v2 cũ", old_excel_path, "Nguồn đối chiếu; không ưu tiên khi lệch live pools"),
        ("T-952", root / "tasks/T-952-retailer-v2-rule-v2-free-mix.md", "Quyết định/DoD rule_v2 free mix và nguồn Excel"),
        ("T-953", root / "tasks/T-953-product-lock-case-and-refs.md", "PRODUCT LOCK case/carton và reference gating"),
    ]
    source_rows_out = [[name, rel(root, path), "Có" if path.exists() else "Thiếu", role] for name, path, role in sources]

    wb = Workbook()
    wb.remove(wb.active)
    add_table(wb.create_sheet("01 Shot catalog"), "Retailer V2 — Shot catalog", [
        "shot_id", "trạng thái", "pool group", "kind/rule tag", "size", "tên ngắn", "mô tả hành động", "mốc tỉ lệ / anchor", "weight", "flags", "needs_case", "needs_aisle", "needs_shelf", "kid", "loose_carton", "mẹ tương tác", "loại trừ cứng", "hạn chế mềm", "shot phải theo sau", "kind từ Excel", "quyết định Excel", "ghi chú Excel", "nguồn Excel"
    ], shot_rows)
    add_table(wb.create_sheet("02 Global rules"), "Retailer V2 — Global rules / feature flags", ["nhóm", "key", "giá trị hiện hành", "ý nghĩa verify", "mức", "nguồn"], global_rows)
    add_table(wb.create_sheet("03 Shot config"), "Retailer V2 — Shot config / counts", ["tham số / nhóm", "giá trị", "ý nghĩa", "nguồn"], config_rows)
    add_table(wb.create_sheet("04 References"), "Retailer V2 — Reference / shelf / case requirements", ["loại", "key", "file/id", "vai trò", "hint / ý nghĩa", "điều kiện", "nguồn"], references_rows)
    add_table(wb.create_sheet("05 Validation"), "Retailer V2 — Validation notes", ["mã", "trạng thái", "quan sát", "hành động verify", "nguồn"], validation_rows)
    add_table(wb.create_sheet("06 Sources"), "Retailer V2 — Source paths", ["nguồn", "đường dẫn tương đối", "tồn tại", "vai trò"], source_rows_out)

    # Visual cues for review status and source conflicts.
    ws = wb["05 Validation"]
    for row in range(3, ws.max_row + 1):
        status = ws.cell(row, 2).value
        fill = OK_FILL if status == "PASS" else ERROR_FILL if status == "ERROR" else WARNING_FILL
        ws.cell(row, 2).fill = fill
    ws = wb["01 Shot catalog"]
    for row in range(3, ws.max_row + 1):
        if ws.cell(row, 2).value != "Đang dùng trong rule_v2":
            for col in range(1, ws.max_column + 1):
                ws.cell(row, col).fill = WARNING_FILL
    ws = wb["02 Global rules"]
    for row in range(3, ws.max_row + 1):
        if ws.cell(row, 5).value in {"Chờ duyệt copy", "Mềm"}:
            ws.cell(row, 5).fill = WARNING_FILL

    wb.properties.title = "Retailer V2 — shots and rules verification"
    wb.properties.subject = "Shot catalog, rules, configs, references and validation notes"
    wb.properties.creator = "Atelixx export"
    out.parent.mkdir(parents=True, exist_ok=True)
    wb.save(out)
    print(json.dumps({
        "output": str(out),
        "sheets": wb.sheetnames,
        "sheet_count": len(wb.sheetnames),
        "active_shots": len(active_ids),
        "source_excel_rows": len(source_rows),
        "inactive_source_rows": len(source_only),
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
