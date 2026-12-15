import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ReportPartnerPort } from '@mivend/plugin-analytics';
import type { ReportPartner, ReportPartnerSource } from '@mivend/plugin-analytics';
import { Counterparty } from '@mivend/plugin-counterparty';
import { In } from 'typeorm';

import { CounterpartyPartnerLookupService } from './counterparty-partner-lookup.service';
import { PartnerReadService } from './partner-read.service';

const CHUNK = 1000;

const parts = <T>(items: readonly T[]): T[][] => {
    const out: T[][] = [];
    for (let i = 0; i < items.length; i += CHUNK) out.push(items.slice(i, i + CHUNK));
    return out;
};

// Feeds the discounts and bonuses report: partner members and the partner of a counterparty, both inside the viewer's partner scope.
@Injectable()
export class ReportPartnerAdapter implements ReportPartnerSource, OnApplicationBootstrap {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly read: PartnerReadService,
        private readonly lookup: CounterpartyPartnerLookupService,
        private readonly port: ReportPartnerPort,
    ) {}

    onApplicationBootstrap(): void {
        this.port.register(this);
    }

    async membersOf(ctx: RequestContext, partnerIds: readonly string[]): Promise<string[]> {
        const asked = partnerIds.map(Number).filter(Number.isInteger);
        const visible = await this.read.visibleIds(ctx, asked);
        const links = await this.read.visibleLinks(ctx, visible);
        const erpIds: string[] = [];
        for (const chunk of parts(links.map(link => link.counterpartyId))) {
            const rows = await this.connection.getRepository(ctx, Counterparty).find({
                select: { id: true, erpId: true },
                where: { id: In(chunk) },
                take: chunk.length,
            });
            erpIds.push(...rows.map(row => row.erpId).filter(Boolean));
        }
        return erpIds;
    }

    async partnersOf(
        ctx: RequestContext,
        counterpartyErpIds: readonly string[],
    ): Promise<Map<string, ReportPartner>> {
        const result = new Map<string, ReportPartner>();
        for (const chunk of parts(counterpartyErpIds.filter(Boolean))) {
            const rows = await this.connection.getRepository(ctx, Counterparty).find({
                select: { id: true, erpId: true },
                where: { erpId: In(chunk) },
                take: chunk.length,
            });
            const erpOf = new Map(rows.map(row => [Number(row.id), row.erpId]));
            const partners = await this.lookup.visiblePartnersOf(ctx, [...erpOf.keys()]);
            for (const [counterpartyId, partner] of partners) {
                const erpId = erpOf.get(counterpartyId);
                if (erpId) result.set(erpId, { id: partner.id, name: partner.name });
            }
        }
        return result;
    }
}
