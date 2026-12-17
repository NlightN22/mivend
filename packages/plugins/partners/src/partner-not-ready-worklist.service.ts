import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import {
    CounterpartyService,
    ORDER_COUNTERPARTY,
    applyCounterpartyFilterParameter,
    creditContractSql,
    loadLastOrderDates,
    type CounterpartyFilterParameter,
} from '@mivend/plugin-counterparty';
import { evaluateReadiness } from '@mivend/plugin-acting-session';
import { clampSkip, clampTake } from 'shared';

const TAKE_CEILING = 50;

export const NOT_READY_REASONS = ['no-usable-contract', 'counterparty-without-erp-id'] as const;
export type NotReadyReason = (typeof NOT_READY_REASONS)[number];

const ERP_ID_BLANK_SQL = `(c."erpId" IS NULL OR btrim(c."erpId") = '')`;

// SQL twin of chooseOrderContract: any active credit contract of the counterparty with an ERP id and an organization.
const NO_USABLE_CONTRACT_SQL = `NOT EXISTS (SELECT 1 FROM contract k WHERE k."counterpartyId" = c.id::text
    AND k."isActive" AND k."erpId" IS NOT NULL AND btrim(k."organizationId") <> '' AND ${creditContractSql('k')})`;

// Only the last 12 months, served by the orderPlacedAt index; older orders are read for the page rows alone.
const RECENT_ORDERS_SQL = `(SELECT ${ORDER_COUNTERPARTY} AS cp, MAX(o."orderPlacedAt") AS "lastOrderAt",
    COUNT(*) AS "orders12"
    FROM "order" o LEFT JOIN customer cu ON cu.id = o."customerId"
    WHERE o."orderPlacedAt" >= now() - interval '12 months' GROUP BY 1)`;

const CURRENT_PARTNER_SQL = `FROM partner_counterparty pc JOIN partner p ON p.id = pc."partnerId"
    WHERE pc."counterpartyId" = c.id AND pc."validTo" IS NULL AND p."retiredIntoPartnerId" IS NULL LIMIT 1`;

export interface NotReadyCounterpartyDto {
    counterpartyId: number;
    erpId: string;
    name: string;
    taxId: string;
    partnerId: number | null;
    partnerNumber: string;
    partnerName: string;
    reasons: string[];
    lastOrderAt: Date | null;
    ordersLast12Months: number;
}

interface Row {
    counterpartyId: string;
    erpId: string | null;
    name: string | null;
    taxId: string | null;
    partnerId: string | null;
    partnerNumber: string | null;
    partnerName: string | null;
    noContract: boolean;
    lastOrderAt: Date | null;
    orders12: string | null;
}

export interface NotReadyArgs {
    filter?: CounterpartyFilterParameter | null;
    reason?: string | null;
    hadOrders?: boolean | null;
    take?: number | null;
    skip?: number | null;
}

// Read-only fix list for the ERP: active counterparties an order cannot start for, inside the caller's counterparty scope.
@Injectable()
export class PartnerNotReadyWorklistService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly counterparties: CounterpartyService,
    ) {}

    async list(
        ctx: RequestContext,
        args: NotReadyArgs,
    ): Promise<{ items: NotReadyCounterpartyDto[]; totalItems: number }> {
        const qb = (await this.counterparties.visibleFilteredQb(ctx, {}))
            .andWhere('c."isActive" = true')
            .andWhere(reasonSql(args.reason));
        applyCounterpartyFilterParameter(qb, args.filter ?? undefined);
        const joinRecent = (): void => {
            qb.leftJoin(RECENT_ORDERS_SQL, 'oa', 'oa.cp = c.id::text');
        };
        if (args.hadOrders === true || args.hadOrders === false) {
            joinRecent();
            qb.andWhere(`COALESCE(oa."orders12", 0) ${args.hadOrders ? '>' : '='} 0`);
        }
        const counted = await qb
            .clone()
            .select('count(*)', 'total')
            .orderBy()
            .getRawOne<{ total: string }>();
        const totalItems = Number(counted?.total ?? 0);
        const take = Math.min(clampTake(args.take ?? undefined), TAKE_CEILING);
        if (take === 0 || totalItems === 0) return { items: [], totalItems };
        if (args.hadOrders !== true && args.hadOrders !== false) joinRecent();
        const rows = await qb
            .select('"c"."id"', 'counterpartyId')
            .addSelect('"c"."erpId"', 'erpId')
            .addSelect(`COALESCE(NULLIF("c"."shortName", ''), "c"."legalName")`, 'name')
            .addSelect('"c"."inn"', 'taxId')
            .addSelect(`(SELECT p.id ${CURRENT_PARTNER_SQL})`, 'partnerId')
            .addSelect(`(SELECT p.number ${CURRENT_PARTNER_SQL})`, 'partnerNumber')
            .addSelect(`(SELECT p.name ${CURRENT_PARTNER_SQL})`, 'partnerName')
            .addSelect(NO_USABLE_CONTRACT_SQL, 'noContract')
            .addSelect('oa."lastOrderAt"', 'lastOrderAt')
            .addSelect('oa."orders12"', 'orders12')
            .orderBy(`(COALESCE(oa."orders12", 0) > 0)`, 'DESC')
            .addOrderBy('oa."lastOrderAt"', 'DESC', 'NULLS LAST')
            .addOrderBy('"c"."id"', 'ASC')
            .offset(clampSkip(args.skip ?? undefined))
            .limit(take)
            .getRawMany<Row>();
        const older = await loadLastOrderDates(
            this.connection,
            ctx,
            rows.filter(r => !r.lastOrderAt).map(r => String(r.counterpartyId)),
        );
        return {
            items: rows.map(r =>
                toDto({
                    ...r,
                    lastOrderAt: r.lastOrderAt ?? older.get(String(r.counterpartyId)) ?? null,
                }),
            ),
            totalItems,
        };
    }
}

function reasonSql(reason: string | null | undefined): string {
    if (reason === 'no-usable-contract') return NO_USABLE_CONTRACT_SQL;
    if (reason === 'counterparty-without-erp-id') return ERP_ID_BLANK_SQL;
    return `(${ERP_ID_BLANK_SQL} OR ${NO_USABLE_CONTRACT_SQL})`;
}

function toDto(row: Row): NotReadyCounterpartyDto {
    const reasons = evaluateReadiness({
        isActive: true,
        erpId: row.erpId,
        inn: row.taxId,
        legalName: row.name,
        legalAddress: null,
        hasContract: !row.noContract,
        contractOrganizationId: 'usable',
        contractPriceTypeId: null,
        priceTypeActive: true,
        hasPartner: row.partnerId !== null,
        hasTradingPoint: true,
        tradingPointValid: true,
    })
        .filter(item => item.severity === 'error')
        .map(item => item.code);
    return {
        counterpartyId: Number(row.counterpartyId),
        erpId: row.erpId ?? '',
        name: row.name ?? row.erpId ?? '',
        taxId: row.taxId ?? '',
        partnerId: row.partnerId === null ? null : Number(row.partnerId),
        partnerNumber: row.partnerNumber ?? '',
        partnerName: row.partnerName ?? '',
        reasons,
        lastOrderAt: row.lastOrderAt,
        ordersLast12Months: Number(row.orders12 ?? 0),
    };
}
