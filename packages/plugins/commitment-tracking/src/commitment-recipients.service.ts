import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ReportingHierarchyService } from '@mivend/plugin-access-control';
import { notActingProfileSql } from '@mivend/plugin-counterparty';
import { ctxQueryBounded } from 'shared';

const CLIENT_CEILING = 500;

export interface ManagerSubject {
    assignedManagerId: string | null;
    managerErpId: string | null;
}

@Injectable()
export class CommitmentRecipientsService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly hierarchy: ReportingHierarchyService,
    ) {}

    // The assigned manager; without one the nearest heads of the ERP manager, as the other reminders do.
    async managers(ctx: RequestContext, subject: ManagerSubject): Promise<string[]> {
        if (subject.assignedManagerId) {
            const live = await ctxQueryBounded<{ id: string }>(
                this.connection,
                ctx,
                `SELECT a.id::text AS id FROM administrator a WHERE a.id::text = $1 AND a."deletedAt" IS NULL`,
                [subject.assignedManagerId],
                1,
            );
            if (live.length > 0) return [live[0].id];
        }
        return subject.managerErpId ? this.hierarchy.heads(ctx, subject.managerErpId) : [];
    }

    // The counterparty's live portal logins.
    async clients(ctx: RequestContext, counterpartyId: number): Promise<string[]> {
        const rows = await ctxQueryBounded<{ id: string }>(
            this.connection,
            ctx,
            `SELECT cu.id::text AS id FROM customer cu
               JOIN "user" u ON u.id = cu."userId" AND u."deletedAt" IS NULL
              WHERE cu."customFieldsCounterpartyid"::text = $1 AND cu."deletedAt" IS NULL
                AND ${notActingProfileSql('cu')}
              ORDER BY cu.id`,
            [String(counterpartyId)],
            CLIENT_CEILING,
        );
        return rows.map(row => row.id);
    }
}
