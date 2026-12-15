// The consumer's copy of analytics.v1 gross_profit.proto (contract v0.31.0, go_package option dropped).
// Keep it identical to the contract; update it together with the version note in docs/analytics.md.
export const GROSS_PROFIT_PROTO = `
syntax = "proto3";

package analytics.v1;

import "analytics/v1/order_metrics.proto";
import "analytics/v1/order_slices.proto";
import "google/protobuf/timestamp.proto";

service GrossProfitService {
  // Gross profit of sold goods: revenue without VAT minus the cost of the sold
  // lines. The cost of a line is the moving average purchase cost without VAT of
  // the product in its stock unit on the sale date, calculated by Analytics from
  // the primary documents since 2022-01-01 with an opening point on 2022-01-01
  // from the platform. The cost is not frozen at the sale date: a late or
  // backdated document (receipt, additional cost, return) recalculates the lines
  // after it, and every change is kept in a revision history inside Analytics;
  // last_revised_at tells when a figure last changed.
  //
  // Only the sales basis is available: realization lines (goods and services
  // sales, services are not part of the cost) net of customer returns, cut by the
  // document date; returns carry negative revenue and cost. Lines without a
  // cost are never counted as zero cost: they are listed in lines_total and
  // missing from lines_with_cost, and gross_profit covers only lines with a cost.
  // Retro bonuses accrued to customers in 1C (accrual documents, posted and
  // not marked or deleted) are subtracted: a bonus belongs to the realization
  // or the customer return it was accrued on and to the product of its row, so
  // it follows the date, organization, department, manager, counterparty,
  // category and brand of that line. 1C calculates a bonus from the line amount
  // as written in the document; Analytics converts it to the basis of
  // revenue_net (without VAT) by the ratio of the line's revenue_net to its
  // amount. A storno of a return is negative. Accruals on sales corrections,
  // payments or any document without a line here are not counted, like the
  // revenue of corrections. gross_profit = covered_revenue_net - cost -
  // covered_retro_bonus; only the bonus of lines that have a cost is subtracted
  // so that a line outside the profit takes no bonus into it.
  //
  // Only posted documents that are not marked for deletion and not deleted are
  // counted. Sales corrections (documents correcting a realization), which
  // GetSalesTurnover includes in net_sales, are NOT part of revenue_net here, so
  // the revenue of the two RPCs differs by them.
  //
  // Currency: revenue_net is in the currency of the document and is not
  // converted; the cost is in the management accounting currency, the rouble.
  // Every document of the source is in that currency today. A row is in the
  // management currency when its currency field is the rouble's catalog code
  // "643" (or "RUB"). Any other value, including an empty currency (the source
  // gave none) and a currency id the catalog cannot resolve, is another
  // currency: such a row would mix currencies in a profit, so cost,
  // covered_revenue_net, gross_profit, retro_bonus, covered_retro_bonus and
  // gross_profit_before_retro_bonus are empty strings in it (never a mixed
  // figure); revenue_net and the coverage stay filled.
  //
  // Errors: UNAUTHENTICATED, INVALID_ARGUMENT (bad request), PERMISSION_DENIED
  // (an organization outside the caller's scope), UNIMPLEMENTED (basis ORDERS),
  // RESOURCE_EXHAUSTED (more than 5000 result rows or a query too heavy: narrow
  // the period or the filters; also a counterparty group, manufacturer or
  // product category list that expands to more than 20000 members),
  // DEADLINE_EXCEEDED, CANCELLED, INTERNAL.
  rpc GetGrossProfit(GetGrossProfitRequest) returns (GetGrossProfitResponse);
}

enum GrossProfitBasis {
  GROSS_PROFIT_BASIS_UNSPECIFIED = 0;
  // Realization documents net of customer returns.
  GROSS_PROFIT_BASIS_SALES = 1;
  // Reserved for the cost of order lines; answered with UNIMPLEMENTED for now.
  GROSS_PROFIT_BASIS_ORDERS = 2;
}

enum GrossProfitDimension {
  GROSS_PROFIT_DIMENSION_UNSPECIFIED = 0;
  GROSS_PROFIT_DIMENSION_NONE = 1;
  // The counterparty (customer) of the document.
  GROSS_PROFIT_DIMENSION_COUNTERPARTY = 2;
  GROSS_PROFIT_DIMENSION_ORGANIZATION = 3;
  GROSS_PROFIT_DIMENSION_DEPARTMENT = 4;
  // The responsible person (manager) named in the document.
  GROSS_PROFIT_DIMENSION_MANAGER = 5;
  // The product category (product group) of the sold product.
  GROSS_PROFIT_DIMENSION_PRODUCT_CATEGORY = 6;
  // The manufacturer (brand) of the sold product.
  GROSS_PROFIT_DIMENSION_MANUFACTURER = 7;
}

message GetGrossProfitRequest {
  // Documents are selected by document date: from is inclusive, to is exclusive.
  // Both are required, must lie between 2000-01-01 and 2100-01-01, and the
  // period may not exceed 5 years. Lines dated before 2022-01-01 have no cost
  // (coverage lines_before_opening or no cost).
  google.protobuf.Timestamp from = 1;
  google.protobuf.Timestamp to = 2;
  // Required: UNSPECIFIED is rejected, use NONE for a single total.
  Granularity granularity = 3;
  // Required: UNSPECIFIED is rejected, use NONE for no grouping.
  GrossProfitDimension dimension = 4;
  // IANA time zone name used to cut day and month buckets. Empty means UTC.
  string time_zone = 5;
  // Required: UNSPECIFIED is rejected.
  GrossProfitBasis basis = 6;

  // Include filters, combined by AND, at most 1000 values each.
  repeated string counterparty_ids = 7;
  repeated string organization_ids = 8;
  repeated string department_ids = 9;
  // The responsible person (manager) of the document.
  repeated string responsible_ids = 10;
  // Manufacturers (brands) as linked to the products by the source system; only
  // the product's direct manufacturer matches (use manufacturer_group_ids for
  // groups).
  repeated string manufacturer_ids = 11;
  // Product categories expanded at query time like in GetOrderTurnoverRequest:
  // a category id matches the products whose category is that category or any
  // category below it (up to 32 levels, deleted categories are neither members
  // nor traversed). An unknown or deleted id matches nothing: when this list is
  // set and none of its values is a live category the result has no rows.
  repeated string product_category_ids = 12;
  // Counterparty groups expanded at query time as in GetSalesTurnoverRequest.
  repeated string counterparty_group_ids = 13;

  // Exclude lists, at most 1000 values each; a line whose value is listed is
  // left out. exclude_product_category_ids and exclude_counterparty_group_ids
  // expand the hierarchy exactly like their include lists (parent links, up to 32
  // levels, deleted entries neither members nor traversed); an unknown or deleted
  // id excludes nothing, and a product without a known category or a
  // counterparty without a known group is never excluded by them.
  repeated string exclude_counterparty_ids = 14;
  repeated string exclude_organization_ids = 15;
  repeated string exclude_department_ids = 16;
  repeated string exclude_responsible_ids = 17;
  repeated string exclude_manufacturer_ids = 18;
  repeated string exclude_product_category_ids = 19;
  repeated string exclude_counterparty_group_ids = 20;

  // Manufacturer groups expanded at query time like in GetOrderTurnoverRequest
  // (a group id matches the products of its own manufacturer and of every
  // manufacturer below it; an unknown or deleted group matches nothing).
  repeated string manufacturer_group_ids = 21;
  // Products of these manufacturer groups are left out; an unknown or deleted
  // group excludes nothing.
  repeated string exclude_manufacturer_group_ids = 22;

  // Sold products by id (at most 1000 values; INVALID_ARGUMENT above). A line
  // counts when its product is listed; a return line of an unlisted product is
  // left out like any other line.
  repeated string product_ids = 23;
  // Lines of these products are left out (at most 1000 values); unknown ids
  // exclude nothing.
  repeated string exclude_product_ids = 24;
  // Product property conditions with the semantics of
  // ProductCondition.property_filters of GetOrderTurnoverBySlices (same
  // property ORed, different properties ANDed, ANDed with the other product
  // filters; at most 50 entries, INVALID_ARGUMENT above). Unknown property or
  // value ids match nothing.
  repeated PropertyFilter property_filters = 25;

  // Fill the discount fields of the rows (discount, manual_discount,
  // automatic_discount, list_revenue_net, discount_percent,
  // discount_lines_unknown). Off by default: the discount figures cost an extra
  // query. The filters, buckets and currency rows are the same as without it.
  // Without it every discount field is empty and discount_lines_unknown is 0.
  bool include_discounts = 26;
}

// How many lines of a bucket have a cost and why the others have none.
message GrossProfitCoverage {
  // Every sale and return line of the bucket (services excluded).
  int64 lines_total = 1;
  // Lines with a cost (the ones summed in cost and covered_revenue_net).
  int64 lines_with_cost = 2;
  // Lines whose cost relies on the opening point of 2022-01-01 (an estimate;
  // accuracy of a few percent). Part of lines_with_cost.
  int64 lines_estimated = 3;
  // Lines sold below zero stock: the average was applied to a quantity that was
  // not in stock. Part of lines_with_cost.
  int64 lines_negative_stock = 4;
  // Lines whose product has a storage unit marked for deletion in the source;
  // its ratio was used. Part of lines_with_cost.
  int64 lines_unit_deleted = 5;
  // Lines without a cost, by reason. They are part of lines_total only.
  // The product has no usable storage unit or ratio.
  int64 lines_no_unit = 6;
  // No stock or opening point before the sale: no average exists.
  int64 lines_no_cost = 7;
  // The sale is dated before the opening point of its product.
  int64 lines_before_opening = 8;
}

message GrossProfitRow {
  // Start of the bucket (UTC); unset when the granularity is NONE.
  google.protobuf.Timestamp period_start = 1;
  // Empty when the dimension is NONE or the value is unknown.
  string dimension_id = 2;
  // Currency of the document: the catalog code when the currency catalog knows
  // the currency (the rouble is "643"), else the id or code as provided by the
  // source, empty when the source gave none. Amounts of different currencies are
  // never added; each currency is its own row. See the currency note on the RPC
  // for rows other than the management currency.
  string currency = 3;
  // Money fields are decimal strings with exactly two fraction digits, a dot
  // separator and no exponent; where a field says it is empty, it is an empty
  // string instead (cost, covered_revenue_net, gross_profit, retro_bonus,
  // covered_retro_bonus and gross_profit_before_retro_bonus of a row not in the
  // management currency).
  // Revenue without VAT of all lines of the bucket, covered or not.
  string revenue_net = 4;
  // Revenue without VAT of the lines that have a cost. Empty in a row whose
  // currency is not the management currency.
  string covered_revenue_net = 5;
  // Sum of the costs of the lines that have a cost. Empty in a row whose
  // currency is not the management currency.
  string cost = 6;
  // covered_revenue_net - cost - covered_retro_bonus; says nothing about the
  // uncovered lines. Before v0.29.0 the retro bonus was not subtracted
  // (gross_profit_before_retro_bonus is that figure). Empty in a row whose
  // currency is not the management currency.
  string gross_profit = 7;
  GrossProfitCoverage coverage = 8;
  // True when any line of the bucket relies on the opening point estimate.
  bool estimate = 9;
  // Latest calculation time among the lines of the bucket.
  google.protobuf.Timestamp computed_at = 10;
  // Latest time the cost of a line of the bucket changed (a late or backdated
  // document); unset when no line has been revised since its first calculation.
  google.protobuf.Timestamp last_revised_at = 11;
  // Retro bonus without VAT of all lines of the bucket, covered or not. Empty in
  // a row whose currency is not the management currency.
  string retro_bonus = 12;
  // The part of retro_bonus on lines that have a cost; this is what gross_profit
  // subtracts. Empty in a row whose currency is not the management currency.
  string covered_retro_bonus = 13;
  // covered_revenue_net - cost, before the retro bonus. Empty in a row whose
  // currency is not the management currency.
  string gross_profit_before_retro_bonus = 14;

  // Discount fields, filled only when the request set include_discounts (else
  // empty strings and zero). In the currency of the row, without VAT, in every
  // currency row. The sign follows revenue_net: positive on a realization,
  // negative on a customer return. Rows with no derivable percent are counted
  // in discount_lines_unknown instead; sales corrections carry no discount.
  // Discount of all lines of the bucket: manual_discount plus automatic_discount.
  string discount = 15;
  string manual_discount = 16;
  string automatic_discount = 17;
  // revenue_net + discount: the revenue at list price.
  string list_revenue_net = 18;
  // discount / list_revenue_net * 100, empty when list_revenue_net is zero.
  string discount_percent = 19;
  // Lines of the bucket whose discount could not be derived.
  int64 discount_lines_unknown = 20;
}

message GetGrossProfitResponse {
  repeated GrossProfitRow rows = 1;
}
`;
