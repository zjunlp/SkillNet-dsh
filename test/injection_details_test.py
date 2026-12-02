import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "python"))
from worker import execute


class InjectionDetailsTest(unittest.TestCase):
    def test_validation_returns_chinese_portability_warnings(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary) / "fixture"
            root.mkdir()
            (root / "SKILL.md").write_text(
                "---\nname: fixture\ndescription: " + "a" * 600 + "\n---\n" + "Line\n" * 520, encoding="utf-8"
            )
            result = execute({"action": "validate", "path": str(root)})
            self.assertTrue(result["valid"])
            self.assertTrue(any("前 500 个字符" in item for item in result["warnings"]))
            self.assertTrue(any("超过 500 行" in item for item in result["warnings"]))

    def test_local_and_remote_previews_validate_without_scanning(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary) / "fixture"
            root.mkdir()
            source = "---\nname: fixture\ndescription: Format a report.\n---\nPrepare a re\u200bport.\n"
            (root / "SKILL.md").write_text(source, encoding="utf-8")
            url = "https://github.com/example/skills/tree/main/fixture"
            with patch("github_download.download_skill", return_value=root), \
                 patch("skillnet_ai.core.injection.SkillInjectionScanner.scan_skill") as scan:
                for request in ({"action": "check", "path": str(root)}, {"action": "inspect", "url": url}):
                    with self.subTest(action=request["action"]):
                        detail = execute(request)
                        self.assertTrue(detail["validation"]["valid"])
                        self.assertEqual(detail["source"], source)
                        self.assertNotIn("security_scan", detail)
                scan.assert_not_called()


if __name__ == "__main__":
    unittest.main()
