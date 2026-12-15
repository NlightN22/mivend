import { PRODUCT_MANUFACTURER_COLUMN } from 'shared';

import { NUMBER_OPERATORS, slice, type SliceDefinition } from './slice-definition';

const PARTNER_GROUPS = `ARRAY(SELECT NULLIF(c."erpGroupLabel", '') FROM partner_counterparty l
    JOIN counterparty c ON c.id = l."counterpartyId"
    WHERE l."partnerId" = p.id AND l."validTo" IS NULL AND NULLIF(c."erpGroupLabel", '') IS NOT NULL)`;

const PRODUCT_COLLECTIONS = `ARRAY(SELECT cpv."collectionId"::text FROM product_variant pv
    JOIN collection_product_variants_product_variant cpv ON cpv."productVariantId" = pv.id
    WHERE pv."productId" = p.id AND pv."deletedAt" IS NULL)`;

export const PARTNER_SLICES: SliceDefinition[] = [
    slice({
        key: 'partner.member',
        subject: 'partner',
        context: 'partner',
        valueType: 'id',
        access: 'ReadPartners',
        field: { kind: 'id', sql: 'p.id' },
    }),
    slice({
        key: 'partner.status',
        subject: 'partner',
        context: 'partner',
        valueType: 'enum',
        field: { kind: 'string', sql: 'p."status"' },
    }),
    slice({
        key: 'partner.group',
        subject: 'partner',
        context: 'counterparty',
        valueType: 'id',
        field: { kind: 'string', sql: PARTNER_GROUPS, array: true, subtree: true },
    }),
];

export const PRODUCT_SLICES: SliceDefinition[] = [
    slice({
        key: 'product.member',
        subject: 'product',
        context: 'product',
        valueType: 'id',
        field: { kind: 'id', sql: 'p.id' },
    }),
    slice({
        key: 'product.brand',
        subject: 'product',
        context: 'product',
        valueType: 'id',
        field: { kind: 'id', sql: `p."${PRODUCT_MANUFACTURER_COLUMN}"` },
    }),
    slice({
        key: 'product.category',
        subject: 'product',
        context: 'product',
        valueType: 'id',
        field: { kind: 'string', sql: PRODUCT_COLLECTIONS, array: true },
    }),
    slice({
        key: 'product.name',
        subject: 'product',
        context: 'product',
        valueType: 'string',
        operators: ['contains', 'notContains'],
        field: {
            kind: 'string',
            sql: `(SELECT string_agg(pt."name", ' ') FROM product_translation pt WHERE pt."baseId" = p.id)`,
        },
    }),
];

export const ORDER_SLICES: SliceDefinition[] = [
    slice({
        key: 'order.total',
        subject: 'order',
        context: 'order',
        valueType: 'number',
        unit: 'minor',
        operators: NUMBER_OPERATORS,
        field: { kind: 'number', sql: 'o."subTotalWithTax"' },
    }),
];
