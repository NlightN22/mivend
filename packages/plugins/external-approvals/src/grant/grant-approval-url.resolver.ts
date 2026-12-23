import { Inject } from '@nestjs/common';
import { Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { Ctx, RequestContext, TransactionalConnection } from '@vendure/core';
import { gql } from 'graphql-tag';
import { ctxQueryBounded } from 'shared';

import { approvalCardUrl } from '../list/approval-card-url';
import { EXTERNAL_APPROVALS_OPTIONS } from '../types';
import type { ExternalApprovalsOptions } from '../types';

export const grantApprovalUrlSchema = gql`
    extend type DiscountRegistryEntry {
        "Card of the grant approval in the approvals service; null until the service has answered."
        approvalUrl: String
    }
    extend type MarketingActivity {
        "Card of the grant approval in the approvals service; null until the service has answered."
        approvalUrl: String
    }
`;

const LATEST_BY_REQUEST = `SELECT "approvalId" FROM external_grant_approval_request
    WHERE component = 'grant' AND "approvalId" IS NOT NULL AND "grantRequestId" = `;

// Reachable only through an entry or activity the caller already reads under its own scope.
class GrantApprovalUrl {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly options: ExternalApprovalsOptions,
    ) {}

    async byRequest(ctx: RequestContext, sql: string, id: unknown): Promise<string | null> {
        const [row] = await ctxQueryBounded<{ approvalId: string }>(
            this.connection,
            ctx,
            `${sql} ORDER BY "documentVersion" DESC`,
            [id],
            1,
        );
        return approvalCardUrl(this.options.baseUrl, row?.approvalId);
    }
}

@Resolver('DiscountRegistryEntry')
export class RegistryEntryApprovalUrlResolver {
    private readonly url: GrantApprovalUrl;

    constructor(
        connection: TransactionalConnection,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) options: ExternalApprovalsOptions,
    ) {
        this.url = new GrantApprovalUrl(connection, options);
    }

    @ResolveField()
    approvalUrl(
        @Ctx() ctx: RequestContext,
        @Parent() entry: { grantRequestId: string | null },
    ): Promise<string | null> | null {
        if (!entry.grantRequestId) return null;
        return this.url.byRequest(ctx, `${LATEST_BY_REQUEST}$1::int`, entry.grantRequestId);
    }
}

@Resolver('MarketingActivity')
export class ActivityApprovalUrlResolver {
    private readonly url: GrantApprovalUrl;

    constructor(
        connection: TransactionalConnection,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) options: ExternalApprovalsOptions,
    ) {
        this.url = new GrantApprovalUrl(connection, options);
    }

    @ResolveField()
    approvalUrl(
        @Ctx() ctx: RequestContext,
        @Parent() activity: { registryEntryId: number | string },
    ): Promise<string | null> {
        return this.url.byRequest(
            ctx,
            `${LATEST_BY_REQUEST}(SELECT "grantRequestId"::int FROM discount_registry_entry WHERE id = $1::int)`,
            activity.registryEntryId,
        );
    }
}
