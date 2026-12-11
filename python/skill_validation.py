"""Validate UTF-8 skill packages with the pinned SDK."""

import codecs
import tempfile
from pathlib import Path

from skillnet_ai.core.validation import validate_skill


def validate_utf8_skill(root):
    root = Path(root)
    result = validate_skill(root)
    if result['valid'] or 'SKILL.md must start with YAML frontmatter (---).' not in result['errors']:
        return result
    # SDK 0.1.5 does not strip a BOM during validation. Leave the actual source
    # untouched and validate the same bytes with just the encoding marker removed.
    with (root / 'SKILL.md').open('rb') as source:
        if source.read(len(codecs.BOM_UTF8)) != codecs.BOM_UTF8:
            return result
        with tempfile.TemporaryDirectory(prefix='dsh-skillnet-validation-') as temporary:
            staged = Path(temporary) / root.name
            staged.mkdir()
            (staged / 'SKILL.md').write_bytes(source.read())
            return validate_skill(staged)
