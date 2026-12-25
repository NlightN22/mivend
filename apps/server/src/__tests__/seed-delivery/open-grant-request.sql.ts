// documentKey is varchar and documentUuid is uuid: the grant result handler matches the key first.
export const OPEN_GRANT_REQUEST_SQL = `SELECT COALESCE(g."documentKey", g."documentUuid"::text) AS "documentUuid", g."documentVersion", g."idempotencyKey"
   FROM external_grant_approval_request g
   JOIN discount_grant_request r ON r.id = g."grantRequestId"
  WHERE r.payload->>'justification' = $1 AND (r.payload->>'percent')::numeric = $2 AND g.status <> 'completed'
  ORDER BY g.id DESC LIMIT 1`;
