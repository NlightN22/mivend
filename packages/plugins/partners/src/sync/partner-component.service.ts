import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, groupSubtreeSql } from 'shared';

import { hasValidTaxId, type PopulationCounterparty } from '../partner-population';
import { COMPONENT_CAP } from './partner-sync-rules';

export interface ComponentNode extends PopulationCounterparty {
    inGroup: boolean;
    partnerId: number | null;
}

export interface Component {
    nodes: ComponentNode[];
    tooLarge: boolean;
}

const taxOf = (alias: string): string =>
    `regexp_replace(coalesce(${alias}.inn, ''), '\\D', '', 'g')`;
const COLUMNS = `c.id, c."erpId", COALESCE(e.name, c."shortName", c."legalName", c."erpId") AS name,
    c.inn AS "taxId", c.kpp AS "registrationCode", e."holdingErpId",
    c."assignedManagerId" AS "managerId", c."isActive", c."createdAt",
    COALESCE(c."erpGroupLabel" IN ${groupSubtreeSql('$1::text[]')}, false) AS "inGroup",
    l."partnerId"`;
const FROM = `FROM counterparty c
    LEFT JOIN counterparty_erp e ON e."erpId" = c."erpId"
    LEFT JOIN partner_counterparty l ON l."counterpartyId" = c.id AND l."validTo" IS NULL`;

// Edges are the population's: the head counterparty and the same normalized tax id, followed transitively.
// A node counts when it is a group member with a valid tax id or already belongs to a partner.
@Injectable()
export class PartnerComponentService {
    constructor(private readonly connection: TransactionalConnection) {}

    async loadOne(
        ctx: RequestContext,
        counterpartyId: number,
        groupErpId: string,
    ): Promise<ComponentNode | null> {
        const [row] = await ctxQuery<ComponentNode[]>(
            this.connection,
            ctx,
            `SELECT ${COLUMNS} ${FROM} WHERE c.id = $2`,
            [[groupErpId], counterpartyId],
        );
        return row ?? null;
    }

    async load(ctx: RequestContext, start: ComponentNode, groupErpId: string): Promise<Component> {
        const accepted = new Map<number, ComponentNode>([[start.id, start]]);
        const seen = new Set<number>([start.id]);
        let frontier = [start];
        while (frontier.length > 0) {
            const heads = frontier.map(n => (n.holdingErpId ?? '').trim()).filter(Boolean);
            const taxes = frontier.filter(n => hasValidTaxId(n.taxId)).map(n => digits(n.taxId));
            const found = await ctxQuery<ComponentNode[]>(
                this.connection,
                ctx,
                `SELECT ${COLUMNS} ${FROM}
                 WHERE c.id <> ALL($2::int[])
                   AND c.id IN (
                       SELECT h.id FROM counterparty h WHERE h."erpId" = ANY($3::text[])
                       UNION SELECT m."id" FROM counterparty m
                           JOIN counterparty_erp me ON me."erpId" = m."erpId"
                           WHERE me."holdingErpId" = ANY($4::text[])
                       UNION SELECT t.id FROM counterparty t
                           WHERE ${taxOf('t')} = ANY($5::text[]))
                 ORDER BY c.id LIMIT $6`,
                [
                    [groupErpId],
                    [...seen],
                    heads,
                    frontier.map(n => n.erpId),
                    taxes,
                    COMPONENT_CAP + 1,
                ],
            );
            if (found.length > COMPONENT_CAP) return { nodes: [], tooLarge: true };
            frontier = [];
            for (const node of found) {
                seen.add(node.id);
                if (
                    (node.isActive && node.inGroup && hasValidTaxId(node.taxId)) ||
                    node.partnerId !== null
                ) {
                    accepted.set(node.id, node);
                    frontier.push(node);
                }
            }
            if (accepted.size > COMPONENT_CAP) return { nodes: [], tooLarge: true };
        }
        return { nodes: [...accepted.values()].sort((a, b) => a.id - b.id), tooLarge: false };
    }
}

const digits = (value: string | null): string => (value ?? '').replace(/\D/g, '');
