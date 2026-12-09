// The consumer's copy of analytics.v1 customer_base.proto (contract v0.20.0, go_package option dropped).
// Keep it identical to the contract; update it together with the version note in docs/analytics.md.
export const CUSTOMER_BASE_PROTO = `
syntax = "proto3";

package analytics.v1;

import "analytics/v1/order_metrics.proto";
import "analytics/v1/order_slices.proto";
import "google/protobuf/timestamp.proto";


service CustomerBaseService {
  // The number of active units (customers) in a period, per period and
  // optionally per slice value in one call. A unit is active in a period when
  // its net shipments in the period (realization lines minus customer return
  // lines, sales basis only, never orders) are above zero and at least
  // criteria.threshold. Corrections of realizations are not part of the amount
  // (like GetGrossProfit). Returns are netted by the date of the return
  // document, not by the date of the sale they return. Only posted documents
  // that are not marked for deletion and not deleted are counted.
  //
  // Lines are restricted by every filter of the criteria before the amount of a
  // unit is summed, so the product, manufacturer and category filters answer
  // "units that bought this slice at least for the threshold". With
  // split_dimension the same unit can be active in several values of an
  // overlapping dimension (manufacturers, categories, counterparty managers):
  // rows of different dimension values must never be added up.
  //
  // With unit_sets the rows are per set: every set counts its own distinct units.
  //
  // Currency: the amount is summed only over lines in criteria.currency (the
  // management currency, the rouble "643"/"RUB", when empty), resolved through
  // the currency catalog like GetGrossProfit; amounts of different currencies are
  // never mixed or converted. Lines in any other currency, including an empty or
  // unresolved one, are left out of the amount and counted in
  // lines_other_currency, so a caller can see what was not measured. The currency
  // limits only the amount: a realization line in any currency makes a shipment
  // (units_with_shipments, and the shipment days of ListUnitActivity), so a unit
  // can have shipments and a zero amount. Customer returns are not shipments: a
  // unit that has only returns in a bucket is not counted in
  // units_with_shipments, but its returns still reduce its amount.
  //
  // Errors: UNAUTHENTICATED, INVALID_ARGUMENT (bad request), PERMISSION_DENIED
  // (an organization outside the caller's scope), RESOURCE_EXHAUSTED (more than 5000 result rows or a query
  // too heavy: narrow the period or the filters), DEADLINE_EXCEEDED, CANCELLED,
  // INTERNAL.
  rpc GetActiveUnitCount(GetActiveUnitCountRequest) returns (GetActiveUnitCountResponse);

  // The work list of the base: per unit the last shipment date, the number of
  // shipment days, the median gap between shipment days and the net amount of the
  // window. Shipment days are the distinct days (in the requested time zone) on
  // which the unit has a realization document with a line matching the criteria;
  // the median gap is the median of the differences in whole days between
  // consecutive shipment days over the history window (empty when the unit has
  // fewer than two shipment days). Units are those with at least one realization
  // line in the history window, in any currency; returns are not shipments and
  // do not make a unit appear. Same errors as GetActiveUnitCount.
  //
  // Up to 50000 counterparty_ids per request. Sorting, the states filter and
  // paging are done inside the service over one computed list; the list is kept
  // for a short time, so the next pages of the same request are fast.
  rpc ListUnitActivity(ListUnitActivityRequest) returns (ListUnitActivityResponse);
}

enum ActivityUnit {
  ACTIVITY_UNIT_UNSPECIFIED = 0;
  // The counterparty (customer) of the document.
  ACTIVITY_UNIT_COUNTERPARTY = 1;
  // The delivery point: the pair counterparty and the 1C shipping address id of
  // the realization document (the id only, never the address text; the
  // consignee is not a point). unit_id is the counterparty id for the lines
  // without an address (about 90 percent of the history, pickups, and the
  // returns whose sale has no address) and "<counterparty id>/<address id>" for a
  // point; a counterparty without any point is one unit as with COUNTERPARTY.
  // A return takes the address of the sale it is based on. The address is stored
  // from the moment it was consumed; the history before it is filled by a
  // re-send of the documents from the source, so for an old period the share of
  // lines without an address is higher until that is done.
  ACTIVITY_UNIT_DELIVERY_POINT = 2;
}

enum AmountBasis {
  // Means AMOUNT_BASIS_WITHOUT_VAT.
  AMOUNT_BASIS_UNSPECIFIED = 0;
  AMOUNT_BASIS_WITHOUT_VAT = 1;
  AMOUNT_BASIS_WITH_VAT = 2;
}

enum ActivitySplit {
  // Means ACTIVITY_SPLIT_NONE.
  ACTIVITY_SPLIT_UNSPECIFIED = 0;
  ACTIVITY_SPLIT_NONE = 1;
  // The manufacturer (brand) of the product of the line.
  ACTIVITY_SPLIT_MANUFACTURER = 2;
  // The product category (product group) of the product of the line.
  ACTIVITY_SPLIT_PRODUCT_CATEGORY = 3;
  // Any manager of the counterparty (a counterparty with several managers is
  // counted under each of them); main_manager_only limits it to the main
  // manager. A counterparty without a link has an empty dimension_id.
  ACTIVITY_SPLIT_COUNTERPARTY_MANAGER = 4;
  // The responsible person (manager) named in the document.
  ACTIVITY_SPLIT_RESPONSIBLE = 5;
}

enum UnitSort {
  // Means UNIT_SORT_LAST_SHIPMENT_ASC (the longest silent units first).
  UNIT_SORT_UNSPECIFIED = 0;
  UNIT_SORT_LAST_SHIPMENT_ASC = 1;
  UNIT_SORT_LAST_SHIPMENT_DESC = 2;
  UNIT_SORT_AMOUNT_DESC = 3;
  UNIT_SORT_SHIPMENT_DAYS_DESC = 4;
  // Largest days_since_last divided by the median gap first; units without a
  // median gap come last.
  UNIT_SORT_GAPS_SINCE_LAST_DESC = 5;
  // Largest median gap first; units without a median gap come last.
  UNIT_SORT_MEDIAN_GAP_DESC = 6;
  // The newest first shipment first.
  UNIT_SORT_FIRST_SHIPMENT_DESC = 7;
}

enum UnitState {
  UNIT_STATE_UNSPECIFIED = 0;
  // Silent for at most fading_gaps median gaps.
  UNIT_STATE_ACTIVE = 1;
  // Silent for more than fading_gaps and at most lost_gaps median gaps.
  UNIT_STATE_FADING = 2;
  // Silent for more than lost_gaps median gaps or more than lost_days days; also
  // a unit with fewer than new_max_shipments shipment days whose last shipment is
  // older than new_window_days.
  UNIT_STATE_LOST = 3;
  // Fewer than new_max_shipments shipment days and the last shipment within
  // new_window_days: the gap statistics are not reliable yet.
  UNIT_STATE_NEW = 4;
}

// Counterparties counted as one unit (for example a customer who buys to one
// central warehouse and distributes itself). The amount and the shipment days of
// the members are added up under one unit_id: the first listed id.
message MergedUnit {
  // At least two ids; an id may belong to one merged unit only.
  repeated string counterparty_ids = 1;
}

message ActivityCriteria {
  // Documents are selected by document date in the time zone below: from is
  // inclusive, to is exclusive. Both are required, must lie between 2000-01-01
  // and 2100-01-01, and the period may not exceed 5 years.
  google.protobuf.Timestamp from = 1;
  google.protobuf.Timestamp to = 2;
  // IANA time zone name used to cut day and month buckets. Empty means UTC.
  string time_zone = 3;
  // Required: UNSPECIFIED is rejected.
  ActivityUnit unit = 4;
  // Net amount a unit must reach in the bucket to be active: a decimal string
  // with a dot separator, at most two fraction digits, not negative. Empty means
  // 0 (any positive net shipment).
  string threshold = 5;
  AmountBasis basis = 6;
  // The currency the amount is measured in: the catalog code ("643", "RUB",
  // "USD"). Empty means the management currency, the rouble.
  string currency = 7;

  // Include filters, combined by AND, at most 1000 values each, except
  // counterparty_ids: at most 50000 (together with the unit ids of unit_sets).
  repeated string counterparty_ids = 8;
  // Counterparty groups expanded at query time as in GetSalesTurnoverRequest.
  repeated string counterparty_group_ids = 9;
  // Any manager of the counterparty; main_manager_only limits it to the main one.
  repeated string counterparty_manager_ids = 10;
  bool main_manager_only = 11;
  repeated string organization_ids = 12;
  repeated string department_ids = 13;
  // The responsible person (manager) named in the document.
  repeated string responsible_ids = 14;
  repeated string manufacturer_ids = 15;
  // Manufacturer groups expanded at query time like in GetGrossProfitRequest.
  repeated string manufacturer_group_ids = 16;
  // Product categories expanded at query time like in GetGrossProfitRequest.
  repeated string product_category_ids = 17;
  // Products must satisfy every filter (AND between properties); the semantics
  // and limits are those of ProductCondition.property_filters.
  repeated PropertyFilter property_filters = 18;

  // Exclude lists, at most 1000 values each, with the semantics of the same
  // lists of GetGrossProfitRequest.
  repeated string exclude_counterparty_ids = 19;
  repeated string exclude_counterparty_group_ids = 20;
  repeated string exclude_counterparty_manager_ids = 21;
  repeated string exclude_organization_ids = 22;
  repeated string exclude_department_ids = 23;
  repeated string exclude_responsible_ids = 24;
  repeated string exclude_manufacturer_ids = 25;
  repeated string exclude_manufacturer_group_ids = 26;
  repeated string exclude_product_category_ids = 27;

  // Counterparties counted as one unit, at most 200 entries and 1000 ids in all.
  repeated MergedUnit merged_units = 28;

  // Product include and exclude lists on the lines, at most 1000 values each,
  // with the semantics of the same lists of GetGrossProfitRequest.
  repeated string product_ids = 29;
  repeated string exclude_product_ids = 30;

  // With unit DELIVERY_POINT: each listed counterparty is counted as ONE unit
  // (for example a customer who buys to a central warehouse and distributes
  // itself): all its points and its lines without an address are folded into
  // one unit with the counterparty id as unit_id. Counterparties not listed are
  // counted per point. At most 200 ids, each at most once, not together with the
  // members of merged_units. Ignored for ACTIVITY_UNIT_COUNTERPARTY. The members
  // of a merged unit are folded the same way under the first id.
  repeated string single_unit_counterparty_ids = 31;
}

// A named set of units counted separately in one call.
message UnitSet {
  // Required, unique in the request, at most 100 characters.
  string set_id = 1;
  // The units of the set: counterparty ids, or the first id of a merged unit
  // (with unit DELIVERY_POINT also "<counterparty id>/<address id>" for a point).
  // A unit may belong to several sets; duplicates inside a set are ignored.
  repeated string unit_ids = 2;
}

message GetActiveUnitCountRequest {
  ActivityCriteria criteria = 1;
  // Required: UNSPECIFIED is rejected, use NONE for a single total.
  Granularity granularity = 2;
  ActivitySplit split_dimension = 3;
  // Optional: count the units of every set separately, per period and dimension
  // value, with distinct units per set. A unit counts in a set with all its
  // shipments of the bucket. At most 1000 sets; the unit ids of all sets and
  // criteria.counterparty_ids together are at most 50000.
  // criteria.counterparty_ids stays a filter of the lines and is combined with
  // the sets by AND. Empty: one total over the units of the criteria, set_id
  // empty.
  repeated UnitSet unit_sets = 4;
}

message ActiveUnitCountRow {
  // Start of the bucket (UTC); unset when the granularity is NONE.
  google.protobuf.Timestamp period_start = 1;
  // Empty when the split is NONE or the value is unknown.
  string dimension_id = 2;
  // Units whose net amount in the bucket (restricted to the dimension value
  // when split) is above zero and at least the threshold.
  int64 active_units = 3;
  // Units with at least one realization (sale) line in the bucket, in any
  // currency, active or not. A customer return alone is not a shipment.
  int64 units_with_shipments = 4;
  // Sale and return lines of the bucket left out of the amount because they are
  // not in the requested currency.
  int64 lines_other_currency = 5;
  // The set of the row; empty when the request has no unit_sets. Sets without
  // any line in the period still get a row only when at least one of their units
  // has a line in the bucket.
  string set_id = 6;
}

message GetActiveUnitCountResponse {
  repeated ActiveUnitCountRow rows = 1;
}

message ListUnitActivityRequest {
  // criteria.from and criteria.to are the amount window; the shipment days, the
  // last shipment and the median gap are measured over the history window below
  // (ending at criteria.to), not over the amount window.
  ActivityCriteria criteria = 1;
  // History window in days before criteria.to, between 30 and 800. Empty (0)
  // means 730.
  int32 history_days = 2;
  UnitSort sort = 3;
  // At most 1000, empty (0) means 200.
  int32 page_size = 4;
  // The next_page_token of the previous page with the same request; opaque.
  string page_token = 5;
  // true: only units active in the amount window (net amount above zero and at
  // least the threshold); false: every unit with a shipment in the history.
  bool only_active = 6;
  // The day the states are evaluated on; shipments after it are not counted.
  // Empty means criteria.to. Must lie inside the history window.
  google.protobuf.Timestamp as_of = 7;
  // Only units in these states are listed; empty means all. state_counts ignores
  // this filter.
  repeated UnitState states = 8;
  // Decimal strings with at most two fraction digits; empty means the default.
  // fading_gaps (default 1.5) and lost_gaps (default 3) are multipliers of the
  // median gap; lost_gaps must not be below fading_gaps.
  string fading_gaps = 9;
  string lost_gaps = 10;
  // Days since the last shipment above which a unit is lost; 0 means 365.
  int32 lost_days = 11;
  // A unit with fewer shipment days is NEW or LOST by new_window_days only;
  // 0 means 3.
  int32 new_max_shipments = 12;
  // 0 means 90.
  int32 new_window_days = 13;
  // The median gap used for the states is at least this many days (a unit that
  // buys daily is not called fading after two quiet days); 0 means 7.
  int32 min_gap_days = 14;
  // When set, the states use the cycle of each unit (see ActivityCyclePolicy)
  // instead of the plain median gap; its multipliers win over fading_gaps and
  // lost_gaps. The group cycle needs every unit of the criteria, so with
  // cycle_policy the list limit (100000 units, RESOURCE_EXHAUSTED) counts all
  // units of the filtered set, not only the active ones of only_active.
  ActivityCyclePolicy cycle_policy = 15;
}

// Purchase-cycle rules of ListUnitActivity. Zero values mean the defaults.
message ActivityCyclePolicy {
  // Multipliers of the cycle: a unit is FADING above fading_cycle_multiplier
  // cycles since the last shipment and LOST above lost_cycle_multiplier. Between
  // 0.1 and 100; lost must not be below fading. Defaults 1.5 and 3.
  double fading_cycle_multiplier = 1;
  double lost_cycle_multiplier = 2;
  // A unit with at least this many shipment days (2 to 1000) uses its own median
  // gap as the cycle (basis OWN). 0 means 5. A unit with fewer shipment days is
  // blended with the group cycle (HYBRID); only when the request has no group
  // cycle at all does it keep its own median gap (basis OWN).
  int32 own_min_shipments = 3;
  // Fewer shipment days: the cycle blends the own median gap with the group
  // cycle, weight of the own gap n/(n+blend_k) (basis HYBRID); a unit without a
  // gap uses the group cycle (basis FALLBACK). 1 to 1000, default 5.
  int32 blend_k = 4;
  // Where the group cycle (the median of the own median gaps of the units that
  // have own_min_shipments, at least the floor) is taken from. Default
  // SAME_FILTER_SET: the units of this request before the only_active and states
  // filters, so those filters never change a cycle or a state.
  CycleFallbackScope fallback_scope = 5;
  // The cycle is never below this many days, 0 to 365. 0 means min_gap_days.
  int32 floor_cycle_days = 6;
}

enum CycleFallbackScope {
  CYCLE_FALLBACK_SCOPE_UNSPECIFIED = 0;
  // The units of the request (the default).
  CYCLE_FALLBACK_SCOPE_SAME_FILTER_SET = 1;
  // Reserved: every unit of the history without the criteria filters.
  CYCLE_FALLBACK_SCOPE_OVERALL = 2;
  // Reserved: the units of the same counterparty group.
  CYCLE_FALLBACK_SCOPE_COUNTERPARTY_GROUP = 3;
}

enum CycleBasis {
  // No cycle_policy in the request.
  CYCLE_BASIS_UNSPECIFIED = 0;
  // The own median gap of the unit is the cycle: it has own_min_shipments
  // shipment days, or it has fewer and the request has no group cycle to blend
  // with. Never below the floor.
  CYCLE_BASIS_OWN = 1;
  // The unit has a median gap but fewer than own_min_shipments shipment days:
  // the cycle blends it with the group cycle by the weight n/(n+blend_k).
  CYCLE_BASIS_HYBRID = 2;
  // The unit has no gap (one shipment day): the cycle is the group cycle, or the
  // floor when the request has no group cycle.
  CYCLE_BASIS_FALLBACK = 3;
}

message UnitActivityRow {
  // The counterparty id, or the first id of a merged unit. With unit
  // DELIVERY_POINT also "<counterparty id>/<shipping address id>" for a point.
  string unit_id = 1;
  // Date of the last realization document of the unit in the history window
  // (UTC), in any currency; returns do not count.
  google.protobuf.Timestamp last_shipment_date = 2;
  // Distinct days of the realization documents in the history window, in any
  // currency; returns do not count.
  int32 shipment_days = 3;
  // Median gap between consecutive shipment days in days (a decimal with at most
  // one fraction digit); empty with fewer than two shipment days.
  string median_gap_days = 4;
  // Net amount of the unit in the amount window in the requested currency (can be
  // zero or negative).
  string amount = 5;
  // Net amount in the amount window is above zero and at least the threshold.
  bool active = 6;
  // Date of the first realization document of the unit in the history window
  // (UTC).
  google.protobuf.Timestamp first_shipment_date = 7;
  UnitState state = 8;
  // Whole days between the last shipment day and the as_of day in the request
  // time zone.
  int32 days_since_last = 9;
  // days_since_last divided by the median gap used for the states (floored by
  // min_gap_days), a decimal with two fraction digits; empty when the unit has
  // fewer than two shipment days.
  string gaps_since_last = 10;
  // With cycle_policy: the cycle in days the states were judged by (own, blended
  // or the group cycle, never below the floor), and how it was obtained. With
  // cycle_policy the gaps_since_last is days_since_last over cycle_days for every
  // unit. Zero and UNSPECIFIED without cycle_policy.
  double cycle_days = 11;
  CycleBasis cycle_basis = 12;
  // The counterparty of the unit (the first id of a merged unit) and, for unit
  // DELIVERY_POINT, the shipping address id of the point; the point id is empty
  // for the unit without an address and for a folded unit.
  string counterparty_id = 13;
  string delivery_point_id = 14;
}

message UnitStateCount {
  UnitState state = 1;
  int64 units = 2;
}

message ListUnitActivityResponse {
  repeated UnitActivityRow rows = 1;
  // Empty on the last page.
  string next_page_token = 2;
  // Sale and return lines of the scanned windows left out of the amount because
  // they are not in the requested currency.
  int64 lines_other_currency = 3;
  // Units per state over the whole result of the criteria and only_active, not
  // the page and not the states filter. Only states with units are listed.
  repeated UnitStateCount state_counts = 4;
  // With cycle_policy: the group cycle in days used by the HYBRID and FALLBACK
  // units; 0 when no unit of the request has own_min_shipments.
  double group_cycle_days = 5;
}
`;
