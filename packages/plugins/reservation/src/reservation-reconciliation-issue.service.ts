import { Injectable } from '@nestjs/common';
import { getPageAndCount } from 'shared';
import { PaginatedList, RequestContext, TransactionalConnection } from '@vendure/core';
import { NotificationSender } from '@mivend/plugin-notification';

import { RESERVATION_NOTIFICATION_TYPES } from './notification-types';
import { AccessScopeService } from '@mivend/plugin-access-control';
import {
    ORDER_TRADING_POINT_ALIAS,
    orderBranchClause,
    orderTradingPointJoinSql,
} from '@mivend/plugin-erp-order';
import { Counterparty } from '@mivend/plugin-counterparty';
import { IsNull } from 'typeorm';

import { ReservationReconciliationIssue } from './entities/reservation-reconciliation-issue.entity';

const OPEN_ISSUES_MAX_TAKE = 100;

export interface OpenReservationReconciliationIssueListOptions {
    take?: number;
    skip?: number;
}

// Report only: a human resolves the drift, so no automatic resolution happens here.
@Injectable()
export class ReservationReconciliationIssueService {
    constructor(
        private connection: TransactionalConnection,
        private notificationSender: NotificationSender,
        private accessScopeService: AccessScopeService,
    ) {}

    async reportQuantityMismatch(
        ctx: RequestContext,
        details: {
            orderId: string;
            productVariantId: string;
            localQuantity: number;
            erpQuantity: number;
            orderEntityId: string;
        },
    ): Promise<ReservationReconciliationIssue> {
        return this.save(ctx, {
            issueType: 'QUANTITY_MISMATCH',
            orderId: details.orderId,
            productVariantId: details.productVariantId,
            localQuantity: details.localQuantity,
            erpQuantity: details.erpQuantity,
            externalProductId: null,
            orderEntityId: details.orderEntityId,
        });
    }

    // An unresolvable productId->ProductVariant mapping must not look like 'ERP not confirmed yet';
    // otherwise release blocks forever with no escalation, so it gets its own issue type.
    async reportUnresolvedProductMapping(
        ctx: RequestContext,
        details: {
            orderId: string;
            externalProductId: string;
            orderEntityId: string;
        },
    ): Promise<ReservationReconciliationIssue> {
        return this.save(ctx, {
            issueType: 'UNRESOLVED_PRODUCT_MAPPING',
            orderId: details.orderId,
            productVariantId: null,
            localQuantity: null,
            erpQuantity: null,
            externalProductId: details.externalProductId,
            orderEntityId: details.orderEntityId,
        });
    }

    // Must mirror OrderVisibilityService.buildVisibleOrdersQuery or branch managers see every branch.
    // Joins raw `order` table for counterpartyId: ReservationReconciliationIssue has no Order relation.
    async findOpen(
        ctx: RequestContext,
        options?: OpenReservationReconciliationIssueListOptions,
    ): Promise<PaginatedList<ReservationReconciliationIssue>> {
        const take = Math.min(options?.take ?? 20, OPEN_ISSUES_MAX_TAKE);
        const skip = options?.skip ?? 0;

        const scope = await this.accessScopeService.resolveOrderScope(ctx);
        const qb = this.connection
            .getRepository(ctx, ReservationReconciliationIssue)
            .createQueryBuilder('issue')
            .where('issue.status = :status', { status: 'open' });

        if (scope.kind !== 'all') {
            qb.leftJoin(
                'order',
                'o',
                `o.id = CASE WHEN issue."orderId" ~ '^[1-9][0-9]{0,8}$' THEN issue."orderId"::int END`,
            ).leftJoin(
                Counterparty,
                'counterparty',
                'o."customFieldsCounterpartyid" = counterparty.id::text',
            );
            if (scope.kind === 'own') {
                this.accessScopeService.applyOwnCounterpartyFilter(qb, 'counterparty', scope);
            } else {
                qb.leftJoin(
                    'trading_point',
                    ORDER_TRADING_POINT_ALIAS,
                    orderTradingPointJoinSql('o'),
                );
                const branch = orderBranchClause('counterparty', scope.branchId ?? null);
                const managers = this.accessScopeService.managerClause(
                    scope,
                    'counterparty',
                    'visibleManagerIds',
                    true,
                );
                qb.andWhere(`(${branch.sql}${managers ? ` OR ${managers.sql}` : ''})`, {
                    ...branch.params,
                    ...managers?.params,
                });
            }
        }

        qb.orderBy('issue.detectedAt', 'DESC').addOrderBy('issue.id', 'DESC');
        return getPageAndCount(qb, take, skip);
    }

    private async save(
        ctx: RequestContext,
        fields: Pick<
            ReservationReconciliationIssue,
            | 'issueType'
            | 'orderId'
            | 'productVariantId'
            | 'localQuantity'
            | 'erpQuantity'
            | 'externalProductId'
            | 'orderEntityId'
        >,
    ): Promise<ReservationReconciliationIssue> {
        const repo = this.connection.getRepository(ctx, ReservationReconciliationIssue);

        // Handler is not atomic: a retry after a partial failure re-runs it and would duplicate the issue.
        // Dedupe only against open issues; a resolved match is a new, distinct occurrence.
        const existing = await repo.findOne({
            where: {
                issueType: fields.issueType,
                orderId: fields.orderId,
                productVariantId: fields.productVariantId ?? IsNull(),
                externalProductId: fields.externalProductId ?? IsNull(),
                status: 'open',
            },
        });
        if (existing) {
            return existing;
        }

        const saved = await repo.save(
            repo.create({
                ...fields,
                detectedAt: new Date(),
                status: 'open',
                resolution: null,
            }),
        );

        // Runs from an inbox handler with no signed-in admin, so getCurrentAdministrator returns null.
        // Hence broadcast to every administrator rather than skipping the notification.
        await this.notificationSender.send(ctx, {
            recipientType: 'administrator-broadcast',
            kind: 'warning',
            sourceType: RESERVATION_NOTIFICATION_TYPES.reconciliation,
            // Dedupe on the same key as save()'s `existing` lookup, not saved.id: a repeat must update
            // the one open notification, not create another.
            sourceId: `${fields.issueType}:${fields.orderId}:${fields.productVariantId ?? ''}:${fields.externalProductId ?? ''}`,
            orderId: fields.orderId,
            title: 'Reservation/ERP drift detected',
            message: `${fields.issueType} for order ${fields.orderId}`,
        });

        return saved;
    }
}
