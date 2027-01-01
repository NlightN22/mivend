// The consumer's copy of analytics.v1 order_frequency.proto (contract v0.36.1, go_package option dropped).
// Keep it identical to the contract; update it together with the version note in docs/analytics.md.
export const ORDER_FREQUENCY_PROTO = `
syntax = "proto3";

package analytics.v1;

import "analytics/v1/order_metrics.proto";
import "analytics/v1/sales_metrics.proto";
import "google/protobuf/timestamp.proto";


service OrderFrequencyService {
  // How often customers order and their average check, over the same orders as
  // GetOrderTurnover (posted, not deleted, not cancelled). Errors as
  // GetOrderTurnover; RESOURCE_EXHAUSTED above 5000 result rows (narrow the
  // request or set limit).
  rpc GetOrderFrequency(GetOrderFrequencyRequest) returns (GetOrderFrequencyResponse);
}

message GetOrderFrequencyRequest {
  // The period, granularity, time zone and every filter of GetOrderTurnover.
  // dimension must be CUSTOMER (a row per customer or per set) or NONE (one row
  // per period and currency over them all), otherwise INVALID_ARGUMENT. With a
  // product filter the orders are those with a matching line and the amounts are
  // the sums of the matching lines.
  GetOrderTurnoverRequest query = 1;
  // Optional sets of counterparties, for example one per partner: only their
  // orders are counted and a set is treated as one customer, dimension_id is its
  // set_id. Limits as GetSalesTurnoverRequest.counterparty_sets.
  repeated CounterpartySet counterparty_sets = 2;
  // 0: every customer or set (subject to the 5000 rows). Otherwise only the
  // limit (at most 5000) with the most orders over the whole period; dimension
  // CUSTOMER only.
  int32 limit = 3;
}

message OrderFrequencyRow {
  // Start of the bucket; unset when the granularity is NONE.
  google.protobuf.Timestamp period_start = 1;
  // Customer id or set_id; empty with dimension NONE.
  string dimension_id = 2;
  string currency = 3;
  int64 order_count = 4;
  int64 orders_without_amount = 5;
  // Sum of the order amounts (the turnover of GetOrderTurnover, or the matching
  // lines with a product filter), two fraction digits.
  string amount = 6;
  // amount divided by the orders that have an amount; empty when none has.
  string average_check = 7;
  // Median number of days between one ordering day of a customer (or set) and
  // the previous one, two fraction digits. Several orders on one day are one
  // ordering day; only days inside the requested period are counted, so the
  // first ordering day has no interval. An interval belongs to the bucket of its
  // later day. Currencies are not told apart: rows of one bucket and dimension
  // carry the same value. With dimension NONE it is the median over the
  // intervals of all customers. Empty when there is no interval.
  string median_interval_days = 8;
  // Intervals behind the median.
  int64 interval_count = 9;
}

message GetOrderFrequencyResponse {
  // Ordered by period_start, dimension_id, currency.
  repeated OrderFrequencyRow rows = 1;
}
`;
