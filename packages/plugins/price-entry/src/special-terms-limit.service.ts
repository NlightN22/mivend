import { Injectable } from '@nestjs/common';
import { TransactionalConnection, UserInputError } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { findBounded, SPECIAL_TERMS_LIMIT_CODES } from 'shared';
import type { SpecialTermsCaps } from 'shared';

import { SpecialTermsLimitRow } from './special-terms-limit.entity';

const MAX_PERCENT = 100;
const MAX_MONTHS = 120;

// A missing row means "no cap", never a default: the migration seeds the owner's values.
@Injectable()
export class SpecialTermsLimitService {
    constructor(private readonly connection: TransactionalConnection) {}

    async list(ctx: RequestContext): Promise<SpecialTermsLimitRow[]> {
        const rows = await findBounded(this.connection.getRepository(ctx, SpecialTermsLimitRow));
        return rows.sort((a, b) => a.code.localeCompare(b.code));
    }

    async caps(ctx: RequestContext): Promise<SpecialTermsCaps> {
        const byCode = new Map((await this.list(ctx)).map(row => [row.code, row.value]));
        return {
            percentByLevel: {
                none: byCode.get('percent-cap.none') ?? null,
                own: byCode.get('percent-cap.own') ?? null,
                'customer-signed': null,
            },
            maxMonths: byCode.get('max-months') ?? null,
        };
    }

    async set(ctx: RequestContext, code: string, value: number): Promise<SpecialTermsLimitRow> {
        if (!(SPECIAL_TERMS_LIMIT_CODES as readonly string[]).includes(code)) {
            throw new UserInputError(`Unknown special terms limit: ${code}`);
        }
        const max = code === 'max-months' ? MAX_MONTHS : MAX_PERCENT;
        if (!Number.isInteger(value) || value < 1 || value > max) {
            throw new UserInputError(`The value must be a whole number from 1 to ${max}`);
        }
        const repo = this.connection.getRepository(ctx, SpecialTermsLimitRow);
        const row = (await repo.findOneBy({ code })) ?? repo.create({ code });
        if (row.updatedAt && row.value === value) return row;
        row.value = value;
        row.updatedAt = new Date();
        return repo.save(row);
    }
}
