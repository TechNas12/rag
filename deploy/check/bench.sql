\set ON_ERROR_STOP on
\pset tuples_only on
\pset format unaligned
SET client_min_messages = warning;
CREATE EXTENSION IF NOT EXISTS vector;
DROP TABLE IF EXISTS bench;
CREATE TABLE bench (id int PRIMARY KEY, space_id int NOT NULL, embedding vector(1024) NOT NULL);
-- Using i inside the subquery makes it run per row, so every vector is different.
INSERT INTO bench
SELECT i, i % 10, (SELECT array_agg((random() - 0.5 + 0 * g + 0 * i)::real) FROM generate_series(1, 1024) AS g)::vector
FROM generate_series(1, 20000) AS i;
SELECT clock_timestamp() AS build_start \gset
CREATE INDEX ON bench USING hnsw (embedding vector_cosine_ops);
SELECT 'INDEX_SECONDS=' || round(extract(epoch FROM clock_timestamp() - :'build_start'::timestamptz));
CREATE INDEX ON bench (space_id);
ANALYZE bench;
SET hnsw.iterative_scan = strict_order;

CREATE TEMP TABLE timing (pass int, ms float8, n int);
DO $$
DECLARE q vector(1024); started timestamptz; found int;
BEGIN
  FOR pass IN 1..2 LOOP            -- pass 1 warms the cache, pass 2 is reported
    FOR i IN 1..50 LOOP
      SELECT embedding INTO q FROM bench WHERE id = i * 400;
      started := clock_timestamp();
      SELECT count(*) INTO found FROM
        (SELECT id FROM bench WHERE space_id = i % 10 ORDER BY embedding <=> q LIMIT 30) t;
      INSERT INTO timing VALUES (pass, extract(epoch FROM clock_timestamp() - started) * 1000, found);
    END LOOP;
  END LOOP;
END $$;
SELECT 'P95_MS=' || round(percentile_cont(0.95) WITHIN GROUP (ORDER BY ms)) FROM timing WHERE pass = 2;
SELECT 'MIN_ROWS=' || min(n) FROM timing;
SELECT 'DISTINCT_FIRST_VALUES=' || count(DISTINCT (embedding::real[])[1]) FROM bench WHERE id <= 100;
