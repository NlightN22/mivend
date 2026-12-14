import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { NumberingService } from '@mivend/plugin-numbering';
import { assertValidCommitment, sumDecimals } from '@mivend/plugin-counterparty';
import { withAggregateLock } from 'shared';

import { PartnerCommitment } from '../entities/partner-commitment.entity';
import { isUnderDistributed } from './partner-commitment-distribution';
import { PartnerCommitmentAccessService } from './partner-commitment-access.service';
import { PartnerCommitmentError } from './partner-commitment-errors';
import { PartnerCommitmentMaterializeService } from './partner-commitment-materialize.service';
import { PartnerCommitmentScopeService } from './partner-commitment-scope.service';
import { PartnerCommitmentStoreService } from './partner-commitment-store.service';
import { PartnerCommitmentTreeService, storedInput } from './partner-commitment-tree.service';
import {
    cleanScope,
    commitmentLockKey,
    commitmentSetLockKey,
    MAX_PARTNER_COMMITMENTS,
    type DistributionInput,
    type PartnerCommitmentCreateInput,
    type PartnerCommitmentUpdateInput,
} from './partner-commitment.types';

const CURRENCY = /^[A-Z]{3}$/;

// Every write runs under partner-commitment:<id> (then contract locks), checks the version and keeps an
// effective commitment fully distributed.
@Injectable()
export class PartnerCommitmentService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly numbering: NumberingService,
        private readonly access: PartnerCommitmentAccessService,
        private readonly scopes: PartnerCommitmentScopeService,
        private readonly tree: PartnerCommitmentTreeService,
        private readonly store: PartnerCommitmentStoreService,
        private readonly materialize: PartnerCommitmentMaterializeService,
    ) {}

    async create(
        ctx: RequestContext,
        input: PartnerCommitmentCreateInput,
    ): Promise<PartnerCommitment> {
        const partnerId = Number(input.partnerId);
        await this.access.assertPartnerWritable(ctx, partnerId);
        return withAggregateLock(
            this.connection,
            ctx,
            commitmentSetLockKey(partnerId),
            async tx => {
                // A merge may have retired the partner while this waited.
                await this.access.assertPartnerWritable(tx, partnerId);
                const repo = this.connection.getRepository(tx, PartnerCommitment);
                if ((await repo.count({ where: { partnerId } })) >= MAX_PARTNER_COMMITMENTS)
                    throw new PartnerCommitmentError('tooMany');
                const header = new PartnerCommitment({
                    ...cleanScope(input),
                    partnerId,
                    kind: input.kind,
                    currency: input.kind === 'amount' ? (input.currency ?? null) : null,
                    target: input.target,
                    mode: input.mode,
                    validFrom: input.validFrom,
                    validTo: input.validTo,
                    status: 'draft',
                    version: 1,
                });
                await this.assertHeader(tx, header);
                header.target = sumDecimals([header.target]);
                header.number = await this.numbering.next(tx, 'partner-commitment');
                return repo.save(header);
            },
        );
    }

    update(ctx: RequestContext, input: PartnerCommitmentUpdateInput): Promise<PartnerCommitment> {
        return this.locked(ctx, input.id, input.expectedVersion, async (tx, header) => {
            const before = { ...header };
            Object.assign(header, {
                ...cleanScope({
                    scope: input.scope ?? header.scope,
                    brandManufacturerId: input.brandManufacturerId ?? header.brandManufacturerId,
                    productCategoryId: input.productCategoryId ?? header.productCategoryId,
                }),
                target: input.target ?? header.target,
                mode: input.mode ?? header.mode,
                validFrom: input.validFrom ?? header.validFrom,
                validTo: input.validTo ?? header.validTo,
            });
            const effective = header.status === 'effective';
            const moved = (
                ['scope', 'brandManufacturerId', 'productCategoryId', 'mode'] as const
            ).some(key => before[key] !== header[key]);
            if (
                effective &&
                (moved ||
                    before.validFrom !== header.validFrom ||
                    before.validTo !== header.validTo)
            )
                throw new PartnerCommitmentError('onlyTarget');
            await this.assertHeader(tx, header);
            header.target = sumDecimals([header.target]);
            const rows = await this.tree.rows(tx, Number(header.id));
            const plan = await this.tree.plan(tx, header, storedInput(rows), rows);
            if (effective && isUnderDistributed(header.target, plan))
                throw new PartnerCommitmentError('under');
        });
    }

    saveDistribution(ctx: RequestContext, input: DistributionInput): Promise<PartnerCommitment> {
        return this.locked(ctx, input.id, input.expectedVersion, async (tx, header) => {
            const rows = await this.tree.rows(tx, Number(header.id));
            await this.access.assertWholeTree(tx, header.partnerId, [
                ...rows.map(row => row.counterpartyId),
                ...input.parts.map(part => Number(part.counterpartyId)),
            ]);
            const plan = await this.tree.plan(tx, header, input.parts, rows);
            const effective = header.status === 'effective';
            if (effective && isUnderDistributed(header.target, plan))
                throw new PartnerCommitmentError('under');
            const { kept, removed } = await this.store.replace(tx, Number(header.id), plan, rows);
            if (effective) await this.materialize.sync(tx, header, kept, removed, input.reason);
        });
    }

    activate(
        ctx: RequestContext,
        id: string,
        expectedVersion: number,
        reason: string | null | undefined,
    ): Promise<PartnerCommitment> {
        return this.locked(ctx, id, expectedVersion, async (tx, header) => {
            if (header.status !== 'draft') throw new PartnerCommitmentError('notDraft');
            const rows = await this.tree.rows(tx, Number(header.id));
            await this.access.assertWholeTree(
                tx,
                header.partnerId,
                rows.map(row => row.counterpartyId),
            );
            const plan = await this.tree.plan(tx, header, storedInput(rows), rows);
            if (isUnderDistributed(header.target, plan)) throw new PartnerCommitmentError('under');
            header.status = 'effective';
            await this.materialize.sync(tx, header, rows, [], reason);
        });
    }

    cancel(
        ctx: RequestContext,
        id: string,
        expectedVersion: number,
        reason: string | null | undefined,
    ): Promise<PartnerCommitment> {
        return this.locked(ctx, id, expectedVersion, async (tx, header) => {
            const rows = await this.tree.rows(tx, Number(header.id));
            await this.access.assertWholeTree(
                tx,
                header.partnerId,
                rows.map(row => row.counterpartyId),
            );
            if (header.status === 'effective')
                await this.materialize.sync(tx, header, [], rows, reason);
            header.status = 'cancelled';
        });
    }

    private async locked(
        ctx: RequestContext,
        id: string,
        expectedVersion: number,
        work: (tx: RequestContext, header: PartnerCommitment) => Promise<void>,
    ): Promise<PartnerCommitment> {
        const visible = await this.access.readable(ctx, Number(id));
        if (!visible) throw new PartnerCommitmentError('notFound');
        await this.access.assertPartnerWritable(ctx, visible.partnerId);
        return withAggregateLock(
            this.connection,
            ctx,
            commitmentLockKey(Number(visible.id)),
            async tx => {
                const repo = this.connection.getRepository(tx, PartnerCommitment);
                const header = await repo.findOne({ where: { id: visible.id } });
                if (!header) throw new PartnerCommitmentError('notFound');
                if (header.version !== expectedVersion) throw new PartnerCommitmentError('changed');
                if (header.status === 'cancelled') throw new PartnerCommitmentError('cancelled');
                await work(tx, header);
                header.version += 1;
                return repo.save(header);
            },
        );
    }

    private async assertHeader(ctx: RequestContext, header: PartnerCommitment): Promise<void> {
        if (!header.validFrom || !header.validTo)
            throw new UserInputError('The commitment period is required');
        assertValidCommitment(
            {
                ...cleanScope(header),
                kind: header.kind,
                mode: header.mode,
                target: header.target,
                validFrom: header.validFrom,
                validTo: header.validTo,
            },
            { validFrom: header.validFrom, validTo: header.validTo },
        );
        if (header.kind === 'amount' && !CURRENCY.test(header.currency ?? ''))
            throw new PartnerCommitmentError('currency');
        await this.scopes.assertNarrower(ctx, { scope: 'contract' }, header);
    }
}
