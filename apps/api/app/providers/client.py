"""The only way this app talks to a model provider."""

import asyncio
import ipaddress
import json
import re
import socket
from collections.abc import AsyncIterator, Iterable
from contextlib import asynccontextmanager
from typing import Any

import httpcore
import httpx

TIME_LIMIT = 45.0
STREAM_SILENCE = 120.0  # some models think for a while before the first word
TOO_SLOW = "The provider took too long to answer."
SIZE_LIMIT = 8 * 1024 * 1024

REFUSALS = {
    401: "The provider refused this key.",
    402: "The provider says this account has no credit left.",
    403: "The provider didn't allow this.",
    404: "The provider doesn't know this model or address.",
    429: "The provider's limit was reached. Wait a little, or check your plan there.",
}


class ProviderError(Exception):
    """The message is safe to show: it never contains the key."""

    def __init__(self, message: str, status: int | None = None, *, temporary: bool = False) -> None:
        super().__init__(message)
        self.status = status
        # Whether the same request may work a little later.
        self.temporary = temporary or status in (408, 429) or (status or 0) >= 500


def is_public(address: str) -> bool:
    ip = ipaddress.ip_address(address.split("%")[0])
    ip = getattr(ip, "ipv4_mapped", None) or ip
    return ip.is_global and not ip.is_multicast


class PublicOnly(httpcore.AsyncNetworkBackend):
    """Looks a name up once, refuses private addresses, and connects to what it checked.

    Checking the name beforehand isn't enough: it could lead elsewhere a moment later.
    """

    def __init__(self) -> None:
        self._inner = httpcore.AnyIOBackend()

    async def connect_tcp(
        self,
        host: str,
        port: int,
        timeout: float | None = None,  # noqa: ASYNC109  the signature httpcore expects
        local_address: str | None = None,
        socket_options: Iterable[httpcore.SOCKET_OPTION] | None = None,
    ) -> httpcore.AsyncNetworkStream:
        try:
            found = await asyncio.get_running_loop().getaddrinfo(
                host, port, type=socket.SOCK_STREAM
            )
        except OSError as error:
            raise httpcore.ConnectError(str(error)) from error
        addresses = list(dict.fromkeys(entry[4][0] for entry in found))
        if not all(is_public(address) for address in addresses):
            raise ProviderError("This address is on a private network. Only an admin can use one.")
        failure: Exception = httpcore.ConnectError("no address")
        for address in addresses:
            try:
                return await self._inner.connect_tcp(
                    address, port, timeout, local_address, socket_options
                )
            except (httpcore.ConnectError, httpcore.ConnectTimeout) as error:
                failure = error
        raise failure

    async def sleep(self, seconds: float) -> None:
        await self._inner.sleep(seconds)


def public_transport() -> httpx.AsyncHTTPTransport:
    transport = httpx.AsyncHTTPTransport()
    # httpx has no public setting for this. tests/test_provider_client.py proves it works.
    transport._pool = httpcore.AsyncConnectionPool(
        ssl_context=httpx.create_ssl_context(trust_env=False), network_backend=PublicOnly()
    )
    return transport


async def read_all(response: httpx.Response) -> bytes:
    raw = bytearray()
    async for part in response.aiter_bytes():
        raw += part
        if len(raw) > SIZE_LIMIT:
            raise ProviderError("The provider's reply was too large.")
    return bytes(raw)


class ProviderClient:
    def __init__(
        self,
        base_url: str,
        key: str | None,
        *,
        allow_private: bool,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self.base_url = base_url
        self.time_limit = TIME_LIMIT
        self._key = key
        self._allow_private = allow_private
        self._transport = transport

    async def get_json(self, path: str) -> dict[str, Any]:
        return await self._send("GET", path)

    async def post_json(self, path: str, body: dict[str, Any]) -> dict[str, Any]:
        return await self._send("POST", path, json=body)

    async def post_file(
        self, path: str, fields: dict[str, str], file: tuple[str, bytes, str]
    ) -> dict[str, Any]:
        return await self._send("POST", path, data=fields, files={"file": file})

    def _headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self._key}"} if self._key else {}

    @property
    def host(self) -> str:
        return httpx.URL(self.base_url).host

    @asynccontextmanager
    async def _open(
        self, method: str, path: str, silence: float, **content: Any
    ) -> AsyncIterator[httpx.Response]:
        """`silence` is how many seconds may pass without anything arriving."""
        transport = self._transport or (
            httpx.AsyncHTTPTransport() if self._allow_private else public_transport()
        )
        try:
            # trust_env is off so that proxy settings can't reroute a key.
            # Redirects aren't followed.
            async with (
                httpx.AsyncClient(
                    transport=transport,
                    trust_env=False,
                    timeout=silence,
                    headers=self._headers(),
                ) as client,
                client.stream(method, self.base_url + path, **content) as response,
            ):
                yield response
        except httpx.TimeoutException as error:
            raise ProviderError(TOO_SLOW, temporary=True) from error
        except (httpx.HTTPError, httpx.InvalidURL) as error:
            raise ProviderError(
                "Can't reach the provider. Check the address.", temporary=True
            ) from error

    async def _send(self, method: str, path: str, **content: Any) -> dict[str, Any]:
        try:
            async with (
                asyncio.timeout(self.time_limit),  # for everything, from connecting to the end
                self._open(method, path, self.time_limit, **content) as response,
            ):
                return self._read(response.status_code, await read_all(response))
        except TimeoutError as error:
            raise ProviderError(TOO_SLOW, temporary=True) from error

    async def stream_json(self, path: str, body: dict[str, Any]) -> AsyncIterator[dict[str, Any]]:
        """Each part of a reply that the provider sends bit by bit."""
        size = 0
        async with self._open("POST", path, STREAM_SILENCE, json=body) as response:
            kind = response.headers.get("content-type", "")
            if response.status_code != 200 or "text/event-stream" not in kind:
                self._read(response.status_code, await read_all(response))
                raise ProviderError("The provider can't send its answer bit by bit.")
            async for line in response.aiter_lines():
                size += len(line)
                if size > SIZE_LIMIT:
                    raise ProviderError("The provider's reply was too large.")
                data = line.removeprefix("data:").strip()
                if data == "[DONE]":
                    return
                if not line.startswith("data:") or not data:
                    continue
                part = self._read(200, data.encode())
                if part.get("error"):
                    raise ProviderError(self._explain(200, part))
                yield part

    def _read(self, status: int, raw: bytes) -> dict[str, Any]:
        try:
            body = json.loads(raw)
        except (ValueError, RecursionError):
            body = None
        if status >= 400:
            raise ProviderError(self._explain(status, body), status)
        if status >= 300:
            raise ProviderError("The provider sent us to another address. Check the address.")
        if not isinstance(body, dict):
            raise ProviderError("This address answered, but not like a model provider does.")
        return body

    def _explain(self, status: int, body: Any) -> str:
        if status >= 500:
            reason = "The provider is having a problem. Try again later."
        else:
            reason = REFUSALS.get(status, "The provider refused the request.")
        error = body.get("error") if isinstance(body, dict) else None
        detail = error.get("message") if isinstance(error, dict) else error
        if not isinstance(detail, str) or not detail.strip():
            return reason
        if self._key:
            detail = detail.replace(self._key, "[key]")
        # Some providers repeat part of the key, such as "sk-ab***yz".
        detail = re.sub(r"\S*\*{3,}\S*|\bsk-\S+", "[key]", " ".join(detail.split()))
        # The message is stored, and Postgres can't hold this one character.
        return f"{reason} It said: “{detail[:200]}”".replace("\x00", "")
