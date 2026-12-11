"""Multiplex model requests and progress messages on the DSH worker pipes."""

import json
import sys
from threading import Condition, Lock
from urllib.parse import quote
from uuid import uuid4


_input = sys.__stdin__
_output = sys.__stdout__
_host_write = Lock()
_host_ready = Condition()
_host_replies = {}
_host_reading = False
_host_closed = False
ANALYSIS_HOST_TIMEOUT_MS = 600_000


class AnalysisRateLimitError(Exception):
    """A graph build exhausted its single-request retries."""


def set_output(output):
    global _output
    _output = output


def progress_frame(message, detail):
    with _host_write:
        print(json.dumps({'type': 'analysis-progress', 'progress': message, 'detail': detail}, ensure_ascii=False),
              file=_output, flush=True)


def host_reply(request_id):
    global _host_reading, _host_closed
    while True:
        with _host_ready:
            if request_id in _host_replies:
                return _host_replies.pop(request_id)
            if _host_closed:
                raise RuntimeError('DSH 模型通道已关闭。')
            if _host_reading:
                _host_ready.wait()
                continue
            _host_reading = True
        # One waiting worker reads the pipe. Other workers can take their own
        # reply while the reader is waiting for a different model request.
        reply_id = None
        try:
            reply = json.loads(_input.readline())
            if isinstance(reply, dict) and isinstance(reply.get('id'), str) and reply['id']:
                reply_id = reply['id']
        except (ValueError, TypeError, KeyError, OSError):
            pass
        finally:
            with _host_ready:
                if reply_id is None:
                    _host_closed = True
                else:
                    _host_replies[reply_id] = reply
                _host_reading = False
                _host_ready.notify_all()


def host_result(payload):
    request_id = uuid4().hex
    with _host_write:
        _output.write(json.dumps({'type': 'host-call', 'id': request_id, **payload}, ensure_ascii=False) + '\n')
        _output.flush()
    result = host_reply(request_id)
    if not result.get('ok'):
        if result.get('code') == 'ANALYSIS_RATE_LIMIT':
            raise AnalysisRateLimitError(result['error'])
        raise RuntimeError(result.get('error') or 'DSH 模型调用失败。')
    return result['data']


def call_host(payload):
    return host_result(payload)['content']


def host_client(request):
    from skillnet_ai import SkillNetClient

    selection = request['_host_model']
    # The SDK includes the endpoint in model-cache keys. Partition by the full
    # DSH selection so changing provider/options cannot reuse another model's work.
    identity = quote(json.dumps(selection, sort_keys=True, separators=(',', ':')), safe='')
    return SkillNetClient(api_key='host-managed', base_url=f'http://dsh-host.invalid/{identity}', model=selection['model'])
