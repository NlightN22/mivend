import { expect } from 'vitest';

import { Partner } from '../../entities/partner.entity';
import { PartnerCounterparty } from '../../entities/partner-counterparty.entity';
import { PartnerStructureLog } from '../../entities/partner-structure-log.entity';
import type { PartnerFixture } from './partner-fixture';

let current: PartnerFixture | undefined;
export const useFixture = (fixture: PartnerFixture): void => {
    current = fixture;
};
const fx = (): PartnerFixture => {
    if (!current) throw new Error('fixture not set');
    return current;
};

export const mk = async (name: string, extra = 0): Promise<{ id: number; cps: number[] }> => {
    const first = await fx().counterparty(`${name} 0`);
    const id = Number(
        (
            await fx().write.create(fx().ctx, {
                counterpartyId: String(first),
                name,
                responsibleAdministratorId: '1',
            })
        ).id,
    );
    const cps = [first];
    for (let i = 1; i <= extra; i++) {
        const c = await fx().counterparty(`${name} ${i}`);
        await fx().links.link(fx().ctx, id, c);
        cps.push(c);
    }
    return { id, cps };
};
export const open = (partnerId: number): Promise<PartnerCounterparty[]> =>
    fx()
        .dataSource.getRepository(PartnerCounterparty)
        .find({ where: { partnerId } })
        .then(rows => rows.filter(r => r.validTo === null));
export const code = async (p: Promise<unknown>): Promise<string | undefined> =>
    p.then(
        () => undefined,
        e => e.extensions?.code,
    );
export const logs = (): Promise<PartnerStructureLog[]> =>
    fx()
        .dataSource.getRepository(PartnerStructureLog)
        .find({ order: { id: 'ASC' } });

export async function assertInvariants(): Promise<void> {
    const rows = await fx().dataSource.getRepository(PartnerCounterparty).find();
    const openRows = rows.filter(r => r.validTo === null);
    const perCounterparty = new Map<number, number>();
    for (const r of openRows)
        perCounterparty.set(r.counterpartyId, (perCounterparty.get(r.counterpartyId) ?? 0) + 1);
    expect([...perCounterparty.values()].every(n => n === 1)).toBe(true);
    const partners = await fx().dataSource.getRepository(Partner).find();
    for (const p of partners.filter(x => x.retiredIntoPartnerId === null)) {
        expect(openRows.filter(r => r.partnerId === Number(p.id)).length).toBeGreaterThanOrEqual(1);
    }
}
