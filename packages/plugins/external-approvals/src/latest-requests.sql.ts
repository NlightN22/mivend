// One row per approval type (the newest version); a request this system withdrew never counts.
export const LATEST_REQUESTS_SQL = `SELECT * FROM (
       SELECT DISTINCT ON ("approvalType") "approvalType", version, status, outcome,
              "outcomeReason", "httpStatus", "lastError", "cancelKey"
         FROM external_approval_request WHERE "orderId" = $1
        ORDER BY "approvalType", version DESC) latest
      WHERE "cancelKey" IS NULL`;
