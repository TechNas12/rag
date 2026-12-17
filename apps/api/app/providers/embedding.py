from typing import Any

from app.providers.client import ProviderClient, ProviderError

# Every stored passage has this many numbers, so one column serves all models.
DIMENSIONS = 1024


async def embed_texts(client: ProviderClient, model: str, texts: list[str]) -> list[list[float]]:
    """One embedding for each text, in the same order."""
    body: dict[str, Any] = {"model": model, "input": texts}
    try:
        reply = await client.post_json("/embeddings", body | {"dimensions": DIMENSIONS})
    except ProviderError as error:
        if error.status not in (400, 422):
            raise
        # Models with one fixed size refuse to be asked for a size. Theirs may still be right.
        reply = await client.post_json("/embeddings", body)
    items = reply.get("data")
    if not isinstance(items, list) or not all(isinstance(item, dict) for item in items):
        raise ProviderError("The model returned no embedding.")
    found = {item.get("index", place): item.get("embedding") for place, item in enumerate(items)}
    result = []
    for place in range(len(texts)):
        numbers = found.get(place)
        if not isinstance(numbers, list) or not numbers:
            raise ProviderError("The model returned no embedding.")
        if len(numbers) != DIMENSIONS:
            raise ProviderError(
                f"This model gives {len(numbers):,} numbers for each passage, and this app needs "
                f"{DIMENSIONS:,}. Choose another embedding model."
            )
        result.append(numbers)
    return result
