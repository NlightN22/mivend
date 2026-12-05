// A non-prepaid reserve waits for an open extension decision, but only for the grace period after its end.
export const NOT_HELD_BY_PENDING_EXTENSION = `NOT ("reservation"."creationMethod" <> 'auto-prepaid'
    AND "reservation"."expiresAt" > :heldAfter
    AND EXISTS (SELECT 1 FROM reservation_term_request t
                 WHERE t."orderId" = "reservation"."orderId"
                   AND t.kind = 'extend' AND t.status = 'submitted'))`;
