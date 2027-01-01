import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { AccessScopeService } from '@mivend/plugin-access-control';
import {
    applyCounterpartyVisibilityScope,
    Counterparty,
    localIsoDay,
} from '@mivend/plugin-counterparty';
import {
    applyListFilter,
    applyListSort,
    clampSkip,
    clampTake,
    type ListFilter,
    type ListQueryConfig,
    type ListSort,
} from 'shared';

import {
    CONTRACT_DEFECT_CODES,
    CONTRACT_DEFECT_RULES,
    DEFECT_MANUFACTURER_TYPES_PARAM,
    DEFECT_TODAY_PARAM,
    manufacturerTypes,
} from './contract-defect-rules';
import { contractDefectRowsSql } from './contract-defect-sql';

const TAKE_CEILING = 50;

export interface ContractDefectDto {
    contractId: string;
    contractUuid: string;
    number: string;
    counterpartyId: string;
    counterpartyName: string | null;
    partnerId: string | null;
    partnerName: string | null;
    organizationId: string;
    organizationName: string | null;
    validFrom: string | null;
    validTo: string | null;
    managerId: string | null;
    managerName: string | null;
    ruleCodes: string[];
}

export interface ContractDefectArgs {
    options?: {
        filter?: ListFilter | null;
        sort?: ListSort | null;
        take?: number | null;
        skip?: number | null;
    } | null;
}

const ID_OPERATORS = ['eq', 'notEq', 'in', 'notIn'] as const;

const CONFIG: ListQueryConfig = {
    fields: {
        rule: {
            kind: 'string',
            sql: '"d"."ruleCodes"',
            array: true,
            operators: ['in', 'notIn'],
            normalize: code => {
                if (!CONTRACT_DEFECT_CODES.includes(code))
                    throw new UserInputError(`Unknown contract defect rule "${code}"`);
                return code;
            },
        },
        organizationId: { kind: 'string', sql: '"d"."organizationId"', operators: ID_OPERATORS },
        managerId: { kind: 'string', sql: '"d"."managerId"', operators: ID_OPERATORS },
        validTo: {
            kind: 'date',
            sql: `CAST("d"."validTo" AS date)`,
            operators: ['gte', 'lte', 'gt', 'lt'],
        },
        termEnd: { kind: 'date', sql: `CAST("d"."validTo" AS date)` },
        number: { kind: 'string', sql: '"d"."number"' },
    },
    sortable: ['termEnd', 'number'],
    paramPrefix: 'defectFilter',
    defaultSql: `CAST("d"."validTo" AS date)`,
    tiebreakerSql: '"d"."contractId"',
    limits: { maxConditions: 20, maxValues: 50, maxTextLength: 100 },
    allowOr: false,
};

// Live contracts that break a registry rule, in the counterparty visibility scope, one row per contract.
@Injectable()
export class ContractDefectListService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly accessScope: AccessScopeService,
    ) {}

    rules(): Array<{ code: string; labelKey: string }> {
        return CONTRACT_DEFECT_RULES.map(({ code, labelKey }) => ({ code, labelKey }));
    }

    async list(
        ctx: RequestContext,
        args: ContractDefectArgs,
    ): Promise<{ items: ContractDefectDto[]; totalItems: number }> {
        const options = args.options ?? {};
        const visible = this.connection
            .getRepository(ctx, Counterparty)
            .createQueryBuilder('c')
            .select('c.id::text');
        await applyCounterpartyVisibilityScope(this.accessScope, ctx, visible, true);
        const qb = this.connection
            .getRepository(ctx, Counterparty)
            .manager.createQueryBuilder()
            .select('1')
            .from(contractDefectRowsSql(visible.getQuery()), 'd')
            .setParameters({
                ...visible.getParameters(),
                [DEFECT_TODAY_PARAM]: localIsoDay(),
                [DEFECT_MANUFACTURER_TYPES_PARAM]: manufacturerTypes(),
            });
        applyListFilter(CONFIG, qb, options.filter ?? undefined);
        const counted = await qb.clone().select('count(*)', 'total').getRawOne<{ total: string }>();
        const totalItems = Number(counted?.total ?? 0);
        const take = Math.min(clampTake(options.take ?? undefined), TAKE_CEILING);
        if (take === 0 || totalItems === 0) return { items: [], totalItems };
        applyListSort(CONFIG, qb, options.sort ?? undefined);
        const rows = await qb
            .select('"d".*')
            .offset(clampSkip(options.skip ?? undefined))
            .limit(take)
            .getRawMany<Record<string, string | string[] | null>>();
        return { items: rows.map(toDto), totalItems };
    }
}

function toDto(r: Record<string, string | string[] | null>): ContractDefectDto {
    const text = (key: string): string | null => (r[key] === null ? null : String(r[key]));
    return {
        contractId: String(r.contractId),
        contractUuid: String(r.contractUuid),
        number: String(r.number),
        counterpartyId: String(r.counterpartyId),
        counterpartyName: text('counterpartyName'),
        partnerId: text('partnerId'),
        partnerName: text('partnerName'),
        organizationId: String(r.organizationId),
        organizationName: text('organizationName'),
        validFrom: text('validFrom'),
        validTo: text('validTo'),
        managerId: text('managerId'),
        managerName: text('managerName'),
        ruleCodes: r.ruleCodes as string[],
    };
}
