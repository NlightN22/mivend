// The consumer's copy of analytics.v1 sales_dynamics.proto (contract v0.35.0, go_package option dropped).
// Keep it identical to the contract; update it together with the version note in docs/analytics.md.
export const SALES_DYNAMICS_PROTO = `
syntax = "proto3";

package analytics.v1;

import "analytics/v1/sales_metrics.proto";
import "google/protobuf/timestamp.proto";


service SalesDynamicsService {
  // Net sales of GetSalesTurnover compared with the previous period and with the
  // same period a year earlier. Errors as GetSalesTurnover; also
  // INVALID_ARGUMENT when a MONTH request does not cover whole calendar months
  // or a DAY request whole days in its time zone.
  rpc GetSalesDynamics(GetSalesDynamicsRequest) returns (GetSalesDynamicsResponse);
}

message GetSalesDynamicsRequest {
  // The current period with every filter, dimension and granularity of
  // GetSalesTurnover. The previous period has the same length and ends where the
  // current one starts; when the range is whole calendar months and the
  // granularity is MONTH or NONE it is the same number of months, with DAY it is
  // always the same number of days. The year-ago period is the same dates a year
  // earlier (29 February is counted with 28 February). Rows are only of the
  // requested period. Both earlier periods must lie after 2000-01-01
  // (INVALID_ARGUMENT).
  GetSalesTurnoverRequest query = 1;
}

message SalesChange {
  // Net sales of the compared bucket, two fraction digits; "0.00" when it has
  // no documents.
  string amount = 1;
  // Current minus amount, two fraction digits.
  string delta = 2;
  // delta as a percentage of the absolute value of amount, two fraction digits;
  // empty when amount is zero.
  string percent = 3;
}

message SalesDynamicsRow {
  // Start of the current bucket; unset when the granularity is NONE.
  google.protobuf.Timestamp period_start = 1;
  string dimension_id = 2;
  string currency = 3;
  // Current net sales; "0.00" when only an earlier period has documents.
  string amount = 4;
  // Documents behind the current amount.
  int64 document_count = 5;
  SalesChange previous = 6;
  SalesChange year_ago = 7;
}

message GetSalesDynamicsResponse {
  // Ordered by period_start, dimension_id, currency; at most 5000.
  repeated SalesDynamicsRow rows = 1;
  google.protobuf.Timestamp previous_from = 2;
  google.protobuf.Timestamp previous_to = 3;
  google.protobuf.Timestamp year_ago_from = 4;
  google.protobuf.Timestamp year_ago_to = 5;
  // As in GetSalesTurnoverResponse, for the current period.
  int64 corrections_without_effect = 6;
  repeated string unresolved_currencies = 7;
}
`;
