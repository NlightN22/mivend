import { Injectable, OnModuleInit } from '@nestjs/common';
import {
    ForbiddenError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { AccessScopeService, CustomPermission } from '@mivend/plugin-access-control';
import {
    BulkExecutorRegistry,
    type BulkExecutor,
    type BulkParameters,
    type BulkRecordVerdict,
} from '@mivend/plugin-bulk-operations';
import { getRawManyBounded, type ListFilter } from 'shared';

import { ContractExpiringListService } from './contract-expiring-list.service';
import { ContractRenewalService } from './contract-renewal.service';
import { ContractSettingsService } from './contract-settings.service';
import { RenewalRefusedError, renewalTerm, type RenewalRequest } from './contract-term';
import { isCounterpartyWritable } from './counterparty-bulk-targets';
import { applyCounterpartyVisibilityScope } from './counterparty-visibility';
import { Contract } from './entities/contract.entity';
import { Counterparty } from './entities/counterparty.entity';
import { CounterpartyService } from './counterparty.service';

export const RENEW_CONTRACTS_OPERATION = 'renewContracts';

const MATCHING_KEYS = ['withinDays', 'filter'];

const skip = (code: string, message: string, label: string | null): BulkRecordVerdict => ({
    outcome: 'skipped',
    reasonCode: code,
    message,
    label,
});

// Parameters: { termMonths } or { validTo }; each contract's new term starts after its own current end.
@Injectable()
export class ContractRenewalExecutor implements BulkExecutor, OnModuleInit {
    readonly type = RENEW_CONTRACTS_OPERATION;
    readonly title = 'Renew contracts';
    readonly description =
        'Extend the term of many contracts; each gets its own extension amendment.';
    readonly area = 'customers';
    readonly permission = CustomPermission.BulkRenewContracts.Permission;

    constructor(
        private registry: BulkExecutorRegistry,
        private connection: TransactionalConnection,
        private accessScope: AccessScopeService,
        private counterparties: CounterpartyService,
        private renewal: ContractRenewalService,
        private expiring: ContractExpiringListService,
        private settings: ContractSettingsService,
    ) {}

    onModuleInit(): void {
        this.registry.register(this);
    }

    validate(parameters: BulkParameters): BulkParameters {
        const { termMonths, validTo } = parameters;
        if ((termMonths != null) === (validTo != null)) {
            throw new UserInputError('Give either the number of months or the new end date');
        }
        if (termMonths != null) {
            if (!Number.isInteger(termMonths) || (termMonths as number) < 1) {
                throw new UserInputError('The renewal term must be a whole number of months');
            }
            return { termMonths };
        }
        if (typeof validTo !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(validTo)) {
            throw new UserInputError('The new end date must be a date (YYYY-MM-DD)');
        }
        return { validTo };
    }

    async resolveMatching(
        ctx: RequestContext,
        matching: Record<string, unknown>,
        limit: number,
    ): Promise<string[]> {
        const unknown = Object.keys(matching).filter(k => !MATCHING_KEYS.includes(k));
        if (unknown.length) throw new UserInputError(`Unknown selection field: ${unknown[0]}`);
        const { withinDays, filter } = matching;
        if (withinDays != null && !Number.isInteger(withinDays)) {
            throw new UserInputError('Invalid withinDays');
        }
        if (filter != null && (typeof filter !== 'object' || Array.isArray(filter))) {
            throw new UserInputError('Invalid filter');
        }
        const days = (withinDays as number | undefined) ?? (await this.settings.expiringDays(ctx));
        return this.expiring.matchingIds(ctx, days, filter as ListFilter | undefined, limit);
    }

    async inspect(
        ctx: RequestContext,
        targetId: string,
        parameters: BulkParameters,
    ): Promise<BulkRecordVerdict> {
        const contract = await this.find(ctx, targetId);
        if (!contract) return skip('not_found', 'Contract not found', null);
        const label = contract.number;
        const counterparty = await this.counterparties.findOneVisible(ctx, contract.counterpartyId);
        if (!counterparty || !(await isCounterpartyWritable(this.accessScope, ctx, counterparty))) {
            return skip('out_of_scope', 'Outside your scope', label);
        }
        if (!contract.isActive) return skip('terminated', 'The contract is terminated', label);
        if (!contract.validTo) return skip('no_term', 'The contract has no term to extend', label);
        try {
            renewalTerm(
                contract.validTo,
                parameters as RenewalRequest,
                await this.settings.maxTermMonths(ctx),
            );
        } catch (e) {
            if (e instanceof RenewalRefusedError) return skip(e.code, e.message, label);
            throw e;
        }
        return { outcome: 'applied', reasonCode: null, message: null, label };
    }

    async apply(
        ctx: RequestContext,
        targetId: string,
        parameters: BulkParameters,
        _input: BulkParameters | null,
        batchUuid?: string,
    ): Promise<BulkRecordVerdict> {
        const contract = await this.find(ctx, targetId);
        if (!contract) return skip('not_found', 'Contract not found', null);
        const label = contract.number;
        try {
            await this.renewal.renew(
                ctx,
                contract.id,
                parameters as RenewalRequest,
                batchUuid ?? null,
            );
            return { outcome: 'applied', reasonCode: null, message: null, label };
        } catch (e) {
            if (e instanceof RenewalRefusedError) {
                return skip(e.code === 'not_found' ? 'out_of_scope' : e.code, e.message, label);
            }
            if (e instanceof ForbiddenError)
                return skip('out_of_scope', 'Outside your scope', label);
            throw e;
        }
    }

    async visibleTargets(ctx: RequestContext, targetIds: string[]): Promise<Set<string>> {
        const numeric = [...new Set(targetIds.filter(id => /^\d+$/.test(id)))];
        if (numeric.length === 0) return new Set();
        const visible = this.connection
            .getRepository(ctx, Counterparty)
            .createQueryBuilder('c')
            .select('c.id::text');
        await applyCounterpartyVisibilityScope(this.accessScope, ctx, visible);
        const qb = this.connection
            .getRepository(ctx, Contract)
            .createQueryBuilder('k')
            .select('k.id', 'id')
            .where('k.id IN (:...ids)', { ids: numeric.map(Number) })
            .andWhere(`k."counterpartyId" IN (${visible.getQuery()})`)
            .setParameters(visible.getParameters());
        const rows = await getRawManyBounded<{ id: number }>(qb, numeric.length);
        return new Set(rows.map(r => String(r.id)));
    }

    private find(ctx: RequestContext, targetId: string): Promise<Contract | null> {
        if (!/^\d+$/.test(targetId)) return Promise.resolve(null);
        return this.connection
            .getRepository(ctx, Contract)
            .findOne({ where: { id: Number(targetId) } });
    }
}
