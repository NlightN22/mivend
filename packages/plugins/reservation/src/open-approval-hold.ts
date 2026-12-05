// SQL over "order" o: an open approval or term wait whose soft hold is still alive; no automatic cancel then.
export const heldByOpenApprovalWait = (nowParam: string): string =>
    `(EXISTS (SELECT 1 FROM reservation s
               WHERE s."orderId" = o.id::text AND s.status = 'soft'
                 AND s."expiresAt" > ${nowParam}::timestamp)
      AND (COALESCE(o."customFieldsApprovalstate", '') IN ('AWAITING_APPROVAL', 'NEEDS_MANAGER_DECISION')
           OR EXISTS (SELECT 1 FROM reservation_term_request w
                       WHERE w."orderId" = o.id::text AND w.status = 'submitted')))`;
