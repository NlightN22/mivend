import { Injectable } from '@nestjs/common';
import {
    ForbiddenError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { PartnerScopeService } from '@mivend/plugin-partners';
import { clampTake, ctxQuery, ctxQueryBounded } from 'shared';

import { todayIso } from '../date-rules';
import { TerritoryScopeService } from '../territory-scope.service';
import { parityReason, type ParityReason, type ParitySide } from './territory-parity-rules';
import { PARITY_COUNTS_SQL, PARITY_SAMPLE_SQL } from './territory-parity-sql';
import type { TerritoryParityDto } from './partner-territory-types';

const isCalendarDay = (value: string): boolean => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

const CHANNEL_CEILING = 1000;

interface CountRow {
    channelId: number;
    side: ParitySide;
    hasLink: boolean;
    partnerHasTerritory: boolean;
    kindDiffers: boolean;
    n: number;
}

interface SampleRow extends Omit<CountRow, 'n'> {
    counterpartyId: number;
    counterpartyErpId: string;
    territoryId: number;
    kind: string;
}

const REASON_FIELD: Record<
    ParityReason,
    'noPartner' | 'partnerHasNoTerritory' | 'otherTerritory' | 'kindDiffers' | 'derivedOnly'
> = {
    'no-partner': 'noPartner',
    'partner-has-no-territory': 'partnerHasNoTerritory',
    'partner-in-other-territory': 'otherTerritory',
    'kind-differs': 'kindDiffers',
    'not-in-stored': 'derivedOnly',
};

// Read-only check of the cutover: the stored counterparty members against the view derived from the partners.
@Injectable()
export class TerritoryParityService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: TerritoryScopeService,
        private readonly partnerScopes: PartnerScopeService,
    ) {}

    async report(
        ctx: RequestContext,
        asOf: string | null | undefined,
        take: number | null | undefined,
    ): Promise<TerritoryParityDto> {
        if (
            (await this.scopes.resolve(ctx)).kind !== 'all' ||
            !(await this.partnerScopes.resolve(ctx)).all
        ) {
            throw new ForbiddenError();
        }
        if (asOf && !isCalendarDay(asOf)) throw new UserInputError('Invalid day');
        const day = asOf || todayIso();
        const counts = await ctxQuery<CountRow[]>(this.connection, ctx, PARITY_COUNTS_SQL, [day]);
        const limit = clampTake(take ?? undefined);
        const samples =
            limit === 0
                ? []
                : await ctxQuery<SampleRow[]>(this.connection, ctx, PARITY_SAMPLE_SQL, [
                      day,
                      limit,
                  ]);
        const channels = await ctxQueryBounded<{ id: number; name: string }>(
            this.connection,
            ctx,
            'SELECT id, name FROM sales_channel ORDER BY id',
            [],
            CHANNEL_CEILING,
        );
        return {
            day,
            channels: channels
                .filter(channel => counts.some(row => Number(row.channelId) === Number(channel.id)))
                .map(channel => this.channel(channel, counts)),
            sample: samples.map(row => ({
                counterpartyId: String(row.counterpartyId),
                counterpartyErpId: row.counterpartyErpId,
                channelId: String(row.channelId),
                territoryId: String(row.territoryId),
                kind: row.kind,
                side: row.side,
                reason: parityReason(row) as ParityReason,
            })),
        };
    }

    private channel(
        channel: { id: number; name: string },
        counts: CountRow[],
    ): TerritoryParityDto['channels'][number] {
        const out = {
            channelId: String(channel.id),
            channelName: channel.name,
            stored: 0,
            derived: 0,
            matching: 0,
            noPartner: 0,
            partnerHasNoTerritory: 0,
            otherTerritory: 0,
            kindDiffers: 0,
            derivedOnly: 0,
        };
        for (const row of counts.filter(r => Number(r.channelId) === Number(channel.id))) {
            const n = Number(row.n);
            if (row.side !== 'derived') out.stored += n;
            if (row.side !== 'stored') out.derived += n;
            const reason = parityReason(row);
            if (reason) out[REASON_FIELD[reason]] += n;
            else out.matching += n;
        }
        return out;
    }
}
