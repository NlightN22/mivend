// True when the request body still carries the order's current total, in the same decimal form buildCreditRequestBody writes.
export const BODY_AMOUNT_IS_CURRENT_SQL = `(("requestBody" -> 'credit' ->> 'orderAmount')::numeric
    = (SELECT ROUND((o."subTotalWithTax" + o."shippingWithTax")::numeric / 100, 2)
         FROM "order" o WHERE o.id = "orderId"))`;
