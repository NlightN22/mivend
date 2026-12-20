// The consumer's copy of analytics.v1 sales_lines.proto (contract v0.33.0, go_package dropped, CounterpartySet inlined).
// Keep it identical to the contract; update it together with the version note in docs/analytics.md.
export const SALES_LINES_PROTO = `
syntax = "proto3";

package analytics.v1;

import "google/protobuf/timestamp.proto";

// Copied from sales_metrics.proto so the stale consumer copy of that file is not needed here.
message CounterpartySet {
  string set_id = 1;
  repeated string counterparty_ids = 2;
}

service SalesLinesService {
  // The realization and customer return lines behind the sales figures: one
  // row per counterparty set, document, product and, for a return, the
  // realization it names. Documents are selected by document date, so a return
  // made after the period of its realization is a row of its own period, and
  // the realization it names can be fetched with document_ids. Corrections of
  // realizations and services are not part of the lines, as in
  // GetPurchaseBaseline with PURCHASE_SOURCE_SALES. Errors: UNAUTHENTICATED,
  // INVALID_ARGUMENT, PERMISSION_DENIED (an organization outside the caller's
  // scope), RESOURCE_EXHAUSTED (more than 10000 sets), DEADLINE_EXCEEDED,
  // CANCELLED, INTERNAL.
  rpc ListSalesLines(ListSalesLinesRequest) returns (ListSalesLinesResponse);
}

enum SalesLineDocumentType {
  SALES_LINE_DOCUMENT_TYPE_UNSPECIFIED = 0;
  // A realization of goods.
  SALES_LINE_DOCUMENT_TYPE_SALE = 1;
  // A customer return. Its rows are separate rows with negative quantity and
  // amount.
  SALES_LINE_DOCUMENT_TYPE_RETURN = 2;
}

message ListSalesLinesRequest {
  // Documents with a date in [from, to). Required unless document_ids is set,
  // then both are ignored; otherwise between 2000-01-01 and 2100-01-01, at
  // most 5 years.
  google.protobuf.Timestamp from = 1;
  google.protobuf.Timestamp to = 2;
  // Required: the customers, one set per agreement for example. Limits and
  // semantics as GetSalesTurnoverRequest.counterparty_sets.
  repeated CounterpartySet counterparty_sets = 3;
  // The assortment, each list at most 1000 values; a line must match every
  // list that is set, empty lists are no filter. Manufacturers and categories
  // are the direct links of the product.
  repeated string product_ids = 4;
  repeated string manufacturer_ids = 5;
  repeated string product_category_ids = 6;
  // Empty: every organization the caller may see.
  repeated string organization_ids = 7;
  // Only these documents (at most 1000), whatever their date: the period is not
  // applied, so the realizations named by returns of a later period can be
  // fetched. The set, assortment and organization filters still apply. Empty:
  // no filter, the period decides.
  repeated string document_ids = 8;
  // Rows per page: 0 means 5000, at most 10000 (INVALID_ARGUMENT above, and
  // for a negative value).
  int32 page_size = 9;
  // The next_page_token of the previous page with the same request, empty for
  // the first page. A malformed token is INVALID_ARGUMENT.
  string page_token = 10;
}

message SalesLine {
  // The set of the counterparty of the document.
  string set_id = 1;
  // ERP id of the realization or of the return.
  string document_id = 2;
  SalesLineDocumentType document_type = 3;
  // May be empty while the header of the document has not arrived.
  string document_number = 4;
  google.protobuf.Timestamp document_date = 5;
  // For a return the ERP id of the realization it names; empty when it names
  // none, and always empty for a realization. A return that names several
  // realizations for one product has a row per realization.
  string base_document_id = 6;
  string product_id = 7;
  // The code of the currency of the document as in the currency catalog (for
  // example 643); the source id of the currency when the catalog has no code
  // for it, empty when the document has none.
  string currency = 8;
  // Net quantity in the stock unit of the product, three fraction digits,
  // negative for a return; empty when quantity_unknown.
  string quantity = 9;
  // At least one line of the row has no quantity in the stock unit (no unit or
  // coefficient of the product), the quantity is then empty, not zero.
  bool quantity_unknown = 10;
  // Net amount without VAT, two fraction digits, negative for a return; empty
  // when amount_unknown.
  string amount = 11;
  // At least one line of the row has no amount without VAT, the amount is then
  // empty, not zero.
  bool amount_unknown = 12;
  // Net weight of the quantity in kilograms, three fraction digits, negative
  // for a return: the quantity times the weight of the stock unit from the
  // product card, as in ListPlanningFacts. Empty when weight_unknown.
  string weight_kg = 13;
  // The quantity is unknown or the product has no weight, the value is then
  // empty, not zero.
  bool weight_unknown = 14;
  // Net volume of the packages in liters, three fraction digits, negative for a
  // return. Empty when volume_unknown.
  string volume_liters = 15;
  // The quantity is unknown or the product has no volume.
  bool volume_unknown = 16;
}

message ListSalesLinesResponse {
  // Ordered by set_id, document_date, document_id, product_id, base_document_id.
  repeated SalesLine lines = 1;
  // Empty on the last page. The token is a position in that order, not a
  // snapshot: the data can change between pages, so compare data_as_of of the
  // pages, and a row key (set_id, document_id, product_id, base_document_id)
  // is stable across pages.
  string next_page_token = 2;
  // The earliest realization that analytics holds: a period starting before it
  // is not covered, its lines are unknown, not absent.
  google.protobuf.Timestamp history_start = 3;
  // When the lines were last calculated.
  google.protobuf.Timestamp data_as_of = 4;
}
`;
