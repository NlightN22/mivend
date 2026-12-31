// The consumer's copy of analytics.v1 sales_metrics.proto (contract v0.35.0, go_package option dropped; fields not consumed are left out).
// Keep it identical to the contract; update it together with the version note in docs/analytics.md.
export const SALES_METRICS_PROTO = `
syntax = "proto3";

package analytics.v1;

import "analytics/v1/order_metrics.proto";
import "analytics/v1/order_slices.proto";
import "google/protobuf/timestamp.proto";


service SalesMetricsService {
  // Real sales: realization documents (goods and services sales), customer
  // returns and sales corrections as posted in the accounting system, not order
  // amounts. Only posted documents that are not marked for deletion and not
  // deleted are counted; the period is cut by the document date.
  //
  // Errors: UNAUTHENTICATED, INVALID_ARGUMENT (bad request), PERMISSION_DENIED
  // (an organization outside the caller's scope), RESOURCE_EXHAUSTED (more than
  // 5000 result rows or a query too heavy: narrow the period or the filters; also
  // a counterparty group list that expands to more than 20000 members),
  // DEADLINE_EXCEEDED, CANCELLED, INTERNAL.
  rpc GetSalesTurnover(GetSalesTurnoverRequest) returns (GetSalesTurnoverResponse);
}

enum SalesDimension {
  SALES_DIMENSION_UNSPECIFIED = 0;
  SALES_DIMENSION_NONE = 1;
  SALES_DIMENSION_COUNTERPARTY = 2;
  SALES_DIMENSION_ORGANIZATION = 3;
  SALES_DIMENSION_CONTRACT = 4;
  // Any manager of the document's counterparty (a counterparty with several
  // managers is counted under each of them, so rows must not be added across
  // managers); main_manager_only limits it to the main manager. A counterparty
  // without a link has an empty dimension_id.
  SALES_DIMENSION_COUNTERPARTY_MANAGER = 5;
  // One row per set of GetSalesTurnoverRequest.counterparty_sets, dimension_id is
  // its set_id. Only documents and correction entries of the listed
  // counterparties are counted; a set without documents has no rows.
  SALES_DIMENSION_COUNTERPARTY_SET = 6;
  // One row per product manufacturer (brand) of
  // GetSalesTurnoverRequest.manufacturer_ids, dimension_id is its id. Requires 1
  // to 50 manufacturer_ids (INVALID_ARGUMENT). The figures are line figures as
  // with any product filter; a document with several of the brands is counted
  // in each of their rows. A brand without documents has no rows. Also valid in
  // GetSalesDynamics.
  SALES_DIMENSION_MANUFACTURER = 7;
}

// A named set of counterparties chosen by the caller, for example one partner.
message CounterpartySet {
  // Echoed as dimension_id; required, unique in the request, at most 128
  // characters (runes).
  string set_id = 1;
  // 1 to 10000 counterparty ids, none empty (INVALID_ARGUMENT). A counterparty
  // may be listed in one set only.
  repeated string counterparty_ids = 2;
}

message GetSalesTurnoverRequest {
  // Documents are selected by document date: from is inclusive, to is exclusive.
  // Both are required, must lie between 2000-01-01 and 2100-01-01, and the
  // period may not exceed 5 years.
  google.protobuf.Timestamp from = 1;
  google.protobuf.Timestamp to = 2;
  // Required: UNSPECIFIED is rejected, use NONE for a single total.
  Granularity granularity = 3;
  // Required: UNSPECIFIED is rejected, use NONE for no grouping.
  SalesDimension dimension = 4;
  // IANA time zone name used to cut day and month buckets. Empty means UTC.
  string time_zone = 5;
  // The customer of a sale is the counterparty of the document.
  repeated string counterparty_ids = 6;
  repeated string organization_ids = 7;
  repeated string contract_ids = 8;
  repeated string counterparty_manager_ids = 9;
  // Same meaning as in GetOrderTurnoverRequest.
  bool main_manager_only = 10;
  // Exclude lists (at most 1000 values each, more is INVALID_ARGUMENT, empty
  // means no exclusion; combined with the include list of the same field by
  // AND). A document, return or correction entry whose counterparty,
  // organization or contract is listed is left out. exclude_counterparty_manager_ids
  // follows GetOrderTurnoverRequest: without SALES_DIMENSION_COUNTERPARTY_MANAGER
  // a document is dropped when any of its counterparty's managers is listed
  // (main_manager_only applies); with it only the listed managers' rows are
  // dropped. Documents of counterparties without a known manager are never
  // dropped. For the product and manufacturer filters see product_ids and
  // manufacturer_ids below; product category filters are not offered here.
  repeated string exclude_counterparty_ids = 11;
  repeated string exclude_organization_ids = 12;
  repeated string exclude_contract_ids = 13;
  repeated string exclude_counterparty_manager_ids = 14;

  // Counterparty groups expanded at query time (the group hierarchy of the
  // source, parent links up to 32 levels, deleted groups are neither members nor
  // traversed): a group id selects the documents of the counterparties whose
  // group is that group or any group below it. A counterparty has the group the
  // source reported with its latest version; one not re-sent since the group link
  // appeared has no group yet. An unknown or deleted group id matches nothing:
  // when counterparty_group_ids is set and none of its values is a live group
  // the result has no rows. Combined with counterparty_ids and the other include
  // filters by AND; at most 1000 values.
  repeated string counterparty_group_ids = 15;
  // Documents of counterparties in these groups are left out. An unknown or
  // deleted group excludes nothing, and a counterparty without a known group is
  // never excluded by it. At most 1000 values.
  repeated string exclude_counterparty_group_ids = 16;

  // Product filters (each at most 1000 values or 50 property entries,
  // INVALID_ARGUMENT above); semantics as in GetGrossProfitRequest.product_ids,
  // exclude_product_ids and property_filters. When any of them is set the figures
  // are NOT the document totals but the sums of the matching lines of sale and
  // return documents (the lines GetGrossProfit counts, which also have the same
  // counterparty, organization and contract filters here): amount is the revenue
  // WITHOUT VAT of those lines, so amount_excluding_vat_basis equals amount, a
  // document is counted once however many lines match, documents_without_amount
  // are documents none of whose matching lines has a revenue. Corrections are
  // documents without lines and are not part of such figures: corrections is
  // zero, net_sales is sales - returns and corrections_without_effect is 0.
  repeated string product_ids = 17;
  repeated string exclude_product_ids = 18;
  repeated PropertyFilter property_filters = 19;
  // Required with SALES_DIMENSION_COUNTERPARTY_SET and rejected with any other
  // dimension (INVALID_ARGUMENT): 1 to 10000 sets with at most 50000 ids in all
  // (RESOURCE_EXHAUSTED above). Combined with every other filter by AND,
  // corrections_without_effect included. The 5000 result rows limit counts set,
  // period and currency rows.
  repeated CounterpartySet counterparty_sets = 20;
  // Manufacturers (brands) of the products, at most 1000 values each. Product
  // filters like product_ids: the figures become line sums (see above). A line
  // matches when the latest manufacturer of its product is listed, combined
  // with product_ids and property_filters by AND; an excluded manufacturer drops
  // its lines, and a product without a known manufacturer is never excluded.
  repeated string manufacturer_ids = 21;
  repeated string exclude_manufacturer_ids = 22;
}

// One measure of a bucket. Document totals are summed as the source reports
// them: a document whose total excludes VAT is not converted (the document has
// no VAT split), so amount mixes both bases and amount_excluding_vat_basis
// tells how much of it comes from documents whose total excludes VAT. A
// document that does not state the basis is treated as including VAT.
message SalesAmount {
  // Decimal string, exactly two fraction digits, dot separator, no exponent.
  string amount = 1;
  // The part of amount that comes from documents whose total excludes VAT,
  // same format. Always "0.00" for corrections (register effect).
  string amount_excluding_vat_basis = 2;
  // Documents counted in this figure, including those without an amount.
  int64 document_count = 3;
  // Documents of the figure whose source carries no total; they add nothing to
  // amount.
  int64 documents_without_amount = 4;
}

message SalesTurnoverRow {
  // Start of the bucket (UTC); unset when the granularity is NONE.
  google.protobuf.Timestamp period_start = 1;
  // Empty when the dimension is NONE or the manager is unknown.
  string dimension_id = 2;
  // Currency as provided by the source (an id or a code); amounts of different
  // currencies are never added together, each currency is its own row.
  string currency = 3;
  // Realization documents.
  SalesAmount sales = 4;
  // Customer returns, a positive amount that reduces sales.
  SalesAmount returns = 5;
  // Sales corrections as the signed effect on the settlement register: a
  // negative amount reduces sales, a positive one increases it. Taken from the
  // register entries of correction documents that are still posted (a
  // tombstoned or deleted correction is dropped), in the register's currency,
  // and counted by document date.
  SalesAmount corrections = 6;
  // Net sales: sales - returns + corrections, with returns and corrections
  // applied together.
  SalesAmount net_sales = 8;

  reserved 7;
  reserved "net_of_returns";
}

message GetSalesTurnoverResponse {
  repeated SalesTurnoverRow rows = 1;
  // Posted correction documents in the period (counterparty, organization and
  // contract filters applied; the counterparty manager filter and dimension are
  // NOT applied) for which the register effect has not arrived yet, so they are
  // missing from corrections and the net figures.
  int64 corrections_without_effect = 2;
  // Currency values of the rows that the currency catalog cannot confirm: a
  // value that is neither a catalog currency id (mapped to its code) nor a code
  // present in the catalog. The same currency can then appear under an id and
  // under a code in separate rows, and net_sales of such a row mixes only the
  // documents that carry the same value. An empty currency (the source gave
  // none) is not listed.
  repeated string unresolved_currencies = 3;
}
`;
