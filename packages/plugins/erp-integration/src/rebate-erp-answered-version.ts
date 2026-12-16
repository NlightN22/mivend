// The version column of the inbox row survives retention, so the answer is read without its body.
export const ANSWERED_VERSION_JOIN = `LEFT JOIN LATERAL (SELECT "version"::int AS "version" FROM integration_inbox_event
                 WHERE "stream" = 'rebate-settlement' AND "entity_id" = "o"."uuid"::text AND "status" = 'processed'
                   AND "version" ~ '^[0-9]+$' ORDER BY "id" DESC LIMIT 1) "ack" ON true`;
