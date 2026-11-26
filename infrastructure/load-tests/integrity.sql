-- Read-only post-load audit. Each result must be zero.
SELECT count(*) AS inventory_violations FROM (
  SELECT p.id FROM product p
  LEFT JOIN "inventoryMovement" m ON m."productId"=p.id
  GROUP BY p.id
  HAVING p."availableStock"<>coalesce(sum(m."quantityDelta"),0) OR p."availableStock"<0
) bad;

SELECT count(*) AS allocation_violations FROM (
  SELECT i.id FROM "orderItem" i
  JOIN "order" o ON o.id=i."orderId"
  LEFT JOIN "inventoryMovement" m ON m."orderId"=o.id AND m."productId"=i."productId"
  GROUP BY i.id,o.status
  HAVING -coalesce(sum(m."quantityDelta"),0) <> CASE WHEN o.status='CANCELLED' THEN 0 ELSE i.quantity END
) bad;

SELECT count(*) AS total_violations FROM (
  SELECT o.id FROM "order" o JOIN "orderItem" i ON i."orderId"=o.id
  GROUP BY o.id
  HAVING o."totalAmountInMinorUnits"<>sum(i."lineTotalInMinorUnits")
    OR o."originalTotalAmountInMinorUnits"<>sum(i."unitPriceInMinorUnits"::bigint*i."originalQuantity")
) bad;
