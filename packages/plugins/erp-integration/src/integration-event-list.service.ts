import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { Brackets, SelectQueryBuilder } from 'typeorm';

import { IntegrationInboxEvent } from './entities/integration-inbox-event.entity';
import { IntegrationOutboxEntry } from './entities/integration-outbox-entry.entity';
import { getPageAndCappedCount, listInboundErrorProviders } from 'shared';
import type { InboundErrorRow } from 'shared';
import { sanitizeErrorText } from './error-text';
import { OUTBOUND_EVENT_TYPES } from './outbound-event-types';
import type { OutboundEventType } from './outbound-event-types';
import { parsePaging } from './list-options';
import type { ListOptionsInput } from './list-options';
import { applyList } from './list-query';
import { listMergedInboundErrors } from './inbound-error-list';
import type { ListSource } from './inbound-error-list';
import { ERP_SOURCE, toInboundErrorRow } from './inbound-error-row';

export interface IntegrationEventList<T> {
    items: T[];
    totalItems: number;
    totalItemsCapped: boolean;
}

export interface OutboxProblemRow {
    id: string;
    eventId: string;
    eventType: string;
    status: string;
    retryCount: number;
    lastError: string | null;
    lastErrorAt: Date | null;
    firstFailedAt: Date | null;
    nextRetryAt: Date | null;
    createdAt: Date;
    subjectId: string | null;
}

const INBOX_FILTER_FIELDS = {
    source: `'${ERP_SOURCE}'`,
    stream: 'e.stream',
    entityId: 'e.entityId',
    status: 'e.status',
    outcome: 'e.outcome',
};
const INBOX_SORT_FIELDS = {
    stream: 'e.stream',
    entityId: 'e.entityId',
    status: 'e.status',
    updatedAt: 'e.updatedAt',
};
const OUTBOX_FILTER_FIELDS = {
    eventType: 'e.eventType',
    eventId: 'e.eventId',
    status: 'e.status',
};
const OUTBOX_SORT_FIELDS = {
    eventType: 'e.eventType',
    status: 'e.status',
    retryCount: 'e.retryCount',
    lastErrorAt: 'e.lastErrorAt',
    createdAt: 'e.createdAt',
};

// Read model for the integration-health drill-down pages. Never selects payloads.
@Injectable()
export class IntegrationEventListService {
    constructor(private readonly connection: TransactionalConnection) {}

    inboxIssuesQuery(
        ctx: RequestContext,
        options: ListOptionsInput = {},
    ): SelectQueryBuilder<IntegrationInboxEvent> {
        const qb = this.inboxIssuesBase(ctx);
        applyList(qb, options, INBOX_FILTER_FIELDS, INBOX_SORT_FIELDS, {
            column: 'e.updatedAt',
            direction: 'DESC',
        });
        return qb;
    }

    private inboxIssuesBase(ctx: RequestContext): SelectQueryBuilder<IntegrationInboxEvent> {
        return this.connection
            .getRepository(ctx, IntegrationInboxEvent)
            .createQueryBuilder('e')
            .select([
                'e.id',
                'e.stream',
                'e.entityId',
                'e.status',
                'e.attempts',
                'e.firstFailedAt',
                'e.lastError',
                'e.updatedAt',
                'e.outcome',
                'e.outcomeReason',
                'e.undecodable',
            ])
            .where(
                new Brackets(b =>
                    b
                        .where(`e.status IN ('failed', 'dependency_missing', 'replay_requested')`)
                        .orWhere(`e.outcome = 'noop'`),
                ),
            );
    }

    async listInboxIssues(
        ctx: RequestContext,
        options: ListOptionsInput = {},
    ): Promise<IntegrationEventList<InboundErrorRow>> {
        const erp: ListSource = {
            filterFields: INBOX_FILTER_FIELDS,
            sortFields: INBOX_SORT_FIELDS,
            createQuery: c => this.inboxIssuesBase(c),
            toRow: entity => toInboundErrorRow(entity as IntegrationInboxEvent),
        };
        const sources = [erp, ...listInboundErrorProviders()];
        const page = await listMergedInboundErrors(ctx, options, sources);
        for (const item of page.items) {
            item.lastError = sanitizeErrorText(item.lastError);
            item.outcomeReason = sanitizeErrorText(item.outcomeReason);
        }
        return page;
    }

    outboxProblemsQuery(
        ctx: RequestContext,
        options: ListOptionsInput = {},
    ): SelectQueryBuilder<IntegrationOutboxEntry> {
        const qb = this.connection
            .getRepository(ctx, IntegrationOutboxEntry)
            .createQueryBuilder('e')
            .where(`e.status IN ('failed', 'skipped')`);
        applyList(qb, options, OUTBOX_FILTER_FIELDS, OUTBOX_SORT_FIELDS, {
            column: 'e.createdAt',
            direction: 'DESC',
        });
        return qb;
    }

    async listOutboxProblems(
        ctx: RequestContext,
        options: ListOptionsInput = {},
    ): Promise<IntegrationEventList<OutboxProblemRow>> {
        const { skip, take } = parsePaging(options);
        const { items, ...page } = await getPageAndCappedCount(
            this.outboxProblemsQuery(ctx, options),
            take,
            skip,
        );
        return { items: items.map(toOutboxProblemRow), ...page };
    }
}

function toOutboxProblemRow(entry: IntegrationOutboxEntry): OutboxProblemRow {
    const registered = OUTBOUND_EVENT_TYPES[entry.eventType as OutboundEventType];
    const subject = registered ? entry.payload[registered.subjectKey] : undefined;
    return {
        id: String(entry.id),
        eventId: entry.eventId,
        eventType: entry.eventType,
        status: entry.status,
        retryCount: entry.retryCount,
        lastError: sanitizeErrorText(entry.lastError),
        lastErrorAt: entry.lastErrorAt,
        firstFailedAt: entry.firstFailedAt,
        nextRetryAt: entry.nextRetryAt,
        createdAt: entry.createdAt,
        subjectId: typeof subject === 'string' ? subject : null,
    };
}
