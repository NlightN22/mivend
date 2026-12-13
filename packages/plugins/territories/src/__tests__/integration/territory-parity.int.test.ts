import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ForbiddenError, UserInputError } from '@vendure/core';
import { dropTestSchema } from 'shared';

import { PartnerTerritoryMember } from '../../entities/partner-territory-member.entity';
import { derivedMembershipSql } from '../../partner-territory/derived-membership-sql';
import { todayIso } from '../../date-rules';
import { seedStored } from './stored-members';
import { createFixture, type Fixture } from './fixture';

// Real Postgres: the interval intersection and the full join of the parity are decided in SQL.
let f: Fixture;
let b2bA: number;
let b2bB: number;
const day = todayIso();

const cp = async (territoryId?: number): Promise<number> => {
    const id = Number((await f.counterparty(true)).id);
    if (territoryId) await seedStored(f, territoryId, [id], '2026-01-01');
    return id;
};
const partnerOf = async (name: string): Promise<number> =>
    Number((await f.partners.partner(name)).id);
const member = (
    partnerId: number,
    territoryId: number,
    from: string,
    to: string | null,
    kind: 'primary' | 'product' = 'primary',
): Promise<PartnerTerritoryMember> =>
    f.dataSource.getRepository(PartnerTerritoryMember).save(
        new PartnerTerritoryMember({
            partnerId,
            territoryId,
            channelId: territoryId === b2bA || territoryId === b2bB ? b2bChannel : 0,
            kind,
            validFrom: from,
            validTo: to,
        }),
    );
let b2bChannel: number;
const derived = (
    counterpartyId: number,
): Promise<Array<{ partnerId: number; validFrom: string; validTo: string | null }>> =>
    f.dataSource.query(
        `SELECT "partnerId", "validFrom"::text AS "validFrom", "validTo"::text AS "validTo"
         FROM (${derivedMembershipSql()}) d WHERE "counterpartyId" = $1 ORDER BY "validFrom"`,
        [counterpartyId],
    );

beforeAll(async () => {
    f = await createFixture('territories_parity', { mirror: false });
});

beforeEach(async () => {
    await f.reset();
    f.partners.scope.all = true;
    f.state.scope = { kind: 'all', administratorId: '1' };
    const a = await f.territory('a', 'dept-1', 'b2b');
    b2bA = Number(a.id);
    b2bB = Number((await f.territory('b', 'dept-1', 'b2b')).id);
    b2bChannel = Number(a.channelId);
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('derived membership fragment', () => {
    it('cuts the periods of the link and the member; touching periods share no day', async () => {
        const c = await cp();
        const p1 = await partnerOf('p1');
        const p2 = await partnerOf('p2');
        await f.partners.link(p1, c, '2026-01-01', '2026-06-01');
        await f.partners.link(p2, c, '2026-06-01', null);
        await member(p1, b2bA, '2026-03-01', null);
        await member(p2, b2bB, '2026-01-01', '2026-09-01');

        expect(await derived(c)).toEqual([
            { partnerId: p1, validFrom: '2026-03-01', validTo: '2026-06-01' },
            { partnerId: p2, validFrom: '2026-06-01', validTo: '2026-09-01' },
        ]);
    });

    it('a member that ends the day the link starts yields nothing', async () => {
        const c = await cp();
        const p = await partnerOf('p');
        await f.partners.link(p, c, '2026-06-01', null);
        await member(p, b2bA, '2026-01-01', '2026-06-01');
        expect(await derived(c)).toEqual([]);
    });
});

describe('territory cutover parity', () => {
    it('counts agreement and each kind of difference per channel', async () => {
        const agree = await cp(b2bA);
        const noPartner = await cp(b2bA);
        const bare = await cp(b2bA);
        const elsewhere = await cp(b2bA);
        const fresh = await cp();
        const p = await partnerOf('agree');
        const bareP = await partnerOf('bare');
        const other = await partnerOf('other');
        const freshP = await partnerOf('fresh');
        await f.partners.link(p, agree);
        await f.partners.link(bareP, bare);
        await f.partners.link(other, elsewhere);
        await f.partners.link(freshP, fresh);
        await member(p, b2bA, '2026-01-01', null);
        await member(other, b2bB, '2026-01-01', null);
        await member(freshP, b2bA, '2026-01-01', null);

        const report = await f.partners.parity.report(f.ctx, day, 50);
        expect(report.channels).toHaveLength(1);
        expect(report.channels[0]).toMatchObject({
            channelName: 'b2b',
            stored: 4,
            derived: 3,
            matching: 1,
            noPartner: 1,
            partnerHasNoTerritory: 1,
            otherTerritory: 1,
            derivedOnly: 2,
        });
        const reasons = new Map(
            report.sample.map(r => [`${r.counterpartyId}:${r.side}`, r.reason]),
        );
        expect(reasons.get(`${noPartner}:stored`)).toBe('no-partner');
        expect(reasons.get(`${bare}:stored`)).toBe('partner-has-no-territory');
        expect(reasons.get(`${elsewhere}:stored`)).toBe('partner-in-other-territory');
        expect(reasons.get(`${fresh}:derived`)).toBe('not-in-stored');
        expect(report.sample.every(r => r.counterpartyErpId.length > 0)).toBe(true);
    });

    it('the same territory held with another kind is one kind-differs pair, not other-territory', async () => {
        const c = await cp(b2bA);
        const p = await partnerOf('p');
        await f.partners.link(p, c);
        await member(p, b2bA, '2026-01-01', null, 'product');
        const report = await f.partners.parity.report(f.ctx, day, 10);
        expect(report.channels[0]).toMatchObject({
            matching: 0,
            otherTerritory: 0,
            derivedOnly: 0,
            kindDiffers: 2,
        });
        expect(report.sample.map(r => r.reason)).toEqual(['kind-differs', 'kind-differs']);
    });

    it('reads another day: a link that ended before it leaves the counterparty without a partner', async () => {
        const c = await cp(b2bA);
        const p = await partnerOf('p');
        await f.partners.link(p, c, '2020-01-01', '2026-02-01');
        await member(p, b2bA, '2026-01-01', null);
        const before = await f.partners.parity.report(f.ctx, '2026-01-15', 10);
        expect(before.channels[0]).toMatchObject({ matching: 1, noPartner: 0 });
        const after = await f.partners.parity.report(f.ctx, '2026-03-01', 10);
        expect(after.channels[0]).toMatchObject({ matching: 0, noPartner: 1 });
    });

    it('bounds the sample and keeps the statement count flat as the differences grow', async () => {
        const statements = async (take: number): Promise<number> => {
            let count = 0;
            const original = f.dataSource.logger;
            Object.assign(f.dataSource, { logger: { ...original, logQuery: () => (count += 1) } });
            try {
                await f.partners.parity.report(f.ctx, day, take);
            } finally {
                Object.assign(f.dataSource, { logger: original });
            }
            return count;
        };
        for (let i = 0; i < 3; i += 1) await cp(b2bA);
        const small = await statements(5);
        for (let i = 0; i < 30; i += 1) await cp(b2bB);
        const large = await statements(5);
        expect(large).toBe(small);
        const report = await f.partners.parity.report(f.ctx, day, 5);
        expect(report.sample).toHaveLength(5);
        expect(report.channels[0].noPartner).toBe(33);
        expect((await f.partners.parity.report(f.ctx, day, 0)).sample).toEqual([]);
    });

    it('needs the whole-company territory and partner scope and a real day', async () => {
        f.partners.scope.all = false;
        await expect(f.partners.parity.report(f.ctx, day, 5)).rejects.toBeInstanceOf(
            ForbiddenError,
        );
        f.partners.scope.all = true;
        f.state.scope = { kind: 'own', administratorId: '3' };
        await expect(f.partners.parity.report(f.ctx, day, 5)).rejects.toBeInstanceOf(
            ForbiddenError,
        );
        f.state.scope = { kind: 'all', administratorId: '1' };
        for (const bad of ['2026-13', '2026-02-31', '2026-13-01', '2026-00-10', '2026-12-32'])
            await expect(f.partners.parity.report(f.ctx, bad, 5)).rejects.toBeInstanceOf(
                UserInputError,
            );
    });
});
