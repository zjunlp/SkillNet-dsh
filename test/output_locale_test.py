"""Language boundaries of the pinned SDK, including the strict JSON fallback."""
import json
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'python'))

from skillnet_ai import creator, evaluator
from skillnet_ai.router import explorer
from analysis_state import language_guide, output_locale
from graph_build import direct_inference
from prompts import RELATION_BATCH_JSONL_SYSTEM, RELATION_SINGLE_SYSTEM, relation_system
from worker import sdk_output_language


class OutputLocaleTest(unittest.TestCase):
    def test_prompt_scope_and_cleanup(self):
        for action, module, name in [
            ('create', creator, 'PROMPT_SKILL_SYSTEM_PROMPT'),
            ('create', creator, 'OFFICE_SKILL_SYSTEM_PROMPT'),
            ('create', creator, 'GITHUB_SKILL_SYSTEM_PROMPT'),
            ('evaluate', evaluator, 'EVALUATION_SYSTEM_PROMPT'),
        ]:
            original = getattr(module, name)
            with self.assertRaisesRegex(ValueError, 'interrupted'):
                with sdk_output_language({'action': action, 'outputLocale': 'en-US'}):
                    self.assertTrue(getattr(module, name).startswith(original))
                    self.assertIn('in English', getattr(module, name)[len(original):])
                    raise ValueError('interrupted')
            self.assertEqual(getattr(module, name), original)
        original = explorer.explorer_prompt
        for locale, expected in [('en-US', 'English'), ('zh-CN', 'Simplified Chinese')]:
            with sdk_output_language({'action': 'route', 'outputLocale': locale}):
                self.assertIn('in ' + expected, explorer.explorer_prompt(3, 10))
            self.assertIs(explorer.explorer_prompt, original)

    def test_unrecognized_locale_is_never_interpolated(self):
        self.assertEqual(output_locale({'outputLocale': 'untrusted'}), 'zh-CN')
        self.assertIn('简体中文', language_guide('zh-CN'))
        self.assertIn('English', language_guide('en-US'))
        for prompt in (RELATION_SINGLE_SYSTEM, RELATION_BATCH_JSONL_SYSTEM):
            self.assertEqual(relation_system(prompt, 'zh-CN'), prompt)
            self.assertNotIn('简体中文', relation_system(prompt, 'en-US'))

    def test_json_schema_batch_preserves_english(self):
        api = Mock()
        api.chat.completions.create.return_value = SimpleNamespace(choices=[])
        send = direct_inference(api, SimpleNamespace(model='fixture'))
        schema = {'properties': {'candidate': {'enum': ['a', 'b']}, 'decision': {'type': 'object'}}, '$defs': {}}
        send({'system': relation_system(RELATION_BATCH_JSONL_SYSTEM, 'en-US') +
              '\nJSON schema for each line:\n' + json.dumps(schema), 'prompt': '{}',
              'format': 'relation-lines', 'outputLocale': 'en-US'})
        payload = api.chat.completions.create.call_args.kwargs
        self.assertIn('reasons in English', payload['messages'][0]['content'])
        self.assertNotIn('简体中文', payload['messages'][0]['content'])
        self.assertEqual(payload['response_format']['type'], 'json_schema')
