import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { notActingProfileSql } from '@mivend/plugin-counterparty';
import { ctxQueryBounded } from 'shared';

import { PartnerReadService } from './partner-read.service';
import type { PartnerPortalCounterpartyDto, PartnerPortalUserDto } from './types';

const COUNTERPARTIES_MAX = 50;
const USERS_PER_COUNTERPARTY = 20;

interface UserRow extends PartnerPortalUserDto {
    counterpartyId: string;
    total: string;
}

// Counterparties come from the visible links only; a hidden one is neither listed nor counted.
@Injectable()
export class PartnerPortalUsersService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly read: PartnerReadService,
    ) {}

    async list(
        ctx: RequestContext,
        partnerId: number,
        options: { take?: number | null; skip?: number | null } | null | undefined,
    ): Promise<{ items: PartnerPortalCounterpartyDto[]; totalItems: number }> {
        const take = Math.min(options?.take ?? COUNTERPARTIES_MAX, COUNTERPARTIES_MAX);
        const page = await this.read.counterparties(ctx, partnerId, {
            take,
            skip: options?.skip,
        });
        if (page.items.length === 0) return { items: [], totalItems: page.totalItems };
        const ids = page.items.map(c => String(c.counterpartyId));
        const rows = await ctxQueryBounded<UserRow>(
            this.connection,
            ctx,
            `SELECT * FROM (
                 SELECT cu.id::text AS id, cu."customFieldsCounterpartyid"::text AS "counterpartyId",
                        cu."firstName", cu."lastName", cu."emailAddress",
                        cu."customFieldsPortalrole" AS "portalRole", cu."deletedAt" IS NULL AS active,
                        cu."phoneNumber", u."lastLogin" AS "lastLoginAt",
                        count(*) OVER (PARTITION BY cu."customFieldsCounterpartyid") AS total,
                        row_number() OVER (PARTITION BY cu."customFieldsCounterpartyid"
                                           ORDER BY cu."createdAt", cu.id) AS rn
                 FROM customer cu LEFT JOIN "user" u ON u.id = cu."userId"
                 WHERE cu."customFieldsCounterpartyid"::text = ANY($1::text[])
                   AND ${notActingProfileSql('cu')}
             ) t WHERE rn <= $2 ORDER BY "counterpartyId", rn`,
            [ids, USERS_PER_COUNTERPARTY],
            COUNTERPARTIES_MAX * USERS_PER_COUNTERPARTY,
        );
        const items = page.items.map(c => {
            const own = rows.filter(r => r.counterpartyId === String(c.counterpartyId));
            return {
                counterpartyId: c.counterpartyId,
                name: c.name,
                userCount: own.length ? Number(own[0].total) : 0,
                users: own.map(r => ({
                    id: r.id,
                    firstName: r.firstName,
                    lastName: r.lastName,
                    emailAddress: r.emailAddress,
                    portalRole: r.portalRole,
                    active: r.active,
                    phoneNumber: r.phoneNumber,
                    lastLoginAt: r.lastLoginAt,
                })),
            };
        });
        return { items, totalItems: page.totalItems };
    }
}
