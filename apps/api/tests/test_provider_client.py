import asyncio
import json

import httpx
import pytest

from app.providers.client import ProviderClient, ProviderError

KEY = "provider-key-for-tests"


@pytest.fixture
async def local_server(unused_tcp_port):
    """A real server on a private address. Returns its address and what it received."""
    received: list[bytes] = []

    async def answer(reader, writer):
        received.append(await reader.readuntil(b"\r\n\r\n"))
        body = b'{"data": []}'
        writer.write(b"HTTP/1.1 200 OK\r\nContent-Length: %d\r\n\r\n%s" % (len(body), body))
        await writer.drain()
        writer.close()

    server = await asyncio.start_server(answer, "127.0.0.1", unused_tcp_port)
    yield unused_tcp_port, received
    server.close()
    await server.wait_closed()


@pytest.mark.parametrize("host", ["127.0.0.1", "localhost"])
async def test_private_addresses_are_refused_before_anything_is_sent(local_server, host):
    port, received = local_server
    client = ProviderClient(f"http://{host}:{port}", KEY, allow_private=False)
    with pytest.raises(ProviderError, match="private network"):
        await client.get_json("/models")
    assert received == []


async def test_an_admin_may_use_a_private_address(local_server):
    port, received = local_server
    client = ProviderClient(f"http://127.0.0.1:{port}", KEY, allow_private=True)
    assert await client.get_json("/models") == {"data": []}
    assert f"authorization: bearer {KEY}" in received[0].decode().lower()


@pytest.mark.parametrize(
    "address",
    ["10.0.0.5", "100.64.0.9", "169.254.169.254", "192.168.1.4", "::1", "::ffff:10.0.0.5"],
)
async def test_a_public_name_that_leads_to_a_private_address_is_refused(monkeypatch, address):
    async def lookup(*_, **__):
        return [(0, 0, 0, "", (address, 443))]

    monkeypatch.setattr(asyncio.get_running_loop(), "getaddrinfo", lookup)
    client = ProviderClient("https://provider.example", KEY, allow_private=False)
    with pytest.raises(ProviderError, match="private network"):
        await client.get_json("/models")


def replying(reply) -> ProviderClient:
    transport = httpx.MockTransport(reply)
    return ProviderClient(
        "https://provider.example/v1", KEY, allow_private=False, transport=transport
    )


async def test_the_path_is_added_to_the_base_address():
    client = replying(lambda request: httpx.Response(200, json={"url": str(request.url)}))
    assert await client.get_json("/models") == {"url": "https://provider.example/v1/models"}


@pytest.mark.parametrize(
    ("status", "words"),
    [
        (401, "refused this key"),
        (402, "credit"),
        (404, "doesn't know"),
        (429, "limit"),
        (503, "problem"),
    ],
)
async def test_refusals_are_explained(status, words):
    client = replying(lambda _: httpx.Response(status, json={"error": {"message": "nope"}}))
    with pytest.raises(ProviderError, match=words) as caught:
        await client.get_json("/models")
    assert caught.value.status == status


async def test_the_key_never_appears_in_an_error():
    client = replying(
        lambda _: httpx.Response(400, json={"error": {"message": f"Bad key {KEY}, sorry"}})
    )
    with pytest.raises(ProviderError, match="sorry") as caught:
        await client.get_json("/models")
    assert KEY not in str(caught.value)


@pytest.mark.parametrize(
    "response",
    [
        httpx.Response(200, text="<h1>Hello</h1>"),
        httpx.Response(200, json=["not", "an", "object"]),
        httpx.Response(302, headers={"location": "http://127.0.0.1/"}),
        httpx.Response(200, content=b'"' + b"x" * 9_000_000 + b'"'),
        httpx.Response(400, json={"error": "just words"}),
        httpx.Response(400, json={"error": {"message": {"deep": 1}}}),
    ],
    ids=["page", "list", "redirect", "huge", "odd error", "odder error"],
)
async def test_odd_replies_give_a_plain_error(response):
    with pytest.raises(ProviderError):
        await replying(lambda _: response).get_json("/models")


async def test_a_slow_provider_is_given_up_on():
    async def hang(_):
        await asyncio.sleep(30)

    client = replying(hang)
    client.time_limit = 0.05
    with pytest.raises(ProviderError, match="too long"):
        await client.get_json("/models")


async def test_anthropic_gets_the_key_where_each_address_expects_it():
    def reply(request):
        return httpx.Response(
            200, json={"sent": sorted(set(request.headers) & {"authorization", "x-api-key"})}
        )

    client = ProviderClient(
        "https://api.anthropic.com/v1",
        KEY,
        allow_private=False,
        transport=httpx.MockTransport(reply),
    )
    assert await client.get_json("/models") == {"sent": ["x-api-key"]}
    assert await client.post_json("/chat/completions", {}) == {"sent": ["authorization"]}


async def test_no_key_means_no_authorization_header():
    def reply(request):
        return httpx.Response(200, json={"sent": "authorization" in request.headers})

    client = ProviderClient(
        "https://provider.example", None, allow_private=False, transport=httpx.MockTransport(reply)
    )
    assert json.dumps(await client.get_json("/x")) == '{"sent": false}'
