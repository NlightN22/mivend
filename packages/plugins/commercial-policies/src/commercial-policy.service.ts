import { findBounded } from 'shared';
import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { NumberingService } from '@mivend/plugin-numbering';
import { withAggregateLock } from 'shared';
import type { Repository } from 'typeorm';

import { CommercialPolicyError } from './commercial-policy-error';
import { CommercialPolicyVersion } from './entities/commercial-policy-version.entity';
import { CommercialPolicy } from './entities/commercial-policy.entity';
import { PolicyScopeAccess } from './policy-scope-access';
import { resolveScope } from './policy-scope-resolve';
import { cleanRules, validatePolicyDraft, type PolicyDraft } from './policy-validate';
import type { PolicyKind, PolicyScope } from './types';

export interface SavePolicyInput extends PolicyDraft {
    uuid?: string | null;
    kind: PolicyKind;
    expectedRevision?: number | null;
}

type DraftValues = Pick<
    CommercialPolicyVersion,
    'name' | 'validFrom' | 'validTo' | 'precedence' | 'rules' | 'scope'
>;

export const today = (): string => new Date().toISOString().slice(0, 10);

const lockKey = (uuid: string): string => `commercial-policy:${uuid}`;

// Every write to one policy runs under its lock, and a row that left draft is never edited again.
@Injectable()
export class CommercialPolicyService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly numbering: NumberingService,
        private readonly scopeAccess: PolicyScopeAccess,
    ) {}

    async saveDraft(
        ctx: RequestContext,
        input: SavePolicyInput,
        userId: number | null,
    ): Promise<string> {
        const issues = validatePolicyDraft(input.kind, input);
        if (issues.length > 0) throw new CommercialPolicyError('INVALID', issues);
        if (!input.uuid) {
            return this.connection.withTransaction(ctx, async txCtx => {
                const values = await this.valuesOf(txCtx, input);
                const policy = await this.policies(txCtx).save(
                    new CommercialPolicy({
                        kind: input.kind,
                        number: await this.numbering.next(txCtx, 'commercial-policy'),
                        createdByUserId: userId,
                    }),
                );
                await this.versions(txCtx).save(
                    new CommercialPolicyVersion({
                        ...values,
                        policyId: Number(policy.id),
                        version: 1,
                    }),
                );
                return policy.uuid;
            });
        }
        const uuid = input.uuid;
        return withAggregateLock(this.connection, ctx, lockKey(uuid), async txCtx => {
            const policy = await this.policy(txCtx, uuid);
            if (policy.kind !== input.kind) throw new CommercialPolicyError('NOT_FOUND');
            const all = await this.versionsOf(txCtx, policy);
            const draft = all.find(v => v.status === 'draft');
            const expected = input.expectedRevision ?? null;
            // A null revision states "there is no draft yet"; anything else must name the draft it edits.
            if ((draft ? draft.revision : null) !== expected) {
                throw new CommercialPolicyError('STALE');
            }
            const latest = [...all].sort((a, b) => b.version - a.version)[0];
            const values = await this.valuesOf(txCtx, input, (draft ?? latest)?.scope);
            if (draft) {
                await this.versions(txCtx).save(
                    Object.assign(draft, values, { revision: draft.revision + 1 }),
                );
            } else {
                await this.versions(txCtx).save(
                    new CommercialPolicyVersion({
                        ...values,
                        policyId: Number(policy.id),
                        version: Math.max(0, ...all.map(v => v.version)) + 1,
                    }),
                );
            }
            return uuid;
        });
    }

    private async valuesOf(
        ctx: RequestContext,
        input: SavePolicyInput,
        saved?: PolicyScope,
    ): Promise<DraftValues> {
        await this.scopeAccess.assertMaySave(ctx, input.scope, saved);
        return {
            name: input.name.trim(),
            validFrom: input.validFrom,
            validTo: input.validTo,
            precedence: input.precedence,
            rules: cleanRules(input.kind, input.rules),
            scope: await resolveScope(this.connection, ctx, input.scope),
        };
    }

    // Publishing replaces the published version at once.
    async publish(
        ctx: RequestContext,
        uuid: string,
        expectedRevision: number,
        userId: number | null,
    ): Promise<string> {
        return withAggregateLock(this.connection, ctx, lockKey(uuid), async txCtx => {
            const all = await this.versionsOf(txCtx, await this.policy(txCtx, uuid));
            const draft = all.find(v => v.status === 'draft');
            if (!draft) throw new CommercialPolicyError('NO_DRAFT');
            if (draft.revision !== expectedRevision) throw new CommercialPolicyError('STALE');
            if (draft.validTo < today()) throw new CommercialPolicyError('PERIOD_OVER');
            const published = all.find(v => v.status === 'published');
            if (published) await this.retireRow(txCtx, published, userId);
            await this.versions(txCtx).save(
                Object.assign(draft, {
                    status: 'published',
                    publishedAt: new Date(),
                    publishedByUserId: userId,
                }),
            );
            return uuid;
        });
    }

    async retire(ctx: RequestContext, uuid: string, userId: number | null): Promise<string> {
        return withAggregateLock(this.connection, ctx, lockKey(uuid), async txCtx => {
            const all = await this.versionsOf(txCtx, await this.policy(txCtx, uuid));
            const published = all.find(v => v.status === 'published');
            if (!published) throw new CommercialPolicyError('NOT_PUBLISHED');
            await this.retireRow(txCtx, published, userId);
            return uuid;
        });
    }

    private async retireRow(
        ctx: RequestContext,
        row: CommercialPolicyVersion,
        userId: number | null,
    ): Promise<void> {
        await this.versions(ctx).save(
            Object.assign(row, {
                status: 'retired',
                retiredAt: new Date(),
                retiredByUserId: userId,
            }),
        );
    }

    private async policy(ctx: RequestContext, uuid: string): Promise<CommercialPolicy> {
        const policy = await this.policies(ctx).findOne({ where: { uuid } });
        if (!policy) throw new CommercialPolicyError('NOT_FOUND');
        return policy;
    }

    private versionsOf(
        ctx: RequestContext,
        policy: CommercialPolicy,
    ): Promise<CommercialPolicyVersion[]> {
        return findBounded(this.versions(ctx), { where: { policyId: Number(policy.id) } });
    }

    private policies(ctx: RequestContext): Repository<CommercialPolicy> {
        return this.connection.getRepository(ctx, CommercialPolicy);
    }

    private versions(ctx: RequestContext): Repository<CommercialPolicyVersion> {
        return this.connection.getRepository(ctx, CommercialPolicyVersion);
    }
}
