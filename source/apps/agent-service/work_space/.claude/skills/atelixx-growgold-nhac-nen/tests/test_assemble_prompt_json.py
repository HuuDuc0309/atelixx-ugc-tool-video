import importlib.util
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


SCRIPT = Path(__file__).parents[1] / "scripts" / "assemble_prompt_json.py"
PRESET = SCRIPT.parent.parent / "assets" / "prompt_presets" / "abbott-grow-gold-180ml-4pack.json"

spec = importlib.util.spec_from_file_location("assemble_prompt_json", SCRIPT)
assemble = importlib.util.module_from_spec(spec)
spec.loader.exec_module(assemble)


class AssemblePromptTest(unittest.TestCase):
    def test_primary_and_supplementary_design_views(self):
        preset = json.loads(PRESET.read_text(encoding="utf-8"))
        rows = [("Image 3", "pack-a"), ("Image 4", "pack-b"), ("Image 5", "pack-c")]
        final, lock, _ = assemble.build_final(
            "Packaging comes only from Image 3.", "no talking", preset["product_C"], preset,
            rows, ("Image 6", "hand"), "compact"
        )
        self.assertIn("Image 3 (primary)", lock)
        self.assertIn("Image 4, Image 5", lock)
        self.assertNotIn("only from Image 3", final)

    def test_single_design_reference_keeps_legacy_compatibility(self):
        preset = json.loads(PRESET.read_text(encoding="utf-8"))
        lock = assemble.render_lock(preset["product_C"], [("Image 1", "pack")], ("Image 2", "hand"))
        self.assertIn("Image 1 (primary)", lock)
        self.assertNotIn("supplementary design views", lock)
        self.assertTrue(lock.splitlines()[1].startswith("HIGHEST PRIORITY - CARTON COUNT"))

    def run_cli(self, md, *args):
        with tempfile.TemporaryDirectory() as temp:
            md_path = Path(temp) / "prompt.md"
            md_path.write_text(md, encoding="utf-8")
            result = subprocess.run(
                [sys.executable, "-X", "utf8", "-I", "-B", str(SCRIPT), str(md_path),
                 "--product", str(PRESET), *args],
                text=True, capture_output=True, check=False
            )
            output = Path(temp) / "prompt.json"
            data = output.read_text(encoding="utf-8") if output.exists() else None
            return result, data

    def test_legacy_json_contains_all_runtime_rows(self):
        md = """| Image 1 | store-a | store |\n| Image 2 | pack-a | the 4-pack: design only |\n| Image 3 | pack-b | the 4-pack: design only |\n| Image 4 | hand | size reference: the 4-pack in a real adult hand |\n\n## PROMPT\n```\nA product scene. Image 1 is the store; Image 2 and Image 3 are supplementary product design views; Image 4 is the hand scale reference. Size, identical in every shot; the product never grows.\n```\n## NEGATIVE PROMPT\n```\nwarped hands\n```\n"""
        result, output = self.run_cli(md, "--limit", "20000")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        data = json.loads(output)
        self.assertEqual([row.split(" — ")[0] for row in data["reference_upload_order"]],
                         ["Image 1", "Image 2", "Image 3", "Image 4"])

    def test_straw_carton_is_not_a_pack_design_view(self):
        md = "\n".join([
            "| Image 1 | pack | primary 4-pack design reference |",
            "| Image 2 | hand | size reference: the 4-pack in a real adult hand |",
            "| Image 3 | straw | the drinking carton with its straw: drink shot only, design and straw position only |",
            "", "## PROMPT", "```", "A scene with Image 1, Image 2 and Image 3. Size, identical in every shot; the product never grows.", "```",
            "## NEGATIVE PROMPT", "```", "warped hands", "```", ""])
        result, _ = self.run_cli(md, "--final", "--limit", "20000")
        self.assertIn("design sources: Image 1 (primary); size reference: Image 2", result.stdout)

    def test_duplicate_and_limit_checks_still_fail(self):
        md = """| Image 1 | pack-a | the 4-pack: design only |\n| Image 2 | pack-a | the 4-pack: design only |\n| Image 3 | hand | size reference: the 4-pack in a real adult hand |\n\n## PROMPT\n```\nA product scene. Image 1 is the store; Image 2 and Image 3 are supplementary product design views; Image 4 is the hand scale reference. Size, identical in every shot; the product never grows.\n```\n## NEGATIVE PROMPT\n```\nwarped hands\n```\n"""
        duplicate, _ = self.run_cli(md, "--limit", "20000")
        self.assertNotEqual(duplicate.returncode, 0)
        self.assertIn("same image id appears twice", duplicate.stdout)
        limited, _ = self.run_cli(md.replace("pack-a", "pack-b", 1), "--final", "--limit", "10")
        self.assertNotEqual(limited.returncode, 0)
        self.assertIn("over the 10 limit", limited.stdout)


    CASE_IDS = ["case_front", "case_hand", "case_scale", "case_scale2", "case_angle", "case_open"]

    def final_with(self, ids, preset="abbott-grow-gold-180ml-4pack.json", scene="A shipping case scene."):
        rows = ["| Image 1 | fixed:product_pack | the 4-pack: design only |",
                "| Image 2 | fixed:hand_pack | size reference: the 4-pack in a real adult hand |"]
        # roles deliberately look like pack design / size rows: the id prefix must win
        rows += [f"| Image {n} | fixed:{i} | size reference: case design reference, product |" for n, i in enumerate(ids, 3)]
        used = " ".join(f"Image {n}." for n in range(1, len(ids) + 3))
        negative = "loose cartons, extra packs, a shipping case, warped hands, loose cartons lying next to the pack"
        md = "\n".join(rows + ["", "## PROMPT", "```",
                               f"{scene} {used} Size, identical in every shot; the product never grows.",
                               "```", "## NEGATIVE PROMPT", "```", negative, "```", ""])
        result, _ = self.run_cli(md, "--product", str(PRESET.parent / preset), "--final", "--limit", "25000")
        final = result.stdout.partition("(pass exactly this text as `prompt`) =====\n")[2]
        return result, final, final.partition("\n\nNegative prompt: ")[2].split("\n")[0].split(", ")

    def test_no_case_rows_adds_nothing(self):
        result, final, negative = self.final_with([])
        self.assertNotEqual(result.returncode, 0)  # "case" stays a banned term without case references
        self.assertIn("banned term 'case'", result.stdout)

    def test_case_lock_replaces_contradicting_negative(self):
        for preset in ("abbott-grow-gold-180ml-4pack.json", "abbott-grow-gold-180ml-4pack-drink.json"):
            result, final, negative = self.final_with(self.CASE_IDS, preset)
            self.assertEqual(result.returncode, 0, result.stdout)
            self.assertNotIn("WARN  locks", result.stdout)
            self.assertIn("CASE LOCK", final)
            self.assertNotIn("LOOSE CARTON LOCK", final)
            self.assertIn("design sources: Image 1 (primary); size reference: Image 2", final)
            self.assertIn("Image 5, Image 6: size of the case against the 4-pack", final)
            self.assertNotIn("{ref}", final)
            for gone in ("a shipping case", "extra packs"):
                self.assertNotIn(gone, negative)
            self.assertIn("loose cartons", negative)

    def test_closed_case_keeps_extra_packs_negative(self):
        result, _, negative = self.final_with(["case_front"])
        self.assertEqual(result.returncode, 0, result.stdout)
        self.assertIn("extra packs", negative)
        self.assertNotIn("a shipping case", negative)

    def test_loose_carton_lock_alone(self):
        result, final, negative = self.final_with(["carton_right"], scene="A side shot.")
        self.assertEqual(result.returncode, 0, result.stdout)
        self.assertIn("LOOSE CARTON LOCK", final)
        self.assertNotIn("CASE LOCK", final)
        self.assertNotIn("its left side panel", final)
        self.assertNotIn("loose cartons", negative)
        self.assertIn("a shipping case", negative)

    def test_case_with_loose_carton(self):
        result, final, negative = self.final_with(["case_front", "carton_right", "carton_left"])
        self.assertEqual(result.returncode, 0, result.stdout)
        self.assertIn("LOOSE CARTON LOCK", final)
        self.assertIn("Image 4: its right side panel", final)
        self.assertNotIn("loose cartons", negative)
        self.assertIn("loose cartons lying next to the pack", negative)

    def test_case_refs_without_front_fail(self):
        result, _, _ = self.final_with(["case_open"])
        self.assertIn("need the fixed:case_front row", result.stdout)

    def test_case_negative_has_no_numbers(self):
        spec = json.loads((SCRIPT.parent.parent / "assets" / "case_lock.json").read_text(encoding="utf-8"))
        for block in spec["blocks"]:
            self.assertNotRegex(block.get("negative", ""), r"\d|\b(one|two|single|both|pair|half)\b")

if __name__ == "__main__":
    unittest.main()
