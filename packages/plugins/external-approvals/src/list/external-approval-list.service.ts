import { Inject, Injectable } from '@nestjs/common';
import { Permission, RequestContext, TransactionalConnection } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import { OrderVisibilityService } from '@mivend/plugin-erp-order';
import { SalesPlanPartVisibilityService } from '@mivend/plugin-sales-planning';
import { clampSkip, clampTake, getRawManyBounded, KEYSET_CEILING } from 'shared';
import type { SelectQueryBuilder } from 'typeorm';

import { ExternalApprovalRequest } from '../entities/external-approval-request.entity';
import { EXTERNAL_APPROVALS_OPTIONS } from '../types';
import type { ExternalApprovalsOptions } from '../types';
import { isRejectedBodyStatus } from '../response-mapping';
import { approvalCardUrl } from './approval-card-url';
import {
    applyListFilter,
    applyListSort,
    type ExternalApprovalFilter,
    type ExternalApprovalSort,
} from './external-approval-list-query';
import { APPROVAL_UNION_SQL } from './external-approval-list.sql';

export interface ExternalApprovalListOptions {
    take?: number | null;
    skip?: number | null;
    filter?: ExternalApprovalFilter | null;
    sort?: ExternalApprovalSort | null;
}

export interface ExternalApprovalListItem {
    id: string;
    type: string;
    documentId: string | null;
    documentNumber: string | null;
    subject: string | null;
    requestNumber: string | null;
    createdAt: Date;
    state: string;
    httpStatus: number | null;
    approvalUrl: string | null;
    failureKind: 'rejected-body' | 'retrying' | null;
    creditTriggers: string[] | null;
    approvalType: string | null;
}

type Row = Omit<ExternalApprovalListItem, 'id' | 'approvalUrl' | 'failureKind'> & {
    uuid: string;
    approvalId: string | null;
};

// Order and reservation term rows follow the caller's order scope, plan rows their anchor line's sales plan scope; each kind also needs its read right.
@Injectable()
export class ExternalApprovalListService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly orders: OrderVisibilityService,
        private readonly plans: SalesPlanPartVisibilityService,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    async list(
        ctx: RequestContext,
        options: ExternalApprovalListOptions | null | undefined,
    ): Promise<{ items: ExternalApprovalListItem[]; totalItems: number }> {
        const qb = this.connection
            .getRepository(ctx, ExternalApprovalRequest)
            .manager.createQueryBuilder()
            .from(APPROVAL_UNION_SQL, 'r');
        applyListFilter(qb, options?.filter ?? undefined);
        await this.applyScope(ctx, qb);
        const take = clampTake(options?.take ?? undefined);
        const count = await qb.clone().select('COUNT(*)', 'total').getRawOne<{ total: string }>();
        const totalItems = Number(count?.total ?? 0);
        if (take === 0) return { items: [], totalItems };
        applyListSort(qb, options?.sort ?? undefined);
        const rows = await qb
            .select([
                'r."type" AS "type"',
                'r."uuid" AS "uuid"',
                'r."documentId" AS "documentId"',
                'r."documentNumber" AS "documentNumber"',
                'r."subject" AS "subject"',
                'r."requestNumber" AS "requestNumber"',
                'r."createdAt" AS "createdAt"',
                'r."state" AS "state"',
                'r."approvalId" AS "approvalId"',
                'r."httpStatus" AS "httpStatus"',
                'r."creditTriggers" AS "creditTriggers"',
                'r."approvalType" AS "approvalType"',
            ])
            .offset(clampSkip(options?.skip ?? undefined))
            .limit(take)
            .getRawMany<Row & { approvalId: string | null }>();
        return {
            items: rows.map(({ uuid, approvalId, ...row }) => ({
                ...row,
                id: uuid,
                approvalUrl: approvalCardUrl(this.options.baseUrl, approvalId),
                failureKind:
                    row.state !== 'failed'
                        ? null
                        : isRejectedBodyStatus(row.httpStatus)
                          ? ('rejected-body' as const)
                          : ('retrying' as const),
            })),
            totalItems,
        };
    }

    private async applyScope(ctx: RequestContext, qb: SelectQueryBuilder<object>): Promise<void> {
        const parts: string[] = [];
        const params: Record<string, unknown> = {};
        if (ctx.userHasPermissions([Permission.ReadOrder])) {
            const allowed = await this.visibleDocumentIds(ctx, qb);
            if (allowed === null) parts.push(`"r"."type" IN ('order', 'reservation')`);
            else if (allowed.length > 0) {
                parts.push(
                    `("r"."type" IN ('order', 'reservation') AND "r"."documentId" = ANY(:scopeOrderIds))`,
                );
                params.scopeOrderIds = allowed;
            }
        }
        if (ctx.userHasPermissions([CustomPermission.ReadSalesPlans.Permission])) {
            const visible = await this.plans.visibleParts(ctx);
            const planTypes = `"r"."type" IN ('plan', 'plan-cancel')`;
            if (visible.wholePlanIds === null) parts.push(planTypes);
            else {
                const ors: string[] = [];
                if (visible.wholePlanIds.length > 0) {
                    ors.push('"r"."documentId" IN (:...scopePlanIds)');
                    params.scopePlanIds = visible.wholePlanIds.map(String);
                }
                if (visible.anchorLineIds.length > 0) {
                    ors.push('"r"."anchorLineId" IN (:...scopeAnchorIds)');
                    params.scopeAnchorIds = visible.anchorLineIds;
                }
                if (ors.length > 0) parts.push(`(${planTypes} AND (${ors.join(' OR ')}))`);
            }
        }
        if (ctx.userHasPermissions([CustomPermission.ManageSalesPlanKpis.Permission])) {
            parts.push(`"r"."type" = 'slice-set'`);
        }
        qb.andWhere(parts.length ? `(${parts.join(' OR ')})` : '1 = 0', params);
    }

    // The scope is checked once per request over the few candidate documents, not over every order.
    private async visibleDocumentIds(
        ctx: RequestContext,
        qb: SelectQueryBuilder<object>,
    ): Promise<string[] | null> {
        const candidates = await getRawManyBounded<{ documentId: string }>(
            qb
                .clone()
                .select('DISTINCT r."documentId"', 'documentId')
                .andWhere(`"r"."type" IN ('order', 'reservation')`),
            KEYSET_CEILING,
        );
        const visible = await this.orders.visibleIdsAmong(
            ctx,
            candidates.map(row => row.documentId),
            true,
        );
        return visible === null ? null : [...visible];
    }
}
