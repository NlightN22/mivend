import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { Counterparty } from '@mivend/plugin-counterparty';
import { setOwner } from './partner-owner-kit';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

// Real Postgres: what global search may answer for a partner, under partner and counterparty visibility.
let f: PartnerFixture;

beforeAll(async () => {
    f = await createPartnerFixture('partners_search');
});
beforeEach(async () => {
    await f.reset();
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const partnerOf = async (
    name: string,
    counterpartyName: string,
    owner: string,
): Promise<{ id: number; counterpartyId: number; inn: string }> => {
    const counterpartyId = await f.counterparty(counterpartyName);
    const created = await f.write.create(f.ctx, {
        counterpartyId: String(counterpartyId),
        name,
        responsibleAdministratorId: '1',
    });
    await setOwner(f.dataSource, Number(created.id), owner);
    const { inn } = await f.dataSource
        .getRepository(Counterparty)
        .findOneByOrFail({ id: counterpartyId });
    return { id: Number(created.id), counterpartyId, inn: inn as string };
};
const found = async (term: string): Promise<string[]> =>
    (await f.read.search(f.ctx, term, 5)).map(p => p.name);
const asManager = (administratorId: number): void => {
    f.state.scope = { kind: 'own', administratorId };
    f.state.counterpartyScope = { kind: 'all' };
};

describe('partner global search', () => {
    it('finds a partner by its name, number and the name or tax id of a counterparty', async () => {
        const made = await partnerOf('Alder', 'Birch Trading', '2');
        const [{ number }] = await f.dataSource.query(`SELECT number FROM partner WHERE id = $1`, [
            made.id,
        ]);
        for (const term of ['ald', number, 'birch', made.inn]) {
            expect(await found(term), term).toEqual(['Alder']);
        }
        expect(await found('50%_')).toEqual([]);
    });

    it("answers nothing of another manager's partner, by any of its keys", async () => {
        const own = await partnerOf('Cedar own', 'Shared word one', '2');
        const other = await partnerOf('Cedar other', 'Shared word two', '3');
        asManager(2);
        expect(await found('cedar')).toEqual(['Cedar own']);
        expect(await found('shared word')).toEqual(['Cedar own']);
        expect(await found(other.inn)).toEqual([]);
        expect(await found(own.inn)).toEqual(['Cedar own']);
    });

    it('does not match through a counterparty the caller cannot see', async () => {
        const made = await partnerOf('Elm', 'Hidden Hazel', '2');
        f.state.hiddenCounterparties = [made.counterpartyId];
        expect(await found('hazel')).toEqual([]);
        expect(await found(made.inn)).toEqual([]);
        expect(await found('elm')).toEqual(['Elm']);
    });

    it('does not match through a closed link or show a retired partner', async () => {
        const made = await partnerOf('Fir', 'Gone Ginkgo', '2');
        await f.dataSource.query(
            `UPDATE partner_counterparty SET "validTo" = CURRENT_DATE WHERE "partnerId" = $1`,
            [made.id],
        );
        expect(await found('ginkgo')).toEqual([]);
        const survivor = await partnerOf('Fir survivor', 'Other', '2');
        await f.dataSource.query(`UPDATE partner SET "retiredIntoPartnerId" = $2 WHERE id = $1`, [
            made.id,
            survivor.id,
        ]);
        expect(await found('fir')).toEqual(['Fir survivor']);
    });

    it('is empty for a scope with nobody in it', async () => {
        await partnerOf('Juniper', 'Larch', '2');
        f.state.scope = { kind: 'own' };
        expect(await found('juniper')).toEqual([]);
    });

    it('drops a counterparty hit only when its partner is visible to the caller', async () => {
        await partnerOf('Maple own', 'Own Oak', '2');
        await partnerOf('Maple other', 'Foreign Oak', '3');
        await f.counterparty('Free Oak');
        const hits = async (): Promise<string[]> => {
            const qb = f.dataSource.getRepository(Counterparty).createQueryBuilder('c');
            await f.read.excludeHeldByVisiblePartner(f.ctx, qb);
            return (await qb.orderBy('c.shortName').getMany()).map(c => c.shortName);
        };
        expect(await hits()).toEqual(['Free Oak']);
        asManager(2);
        expect(await hits()).toEqual(['Foreign Oak', 'Free Oak']);
        f.state.scope = { kind: 'own' };
        expect(await hits()).toEqual(['Foreign Oak', 'Free Oak', 'Own Oak']);
    });
});
