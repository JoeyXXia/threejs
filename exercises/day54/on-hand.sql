-- Teaching schema: stock_key encodes location, SKU, batch and quality.
-- Physical stock: aggregate both legs without counting an external endpoint.
WITH postings AS (
  SELECT warehouse, destination AS stock_key, qty::bigint AS delta
  FROM movement WHERE destination IS NOT NULL
  UNION ALL
  SELECT warehouse, source AS stock_key, -qty::bigint
  FROM movement WHERE source IS NOT NULL
), expected AS (
  SELECT warehouse, stock_key, sum(delta) AS qty
  FROM postings GROUP BY warehouse, stock_key
)
SELECT warehouse, stock_key, coalesce(balance.on_hand, 0)::int AS actual,
       coalesce(expected.qty, 0)::int AS expected
FROM balance FULL OUTER JOIN expected USING (warehouse, stock_key)
WHERE coalesce(balance.on_hand, 0) <> coalesce(expected.qty, 0)
ORDER BY warehouse, stock_key;
