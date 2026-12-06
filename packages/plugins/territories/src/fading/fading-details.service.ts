import { Injectable } from '@nestjs/common';
import { RequestContext } from '@vendure/core';
import { getRawManyBounded } from 'shared';

import { AdministratorDirectory } from '../administrator-directory';
import { OPEN_ASSIGNEE_SQL } from './fading-list-query';
import { FadingBaseService } from './fading-base.service';

export interface CustomerDetails {
    counterpartyId: string;
    name: string;
    territoryNames: string[];
    responsibleNames: string[];
}

const PAGE_CEILING = 1_000;

// Names for one page of customers, read through the same territory and counterparty scope as the base.
@Injectable()
export class FadingDetailsService {
    constructor(
        private readonly base: FadingBaseService,
        private readonly directory: AdministratorDirectory,
    ) {}

    async forCustomers(
        ctx: RequestContext,
        erpIds: string[],
    ): Promise<Map<string, CustomerDetails>> {
        if (erpIds.length === 0) return new Map();
        const qb = (await this.base.memberQuery(ctx))
            .select('"c"."erpId"', 'erpId')
            .addSelect('"c"."id"', 'counterpartyId')
            .addSelect('"c"."shortName"', 'name')
            .addSelect('"t"."name"', 'territoryName')
            .addSelect(OPEN_ASSIGNEE_SQL, 'assigneeId')
            .andWhere('"c"."erpId" IN (:...fadingErpIds)', { fadingErpIds: erpIds })
            .orderBy('"t"."name"');
        const rows = await getRawManyBounded<{
            erpId: string;
            counterpartyId: number;
            name: string;
            territoryName: string;
            assigneeId: string | null;
        }>(qb, PAGE_CEILING);
        const names = await this.directory.names(
            ctx,
            rows.flatMap(row => (row.assigneeId ? [row.assigneeId] : [])),
        );
        const out = new Map<string, CustomerDetails>();
        for (const row of rows) {
            const entry = out.get(row.erpId) ?? {
                counterpartyId: String(row.counterpartyId),
                name: row.name,
                territoryNames: [],
                responsibleNames: [],
            };
            if (!entry.territoryNames.includes(row.territoryName)) {
                entry.territoryNames.push(row.territoryName);
            }
            const person = row.assigneeId ? names.get(row.assigneeId) : undefined;
            if (person && !entry.responsibleNames.includes(person)) {
                entry.responsibleNames.push(person);
            }
            out.set(row.erpId, entry);
        }
        return out;
    }
}
