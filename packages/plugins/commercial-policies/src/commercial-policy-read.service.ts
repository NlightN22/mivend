import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import { today } from './commercial-policy.service';
import {
    NO_PRICE_RULES,
    priceRulesFor,
    scopeMatches,
    type ActivePolicy,
    type PriceRules,
    type SubjectFacts,
} from './policy-apply';
import { enforcementOf } from './policy-enforcement';

export interface PolicySubject {
    counterpartyId: number | string | null;
    facetValues: ReadonlyArray<{ facetCode: string; valueCode: string }>;
    at?: string;
}

interface Memo {
    get<T>(key: string, load: () => Promise<T>): Promise<T>;
}

type Parties = Pick<SubjectFacts, 'groupIds' | 'partnerUuids'>;

const NO_PARTIES: Parties = { groupIds: new Set(), partnerUuids: new Set() };

// The one read of published policies for documents and the price path.
@Injectable()
export class CommercialPolicyReadService {
    constructor(private readonly connection: TransactionalConnection) {}

    // Published policies of the day whose scope covers the subject, applied by the price path or not.
    async activeFor(
        ctx: RequestContext,
        subject: PolicySubject,
        memo?: Memo,
    ): Promise<ActivePolicy[]> {
        const policies = await this.published(ctx, subject.at ?? today(), memo);
        if (policies.length === 0) return [];
        const facts = await this.facts(ctx, subject, policies, memo);
        return policies.filter(p => scopeMatches(p.scope, facts));
    }

    async priceRules(
        ctx: RequestContext,
        subject: PolicySubject,
        memo?: Memo,
    ): Promise<PriceRules> {
        const policies = (await this.published(ctx, subject.at ?? today(), memo)).filter(
            p => enforcementOf(p.kind, p.rules) === 'applied',
        );
        if (policies.length === 0) return NO_PRICE_RULES;
        return priceRulesFor(policies, await this.facts(ctx, subject, policies, memo));
    }

    private published(ctx: RequestContext, at: string, memo?: Memo): Promise<ActivePolicy[]> {
        return this.cached(memo, `cpol:${at}`, () =>
            // unbounded-ok: published policies are a handful of administrator-made settings
            ctxQuery<ActivePolicy[]>(
                this.connection,
                ctx,
                `SELECT p.uuid, p.number, p.kind, v.version, v.precedence, v."publishedAt", v.scope, v.rules
                   FROM commercial_policy_version v
                   JOIN commercial_policy p ON p.id = v."policyId"
                  WHERE v.status = 'published' AND v."validFrom" <= $1 AND v."validTo" >= $1`,
                [at],
            ),
        );
    }

    private async facts(
        ctx: RequestContext,
        subject: PolicySubject,
        policies: ActivePolicy[],
        memo?: Memo,
    ): Promise<SubjectFacts> {
        const needsParties = policies.some(p => p.scope.customers.kind !== 'all');
        const id = subject.counterpartyId;
        const parties =
            needsParties && id !== null
                ? await this.cached(memo, `cpol-cp:${String(id)}`, () =>
                      this.parties(ctx, Number(id)),
                  )
                : NO_PARTIES;
        return { ...parties, facetValues: subject.facetValues };
    }

    private async parties(ctx: RequestContext, counterpartyId: number): Promise<Parties> {
        // unbounded-ok: one group and its ancestors
        const groups = await ctxQuery<Array<{ gid: string }>>(
            this.connection,
            ctx,
            `WITH RECURSIVE up(gid) AS (
                SELECT CAST("erpGroupLabel" AS text) FROM counterparty
                 WHERE id = $1 AND "erpGroupLabel" <> ''
                UNION
                SELECT CAST(g."parentId" AS text) FROM up JOIN counterparty_group_erp g ON g."erpId" = up.gid
                 WHERE g."parentId" <> '')
             SELECT gid FROM up`,
            [counterpartyId],
        );
        // unbounded-ok: the live partner link of one counterparty
        const partners = await ctxQuery<Array<{ uuid: string }>>(
            this.connection,
            ctx,
            `SELECT CAST(p.uuid AS text) AS uuid FROM partner_counterparty l
               JOIN partner p ON p.id = l."partnerId" AND p."retiredIntoPartnerId" IS NULL
              WHERE l."counterpartyId" = $1 AND l."validFrom" <= CURRENT_DATE
                AND (l."validTo" IS NULL OR l."validTo" > CURRENT_DATE)`,
            [counterpartyId],
        );
        return {
            groupIds: new Set(groups.map(g => g.gid)),
            partnerUuids: new Set(partners.map(p => p.uuid)),
        };
    }

    private cached<T>(memo: Memo | undefined, key: string, load: () => Promise<T>): Promise<T> {
        return memo ? memo.get(key, load) : load();
    }
}
