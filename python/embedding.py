"""OpenAI-compatible embedding services, including endpoints without authentication."""

from contextlib import contextmanager

from skillnet_ai.core.models import Endpoint


class EmbeddingEndpoint(Endpoint):
    anonymous: bool

    @classmethod
    def from_settings(cls, settings):
        if not settings.embedding_base_url or not settings.embedding_model:
            raise ValueError('请填写向量模型的接口地址和模型名称。')
        return cls(base_url=settings.embedding_base_url, model=settings.embedding_model,
                   api_key=settings.embedding_api_key or 'unused', anonymous=not settings.embedding_api_key)

    def client(self, timeout, max_retries=2):
        from openai import DefaultHttpxClient, OpenAI

        # Both SDKs require a constructor key. Strip it from the actual HTTP
        # request for anonymous services, including on retries and redirects.
        transport = DefaultHttpxClient(event_hooks={'request': [_omit_authorization]}) if self.anonymous else None
        return OpenAI(api_key=self.api_key.get_secret_value(), base_url=self.base_url, http_client=transport,
                      timeout=timeout, max_retries=max_retries)


def _omit_authorization(request):
    request.headers.pop('Authorization', None)


def batch_vectors(client, model, texts, *, timeout=None):
    response = client.embeddings.create(model=model, input=texts, **({'timeout': timeout} if timeout is not None else {}))
    rows = getattr(response, 'data', None)
    if not rows or any(type(getattr(row, 'index', None)) is not int for row in rows):
        raise ValueError('向量服务未返回有效数据。')
    rows = sorted(rows, key=lambda row: row.index)
    if [row.index for row in rows] != list(range(len(texts))):
        raise ValueError('向量服务返回的序号与输入不一致。')
    return [getattr(row, 'embedding', None) for row in rows]


@contextmanager
def sdk_embeddings(module, endpoint):
    # SDK 0.1.5 constructs its own bearer-only client in embed(). Keep its
    # indexing and routing algorithms and scope the adapter to one serial request.
    if not endpoint.anonymous:
        yield
        return

    def embed(service, texts, *, timeout, retries=0):
        with service.client(timeout, max_retries=retries) as connection:
            return batch_vectors(connection, service.model, texts)

    original = module.embed
    try:
        module.embed = embed
        yield
    finally:
        module.embed = original


def route_vectors(client, query, **options):
    from skillnet_ai.router import router
    endpoint = EmbeddingEndpoint.from_settings(client.settings)
    with sdk_embeddings(router, endpoint):
        return client.route(query, embedding=endpoint, **options)
