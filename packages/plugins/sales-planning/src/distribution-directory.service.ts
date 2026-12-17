import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { ctxQuery, ctxQueryBounded } from 'shared';

import { parseDistributionSubject } from './distribution-plan-rules';
import { SliceSubjectSourcesService } from './slice-subject-sources.service';
import { PLAN_LINE_CEILING } from './types';

const NAMES_CEILING = 5_000;

// Territories and brands are masters of other plugins; read directly, as the slice sets do.
@Injectable()
export class DistributionDirectoryService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly brands: SliceSubjectSourcesService,
    ) {}

    // The territory must be active and primary (a count reads its partners); the share lock keeps a deactivation out until the plan commits.
    async assertUsable(ctx: RequestContext, subjectIds: readonly string[]): Promise<void> {
        const parsed = subjectIds.map(parseDistributionSubject);
        if (parsed.some(item => item === null)) {
            throw new UserInputError('A distribution line needs a territory and a brand');
        }
        const lines = parsed as NonNullable<(typeof parsed)[number]>[];
        const territoryIds = [...new Set(lines.map(line => line.territoryId))];
        if (territoryIds.length > 0) {
            const rows = await ctxQuery<Array<{ id: number }>>(
                this.connection,
                ctx,
                `SELECT "id" FROM "territory" WHERE "id" = ANY($1) AND "status" = 'active' AND "type" = 'primary'
                  ORDER BY "id" LIMIT $2 FOR SHARE`,
                [territoryIds, PLAN_LINE_CEILING],
            );
            const found = new Set(rows.map(row => Number(row.id)));
            const missing = territoryIds.filter(id => !found.has(id));
            if (missing.length > 0) {
                throw new UserInputError(`Unknown or inactive territory ${missing.join(', ')}`);
            }
        }
        const unknown = await this.brands.unknown(ctx, 'brand', [
            ...new Set(lines.map(line => line.brandErpId)),
        ]);
        if (unknown.length > 0) throw new UserInputError(`Unknown brand ${unknown.join(', ')}`);
    }

    // "Territory / Brand" per line subject id; a part the master no longer holds is left out.
    async names(ctx: RequestContext, subjectIds: readonly string[]): Promise<Map<string, string>> {
        const parsed = subjectIds.flatMap(subjectId => {
            const line = parseDistributionSubject(subjectId);
            return line ? [{ subjectId, ...line }] : [];
        });
        if (parsed.length === 0) return new Map();
        const territories = await ctxQueryBounded<{ id: number; name: string }>(
            this.connection,
            ctx,
            `SELECT "id", "name" FROM "territory" WHERE "id" = ANY($1)`,
            [[...new Set(parsed.map(line => line.territoryId))]],
            NAMES_CEILING,
        );
        const territoryName = new Map(territories.map(row => [Number(row.id), row.name]));
        const brandName = await this.brands.names(ctx, 'brand', [
            ...new Set(parsed.map(line => line.brandErpId)),
        ]);
        const named = new Map<string, string>();
        for (const line of parsed) {
            const territory = territoryName.get(line.territoryId);
            const brand = brandName.get(line.brandErpId);
            if (territory && brand) named.set(line.subjectId, `${territory} / ${brand}`);
        }
        return named;
    }
}

// The territories whose head is one of the given administrators: what a head or a manager sees of a distribution plan.
export async function territoryIdsOfHeads(
    connection: TransactionalConnection,
    ctx: RequestContext,
    administratorIds: readonly string[],
): Promise<Set<string>> {
    if (administratorIds.length === 0) return new Set();
    const rows = await ctxQueryBounded<{ id: number }>(
        connection,
        ctx,
        `SELECT "id" FROM "territory" WHERE "headAdministratorId" = ANY($1)`,
        [administratorIds],
        NAMES_CEILING,
    );
    return new Set(rows.map(row => String(row.id)));
}
