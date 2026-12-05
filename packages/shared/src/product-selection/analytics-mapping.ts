import type { RequestContext, TransactionalConnection } from '@vendure/core';

import { ctxQueryBounded } from '../bounded-read';
import { CATEGORY_SLUG_PREFIX, categoryErpIdFromSlug } from '../categoryCollectionFilter';
import { characteristicKeyFromFacetCode } from '../characteristicFacet';
import { conditionTooWide, MAX_IDS_PER_CONDITION_LIST } from './analytics-conditions';
import type { SelectionCondition, SelectionPropertyFilter } from './analytics-conditions';
import { TYPED_VALUE_TABLE } from './typed-characteristics';
import type { ProductRuleFilter, TypedCharacteristic } from './types';

// The analytics service stores no longer text value, so a longer one here would be missed by "contains".
const ANALYTICS_TEXT_LENGTH = 100;

type Db = Pick<TransactionalConnection, 'getRepository'>;

// A rule filter as one analytics condition, or null when any part of it has no exact condition form.
export async function ruleCondition(
    db: Db,
    ctx: RequestContext,
    filter: ProductRuleFilter,
): Promise<SelectionCondition | null> {
    if (filter.namePart) return null;
    const condition: SelectionCondition = {};
    if (filter.productIds) {
        const ids = await erpIds(
            db,
            ctx,
            `SELECT p."customFieldsExternalid" AS id FROM product p WHERE p.id = ANY($1::int[])`,
            filter.productIds,
        );
        if (!ids) return null;
        condition.productIds = ids;
    }
    if (filter.manufacturerIds) {
        const ids = await erpIds(
            db,
            ctx,
            `SELECT m."externalId" AS id FROM manufacturer m WHERE m.id = ANY($1::int[])`,
            filter.manufacturerIds,
        );
        if (!ids) return null;
        condition.manufacturerIds = ids;
    }
    if (filter.collectionIds) {
        const ids = await categoryIds(db, ctx, filter.collectionIds);
        if (!ids) return null;
        condition.productCategoryIds = ids;
    }
    const properties = await propertyFilters(db, ctx, filter);
    if (!properties) return null;
    if (properties.length > 0) condition.propertyFilters = properties;
    if (Object.keys(condition).length === 0 || conditionTooWide(condition)) return null;
    return condition;
}

// Every requested row must have its ERP id: a partial list would silently narrow the rule.
async function erpIds(
    db: Db,
    ctx: RequestContext,
    sql: string,
    ids: readonly number[],
): Promise<string[] | null> {
    const rows = await ctxQueryBounded<{ id: string | null }>(db, ctx, sql, [ids], ids.length);
    const found = rows.flatMap(row => (row.id ? [row.id] : []));
    return found.length === ids.length ? [...new Set(found)].sort() : null;
}

// Only ERP category collections: analytics expands the same subtree.
async function categoryIds(
    db: Db,
    ctx: RequestContext,
    ids: readonly number[],
): Promise<string[] | null> {
    const rows = await ctxQueryBounded<{ id: number; slug: string }>(
        db,
        ctx,
        `SELECT DISTINCT ON (t."baseId") t."baseId" AS id, t.slug FROM collection_translation t
          WHERE t."baseId" = ANY($1::int[]) AND t.slug LIKE '${CATEGORY_SLUG_PREFIX}%'
          ORDER BY t."baseId", t.id`,
        [ids],
        ids.length,
    );
    if (rows.length !== ids.length) return null;
    const erp = rows.flatMap(row => categoryErpIdFromSlug(row.slug) || []);
    return erp.length === ids.length ? erp.sort() : null;
}

// A rule ANDs its entries; the characteristics of one key are one OR group.
async function propertyFilters(
    db: Db,
    ctx: RequestContext,
    filter: ProductRuleFilter,
): Promise<SelectionPropertyFilter[] | null> {
    const facets: SelectionPropertyFilter[] = [];
    for (const values of filter.properties ?? []) {
        const entry = await facetFilter(db, ctx, values);
        if (!entry) return null;
        facets.push(entry);
    }
    const typed: SelectionPropertyFilter[] = [];
    const byKey = new Map<string, TypedCharacteristic[]>();
    for (const entry of filter.characteristics ?? []) {
        byKey.set(entry.key, [...(byKey.get(entry.key) ?? []), entry]);
    }
    for (const [key, entries] of byKey) {
        const propertyId = await propertyByName(db, ctx, key);
        if (!propertyId) return null;
        if (entries.some(e => e.kind === 'text') && (await hasLongText(db, ctx, propertyId))) {
            return null;
        }
        typed.push(...entries.map(entry => typedFilter(propertyId, entry)));
    }
    return [...andFacets(facets, typed), ...typed];
}

// Analytics ORs the unflagged entries of one property: only the characteristics group or the first facet entry stays unflagged.
function andFacets(
    facets: readonly SelectionPropertyFilter[],
    typed: readonly SelectionPropertyFilter[],
): SelectionPropertyFilter[] {
    const taken = new Set(typed.map(entry => entry.propertyId));
    return facets.map(entry => {
        if (!taken.has(entry.propertyId)) {
            taken.add(entry.propertyId);
            return entry;
        }
        return { ...entry, andWithSameProperty: true };
    });
}

function typedFilter(propertyId: string, entry: TypedCharacteristic): SelectionPropertyFilter {
    if (entry.kind === 'text') return { propertyId, contains: entry.contains };
    if (entry.kind === 'boolean') return { propertyId, boolValue: entry.value === true };
    return {
        propertyId,
        ...(entry.min != null ? { min: entry.min } : {}),
        ...(entry.max != null ? { max: entry.max } : {}),
    };
}

// Facet values of one characteristic facet, named by one active property; only that property's values and the multiples holding them.
async function facetFilter(
    db: Db,
    ctx: RequestContext,
    facetValueIds: readonly number[],
): Promise<SelectionPropertyFilter | null> {
    const rows = await ctxQueryBounded<{ facet: string; value: string }>(
        db,
        ctx,
        `SELECT f.code AS facet, v.code AS value FROM facet_value v JOIN facet f ON f.id = v."facetId"
          WHERE v.id = ANY($1::int[])`,
        [facetValueIds],
        facetValueIds.length,
    );
    const keys = new Set(rows.map(row => characteristicKeyFromFacetCode(row.facet)));
    const [key] = keys;
    if (rows.length !== facetValueIds.length || keys.size !== 1 || !key) return null;
    const propertyId = await propertyByName(db, ctx, key, trimmed('name'));
    if (!propertyId) return null;
    const names = [...new Set(rows.map(row => row.value))];
    const values = await ctxQueryBounded<{ id: string; name: string }>(
        db,
        ctx,
        `WITH plain AS (
             SELECT "entityId" AS id, ${trimmed('name')} AS name FROM erp_property_value
              WHERE "isActive" AND "memberIds" IS NULL AND "propertyId" = $2
                AND ${trimmed('name')} = ANY($1::text[]))
         SELECT id, name FROM plain
         UNION
         SELECT m."entityId", plain.name FROM plain
           JOIN erp_property_value m ON m."memberIds" @> jsonb_build_array(plain.id)`,
        [names, propertyId],
        MAX_IDS_PER_CONDITION_LIST * 2,
    );
    if (new Set(values.map(v => v.name)).size !== names.length) return null;
    return { propertyId, valueIds: [...new Set(values.map(v => v.id))].sort() };
}

// Facet keys and value codes are trimmed names, so facet lookups compare trimmed ones.
const trimmed = (column: string): string => `regexp_replace(${column}, '^\\s+|\\s+$', '', 'g')`;

// Rules name a property by its name; two active properties of one name have no single condition.
async function propertyByName(
    db: Db,
    ctx: RequestContext,
    name: string,
    column = 'name',
): Promise<string | null> {
    const rows = await ctxQueryBounded<{ id: string }>(
        db,
        ctx,
        `SELECT "entityId" AS id FROM (
             SELECT "entityId", row_number() OVER (ORDER BY "entityId") AS n FROM erp_property
              WHERE "isActive" AND ${column} = $1) p WHERE n <= 2`,
        [name],
        2,
    );
    return rows.length === 1 ? rows[0].id : null;
}

async function hasLongText(db: Db, ctx: RequestContext, propertyId: string): Promise<boolean> {
    const [row] = await ctxQueryBounded<{ long: boolean }>(
        db,
        ctx,
        `SELECT EXISTS (SELECT 1 FROM ${TYPED_VALUE_TABLE} WHERE "propertyId" = $1
            AND kind = 'text' AND char_length("textValue") > ${ANALYTICS_TEXT_LENGTH}) AS long`,
        [propertyId],
        1,
    );
    return row.long;
}
