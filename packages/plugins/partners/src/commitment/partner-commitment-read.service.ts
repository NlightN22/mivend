import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ContractEditService, type Contract } from '@mivend/plugin-counterparty';
import { ctxQueryBounded, findBounded } from 'shared';

import { PartnerCommitment } from '../entities/partner-commitment.entity';
import type { PartnerCommitmentPart } from '../entities/partner-commitment-part.entity';
import { coverage } from './partner-commitment-distribution';
import { PartnerCommitmentAccessService } from './partner-commitment-access.service';
import { PartnerCommitmentFactService } from './partner-commitment-fact.service';
import type { FactNode } from './partner-commitment-fact';
import { PartnerCommitmentTreeService } from './partner-commitment-tree.service';
import {
    PartnerCommitmentWarningService,
    type WarnedCommitment,
} from './partner-commitment-warning.service';
import type { PartnerCommitmentTree } from './partner-commitment-view';

const NAME_CEILING = 500;
const ROOT = 'partner';

// Read side of the partner commitment. Parts of counterparties outside the caller's visibility are left out, and then
// no total or fact is given at all, so nothing hidden can be worked out by subtraction.
@Injectable()
export class PartnerCommitmentReadService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly access: PartnerCommitmentAccessService,
        private readonly tree: PartnerCommitmentTreeService,
        private readonly contracts: ContractEditService,
        private readonly facts: PartnerCommitmentFactService,
        private readonly warnings: PartnerCommitmentWarningService,
    ) {}

    async list(ctx: RequestContext, partnerId: number): Promise<WarnedCommitment[]> {
        if (!(await this.access.isVisible(ctx, partnerId))) return [];
        const rows = await findBounded(this.connection.getRepository(ctx, PartnerCommitment), {
            where: { partnerId },
            order: { id: 'DESC' },
        });
        return this.warnings.attach(ctx, partnerId, rows);
    }

    async effective(ctx: RequestContext, partnerId: number): Promise<PartnerCommitment[]> {
        return (await this.list(ctx, partnerId)).filter(row => row.status === 'effective');
    }

    async get(ctx: RequestContext, id: number): Promise<PartnerCommitmentTree | null> {
        const header = await this.access.readable(ctx, id);
        if (!header) return null;
        const links = await this.access.factLinks(ctx, header);
        const rows = await this.tree.rows(ctx, Number(header.id));
        const ids = [
            ...new Set([...links.map(l => l.counterpartyId), ...rows.map(r => r.counterpartyId)]),
        ];
        const visible = await this.access.visibleCounterparties(ctx, ids);
        const partial = visible.size !== ids.length;
        const open = new Set(links.filter(l => l.validTo === null).map(l => l.counterpartyId));
        const shown = rows.filter(row => visible.has(row.counterpartyId));
        const names = await this.names(ctx, [...visible]);
        const contracts = await this.contractsOf(ctx, shown);
        const parts = shown.filter(row => row.parentPartId === null);
        const nodes: Array<FactNode & { target: string }> = [
            ...(partial ? [] : [{ ...header, key: ROOT, counterpartyId: null }]),
            ...parts.map(part => ({ ...part, key: String(part.id) })),
        ];
        const nodeFacts = await this.facts.nodes(ctx, header, nodes, links);
        const signed = shown.filter(row => row.contractCommitmentId !== null);
        const contractFacts = await this.facts.contracts(
            ctx,
            signed.flatMap(row => {
                const contract = contracts.get(row.contractId as number);
                return contract
                    ? [
                          {
                              key: String(row.id),
                              contractCommitmentId: row.contractCommitmentId as number,
                              contract,
                              counterpartyErpId: names.get(row.counterpartyId)?.erpId ?? null,
                          },
                      ]
                    : [];
            }),
        );
        const views = parts.map(part => {
            const children = shown.filter(row => row.parentPartId === part.id);
            const items = children.map(row => {
                const contract = contracts.get(row.contractId as number);
                return {
                    ...row,
                    contractId: row.contractId as number,
                    contractName: contract?.name ?? '',
                    contractNumber: contract?.number ?? '',
                    contractActive: contract?.isActive ?? false,
                    counted: contract?.isActive ?? false,
                    fact: contractFacts.get(String(row.id)) ?? { state: 'NOT_EFFECTIVE' as const },
                };
            });
            return {
                ...part,
                counterpartyName: names.get(part.counterpartyId)?.name ?? '',
                linked: open.has(part.counterpartyId),
                counted: open.has(part.counterpartyId),
                ...coverage(part.target, items),
                fact: nodeFacts.get(String(part.id)) ?? { state: 'UNAVAILABLE' as const },
                contracts: items,
            };
        });
        const totals = partial ? null : coverage(header.target, views);
        const siblings = await this.list(ctx, header.partnerId);
        const warnings = siblings.find(row => row.id === header.id)?.warnings ?? null;
        Object.assign(header, { warnings });
        return {
            commitment: header,
            partiallyVisible: partial,
            distributed: totals?.distributed ?? null,
            undistributed: totals?.undistributed ?? null,
            surplus: totals?.surplus ?? null,
            fact: nodeFacts.get(ROOT) ?? { state: 'HIDDEN' },
            parts: views,
        };
    }

    private async contractsOf(
        ctx: RequestContext,
        rows: readonly PartnerCommitmentPart[],
    ): Promise<Map<number, Contract>> {
        const found = new Map<number, Contract>();
        for (const id of new Set(rows.flatMap(row => row.contractId ?? []))) {
            const contract = await this.contracts.findVisible(ctx, id);
            if (contract) found.set(id, contract);
        }
        return found;
    }

    private async names(
        ctx: RequestContext,
        ids: readonly number[],
    ): Promise<Map<number, { name: string; erpId: string | null }>> {
        if (ids.length === 0) return new Map();
        const rows = await ctxQueryBounded<{ id: number; name: string; erpId: string | null }>(
            this.connection,
            ctx,
            `SELECT id, COALESCE(NULLIF("shortName", ''), "legalName") AS name, "erpId"
               FROM counterparty WHERE id = ANY($1::int[])`,
            [ids],
            NAME_CEILING,
        );
        return new Map(rows.map(row => [Number(row.id), row]));
    }
}
