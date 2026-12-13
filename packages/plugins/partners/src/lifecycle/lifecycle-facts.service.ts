import { Injectable } from '@nestjs/common';
import { CustomerBaseAnalyticsService } from '@mivend/plugin-analytics';
import type { UnitActivityRow, UnitListOutcome } from '@mivend/plugin-analytics';

import {
    decimalToMinor,
    rollUpPartnerFacts,
    type CounterpartyFact,
    type LifecycleMethodParams,
} from './lifecycle-rules';
import type { PartnerLifecycleFacts } from './lifecycle-states';

export interface FactsOutcome {
    outcome: UnitListOutcome;
    facts: Map<number, PartnerLifecycleFacts>;
}

const businessTimeZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;

// Shipments and net sales per counterparty from the analytics service, rolled up per partner.
@Injectable()
export class LifecycleFactsService {
    constructor(private readonly analytics: CustomerBaseAnalyticsService) {}

    async forPartners(
        erpIdsByPartner: ReadonlyMap<number, readonly string[]>,
        method: LifecycleMethodParams,
        today: string,
        now: Date = new Date(),
    ): Promise<FactsOutcome> {
        const ids = [...new Set([...erpIdsByPartner.values()].flat())];
        const base = {
            counterpartyErpIds: ids,
            days: method.windowDays,
            timeZone: businessTimeZone(),
            now,
        };
        const current = await this.analytics.listAllUnits({ ...base, endsDaysAgo: 0 });
        if (current.outcome !== 'OK') return { outcome: current.outcome, facts: new Map() };
        const previous = await this.analytics.listAllUnits({
            ...base,
            endsDaysAgo: method.windowDays,
        });
        if (previous.outcome !== 'OK') return { outcome: previous.outcome, facts: new Map() };
        const nowRows = byCounterparty(current.rows);
        const beforeRows = byCounterparty(previous.rows);
        const facts = new Map<number, PartnerLifecycleFacts>();
        for (const [partnerId, erpIds] of erpIdsByPartner) {
            const parts: CounterpartyFact[] = erpIds.map(erpId => {
                const row = nowRows.get(erpId);
                return {
                    lastShipmentDate: row?.lastShipmentDate ?? null,
                    firstShipmentDate: row?.firstShipmentDate ?? null,
                    amountCurrentMinor: row ? decimalToMinor(row.amount) : 0,
                    amountPreviousMinor: beforeRows.has(erpId)
                        ? decimalToMinor(beforeRows.get(erpId)!.amount)
                        : 0,
                };
            });
            facts.set(partnerId, rollUpPartnerFacts(parts, today));
        }
        return { outcome: 'OK', facts };
    }
}

const byCounterparty = (rows: readonly UnitActivityRow[]): Map<string, UnitActivityRow> =>
    new Map(rows.map(row => [row.counterpartyId, row]));
