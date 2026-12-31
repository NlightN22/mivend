import { Brackets, type SelectQueryBuilder } from 'typeorm';
import {
    applyListFilter,
    documentNumberSearchTerm,
    type FieldSpec,
    type ListFilter,
    type ListQueryConfig,
} from 'shared';

import type { DiscountSetup } from './discount-setup.entity';
import type { VisibleCounterparties } from './discount-setup-list.query';

// Without the partners right every counterparty falls under the one nameless group and no partner table is read.
export const partnerKey = (partners: boolean): string =>
    partners ? 'COALESCE(p."id", 0)' : '0::int';

// No condition (or a condition that always holds), no end date, a positive percent, running now.
const UNCONDITIONAL = `(s."conditionName" = '' OR EXISTS (SELECT 1 FROM discount_condition_kind k
    WHERE k."erpName" = s."conditionName" AND (k."metric" = 'unconditional'
    OR (k."metric" IN ('quantity', 'amount') AND COALESCE(s."conditionNumber", 0) = 0))))`;

const FLAT = `(s."active" AND s."inactiveReason" IS NULL AND s."percent" > 0 AND s."validTo" IS NULL
    AND s."validFrom" <= :frNow AND ${UNCONDITIONAL})`;

const CURRENT_LINK = `pl."validFrom" <= CURRENT_DATE AND (pl."validTo" IS NULL OR pl."validTo" > CURRENT_DATE)`;

export interface FlatReportScope {
    now: Date;
    // Null = scope 'all'.
    visible: VisibleCounterparties | null;
    allowedPriceTypeCodes: string[];
    partners: boolean;
    search?: string | null;
    filter?: ListFilter | null;
}

export function filterConfig(partners: boolean): ListQueryConfig {
    const fields: Record<string, FieldSpec> = {
        customer: {
            kind: 'string',
            sql: 'c."shortName"',
            operators: ['in', 'notIn'],
            group: { sql: 'c."erpGroupLabel"' },
        },
    };
    if (partners) {
        fields.partner = {
            kind: 'string',
            sql: 'CAST(p."id" AS text)',
            operators: ['in', 'notIn'],
        };
    }
    return {
        fields,
        sortable: [],
        paramPrefix: 'frFilter',
        defaultSql: 's."id"',
        tiebreakerSql: 's."id"',
        allowOr: false,
        limits: { maxConditions: 20, maxValues: 100, maxTextLength: 200 },
    };
}

const escapeLike = (term: string): string => term.replace(/[\\%_]/g, '\\$&');

// One row per (setup, recipient counterparty, its current partner): the flat discounts inside the caller's scope.
export function flatRows(
    qb: SelectQueryBuilder<DiscountSetup>,
    scope: FlatReportScope,
): SelectQueryBuilder<DiscountSetup> {
    qb.innerJoin(
        'discount_setup_recipient',
        'r',
        'r."setupId" = s."id" AND r."counterpartyErpId" <> \'\'',
    )
        .innerJoin('counterparty', 'c', 'c."erpId" = r."counterpartyErpId"')
        .where(FLAT, { frNow: scope.now })
        .andWhere(
            `(COALESCE(s."priceTypeErpId", '') = '' OR s."priceTypeErpId" IN
            (SELECT pt."externalId" FROM price_type pt WHERE pt."code" IN (:...frCodes)))`,
            {
                frCodes: scope.allowedPriceTypeCodes.length ? scope.allowedPriceTypeCodes : [''],
            },
        );
    if (scope.partners) {
        qb.leftJoin(
            'partner_counterparty',
            'pl',
            `pl."counterpartyId" = c."id" AND ${CURRENT_LINK}`,
        ).leftJoin('partner', 'p', 'p."id" = pl."partnerId" AND p."retiredIntoPartnerId" IS NULL');
    }
    if (scope.visible) {
        qb.andWhere(`r."counterpartyErpId" IN (${scope.visible.sql})`, scope.visible.params);
    }
    const search = scope.search?.trim();
    if (search) {
        qb.setParameter('frNumber', documentNumberSearchTerm(search));
        qb.setParameter('frName', `%${escapeLike(search)}%`);
        qb.andWhere(
            new Brackets(b => {
                b.where('s."documentNumber" ILIKE :frNumber')
                    .orWhere('c."legalName" ILIKE :frName')
                    .orWhere('c."shortName" ILIKE :frName');
                if (scope.partners) {
                    b.orWhere('p."name" ILIKE :frName').orWhere('p."number" ILIKE :frName');
                }
            }),
        );
    }
    if (scope.filter) applyListFilter(filterConfig(scope.partners), qb, scope.filter);
    return qb;
}
