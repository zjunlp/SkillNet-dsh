"""Resolve plugin overrides without moving a credential to another service."""
from urllib.parse import urlsplit

from skillnet_ai.core.config import ENVIRONMENT, resolve_settings


def _origin(url):
    parsed = urlsplit(url or '')
    port = parsed.port if parsed.port is not None else {'https': 443, 'http': 80}.get(parsed.scheme)
    return parsed.scheme, parsed.hostname, port


def model_settings(overrides):
    fields = {key: value for key, value in overrides.items() if key in ENVIRONMENT}
    bindings = overrides.get('_credential_origins', {})
    settings = resolve_settings(**fields)
    defaults = None
    for prefix in ('', 'embedding_', 'explorer_'):
        address, key = prefix + 'base_url', prefix + 'api_key'
        origin = _origin(getattr(settings, address))
        if key in bindings:
            matching = origin == _origin(bindings[key])
        elif address in fields and key not in fields:
            defaults = defaults or resolve_settings()
            matching = origin == _origin(getattr(defaults, address))
        else:
            continue
        if not matching:
            setattr(settings, key, '')
            settings.sources[key] = 'argument'
    return settings
