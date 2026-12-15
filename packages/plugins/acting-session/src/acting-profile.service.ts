import { Injectable } from '@nestjs/common';
import {
    ChannelService,
    Customer,
    RequestContext,
    RoleService,
    TransactionalConnection,
    User,
} from '@vendure/core';
import { ACTING_PROFILE_ROLE } from '@mivend/plugin-counterparty';
import type { Counterparty } from '@mivend/plugin-counterparty';
import { ctxQuery, withAggregateLock } from 'shared';

export const ACTING_PROFILE_DOMAIN = 'acting.invalid';

// A login-less customer of the counterparty: no authentication method, so it can never sign in or get mail.
@Injectable()
export class ActingProfileService {
    constructor(
        private connection: TransactionalConnection,
        private channels: ChannelService,
        private roles: RoleService,
    ) {}

    findOrCreate(ctx: RequestContext, counterparty: Counterparty): Promise<Customer> {
        return withAggregateLock(
            this.connection,
            ctx,
            `acting-profile:${counterparty.id}`,
            async txCtx => {
                const existing = await this.find(txCtx, String(counterparty.id));
                return existing ?? this.create(txCtx, counterparty);
            },
        );
    }

    private async find(ctx: RequestContext, counterpartyId: string): Promise<Customer | null> {
        const rows = await ctxQuery<Array<{ id: string }>>(
            this.connection,
            ctx,
            `SELECT cu.id FROM customer cu
             JOIN "user" u ON u.id = cu."userId" AND u."deletedAt" IS NULL
             WHERE cu."customFieldsCounterpartyid"::text = $1 AND cu."deletedAt" IS NULL
               AND cu."customFieldsPortalrole" = $2
             ORDER BY cu.id LIMIT 1`,
            [counterpartyId, ACTING_PROFILE_ROLE],
        );
        if (!rows[0]) return null;
        return this.connection
            .getRepository(ctx, Customer)
            .findOneOrFail({ where: { id: rows[0].id }, relations: ['user'] });
    }

    private async create(ctx: RequestContext, counterparty: Counterparty): Promise<Customer> {
        const emailAddress = `acting-${counterparty.id}@${ACTING_PROFILE_DOMAIN}`;
        const role = await this.roles.getCustomerRole(ctx);
        const user = await this.connection
            .getRepository(ctx, User)
            .save(new User({ identifier: emailAddress, verified: false, roles: [role] }));
        const customer = await this.connection.getRepository(ctx, Customer).save(
            new Customer({
                emailAddress,
                firstName: counterparty.fullName ?? counterparty.shortName,
                lastName: '',
                user,
                customFields: {
                    counterpartyId: String(counterparty.id),
                    portalRole: ACTING_PROFILE_ROLE,
                },
            }),
        );
        await this.channels.assignToCurrentChannel(customer, ctx);
        return customer;
    }
}
