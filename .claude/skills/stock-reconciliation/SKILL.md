---
name: stock-reconciliation
description: Use before comparing mivend stock or reserve numbers with the ERP (or before reporting a stock/reserve discrepancy to the ERP, Integration Service or 1C side). Which mivend field maps to which ERP register, the query, and the traps that already caused a false alarm.
---

# Stock and reserve reconciliation

Read "Which stock number is which" in `docs/order-flow.md` first. The one availability formula is `freeQuantity` (`packages/plugins/reservation/src/free-stock.ts`).

## Field mapping

| mivend | ERP |
| ------ | --- |
| `stockOnHand` | stock on warehouses (`quantity`) |
| `erpAvailableQuantity` | stock minus the total reserve (`availableQuantity`); reserve = `stockOnHand - erpAvailableQuantity` |
| `stockAllocated` | mivend's own allocation, has NO ERP counterpart |
| `stock_organization.quantity` | organization stock register (separate, can be negative, warn only) |

## Procedure

1. Compare on hand with on hand, ERP free with `erpAvailableQuantity`, never anything with `stockAllocated`.
2. Read prod read-only (SELECT only, no dumps): per product and warehouse `stockOnHand`, `stockAllocated`, `customFieldsErpavailablequantity` from `stock_level` joined to `product_variant` (sku) and `stock_location` (name), plus `updatedAt`.
3. Ask the ERP auditor for the same product list and warehouse names with read time AND time zone (the exchange node uses its own zone; convert before comparing). Row `updatedAt` after the moment you compare means mivend had an older value then; mivend keeps no stock history.
4. Allow a 2 to 16 minute lag between an ERP movement and its stock event.
5. Report only differences in matching fields; send the table, not a conclusion, and say what you could not check.

## Traps

- A reserve in mivend `stockAllocated` that differs from the ERP is normal, not a defect.
- Organization stock can be wrong at the source (a shipment is written off twice there); never block on it.
- A reserve above stock can exist in the ERP (a shipped order's reserve is not released there).
