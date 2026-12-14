import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { clampTake, getPageAndCount, type ListFilter, type ListSort } from 'shared';
import { Brackets, In } from 'typeorm';

import {
    POLICY_NUMBER_SQL,
    applyPolicyFilter,
    applyPolicySort,
} from './commercial-policy-list-query';
import { CommercialPolicyVersion } from './entities/commercial-policy-version.entity';
import { CommercialPolicy } from './entities/commercial-policy.entity';
import { enforcementOf, type EnforcementState } from './policy-enforcement';
import type { PolicyKind } from './types';

export interface PolicyListOptions {
    take?: number | null;
    skip?: number | null;
    search?: string | null;
    filter?: ListFilter;
    sort?: ListSort;
}

export type PolicyVersionView = CommercialPolicyVersion & {
    policyUuid: string;
    number: string;
    kind: PolicyKind;
    enforcement: EnforcementState;
};

export interface PolicyView {
    uuid: string;
    number: string;
    kind: PolicyKind;
    versions: PolicyVersionView[];
}

const viewOf = (v: CommercialPolicyVersion, p: CommercialPolicy): PolicyVersionView =>
    Object.assign(v, {
        policyUuid: p.uuid,
        number: p.number,
        kind: p.kind,
        enforcement: enforcementOf(p.kind, v.rules),
    });

@Injectable()
export class CommercialPolicyQueryService {
    constructor(private readonly connection: TransactionalConnection) {}

    async list(
        ctx: RequestContext,
        kind: PolicyKind,
        options: PolicyListOptions = {},
    ): Promise<{ items: PolicyVersionView[]; totalItems: number }> {
        const qb = this.connection
            .getRepository(ctx, CommercialPolicyVersion)
            .createQueryBuilder('version')
            .where(
                'version.policyId IN (SELECT p."id" FROM "commercial_policy" p WHERE p."kind" = :kind)',
                { kind },
            );
        const search = options.search?.trim();
        if (search) {
            const term = `%${search.replace(/[\\%_]/g, '\\$&')}%`;
            qb.andWhere(
                new Brackets(w =>
                    w
                        .where('"version"."name" ILIKE :term', { term })
                        .orWhere(`${POLICY_NUMBER_SQL} ILIKE :term`, { term }),
                ),
            );
        }
        applyPolicyFilter(qb, options.filter);
        applyPolicySort(qb, options.sort);
        const page = await getPageAndCount(qb, clampTake(options.take ?? 20), options.skip);
        const policies = await this.connection.getRepository(ctx, CommercialPolicy).find({
            where: { id: In(page.items.map(v => v.policyId)) },
        });
        const byId = new Map(policies.map(p => [Number(p.id), p]));
        return {
            items: page.items.map(v => viewOf(v, byId.get(v.policyId)!)),
            totalItems: page.totalItems,
        };
    }

    async byUuid(ctx: RequestContext, uuid: string): Promise<PolicyView | null> {
        const policy = await this.connection
            .getRepository(ctx, CommercialPolicy)
            .findOne({ where: { uuid } });
        if (!policy) return null;
        // unbounded-ok: one row per edit of one policy
        const versions = await this.connection
            .getRepository(ctx, CommercialPolicyVersion)
            .find({ where: { policyId: Number(policy.id) }, order: { version: 'DESC' } });
        return {
            uuid: policy.uuid,
            number: policy.number,
            kind: policy.kind,
            versions: versions.map(v => viewOf(v, policy)),
        };
    }
}
