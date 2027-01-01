import { Injectable } from '@nestjs/common';
import type { SelectQueryBuilder } from 'typeorm';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { AccessScopeService } from '@mivend/plugin-access-control';
import {
    clampSkip,
    clampTake,
    ctxQuery,
    localIsoDay,
    type ListFilter,
    type ListSort,
} from 'shared';

import {
    DEBT_BY_ERP_ALIAS,
    DEBT_BY_ERP_SQL,
    DEBT_BY_ID_ALIAS,
    DEBT_BY_ID_SQL,
    DEBT_SQL,
    REGISTER_ALIAS,
    SCAN_PRESENT_SQL,
    applyRegisterFilter,
    applyRegisterSort,
} from './contract-register-query';
import { CONTRACT_FILE_PATH } from './contract-file/contract-file-view';
import { SCAN_KIND, VERIFIED_SIGNED_COPY_SQL } from './contract-file/contract-file-sql';
import { ContractSettingsService } from './contract-settings.service';
import { contractStatus } from './contract-term';
import { applyCounterpartyVisibilityScope } from './counterparty-visibility';
import { Contract } from './entities/contract.entity';
import { Counterparty } from './entities/counterparty.entity';

export interface RegisterListOptions {
    take?: number;
    skip?: number;
    filter?: ListFilter;
    sort?: ListSort;
}

export interface RegisterContractView {
    id: string;
    uuid: string;
    number: string;
    name: string | null;
    counterpartyId: string;
    counterpartyName: string | null;
    managerErpId: string | null;
    managerName: string | null;
    organizationId: string;
    contractType: string;
    contractKind: string;
    paymentKind: string | null;
    currency: string | null;
    isActive: boolean;
    autoRenewal: boolean;
    status: string;
    contractDate: string | null;
    validFrom: string | null;
    validTo: string | null;
    creditLimit: string | null;
    debtDaysLimit: number | null;
    paymentDelayDays: number | null;
    scanPresent: boolean;
    scanConfirmed: boolean;
    scanDownloadUrl: string | null;
    debt: string;
}

export interface RegisterContractPage {
    items: RegisterContractView[];
    totalItems: number;
}

// limit/offset, not take/skip: the joins are one to one and TypeORM's own paging cannot read the joined subqueries.
async function pageOf(
    qb: SelectQueryBuilder<Contract>,
    take: number,
    skip: number,
): Promise<{ items: Contract[]; totalItems: number }> {
    const totalItems = await qb.getCount();
    if (take <= 0) return { items: [], totalItems };
    return { items: await qb.limit(take).offset(skip).getMany(), totalItems };
}

interface Facts {
    id: string;
    scanPresent: boolean;
    scanConfirmed: boolean;
    scanFileUuid: string | null;
    debt: string;
}

// Every contract of the counterparties the caller may see, whatever its status.
@Injectable()
export class ContractRegisterService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly accessScope: AccessScopeService,
        private readonly settings: ContractSettingsService,
    ) {}

    async list(ctx: RequestContext, options: RegisterListOptions): Promise<RegisterContractPage> {
        const qb = await this.baseQuery(ctx);
        applyRegisterFilter(qb, options.filter);
        applyRegisterSort(qb, options.sort);
        const page = await pageOf(qb, clampTake(options.take), clampSkip(options.skip));
        const [expiringDays, facts, counterparties] = await Promise.all([
            this.settings.expiringDays(ctx),
            this.facts(ctx, page.items),
            this.counterparties(ctx, page.items),
        ]);
        const today = localIsoDay();
        return {
            totalItems: page.totalItems,
            items: page.items.map(k => {
                const f = facts.get(String(k.id));
                const c = counterparties.get(k.counterpartyId);
                return {
                    id: String(k.id),
                    uuid: k.uuid,
                    number: k.number,
                    name: k.name,
                    counterpartyId: k.counterpartyId,
                    counterpartyName: c?.name ?? null,
                    managerErpId: c?.managerErpId ?? null,
                    managerName: c?.managerName ?? null,
                    organizationId: k.organizationId,
                    contractType: k.contractType,
                    contractKind: k.contractKind,
                    paymentKind: k.paymentKind,
                    currency: k.currency,
                    isActive: k.isActive,
                    autoRenewal: k.autoRenewal,
                    status: contractStatus(k, today, expiringDays),
                    contractDate: k.contractDate,
                    validFrom: k.validFrom,
                    validTo: k.validTo,
                    creditLimit: k.creditLimit,
                    debtDaysLimit: k.debtDaysLimit,
                    paymentDelayDays: k.paymentDelayDays,
                    scanPresent: f?.scanPresent ?? false,
                    scanConfirmed: f?.scanConfirmed ?? false,
                    scanDownloadUrl: f?.scanFileUuid
                        ? `${CONTRACT_FILE_PATH}/${f.scanFileUuid}`
                        : null,
                    debt: f?.debt ?? '0',
                };
            }),
        };
    }

    private async baseQuery(ctx: RequestContext) {
        const visible = this.connection
            .getRepository(ctx, Counterparty)
            .createQueryBuilder('c')
            .select('c.id::text');
        await applyCounterpartyVisibilityScope(this.accessScope, ctx, visible, true);
        const owner = this.connection.getRepository(ctx, Counterparty).target;
        return this.connection
            .getRepository(ctx, Contract)
            .createQueryBuilder(REGISTER_ALIAS)
            .innerJoin(owner as never, 'c', `c.id::text = ${REGISTER_ALIAS}."counterpartyId"`)
            .leftJoin(
                `(${DEBT_BY_ID_SQL})`,
                DEBT_BY_ID_ALIAS,
                `${DEBT_BY_ID_ALIAS}.cid = ${REGISTER_ALIAS}.id::text`,
            )
            .leftJoin(
                `(${DEBT_BY_ERP_SQL})`,
                DEBT_BY_ERP_ALIAS,
                `${DEBT_BY_ERP_ALIAS}.eid = ${REGISTER_ALIAS}."erpId"`,
            )
            .where(`${REGISTER_ALIAS}."counterpartyId" IN (${visible.getQuery()})`)
            .setParameters(visible.getParameters());
    }

    private async facts(ctx: RequestContext, rows: Contract[]): Promise<Map<string, Facts>> {
        if (rows.length === 0) return new Map();
        const found = await ctxQuery<Facts[]>(
            this.connection,
            ctx,
            `SELECT k.id::text AS id, ${SCAN_PRESENT_SQL} AS "scanPresent",
                ${VERIFIED_SIGNED_COPY_SQL('k.id')} AS "scanConfirmed",
                (SELECT sf.uuid::text FROM contract_file sf WHERE sf."contractId" = k.id
                    AND sf.kind = '${SCAN_KIND}' ORDER BY sf.id DESC LIMIT 1) AS "scanFileUuid",
                ${DEBT_SQL}::text AS debt
             FROM contract k
             LEFT JOIN (${DEBT_BY_ID_SQL}) ${DEBT_BY_ID_ALIAS} ON ${DEBT_BY_ID_ALIAS}.cid = k.id::text
             LEFT JOIN (${DEBT_BY_ERP_SQL}) ${DEBT_BY_ERP_ALIAS} ON ${DEBT_BY_ERP_ALIAS}.eid = k."erpId"
             WHERE k.id = ANY($1::int[])`,
            [rows.map(r => r.id)],
        );
        return new Map(found.map(f => [f.id, f]));
    }

    private async counterparties(
        ctx: RequestContext,
        rows: Contract[],
    ): Promise<
        Map<string, { name: string; managerErpId: string | null; managerName: string | null }>
    > {
        const ids = [...new Set(rows.map(r => r.counterpartyId))];
        if (ids.length === 0) return new Map();
        const found = await this.connection
            .getRepository(ctx, Counterparty)
            .createQueryBuilder('c')
            .select([
                'c.id::text AS id',
                `COALESCE(NULLIF(c."shortName", ''), c."legalName") AS name`,
                'c."managerErpId" AS "managerErpId"',
                `(SELECT eu."fullName" FROM erp_user eu WHERE eu."erpId" = c."managerErpId" LIMIT 1) AS "managerName"`,
            ])
            .where('c.id::text IN (:...ids)', { ids })
            .limit(ids.length)
            .getRawMany<{
                id: string;
                name: string;
                managerErpId: string | null;
                managerName: string | null;
            }>();
        return new Map(found.map(r => [r.id, r]));
    }
}
