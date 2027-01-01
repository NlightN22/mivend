// The consumer's copy of analytics.v1 sales_concentration.proto (contract v0.35.0, go_package option dropped).
// Keep it identical to the contract; update it together with the version note in docs/analytics.md.
export const SALES_CONCENTRATION_PROTO = `
syntax = "proto3";

package analytics.v1;

import "analytics/v1/sales_metrics.proto";


service SalesConcentrationService {
  // Counterparties (or counterparty sets, for example partners) ranked by net
  // sales of GetSalesTurnover over one period, with their shares and ABC class.
  // Each currency is ranked on its own. Errors as GetSalesTurnover; also
  // RESOURCE_EXHAUSTED when the sales have more than 100000 rows of
  // counterparty or set per currency, zero and negative net sales included.
  rpc GetSalesConcentration(GetSalesConcentrationRequest) returns (GetSalesConcentrationResponse);
}

message GetSalesConcentrationRequest {
  // The period and every filter of GetSalesTurnover. granularity must be NONE,
  // dimension COUNTERPARTY or COUNTERPARTY_SET (INVALID_ARGUMENT otherwise).
  // With COUNTERPARTY_SET the shares are among the listed sets only.
  GetSalesTurnoverRequest query = 1;
  // Share of net sales, in percent, of classes A and B; 0 means the defaults 80
  // and 15, class C takes the rest. A row belongs to A while the share
  // accumulated before it is below class_a_percent, then to B while it is below
  // class_a_percent + class_b_percent, then to C. Each 0 to 100, their sum (after
  // defaults) at most 100, otherwise INVALID_ARGUMENT.
  int32 class_a_percent = 2;
  int32 class_b_percent = 3;
  // Ranked rows returned per currency: 0 means 100, at most 5000. Class totals
  // always cover every ranked row.
  int32 limit = 4;
}

enum AbcClass {
  ABC_CLASS_UNSPECIFIED = 0;
  ABC_CLASS_A = 1;
  ABC_CLASS_B = 2;
  ABC_CLASS_C = 3;
}

message ConcentrationRow {
  string dimension_id = 1;
  string currency = 2;
  // 1 is the largest; equal amounts are ordered by dimension_id.
  int32 rank = 3;
  // Net sales, two fraction digits.
  string amount = 4;
  // amount and the sum of this and all higher rows as a percentage of the
  // ranked total of the currency, two fraction digits.
  string share = 5;
  string cumulative_share = 6;
  AbcClass abc_class = 7;
}

message ConcentrationClassTotal {
  string currency = 1;
  AbcClass abc_class = 2;
  // Counterparties or sets in the class.
  int64 count = 3;
  string amount = 4;
  string share = 5;
}

message ConcentrationTotal {
  string currency = 1;
  // Sum of the ranked rows.
  string amount = 2;
  int64 ranked_count = 3;
  // Counterparties or sets with zero or negative net sales: not ranked and not
  // part of amount or of any class.
  int64 not_positive_count = 4;
}

message GetSalesConcentrationResponse {
  // Ordered by currency, rank.
  repeated ConcentrationRow rows = 1;
  // Ordered by currency, class; a class without members is absent.
  repeated ConcentrationClassTotal classes = 2;
  // One per currency, ordered by currency.
  repeated ConcentrationTotal totals = 3;
  // As in GetSalesTurnoverResponse.
  int64 corrections_without_effect = 4;
  repeated string unresolved_currencies = 5;
}
`;
