import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "kit", "tools")))
from align_words import align_words, normalize_script_line, parse_script_lines
from timing import _needs_whisper_retry, _pick_better_words


class TestAlignWords(unittest.TestCase):
    def test_indonesian_numbers_and_units(self):
        self.assertEqual(
            normalize_script_line("Tahun seribu sembilan ratus tiga puluh dua, dua puluh ribu emu lari lima puluh kilometer per jam."),
            ["Tahun", "1932,", "20", "ribu", "emu", "lari", "50", "km/jam."],
        )
        self.assertEqual(
            normalize_script_line("Tahun sembilan belas dua lima di Paris."),
            ["Tahun", "1925", "di", "Paris."],
        )
        self.assertEqual(
            normalize_script_line("Selama tujuh hari tanpa internet."),
            ["Selama", "7", "hari", "tanpa", "internet."],
        )

    def test_merges_split_tokens_and_splits_glued_tokens(self):
        lines = ["Pemerintah membuka sayembara di bak truk."]
        raw = [
            {"w": "Pemerintah", "s": 0.0, "e": 0.5},
            {"w": "membuka", "s": 0.5, "e": 0.9},
            {"w": "sayang", "s": 0.9, "e": 1.2},
            {"w": "bara", "s": 1.2, "e": 1.4},
            {"w": "di", "s": 1.4, "e": 1.55},
            {"w": "baktruk.", "s": 1.55, "e": 2.05},
        ]
        subs = align_words(lines, raw, 2.2)
        self.assertEqual([x["t"] for x in subs], ["Pemerintah", "membuka", "sayembara", "di", "bak", "truk."])
        self.assertAlmostEqual(subs[2]["s"], 0.9, places=2)
        self.assertAlmostEqual(subs[2]["e"], 1.4, places=2)
        self.assertAlmostEqual(subs[4]["s"], 1.55, places=2)
        self.assertAlmostEqual(subs[5]["e"], 2.05, places=2)
        for i, item in enumerate(subs):
            self.assertGreater(item["e"], item["s"])
            if i > 0:
                self.assertGreaterEqual(item["s"], subs[i - 1]["e"])

    def test_parse_script_lines_supports_plain_txt_and_markdown(self):
        with tempfile.TemporaryDirectory() as td:
            plain = os.path.join(td, "script.txt")
            with open(plain, "w", encoding="utf-8-sig") as f:
                f.write("Kalimat pertama langsung narasi.\n\nKalimat kedua.")
            self.assertEqual(parse_script_lines(plain), ["Kalimat pertama langsung narasi.", "Kalimat kedua."])

            md = os.path.join(td, "SCRIPT.md")
            with open(md, "w", encoding="utf-8") as f:
                f.write("# Judul\nFacts:\n- Fakta satu\n- Fakta dua\n\nParagraf narasi satu.\nParagraf narasi dua.\n")
            self.assertEqual(parse_script_lines(md), ["Paragraf narasi satu.", "Paragraf narasi dua."])

    def test_whisper_auto_retry_heuristics(self):
        script = "Mekanik ini sengaja membubut roda besi kereta sampai miring mengerucut dan meluncur mulus"
        # Truncated hallucination-skip pass (4 words vs 13 expected, starts at 19.2s) triggers retry
        bad = [{"w": "dan", "s": 19.2, "e": 19.5}, {"w": "meluncur", "s": 19.6, "e": 20.1}]
        good = [{"w": w, "s": 0.1 + i * 0.25, "e": 0.3 + i * 0.25} for i, w in enumerate(script.split())]
        self.assertTrue(_needs_whisper_retry(bad, script))
        self.assertTrue(_needs_whisper_retry([], script))
        self.assertTrue(_needs_whisper_retry([{"w": "Halo", "s": 3.5, "e": 3.9}], None))
        self.assertFalse(_needs_whisper_retry(good, script))
        self.assertEqual(_pick_better_words(bad, good, script), good)
        self.assertEqual(_pick_better_words(good, bad, script), good)


if __name__ == "__main__":
    unittest.main()
