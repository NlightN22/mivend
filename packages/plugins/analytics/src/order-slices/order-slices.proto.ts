// The consumer's copy of analytics.v1 order_slices.proto (contract v0.13.1, go_package option dropped, the ERP product name removed from comments).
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
  // Errors: UNAUTHENTICATED, INVALID_ARGUMENT, PERMISSION_DENIED (an organization
  // outside the caller's scope), RESOURCE_EXHAUSTED (too many slices or ids, more
  // than 5000 result rows or a query too heavy), ABORTED (the orders changed while
  // the complement of a slice was calculated: retry), DEADLINE_EXCEEDED,
  // CANCELLED, INTERNAL.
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
  // (whatever their kinds), entries of different properties are ANDed, and the
  // result is ANDed with the other lists. At most 50 entries (INVALID_ARGUMENT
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
message PropertyFilter {
  // The id of the property (ERP property id); required.
  string property_id = 1;
  repeated string value_ids = 2;
  string contains = 3;
  optional double min = 4;
  optional double max = 5;
  optional bool bool_value = 6;
}

message TurnoverSlice {
  // Echoed in every result row; required, unique in the request, at most 128
  // characters (runes).
  string slice_id = 1;
  // The customers of the slice: the listed ids and/or the members of the listed
  // counterparty groups (subtree). Combined by AND when both are given. At least
  // one of them is required.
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
}

message GetOrderTurnoverBySlicesRequest {
  // Orders are selected by order date: from inclusive, to exclusive, same limits
  // as GetOrderTurnover (between 2000-01-01 and 2100-01-01, at most 5 years).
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
}

message GetOrderTurnoverBySlicesResponse {
  // Ordered by slice position in the request, then period, then currency. A
  // slice without matching lines has no rows.
  repeated SliceTurnoverRow rows = 1;
}
`;
