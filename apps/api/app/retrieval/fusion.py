import uuid

SMOOTHING = 60  # the usual value. It stops first places from deciding everything


def fuse(meaning: list[uuid.UUID], keyword: list[uuid.UUID], keyword_share: int) -> list[uuid.UUID]:
    """Merges two ranked lists by place, because their scores can't be compared."""
    scores: dict[uuid.UUID, float] = {}
    for ranked, weight in ((meaning, 100 - keyword_share), (keyword, keyword_share)):
        if weight:
            for place, chunk_id in enumerate(ranked):
                scores[chunk_id] = scores.get(chunk_id, 0) + weight / (SMOOTHING + place)
    return sorted(scores, key=lambda chunk_id: -scores[chunk_id])
