import { Injectable } from '@nestjs/common';
import { RequestContext } from '@vendure/core';
import { CounterpartyService } from '@mivend/plugin-counterparty';
import { getRawManyBounded } from 'shared';

import { PartnerCounterparty } from './entities/partner-counterparty.entity';
import { Partner } from './entities/partner.entity';
import { taxIdDefect } from './partner-population';
import { canSeePartner } from './partner-rules';
import { PartnerScopeService } from './partner-scope.service';
import type { PartnerCandidateDto } from './types';

const CANDIDATE_LIMIT = 20;
const SEARCH_MAX = 100;

interface Row {
    counterpartyId: string;
    erpId: string;
    name: string;
    inn: string | null;
    partnerId: number | null;
    partnerNumber: string | null;
    partnerName: string | null;
    partnerResponsible: string | null;
}

// Step 1 of the manual creation: visible counterparties with the tax id verdict and the partner that already holds them.
@Injectable()
export class PartnerCandidateService {
    constructor(
        private readonly scopes: PartnerScopeService,
        private readonly counterparties: CounterpartyService,
    ) {}

    async search(
        ctx: RequestContext,
        args: { search?: string | null; counterpartyId?: number | null },
    ): Promise<PartnerCandidateDto[]> {
        const qb = (await this.counterparties.visibleFilteredQb(ctx, {}))
            .leftJoin(
                PartnerCounterparty,
                'l',
                '"l"."counterpartyId" = "c"."id" AND "l"."validTo" IS NULL',
            )
            .leftJoin(Partner, 'p', '"p"."id" = "l"."partnerId"')
            .select('c.id', 'counterpartyId')
            .addSelect('c.erpId', 'erpId')
            .addSelect('c.shortName', 'name')
            .addSelect('c.inn', 'inn')
            .addSelect('"p"."id"', 'partnerId')
            .addSelect('"p"."number"', 'partnerNumber')
            .addSelect('"p"."name"', 'partnerName')
            .addSelect('"p"."responsibleAdministratorId"', 'partnerResponsible')
            .orderBy('c.shortName', 'ASC')
            .addOrderBy('c.id', 'ASC')
            .limit(CANDIDATE_LIMIT);
        if (args.counterpartyId) {
            qb.andWhere('c.id = :byId', { byId: args.counterpartyId });
        } else {
            const text = (args.search ?? '').trim().slice(0, SEARCH_MAX);
            if (!text) return [];
            qb.andWhere(
                '(c.shortName ILIKE :term OR c.legalName ILIKE :term OR c.inn ILIKE :term)',
                {
                    term: `%${text.replace(/[\\%_]/g, '\\$&')}%`,
                },
            );
        }
        const rows = await getRawManyBounded<Row>(qb, CANDIDATE_LIMIT);
        const scope = await this.scopes.resolve(ctx);
        return rows.map(row => {
            const linked = row.partnerId !== null;
            const visible = linked && canSeePartner(scope, row.partnerResponsible);
            return {
                counterpartyId: Number(row.counterpartyId),
                erpId: row.erpId,
                name: row.name,
                inn: row.inn,
                taxIdDefect: taxIdDefect(row.inn),
                linked,
                partnerId: visible ? row.partnerId : null,
                partnerNumber: visible ? row.partnerNumber : null,
                partnerName: visible ? row.partnerName : null,
            };
        });
    }
}
