import { randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { Counterparty } from '@mivend/plugin-counterparty';
import { Department } from '@mivend/plugin-access-control';
import { NotificationService } from '@mivend/plugin-notification';
import { findBounded, withAggregateLock } from 'shared';

import { todayIso } from './date-rules';
import { TerritoryEscalation } from './entities/territory-escalation.entity';
import { SalesChannel } from './entities/sales-channel.entity';
import { EscalationRecipientsService } from './escalation-recipients.service';
import {
    buildDigests,
    notifiable,
    type EscalationCandidate,
    type EscalationDigest,
} from './escalation-rules';
import { escalationLevel, type TerritorySettings } from './settings-rules';
import { TerritorySettingsService } from './territory-settings.service';
import { daysWithoutSql, sinceSql, unassignedBase } from './unassigned-query';

export const ESCALATION_SOURCE_TYPE = 'territory-unassigned';
const PAGE = 500;
const CHANNELS_CEILING = 1_000;
const DEPARTMENTS_CEILING = 5_000;

export const escalationLockKey = (channelId: number): string => `territory-escalation:${channelId}`;

// Tells the department head, and later the general director, about counterparties left without a territory too long.
@Injectable()
export class TerritoryEscalationService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly settings: TerritorySettingsService,
        private readonly recipients: EscalationRecipientsService,
        private readonly notifications: NotificationService,
    ) {}

    async run(ctx: RequestContext): Promise<number> {
        const settings = await this.settings.get(ctx);
        const channels = await findBounded(
            this.connection.getRepository(ctx, SalesChannel),
            { where: { active: true } },
            CHANNELS_CEILING,
        );
        let sent = 0;
        for (const channel of channels) {
            sent += await this.runChannel(ctx, Number(channel.id), channel.name, settings);
        }
        return sent;
    }

    private async runChannel(
        ctx: RequestContext,
        channelId: number,
        channelName: string,
        settings: TerritorySettings,
    ): Promise<number> {
        let after = 0;
        let sent = 0;
        for (;;) {
            const page = await withAggregateLock(
                this.connection,
                ctx,
                escalationLockKey(channelId),
                txCtx => this.processPage(txCtx, channelId, channelName, settings, after),
            );
            sent += page.sent;
            if (page.lastId === null) return sent;
            after = page.lastId;
        }
    }

    // Reads, records and notifies under one lock and one transaction: a failure leaves no ledger row behind.
    private async processPage(
        ctx: RequestContext,
        channelId: number,
        channelName: string,
        settings: TerritorySettings,
        after: number,
    ): Promise<{ lastId: number | null; sent: number }> {
        const today = todayIso();
        const rows = await this.candidates(ctx, channelId, today, settings, after);
        if (rows.length === 0) return { lastId: null, sent: 0 };
        const lastId = rows[rows.length - 1].counterpartyId;
        const departments = [
            ...new Set(rows.flatMap(r => (r.departmentErpId ? [r.departmentErpId] : []))),
        ];
        const recipients = await this.recipients.resolve(ctx, departments);
        const toRecord = notifiable(rows, recipients);
        const recorded = await this.record(ctx, channelId, toRecord);
        const digests = buildDigests(recorded, recipients);
        await this.notify(ctx, channelName, settings, digests);
        return { lastId, sent: digests.length };
    }

    private async candidates(
        ctx: RequestContext,
        channelId: number,
        today: string,
        settings: TerritorySettings,
        after: number,
    ): Promise<Array<EscalationCandidate & { sinceDay: string }>> {
        const second = settings.graceDays + settings.escalationDays;
        const qb = unassignedBase(
            this.connection.getRepository(ctx, Counterparty).createQueryBuilder('c'),
            channelId,
            today,
            null,
        )
            .andWhere('c.id > :escalationAfter', { escalationAfter: after })
            .andWhere(`${daysWithoutSql(channelId, today)} >= :escalationGrace`, {
                escalationGrace: settings.graceDays,
            })
            .andWhere(
                `NOT EXISTS (SELECT 1 FROM "territory_escalation" "te" WHERE "te"."counterpartyId" = c.id
                    AND "te"."channelId" = :escalationChannel AND "te"."sinceDay" = ${sinceSql(channelId)}
                    AND "te"."level" = CASE WHEN ${daysWithoutSql(channelId, today)} >= :escalationSecond THEN 2 ELSE 1 END)`,
                { escalationChannel: channelId, escalationSecond: second },
            )
            .select([
                'c.id AS "counterpartyId"',
                'c."departmentId" AS "departmentErpId"',
                `${sinceSql(channelId)}::text AS "sinceDay"`,
            ])
            .addSelect(daysWithoutSql(channelId, today), 'days')
            .orderBy('c.id', 'ASC')
            .limit(PAGE);
        // unbounded-ok: .limit(PAGE) above caps one keyset page
        const rows = await qb.getRawMany<{
            counterpartyId: number;
            departmentErpId: string | null;
            sinceDay: string;
            days: number;
        }>();
        return rows.map(row => ({
            counterpartyId: Number(row.counterpartyId),
            departmentErpId: row.departmentErpId,
            sinceDay: row.sinceDay,
            level: escalationLevel(Number(row.days), settings) === 2 ? 2 : 1,
        }));
    }

    // Insert-or-ignore is the idempotency guard: only the rows this call really inserted are announced.
    private async record(
        ctx: RequestContext,
        channelId: number,
        toRecord: Array<EscalationCandidate & { sinceDay: string }>,
    ): Promise<Array<EscalationCandidate & { sinceDay: string }>> {
        if (toRecord.length === 0) return [];
        const result = await this.connection
            .getRepository(ctx, TerritoryEscalation)
            .createQueryBuilder()
            .insert()
            .values(
                toRecord.map(row => ({
                    counterpartyId: row.counterpartyId,
                    channelId,
                    level: row.level,
                    sinceDay: row.sinceDay,
                    uuid: randomUUID(),
                })),
            )
            .orIgnore()
            .returning('"counterpartyId", "level"')
            .execute();
        const inserted = new Set(
            (result.raw as Array<{ counterpartyId: number; level: number }>).map(
                row => `${row.counterpartyId}:${row.level}`,
            ),
        );
        return toRecord.filter(row => inserted.has(`${row.counterpartyId}:${row.level}`));
    }

    private async notify(
        ctx: RequestContext,
        channelName: string,
        settings: TerritorySettings,
        digests: EscalationDigest[],
    ): Promise<void> {
        if (digests.length === 0) return;
        const names = new Map(
            (
                await findBounded(
                    this.connection.getRepository(ctx, Department),
                    {},
                    DEPARTMENTS_CEILING,
                )
            ).map(d => [d.erpId, d.name]),
        );
        const stamp = Date.now();
        for (const digest of digests) {
            const where = digest.departmentErpId
                ? `department "${names.get(digest.departmentErpId) ?? digest.departmentErpId}"`
                : 'no department';
            const days =
                digest.level === 1
                    ? settings.graceDays
                    : settings.graceDays + settings.escalationDays;
            await this.notifications.create(ctx, {
                recipientType: 'administrator',
                recipientId: digest.recipientId,
                kind: digest.level === 1 ? 'warning' : 'error',
                sourceType: ESCALATION_SOURCE_TYPE,
                sourceId: `${digest.level}:${digest.departmentErpId ?? ''}:${stamp}`,
                title: 'Counterparties without a territory',
                message: `${digest.counterpartyIds.length} counterparties of ${where} have had no territory in the channel "${channelName}" for ${days}+ days.`,
            });
        }
    }
}
