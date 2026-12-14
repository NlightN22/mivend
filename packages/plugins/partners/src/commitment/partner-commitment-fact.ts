import {
    commitmentFigure,
    sumDecimals,
    type CommitmentConsumption,
    type ConsumptionFigure,
} from '@mivend/plugin-counterparty';

import type { PartnerCommitment } from '../entities/partner-commitment.entity';
import type { PartnerCounterparty } from '../entities/partner-counterparty.entity';
import type { PartnerFactRequest } from './partner-commitment-fact.port';

export type PartnerFact =
    | CommitmentConsumption
    | { state: 'NOT_EFFECTIVE' | 'UNAVAILABLE' | 'TOO_LARGE' | 'HIDDEN' | 'INACTIVE' };

export interface FactNode {
    key: string;
    // Null for the partner node: every counterparty that was ever linked.
    counterpartyId: number | null;
    scope: string;
    brandManufacturerId: string | null;
    productCategoryId: string | null;
}

export interface FactParty {
    erpId: string | null;
    organizationIds: string[];
}

export interface FactPlan {
    requests: PartnerFactRequest[];
    // Node key to the request keys that add up to it.
    byNode: Map<string, string[]>;
    awaiting: Set<string>;
}

const later = (a: string, b: string): string => (a > b ? a : b);
const dayBefore = (value: string): string =>
    new Date(Date.parse(`${value}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

// A counterparty counts only for the days it belonged to the partner; equal intervals share one request.
export function planFacts(
    header: Pick<PartnerCommitment, 'validFrom' | 'validTo'>,
    nodes: readonly FactNode[],
    links: readonly PartnerCounterparty[],
    parties: ReadonlyMap<number, FactParty>,
): FactPlan {
    const plan: FactPlan = { requests: [], byNode: new Map(), awaiting: new Set() };
    for (const node of nodes) {
        const own = links.filter(
            l => node.counterpartyId === null || l.counterpartyId === node.counterpartyId,
        );
        const groups = new Map<string, PartnerFactRequest>();
        let missingErp = false;
        for (const link of own) {
            const from = later(link.validFrom, header.validFrom);
            // The link ends exclusively, the request inclusively.
            const end = link.validTo ? dayBefore(link.validTo) : header.validTo;
            const to = end < header.validTo ? end : header.validTo;
            if (from > to) continue;
            const party = parties.get(link.counterpartyId);
            if (!party?.erpId) {
                missingErp = true;
                continue;
            }
            // No contracts, no shipments.
            if (party.organizationIds.length === 0) continue;
            const group = groups.get(`${from}:${to}`) ?? {
                key: `${node.key}#${groups.size}`,
                counterpartyErpIds: [],
                organizationIds: [],
                from,
                to,
                manufacturerId: node.scope === 'brand' ? node.brandManufacturerId : null,
                productCategoryId: node.scope === 'category' ? node.productCategoryId : null,
            };
            group.counterpartyErpIds.push(party.erpId);
            group.organizationIds = [
                ...new Set([...group.organizationIds, ...party.organizationIds]),
            ];
            groups.set(`${from}:${to}`, group);
        }
        if (missingErp && groups.size === 0) plan.awaiting.add(node.key);
        plan.requests.push(...groups.values());
        plan.byNode.set(
            node.key,
            [...groups.values()].map(g => g.key),
        );
    }
    return plan;
}

// Money of other currencies is never added to the commitment currency.
export function factOf(
    header: Pick<PartnerCommitment, 'kind' | 'currency'>,
    target: string,
    requestKeys: readonly string[],
    figures: ReadonlyMap<string, ConsumptionFigure[]>,
): PartnerFact {
    const own = requestKeys.flatMap(key => figures.get(key) ?? []);
    const consumed =
        header.kind === 'amount'
            ? sumDecimals(own.filter(f => f.currency === header.currency).map(f => f.amount))
            : sumDecimals(own.map(f => f.quantity));
    return { state: 'OK', ...commitmentFigure(target, consumed) };
}
