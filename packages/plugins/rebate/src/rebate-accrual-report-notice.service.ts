import { Injectable, Logger } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { notActingProfileSql } from '@mivend/plugin-counterparty';
import { NotificationSender, NotificationTypeSettingService } from '@mivend/plugin-notification';
import { ctxQuery, ctxQueryBounded, findBounded, KEYSET_CEILING, withAggregateLock } from 'shared';

import { monthSlices } from './documents/rebate-document-sources';
import { RebateDocumentError } from './documents/rebate-document-error';
import { reportMonthRange } from './documents/rebate-report-values';
import { thresholdText } from './documents/rebate-supplement-values';
import { RebateAccrualReportNotice } from './entities/rebate-accrual-report-notice.entity';
import { RebateAgreement } from './entities/rebate-agreement.entity';

export const REBATE_REPORT_NOTIFICATION_TYPE = 'rebate-accrual-report';
const CLIENT_CEILING = 500;

export interface ReportNoticeResult {
    month: string;
    sent: number;
    skipped: number;
}

// The last ended calendar month, `YYYY-MM`.
export function previousMonth(today: string): string {
    const first = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
    first.setUTCDate(0);
    return first.toISOString().slice(0, 7);
}

// Language-neutral `<agreement number>|<month>|<accrued in the month>|<accrued to date>|<currency>`; the portal words it in ru/en.
export function reportNoticeMessage(
    number: string,
    month: string,
    inMonth: number,
    toDate: number,
    currency: string,
): string {
    const money = (n: number): string => thresholdText('turnover', n);
    return [number, month, money(inMonth), money(toDate), currency].join('|');
}

// The month is sent only once accrual has been booked through its last day, and a failing agreement does not stop the others.
// Tells the partner's portal users what their published agreement accrued in the last ended month, once per agreement and month.
@Injectable()
export class RebateAccrualReportNoticeService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly sender: NotificationSender,
        private readonly settings: NotificationTypeSettingService,
    ) {}

    async run(ctx: RequestContext, today: string): Promise<ReportNoticeResult> {
        const month = previousMonth(today);
        const result: ReportNoticeResult = { month, sent: 0, skipped: 0 };
        // Nothing is remembered while the type is off, so enabling it later still sends the last month.
        if (!(await this.settings.isEnabled(ctx, REBATE_REPORT_NOTIFICATION_TYPE))) return result;
        const agreements = await findBounded(
            this.connection.getRepository(ctx, RebateAgreement),
            {
                where: { publishedToClient: true },
                order: { id: 'ASC' },
            },
            KEYSET_CEILING,
        );
        let failed = 0;
        for (const agreement of agreements) {
            if (!['active', 'suspended', 'ended'].includes(agreement.status)) continue;
            try {
                const count = await this.notice(ctx, agreement, month, today);
                if (count === null) result.skipped += 1;
                else result.sent += count;
            } catch (error) {
                failed += 1;
                Logger.error(
                    `Report notice of agreement ${agreement.uuid} for ${month} failed: ${String(error)}`,
                    'Rebate',
                );
            }
        }
        // One failing agreement must not stop the rest; the task still shows red.
        if (failed > 0) throw new Error(`${failed} rebate report notice(s) failed for ${month}`);
        return result;
    }

    // Null when the month is out of the agreement, has no booked accrual or was already sent.
    private async notice(
        ctx: RequestContext,
        agreement: RebateAgreement,
        month: string,
        today: string,
    ): Promise<number | null> {
        let range;
        try {
            range = reportMonthRange(month, agreement.periodFrom, agreement.periodTo, today);
        } catch (error) {
            if (error instanceof RebateDocumentError) return null;
            throw error;
        }
        return withAggregateLock(
            this.connection,
            ctx,
            `rebate-report-notice:${agreement.uuid}:${month}`,
            async txCtx => {
                const notices = this.connection.getRepository(txCtx, RebateAccrualReportNotice);
                if (await notices.exists({ where: { agreementUuid: agreement.uuid, month } })) {
                    return null;
                }
                const { slices, accruedToDate } = await monthSlices(
                    this.connection,
                    txCtx,
                    agreement,
                    range,
                );
                if (slices.length === 0) return null;
                // Accrual runs twice a week: the month is complete only once a booked slice reaches its last day.
                if (
                    (await this.bookedUntil(txCtx, agreement)) <
                    (range.to < agreement.periodTo ? range.to : agreement.periodTo)
                ) {
                    return null;
                }
                const inMonth = slices.reduce((sum, s) => sum + s.amountAccrued, 0);
                const message = reportNoticeMessage(
                    agreement.number,
                    month,
                    inMonth,
                    accruedToDate,
                    agreement.currency,
                );
                let sent = 0;
                for (const id of await this.clients(txCtx, agreement.partnerUuid)) {
                    const stored = await this.sender.send(txCtx, {
                        recipientType: 'customer',
                        recipientId: id,
                        kind: 'info',
                        sourceType: REBATE_REPORT_NOTIFICATION_TYPE,
                        sourceId: `${agreement.number}:${month}`,
                        title: 'Rebate accrual report',
                        message,
                    });
                    if (stored) sent += 1;
                }
                await notices.save(
                    new RebateAccrualReportNotice({
                        agreementUuid: agreement.uuid,
                        month,
                        recipients: sent,
                        sentAt: new Date(),
                    }),
                );
                return sent;
            },
        );
    }

    private async bookedUntil(ctx: RequestContext, agreement: RebateAgreement): Promise<string> {
        const [row] = await ctxQuery<Array<{ last: string | null }>>(
            this.connection,
            ctx,
            `SELECT max("sliceTo")::text AS last FROM rebate_accrual_slice
              WHERE "agreementUuid" = $1 AND "agreementVersion" = $2`,
            [agreement.uuid, agreement.version],
        );
        return row?.last ?? '';
    }

    // The partner's live portal logins today.
    private async clients(ctx: RequestContext, partnerUuid: string): Promise<string[]> {
        const rows = await ctxQueryBounded<{ id: string }>(
            this.connection,
            ctx,
            `SELECT cu.id::text AS id FROM customer cu
               JOIN "user" u ON u.id = cu."userId" AND u."deletedAt" IS NULL
               JOIN partner_counterparty pc ON pc."counterpartyId"::text = cu."customFieldsCounterpartyid"::text
                AND pc."validFrom" <= current_date AND (pc."validTo" IS NULL OR pc."validTo" > current_date)
               JOIN partner p ON p.id = pc."partnerId"
              WHERE p.uuid = $1 AND cu."deletedAt" IS NULL AND ${notActingProfileSql('cu')}
              ORDER BY cu.id`,
            [partnerUuid],
            CLIENT_CEILING,
        );
        return rows.map(row => row.id);
    }
}
