-- Reservation: compute at the task's current stock key, not its origin.
WITH expected AS (
  SELECT warehouse,
    CASE phase WHEN 'IN_TRANSIT' THEN transit
               WHEN 'STAGED' THEN staging ELSE source END AS stock_key,
    sum(qty::bigint) AS qty
  FROM allocation
  WHERE status = 'ALLOCATED' AND phase IN ('READY', 'IN_TRANSIT', 'STAGED')
  GROUP BY 1, 2
)
SELECT warehouse, stock_key, coalesce(balance.reserved, 0)::int AS actual,
       coalesce(expected.qty, 0)::int AS expected
FROM balance FULL OUTER JOIN expected USING (warehouse, stock_key)
WHERE coalesce(balance.reserved, 0) <> coalesce(expected.qty, 0)
ORDER BY warehouse, stock_key;
