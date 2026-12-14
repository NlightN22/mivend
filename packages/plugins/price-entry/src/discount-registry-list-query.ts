import type { SelectQueryBuilder } from 'typeorm';
import {
    applyListFilter as applyFilter,
    applyListSort as applySort,
    normalizeDocumentNumber,
    type FieldSpec,
    type ListFilter,
    type ListQueryConfig,
    type ListSort,
} from 'shared';

import type { DiscountRegistryEntry } from './discount-registry-entry.entity';

export type DiscountRegistryFilter = ListFilter;
export type DiscountRegistrySort = ListSort;

// 14 days is a placeholder; the threshold is not decided yet (see manager-portal-concept.md §8.2).
export const EXPIRING_SOON_DAYS = 14;

const E = '"entry"';

// stopped comes from stoppedAt; active / expiring-soon / expired are derived from validTo at query time; pending / rejected are stored.
export const REGISTRY_STATUS_SQL = `(CASE WHEN ${E}."status" <> 'materialized' THEN ${E}."status"
    WHEN ${E}."stoppedAt" IS NOT NULL THEN 'stopped'
    WHEN ${E}."validTo" < LOCALTIMESTAMP THEN 'expired'
    WHEN ${E}."validTo" < LOCALTIMESTAMP + INTERVAL '${EXPIRING_SOON_DAYS} days' THEN 'expiring-soon'
    ELSE 'active' END)`;

// The grant's customers as names; the ids are text in a json column, so non-numeric ones are skipped.
const CUSTOMER_NAMES_SQL = `ARRAY(SELECT CAST(cp."shortName" AS text) FROM "counterparty" cp
    WHERE cp."id" = ANY(ARRAY(SELECT CAST(ce AS int)
        FROM jsonb_array_elements_text(CAST(${E}."counterpartyIds" AS jsonb)) ce WHERE ce ~ '^[0-9]{1,9}$')))`;

const CUSTOMER_GROUPS_SQL = `ARRAY(SELECT CAST(cp."erpGroupLabel" AS text) FROM "counterparty" cp
    WHERE cp."erpGroupLabel" <> '' AND cp."id" = ANY(ARRAY(SELECT CAST(ce AS int)
        FROM jsonb_array_elements_text(CAST(${E}."counterpartyIds" AS jsonb)) ce WHERE ce ~ '^[0-9]{1,9}$')))`;

// The only fields a client may filter or sort by; the key is the GraphQL field name.
const FIELDS: Record<string, FieldSpec> = {
    number: { kind: 'string', sql: `${E}."number"`, normalize: normalizeDocumentNumber },
    createdAt: { kind: 'date', sql: `${E}."createdAt"` },
    customer: {
        kind: 'string',
        sql: CUSTOMER_NAMES_SQL,
        array: true,
        operators: ['in', 'notIn'],
        group: { sql: CUSTOMER_GROUPS_SQL, array: true },
    },
    priceType: { kind: 'string', sql: `${E}."priceTypeCode"` },
    productGroup: { kind: 'string', sql: `${E}."facetValueCode"` },
    percent: { kind: 'number', sql: `${E}."percent"` },
    benefitType: { kind: 'string', sql: `${E}."benefitType"` },
    validFrom: { kind: 'date', sql: `${E}."validFrom"` },
    validTo: { kind: 'date', sql: `${E}."validTo"` },
    status: { kind: 'string', sql: REGISTRY_STATUS_SQL },
    title: { kind: 'string', sql: `${E}."title"` },
    contract: { kind: 'string', sql: `${E}."contractNumber"`, normalize: normalizeDocumentNumber },
    commitment: {
        kind: 'string',
        sql: `${E}."commitmentNumber"`,
        normalize: normalizeDocumentNumber,
    },
    hasCommitment: {
        kind: 'boolean',
        sql: `(${E}."contractCommitmentId" IS NOT NULL)`,
        operators: ['eq'],
    },
    initiator: {
        kind: 'string',
        sql: `${E}."initiatorAdministratorId"`,
        operators: ['in', 'notIn'],
    },
    initiatorName: { kind: 'string', sql: `${E}."initiatorName"` },
    partner: { kind: 'string', sql: `${E}."partnerIds"`, array: true, operators: ['in', 'notIn'] },
    partnerName: { kind: 'string', sql: `${E}."partnerNames"` },
    belowFloor: { kind: 'boolean', sql: `${E}."allowsBelowFloor"`, operators: ['eq'] },
};

export const CONFIG: ListQueryConfig = {
    fields: FIELDS,
    sortable: [
        'number',
        'createdAt',
        'customer',
        'priceType',
        'productGroup',
        'percent',
        'benefitType',
        'validFrom',
        'validTo',
        'status',
        'title',
        'contract',
        'commitment',
        'initiatorName',
        'partnerName',
    ],
    paramPrefix: 'discFilter',
    defaultSql: `${E}."createdAt"`,
    tiebreakerSql: `${E}."id"`,
    allowOr: false,
    limits: { maxConditions: 20, maxValues: 100, maxTextLength: 200 },
};

export function applyListFilter(
    qb: SelectQueryBuilder<DiscountRegistryEntry>,
    filter: DiscountRegistryFilter | undefined,
): void {
    applyFilter(CONFIG, qb, filter);
}

export function applyListSort(
    qb: SelectQueryBuilder<DiscountRegistryEntry>,
    sort: DiscountRegistrySort | undefined,
): void {
    applySort(CONFIG, qb, sort);
}

// A draft belongs to whoever saved it: it is listed to nobody else, and may not have a price type yet.
export function applyVisibility(
    qb: SelectQueryBuilder<DiscountRegistryEntry>,
    allowedPriceTypeCodes: string[] | undefined,
    viewerAdministratorId: string | null | undefined,
): void {
    const priced = allowedPriceTypeCodes
        ? `${E}."priceTypeCode" IN (:...allowedPriceTypeCodes)`
        : 'TRUE';
    qb.andWhere(
        `((${E}."status" <> 'draft' AND ${priced})
            OR (${E}."status" = 'draft' AND ${E}."initiatorAdministratorId" = :viewerAdministratorId))`,
        {
            viewerAdministratorId: viewerAdministratorId ?? null,
            ...(allowedPriceTypeCodes && {
                allowedPriceTypeCodes: allowedPriceTypeCodes.length ? allowedPriceTypeCodes : [''],
            }),
        },
    );
}
