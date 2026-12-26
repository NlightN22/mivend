// The consumer's copy of analytics.v1 payment_cycle.proto (contract v0.35.0, go_package option dropped).
// Keep it identical to the contract; update it together with the pin in infrastructure/service-contracts.json.
export const PAYMENT_CYCLE_PROTO = `
syntax = "proto3";

package analytics.v1;

import "google/protobuf/timestamp.proto";


service PaymentCycleService {
  // How long customers really take to pay: per counterparty and currency, the
  // days from a sale document to the payment that closed it. Statistics only;
  // terms and limits are the caller's decision.
  //
  // Method: per organization, counterparty and contract the incoming payments
  // (cash and bank receipts) are applied to the oldest debt first (the
  // opening debt of the data window, then sale documents by date), the same
  // order as GetReceivables. A sale document is closed on the date of the
  // payment that brings the cumulative payments up to the cumulative sales
  // including it (a sale paid by several payments is closed by the last one;
  // a sale paid in advance counts 0 days, never negative). Returns,
  // corrections, bonuses and card receipts do not count as payments. This is
  // the matching of the register, not the payment links of 1C, which are
  // still partial. Sale documents dated in [as_of - window_months, as_of) are
  // measured; older debt still takes payments first.
  //
  // Errors: UNAUTHENTICATED, INVALID_ARGUMENT, PERMISSION_DENIED (an
  // organization outside the caller's scope), RESOURCE_EXHAUSTED, DEADLINE_EXCEEDED,
  // CANCELLED, INTERNAL.
  rpc GetPaymentCycle(GetPaymentCycleRequest) returns (GetPaymentCycleResponse);
}

message GetPaymentCycleRequest {
  // Required, 1 to 1000 ids of 1C counterparties.
  repeated string counterparty_ids = 1;
  // Empty: the caller's organizations; at most 1000 values.
  repeated string organization_ids = 2;
  // 1 to 12; 0 means 6.
  int32 window_months = 3;
  // Exclusive end of the window; absent means now.
  google.protobuf.Timestamp as_of = 4;
  // A counterparty with fewer paid documents is marked insufficient_data;
  // 0 means 5.
  int32 min_documents = 5;
}

// One row per counterparty and currency that has sale documents in the window.
// Counterparties without any sale document in the window are absent.
message PaymentCycleRow {
  string counterparty_id = 1;
  string currency = 2;
  // Sale documents of the window closed by payments (the sample size).
  int64 documents_paid = 3;
  // Days from the sale to its closing payment, with one fraction digit.
  // Empty when documents_paid is 0.
  string mean_days = 4;
  string p50_days = 5;
  string p90_days = 6;
  // Sale documents of the window not fully paid on as_of and the unpaid
  // remainder (decimal string, two fraction digits).
  int64 documents_unpaid = 7;
  string unpaid_amount = 8;
  // True when documents_paid is below min_documents: the days are what the
  // data gives, but too few documents to rely on.
  bool insufficient_data = 9;
}

message GetPaymentCycleResponse {
  repeated PaymentCycleRow rows = 1;
  // The effective values after the defaults.
  int32 window_months = 2;
  int32 min_documents = 3;
  google.protobuf.Timestamp as_of = 4;
}
`;
