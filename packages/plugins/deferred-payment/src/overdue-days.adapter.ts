import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { SettlementShopService } from '@mivend/plugin-settlement';

const DAY_MS = 86_400_000;
export const MAX_OVERDUE_DOCUMENTS = 100;

export interface OverdueDocumentFact {
    number: string;
    date: string;
    dueDate: string;
    daysOverdue: number;
    amountKopecks: number;
}

export interface OverduePicture {
    days: number;
    amountKopecks: number;
    // Null unless every overdue document of the request currency is listed and they add up to amountKopecks.
    documents: OverdueDocumentFact[] | null;
}

const isoDate = (d: Date): string => d.toISOString().slice(0, 10);

// The one place that decides what overdue means (days, amount, documents); swap it here if the 1C rule changes.
@Injectable()
export class OverdueDaysAdapter {
    constructor(private readonly settlement: SettlementShopService) {}

    async daysFor(ctx: RequestContext, counterpartyId: string): Promise<number> {
        const overdue = await this.settlement.overdue(ctx, counterpartyId);
        return Math.max(0, Math.trunc(overdue.oldestDays ?? 0));
    }

    async pictureFor(
        ctx: RequestContext,
        counterpartyId: string,
        currency: string,
    ): Promise<OverduePicture> {
        const overdue = await this.settlement.overdue(ctx, counterpartyId);
        const days = Math.max(0, Math.trunc(overdue.oldestDays ?? 0));
        if (days < 1) return { days, amountKopecks: 0, documents: null };
        const amountKopecks = overdue.currency === currency ? Math.round(overdue.amount) : 0;
        if (amountKopecks <= 0) return { days, amountKopecks, documents: null };
        const rows = await this.settlement.overdueDocuments(
            ctx,
            counterpartyId,
            MAX_OVERDUE_DOCUMENTS + 1,
        );
        const now = Date.now();
        const documents = rows
            .filter(r => r.currency === currency)
            .map(r => ({
                number: r.number,
                date: isoDate(r.date),
                dueDate: isoDate(r.dueDate),
                daysOverdue: Math.floor((now - r.dueDate.getTime()) / DAY_MS),
                amountKopecks: Math.round(r.openAmount),
            }));
        const listed = documents.reduce((sum, d) => sum + d.amountKopecks, 0);
        const complete =
            documents.length > 0 &&
            documents.length <= MAX_OVERDUE_DOCUMENTS &&
            Math.abs(listed - amountKopecks) <= 1;
        return { days, amountKopecks, documents: complete ? documents : null };
    }
}
