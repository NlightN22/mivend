import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import {
    ContractCommitment,
    ContractCommitmentConsumptionService,
    ContractConsumptionUnavailableError,
    type Contract,
} from '@mivend/plugin-counterparty';
import { ctxQueryBounded, QueryTooLargeError } from 'shared';
import { In } from 'typeorm';

import type { PartnerCommitment } from '../entities/partner-commitment.entity';
import type { PartnerCounterparty } from '../entities/partner-counterparty.entity';
import { PartnerCommitmentFactPort } from './partner-commitment-fact.port';
import { factOf, planFacts, type FactNode, type PartnerFact } from './partner-commitment-fact';

const PARTY_CEILING = 2_000;

interface PartyRow {
    id: number;
    erpId: string | null;
    organizationIds: string[] | null;
}

export interface ContractFactSubject {
    key: string;
    contractCommitmentId: number;
    contract: Contract;
    counterpartyErpId: string | null;
}

@Injectable()
export class PartnerCommitmentFactService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly port: PartnerCommitmentFactPort,
        private readonly consumption: ContractCommitmentConsumptionService,
    ) {}

    // Partner and counterparty nodes; a failing source is an explicit state, never zero.
    async nodes(
        ctx: RequestContext,
        header: PartnerCommitment,
        nodes: ReadonlyArray<FactNode & { target: string }>,
        links: readonly PartnerCounterparty[],
    ): Promise<Map<string, PartnerFact>> {
        const parties = await this.parties(ctx, [...new Set(links.map(l => l.counterpartyId))]);
        const plan = planFacts(header, nodes, links, parties);
        try {
            const figures = plan.requests.length
                ? await this.port.fetch(ctx, plan.requests)
                : new Map();
            return new Map(
                nodes.map(node => [
                    node.key,
                    plan.awaiting.has(node.key)
                        ? { state: 'AWAITING_ERP' }
                        : factOf(header, node.target, plan.byNode.get(node.key) ?? [], figures),
                ]),
            );
        } catch (error) {
            const state = failureOf(error);
            return new Map(nodes.map(node => [node.key, { state }]));
        }
    }

    // Signed contract parts read the same figures as the contract card.
    async contracts(
        ctx: RequestContext,
        subjects: readonly ContractFactSubject[],
    ): Promise<Map<string, PartnerFact>> {
        if (subjects.length === 0) return new Map();
        const rows = await this.connection.getRepository(ctx, ContractCommitment).find({
            where: { id: In(subjects.map(s => s.contractCommitmentId)) },
            take: subjects.length,
        });
        const byId = new Map(rows.map(row => [Number(row.id), row]));
        const live = subjects.filter(
            s => byId.get(s.contractCommitmentId)?.isActive && s.contract.isActive,
        );
        const result = new Map<string, PartnerFact>(
            subjects.map(s => [s.key, { state: 'INACTIVE' }]),
        );
        try {
            const figures = await this.consumption.compute(
                ctx,
                live.map(s => ({
                    commitment: byId.get(s.contractCommitmentId) as ContractCommitment,
                    contract: s.contract,
                    counterpartyErpId: s.counterpartyErpId,
                })),
            );
            for (const subject of live) {
                const figure = figures.get(String(subject.contractCommitmentId));
                if (figure) result.set(subject.key, figure);
            }
        } catch (error) {
            const state = failureOf(error);
            for (const subject of live) result.set(subject.key, { state });
        }
        return result;
    }

    private async parties(
        ctx: RequestContext,
        ids: readonly number[],
    ): Promise<Map<number, { erpId: string | null; organizationIds: string[] }>> {
        if (ids.length === 0) return new Map();
        const rows = await ctxQueryBounded<PartyRow>(
            this.connection,
            ctx,
            `SELECT c.id, c."erpId",
                    array_agg(DISTINCT k."organizationId") FILTER (WHERE k."organizationId" IS NOT NULL) AS "organizationIds"
               FROM counterparty c LEFT JOIN contract k ON k."counterpartyId" = c.id::text
              WHERE c.id = ANY($1::int[]) GROUP BY c.id`,
            [ids],
            PARTY_CEILING,
        );
        return new Map(
            rows.map(row => [
                Number(row.id),
                { erpId: row.erpId, organizationIds: row.organizationIds ?? [] },
            ]),
        );
    }
}

function failureOf(error: unknown): 'UNAVAILABLE' | 'TOO_LARGE' {
    if (error instanceof ContractConsumptionUnavailableError) return 'UNAVAILABLE';
    if (error instanceof QueryTooLargeError) return 'TOO_LARGE';
    throw error;
}
