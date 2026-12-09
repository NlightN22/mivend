// The consumer's copy of analytics.v1 order_slices.proto (contract v0.21.0, go_package option dropped, the ERP product name removed from comments).
// Keep it identical to the contract; update it together with the version note in docs/analytics.md.
export const ORDER_SLICES_PROTO = `
syntax = "proto3";

package analytics.v1;

import "analytics/v1/order_metrics.proto";
import "google/protobuf/timestamp.proto";

service OrderSliceMetricsService {
  // Order turnover split into slices in one call. A slice is a set of customers
  // x a product condition (or its complement) x a validity period, so a customer
  // turnover can be split between territories without gaps or double counting:
  // the slice "customers C, products P" and the slice "customers C, everything
  // except P" always add up to the lines of C.
  //
  // Everything is counted over order lines (the line mode of GetOrderTurnover):
  // posted, not deleted, not cancelled orders, line quantity and line amount as
  // the source gives them (the basis follows the order, see product_amount of
  // OrderTurnoverRow); the order header turnover is not part of the answer. A
  // slice without a product condition counts all lines of its customers.
  //
  // Every slice costs a query (identical customer, period and condition share
  // one): about 0.1-0.3 s at production volume and two queries run at a time
  // for the whole service, so a call with more than about 80 slices can end with
  // DEADLINE_EXCEEDED (25 s); split it into several calls.
  //
  // The product part of a slice is condition (or its complement) AND any of
  // include_conditions AND none of exclude_conditions, see TurnoverSlice. With
  // basis SALES the same slices count realization lines net of returns instead of
  // orders, see OrderSliceBasis.
  //
  // Basis SALES limits (the service runs in a 256 MB container): all sale and
  // return lines of the period for the request's organizations are scanned, and
  // for every customer when a slice is defined only by customer groups, whether
  // or not a slice takes them; more than 2 million scanned lines are
  // RESOURCE_EXHAUSTED. At today's volume (about 1.2 million lines a year) the
  // practical window is about 12 to 18 months, shrinking as volume grows, not the
  // 5 years of the period check. More than 2 million (slice, document) pairs
  // over all slices without negate_condition are RESOURCE_EXHAUSTED too. SALES
  // calls run one at a time and the wait for the slot counts against the same
  // 25 s deadline, so a call queued behind a long one can end with
  // DEADLINE_EXCEEDED before it starts; a slow overlapping call can end with it
  // too. A host can switch SALES off: UNIMPLEMENTED.
  //
  // Errors: UNAUTHENTICATED, INVALID_ARGUMENT, PERMISSION_DENIED (an organization
  // outside the caller's scope), RESOURCE_EXHAUSTED (too many slices or ids, more
  // than 5000 result rows or a query too heavy; with basis SALES also the limits
  // above), ABORTED (the orders changed while the complement of a slice was
  // calculated: retry), DEADLINE_EXCEEDED, UNIMPLEMENTED (basis SALES switched
  // off on the host), CANCELLED, INTERNAL.
  rpc GetOrderTurnoverBySlices(GetOrderTurnoverBySlicesRequest) returns (GetOrderTurnoverBySlicesResponse);
}

// Selects products; the lists are combined like the include filters of
// GetOrderTurnover: OR inside a list, AND between the lists. Empty lists do not
// restrict. Group and category ids are expanded with their subtree; an unknown
// or deleted group or category matches nothing.
message ProductCondition {
  repeated string product_ids = 1;
  repeated string manufacturer_ids = 2;
  repeated string manufacturer_group_ids = 3;
  repeated string product_category_ids = 4;
  // Product property conditions: entries with the same property_id are ORed
  // (whatever their kinds) unless an entry sets and_with_same_property, entries
  // of different properties are ANDed, and the result is ANDed with the other
  // lists. At most 50 entries (INVALID_ARGUMENT
  // above); each value_ids list has at most 10000 ids and the value ids count
  // toward the 50000 ids of the request (RESOURCE_EXHAUSTED). A product
  // matches an entry when one of its values of that property satisfies it (see
  // PropertyFilter). Unknown property or value ids match nothing. Properties of a
  // product are loaded from the platform stream; until the history is loaded the
  // result misses products whose set has not arrived.
  repeated PropertyFilter property_filters = 5;
}

// One condition on one property of a product, the key is the ERP property id.
// Exactly one condition kind per entry, otherwise INVALID_ARGUMENT:
//  - value_ids: reference values, a match on any of them (OR);
//  - contains: a text value contains the string, case-insensitive (Unicode
//    letters), 1 to 200 characters (runes);
//  - min and/or max: a number value inside the inclusive range, at least one bound,
//    finite, min <= max;
//  - bool_value: a boolean value equals it (set explicitly, false included).
// A kind matches only values of its own kind. Only text values up to 100
// characters are stored; contains never matches a longer one. New condition kinds are added later as new
// fields of this message.
//
// Combination of the entries of ONE property (the same property_id): by default
// they are ORed. An entry with and_with_same_property set is not part of that OR
// but a condition of its own that must hold as well: the entries without the
// flag form one OR group (if there are any) and every flagged entry is one more
// group, all groups of the property are ANDed. A product with a multi-valued
// property is "having value A and value B" with two entries (the second flagged),
// or with both flagged. Entries of different properties stay ANDed.
message PropertyFilter {
  // The id of the property (ERP property id); required.
  string property_id = 1;
  repeated string value_ids = 2;
  string contains = 3;
  optional double min = 4;
  optional double max = 5;
  optional bool bool_value = 6;
  // true: this entry is ANDed with the other entries of the same property
  // instead of ORed, see above. Default false keeps the old behavior.
  bool and_with_same_property = 7;
}

message TurnoverSlice {
  // Echoed in every result row; required, unique in the request, at most 128
  // characters (runes).
  string slice_id = 1;
  // The customers of the slice: the listed ids, the members of the listed
  // counterparty groups (subtree), the counterparties whose MAIN manager is
  // one of counterparty_manager_ids and the counterparties that list one of
  // counterparty_any_manager_ids. The lists given are combined by AND. At least
  // one of the four is required.
  repeated string customer_ids = 2;
  repeated string customer_group_ids = 3;
  // Empty condition: all lines of the customers.
  ProductCondition condition = 4;
  // true: the lines NOT matching the condition (the complement), including the
  // lines of products Analytics knows nothing about. Requires a non-empty
  // condition. order_count is not available for such a slice. Quantity and amount
  // of a complement can be negative when the lines of the complement are
  // adjustments (negative lines).
  bool negate_condition = 5;
  // Validity of the slice by order date, from inclusive and to exclusive; each
  // is optional and is cut by the period of the request. A slice whose validity
  // does not intersect the period returns no rows.
  google.protobuf.Timestamp valid_from = 6;
  google.protobuf.Timestamp valid_to = 7;
  // Extra product conditions of the slice, both optional. A line belongs to the
  // slice when it matches condition (or its complement when negate_condition is
  // set; empty condition: any line) AND matches ANY of include_conditions (a
  // line matching several is counted once; empty list: no restriction) AND
  // matches NONE of exclude_conditions (a line matching any of them is dropped).
  // Each listed condition is a ProductCondition with the usual semantics (OR
  // inside a list, AND between lists) and must not be empty (INVALID_ARGUMENT).
  // At most 20 conditions per list. Their ids count toward the limits of the
  // request (RESOURCE_EXHAUSTED); the property filters of one condition are
  // limited to 50 entries as in condition. Excludes alone mean all lines of the
  // customers minus the excluded ones.
  repeated ProductCondition include_conditions = 8;
  repeated ProductCondition exclude_conditions = 9;
  // Ids of managers: the slice takes the counterparties whose main manager is
  // any of them (a department line is the list of its managers; a counterparty
  // with other, non-main managers only is not taken; a counterparty without a
  // known main manager or a deleted one is never taken). It is a customer
  // selector like customer_ids: it works with both bases, with condition,
  // include_conditions, exclude_conditions and the validity dates, and AND
  // with customer_ids and customer_group_ids. At most 10000 ids, counted toward
  // the 50000 ids of the request like customer_ids (RESOURCE_EXHAUSTED).
  repeated string counterparty_manager_ids = 10;
  // Ids of managers: the slice takes the counterparties that list any of them
  // as a manager, the main one or any other the ERP lists on the counterparty
  // (the semantics of GetOrderTurnover with main_manager_only=false). A deleted
  // counterparty or one without a known manager is never taken. It is a
  // customer selector like counterparty_manager_ids and combines with it, with
  // customer_ids and with customer_group_ids by AND; the rules for both bases,
  // conditions, validity dates and the id budget (10000 per slice, within the
  // 50000 of the request, RESOURCE_EXHAUSTED) are the same. An empty id is
  // INVALID_ARGUMENT. Satisfies the "at least one selector" rule.
  repeated string counterparty_any_manager_ids = 11;
}

message GetOrderTurnoverBySlicesRequest {
  // Orders are selected by order date: from inclusive, to exclusive, same limits
  // as GetOrderTurnover (between 2000-01-01 and 2100-01-01, at most 5 years);
  // with basis SALES the practical window is shorter, see the RPC.
  google.protobuf.Timestamp from = 1;
  google.protobuf.Timestamp to = 2;
  // Required: UNSPECIFIED is rejected, use NONE for one row per slice.
  Granularity granularity = 3;
  // IANA time zone name used to cut day and month buckets. Empty means UTC.
  string time_zone = 4;
  // Optional organizations, at most 1000, each inside the caller's scope.
  repeated string organization_ids = 5;
  // 1 to 200 slices. Every id list of a slice holds at most 10000 values and the
  // ids of the whole request at most 50000, more is RESOURCE_EXHAUSTED.
  repeated TurnoverSlice slices = 6;
  // What is counted: orders (the default) or realization lines net of returns.
  OrderSliceBasis basis = 7;
  // Basis SALES only (ORDERS with these fields is INVALID_ARGUMENT): the document
  // contracts to count, 1 to 1000 ERP contract ids, non-empty when set.
  repeated string contract_ids = 8;
  // SLICE_SPLIT_CONTRACT: one row per contract (SliceTurnoverRow.contract_id).
  SliceSplit split = 9;
}

enum SliceSplit {
  SLICE_SPLIT_UNSPECIFIED = 0;
  SLICE_SPLIT_CONTRACT = 1;
}

enum OrderSliceBasis {
  // Same as ORDERS: requests that do not set the field keep their meaning.
  ORDER_SLICE_BASIS_UNSPECIFIED = 0;
  // Order lines, as described on the RPC.
  ORDER_SLICE_BASIS_ORDERS = 1;
  // Sale lines of posted realization documents minus the lines of customer
  // returns, cut by the document date (valid_from and valid_to, from and to apply
  // to it), the customer of a line is the counterparty of its document. The same
  // lines and revenue as GetGrossProfit, so the figures match it: product_amount
  // is the revenue WITHOUT VAT (a return line is negative), product_quantity the
  // quantity in the stock unit of the product (negative for a return), services
  // are not counted, sales corrections (documents without lines) are not part of
  // it. order_count holds the number of documents having a matching line and is
  // unset for a negated slice (documents are told apart by a 64-bit hash of
  // their id, so with about a million documents two of them can be counted as
  // one with a probability of about 1e-8 per request); lines_without_amount is always 0. organization_ids
  // select the document organization. The currency is the document's currency as
  // in GetGrossProfit.
  ORDER_SLICE_BASIS_SALES = 2;
}

message SliceTurnoverRow {
  string slice_id = 1;
  // Start of the bucket (UTC); unset when the granularity is NONE.
  google.protobuf.Timestamp period_start = 2;
  // Currency code as provided by the source; empty when unknown. Amounts of
  // different currencies are never added together.
  string currency = 3;
  // Orders having at least one matching line; unset for a negated slice.
  optional int64 order_count = 4;
  // Sum of the matching line quantities, decimal string with three fraction digits.
  string product_quantity = 5;
  // Sum of the matching line amounts, decimal string with two fraction digits.
  string product_amount = 6;
  // Matching lines without an amount; they add nothing to product_amount.
  int64 lines_without_amount = 7;
  // The document contract (ERP id) with split CONTRACT; empty: documents without a contract.
  string contract_id = 8;
}

message GetOrderTurnoverBySlicesResponse {
  // Ordered by slice position in the request, then period, then currency. A
  // slice without matching lines has no rows.
  repeated SliceTurnoverRow rows = 1;
}
`;
