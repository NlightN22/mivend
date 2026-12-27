import { Injectable } from '@nestjs/common';
import { RequestContext } from '@vendure/core';
import {
    CounterpartyService,
    applyCounterpartyFilterParameter,
    type CounterpartyFilterParameter,
} from '@mivend/plugin-counterparty';
import { notActingProfileSql } from '@mivend/plugin-counterparty';
import { clampSkip, clampTake } from 'shared';

import {
    COUNTERPARTY_GROUP_NAME_SQL,
    COUNTERPARTY_WITHOUT_PARTNER_SQL,
} from './partner-defect-sql';

const TAKE_CEILING = 50;
const LOGIN_JOIN = `"cu"."customFieldsCounterpartyid" = CAST("c"."id" AS text) AND "cu"."deletedAt" IS NULL AND ${notActingProfileSql('"cu"')}`;

export interface PortalUserWithoutPartnerDto {
    userId: number;
    emailAddress: string;
    firstName: string;
    lastName: string;
    portalRole: string | null;
    counterpartyId: number;
    counterpartyName: string;
    groupName: string;
}

interface Row {
    userId: string;
    emailAddress: string;
    firstName: string;
    lastName: string;
    portalRole: string | null;
    counterpartyId: string;
    counterpartyName: string;
    groupName: string;
}

// Active portal logins of counterparties with no current partner, inside the caller's counterparty scope.
@Injectable()
export class PartnerPortalUsersWorklistService {
    constructor(private readonly counterparties: CounterpartyService) {}

    async list(
        ctx: RequestContext,
        args: {
            filter?: CounterpartyFilterParameter | null;
            take?: number | null;
            skip?: number | null;
        },
    ): Promise<{ items: PortalUserWithoutPartnerDto[]; totalItems: number }> {
        const qb = (await this.counterparties.visibleFilteredQb(ctx, {}, true))
            .innerJoin('customer', 'cu', LOGIN_JOIN)
            .andWhere(COUNTERPARTY_WITHOUT_PARTNER_SQL);
        applyCounterpartyFilterParameter(qb, args.filter ?? undefined);
        const counted = await qb
            .clone()
            .select('count(*)', 'total')
            .orderBy()
            .getRawOne<{ total: string }>();
        const totalItems = Number(counted?.total ?? 0);
        const take = Math.min(clampTake(args.take ?? undefined), TAKE_CEILING);
        if (take === 0 || totalItems === 0) return { items: [], totalItems };
        const rows = await qb
            .select('"cu"."id"', 'userId')
            .addSelect('"cu"."emailAddress"', 'emailAddress')
            .addSelect('"cu"."firstName"', 'firstName')
            .addSelect('"cu"."lastName"', 'lastName')
            .addSelect('"cu"."customFieldsPortalrole"', 'portalRole')
            .addSelect('"c"."id"', 'counterpartyId')
            .addSelect(`COALESCE(NULLIF("c"."shortName", ''), "c"."legalName")`, 'counterpartyName')
            .addSelect(COUNTERPARTY_GROUP_NAME_SQL, 'groupName')
            .orderBy('"c"."shortName"', 'ASC')
            .addOrderBy('"cu"."id"', 'ASC')
            .offset(clampSkip(args.skip ?? undefined))
            .limit(take)
            .getRawMany<Row>();
        return {
            items: rows.map(r => ({
                userId: Number(r.userId),
                emailAddress: r.emailAddress,
                firstName: r.firstName,
                lastName: r.lastName,
                portalRole: r.portalRole,
                counterpartyId: Number(r.counterpartyId),
                counterpartyName: r.counterpartyName,
                groupName: r.groupName ?? '',
            })),
            totalItems,
        };
    }
}
