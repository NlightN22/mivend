import { derivedMembershipSql } from 'shared';

import { NUMBER_OPERATORS, slice, type SliceDefinition } from './slice-definition';

// Territories the counterparty is in through its partner, running or scheduled (no end yet).
const openMember = (column: string): string =>
    `ARRAY(SELECT tm."${column}"::text FROM (${derivedMembershipSql()}) tm
        WHERE tm."counterpartyId" = c.id AND tm."validTo" IS NULL)`;

const UNREACHABLE_COMMITMENT = `EXISTS (SELECT 1 FROM contract_commitment cc
    JOIN contract k ON k.id = cc."contractId"
    JOIN contract_commitment_fact f ON f."commitmentId" = cc.id
    WHERE k."counterpartyId" = c.id::text AND cc."isActive" AND f.unreachable)`;

// The partner the counterparty is linked to now.
const PARTNER_OF = `ARRAY(SELECT l."partnerId"::text FROM partner_counterparty l
    WHERE l."counterpartyId" = c.id AND l."validTo" IS NULL)`;

const text = (
    key: string,
    context: 'counterparty' | 'organization',
    column: string,
): SliceDefinition =>
    slice({
        key,
        subject: 'counterparty',
        context,
        valueType: 'string',
        field: { kind: 'string', sql: `NULLIF(${column}, '')` },
    });

export const COUNTERPARTY_SLICES: SliceDefinition[] = [
    slice({
        key: 'counterparty.group',
        subject: 'counterparty',
        context: 'counterparty',
        valueType: 'id',
        field: { kind: 'string', sql: `NULLIF(c."erpGroupLabel", '')`, subtree: true },
    }),
    text('counterparty.branch', 'organization', 'c."branchId"'),
    text('counterparty.priceType', 'counterparty', 'c."priceType"'),
    text('counterparty.manager', 'counterparty', 'c."managerErpId"'),
    text('counterparty.region', 'counterparty', 'c."regionId"'),
    slice({
        key: 'counterparty.member',
        subject: 'counterparty',
        context: 'counterparty',
        valueType: 'id',
        access: 'ReadCounterparty',
        field: { kind: 'id', sql: 'c.id' },
    }),
    slice({
        key: 'counterparty.partner',
        subject: 'counterparty',
        context: 'partner',
        valueType: 'id',
        access: 'ReadPartners',
        field: { kind: 'string', sql: PARTNER_OF, array: true },
    }),
    slice({
        key: 'counterparty.active',
        subject: 'counterparty',
        context: 'counterparty',
        valueType: 'boolean',
        operators: ['eq'],
        field: { kind: 'boolean', sql: 'c."isActive"' },
    }),
    slice({
        key: 'counterparty.creditLimit',
        subject: 'counterparty',
        context: 'finance',
        valueType: 'number',
        unit: 'currency',
        operators: NUMBER_OPERATORS,
        access: 'ReadCounterpartyCredit',
        field: { kind: 'number', sql: 'c."creditLimit"' },
    }),
    slice({
        key: 'counterparty.territory',
        subject: 'counterparty',
        context: 'territory',
        valueType: 'id',
        field: { kind: 'string', sql: openMember('territoryId'), array: true },
    }),
    slice({
        key: 'counterparty.channel',
        subject: 'counterparty',
        context: 'channel',
        valueType: 'id',
        field: { kind: 'string', sql: openMember('channelId'), array: true },
    }),
    slice({
        key: 'counterparty.commitmentUnreachable',
        subject: 'counterparty',
        context: 'commitment',
        valueType: 'boolean',
        operators: ['eq'],
        freshness: 'daily',
        freshnessMaxAgeHours: 48,
        dataDateSql: 'SELECT max("updatedAt") FROM contract_commitment_fact',
        source: 'commitment-tracking:fact',
        field: { kind: 'boolean', sql: UNREACHABLE_COMMITMENT },
    }),
];
