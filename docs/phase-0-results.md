# Phase 0: server check results

Run on 15 December 2026 with `deploy/check/check.sh`, while the server's other services were running.

| Check | Result | Limit | Outcome |
|---|---|---|---|
| CPU | AVX, no AVX2, no F16C | – | As expected; keep full-precision `vector` |
| Available memory | Over 2,500 MB | ≥ 2,500 MB | Pass |
| Free disk | Over 100 GB | ≥ 100 GB | Pass |
| pgvector 1.0.0 on Postgres 18, 512 MB cap | Ran, no out-of-memory kill | – | Pass |
| Index build, 20,000 vectors of 1,024 | 55 s | – | Recorded |
| Filtered vector search, p95 | 13 ms | < 300 ms | Pass |
| Rows from filtered search | 30 of 30 | 30 | Pass |
| Node 24 and Python 3.13 images | Start normally | – | Pass |
| Argon2id, 19 MiB, t=2 | 51 ms | < 1,000 ms | Pass |
| OCR, clean 300 dpi page | 6.4 s per page, 135 of 135 lines | – | Recorded |
| Ports 3010 and 8010 | Free | Free | Pass |
| Port 8443 | Used by another service | Free | **Changed to 8444** |

## Notes

- The first benchmark run failed because of an error in `bench.sql`. The vector figures come from the rerun of the corrected file.
- Vectors were random and the cache was warm. This shows speed, not search quality, and the first search after a restart will be slower.
- The OCR page was clean, generated text. Real scans will be slower and less accurate.

## Still to check

- Tailscale path routing on port 8444.
- PageIndex with the chosen provider. Pending a provider key, and required before Phase 4.
