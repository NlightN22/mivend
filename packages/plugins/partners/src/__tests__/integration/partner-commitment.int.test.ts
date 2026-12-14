import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
    Contract,
    ContractAmendmentService,
    ContractCommitment,
    ContractCommitmentService,
    ContractEditService,
} from '@mivend/plugin-counterparty';
import { dropTestSchema } from 'shared';

import { PartnerCommitmentAccessService } from '../../commitment/partner-commitment-access.service';
import { PartnerCommitmentMaterializeService } from '../../commitment/partner-commitment-materialize.service';
import { PartnerCommitmentScopeService } from '../../commitment/partner-commitment-scope.service';
import { PartnerCommitmentStoreService } from '../../commitment/partner-commitment-store.service';
import { PartnerCommitmentTreeService } from '../../commitment/partner-commitment-tree.service';
import { PartnerCommitmentService } from '../../commitment/partner-commitment.service';
import type { CounterpartyPartInput } from '../../commitment/partner-commitment.types';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

// Real Postgres: the distribution rules, the signed contract commitments, scope and concurrent writers.
let f: PartnerFixture;
let service: PartnerCommitmentService;
let commitments: ContractCommitmentService;
let partnerId: number;
let first: { counterparty: number; contract: number };
let second: { counterparty: number; contract: number };

beforeAll(async () => {
    f = await createPartnerFixture('partner_commitment');
    await f.dataSource.query(
        `CREATE TABLE manufacturer ("externalId" varchar, "isActive" boolean);
         CREATE TABLE collection (id serial PRIMARY KEY, "parentId" integer);
         CREATE TABLE collection_translation (slug varchar, "baseId" integer);
         INSERT INTO manufacturer VALUES ('brand-1', true), ('brand-2', true)`,
    );
    let n = 0;
    const numbering = { next: async () => String(++n).padStart(7, '0') } as never;
    const edits = new ContractEditService(
        f.connection,
        f.counterpartyService,
        f.accessScope,
        numbering,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
    );
    commitments = new ContractCommitmentService(
        f.connection,
        edits,
        numbering,
        new ContractAmendmentService(f.connection, numbering),
    );
    const access = new PartnerCommitmentAccessService(
        f.connection,
        f.read,
        f.scopes,
        f.links,
        f.counterpartyService,
    );
    const scopes = new PartnerCommitmentScopeService(f.connection, commitments);
    service = new PartnerCommitmentService(
        f.connection,
        numbering,
        access,
        scopes,
        new PartnerCommitmentTreeService(f.connection, access, scopes, edits),
        new PartnerCommitmentStoreService(f.connection),
        new PartnerCommitmentMaterializeService(f.connection, commitments, edits),
    );
});

async function contractOf(counterparty: number): Promise<number> {
    const saved = await f.dataSource.getRepository(Contract).save(
        new Contract({
            number: `C${counterparty}`,
            counterpartyId: String(counterparty),
            organizationId: 'org-1',
            priceTypeId: 'pt-1',
            contractKind: 'sale',
            contractType: 'supply',
            currency: 'RUB',
            validFrom: '2027-01-01',
            validTo: '2027-12-31',
            isActive: true,
        }),
    );
    return Number(saved.id);
}

beforeEach(async () => {
    await f.reset();
    const own = await f.counterparty('first');
    const created = await f.write.create(f.ctx, {
        counterpartyId: String(own),
        name: 'P',
        responsibleAdministratorId: '1',
    });
    partnerId = Number(created.id);
    const other = await f.counterparty('second');
    await f.links.link(f.ctx, partnerId, other);
    first = { counterparty: own, contract: await contractOf(own) };
    second = { counterparty: other, contract: await contractOf(other) };
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const share = (
    side: { counterparty: number; contract: number },
    target: string,
    contractTarget = target,
): CounterpartyPartInput => ({
    counterpartyId: String(side.counterparty),
    scope: 'contract',
    target,
    contracts: [{ contractId: String(side.contract), scope: 'contract', target: contractTarget }],
});

const draft = () =>
    service.create(f.ctx, {
        partnerId: String(partnerId),
        kind: 'amount',
        currency: 'RUB',
        scope: 'contract',
        target: '100.50',
        mode: 'target',
        validFrom: '2027-01-01',
        validTo: '2027-12-31',
    });

const save = (id: unknown, expectedVersion: number, parts: CounterpartyPartInput[]) =>
    service.saveDistribution(f.ctx, {
        id: String(id),
        expectedVersion,
        parts,
        reason: 'agreed',
    });

const signed = () =>
    f.dataSource.getRepository(ContractCommitment).find({ order: { contractId: 'ASC' } });

async function effective() {
    const header = await draft();
    await save(header.id, 1, [share(first, '60'), share(second, '40.50')]);
    return service.activate(f.ctx, String(header.id), 2, 'start');
}

describe('PartnerCommitmentService on real Postgres', () => {
    it('saves an under-distributed draft but does not put it into effect', async () => {
        const header = await draft();
        await save(header.id, 1, [share(first, '60')]);
        await expect(service.activate(f.ctx, String(header.id), 2, 'start')).rejects.toThrow(
            /less than/,
        );
        await save(header.id, 2, [share(first, '60'), share(second, '40.50', '40')]);
        await expect(service.activate(f.ctx, String(header.id), 3, 'start')).rejects.toThrow(
            /less than/,
        );
        expect(await signed()).toHaveLength(0);
    });

    it('signs the contract commitments when put into effect and keeps them managed', async () => {
        const header = await effective();
        expect(header.status).toBe('effective');
        const rows = await signed();
        expect(rows.map(r => [r.contractId, r.target, r.partnerCommitmentId])).toEqual([
            [first.contract, '60.000', Number(header.id)],
            [second.contract, '40.500', Number(header.id)],
        ]);
        await expect(
            commitments.update(f.ctx, { id: rows[0].id, target: '1', reason: 'x' }),
        ).rejects.toThrow(/partner commitment/);
    });

    it('allows more than the target, refuses less, and follows the change on the contracts', async () => {
        const header = await effective();
        await expect(save(header.id, 3, [share(first, '60'), share(second, '20')])).rejects.toThrow(
            /less than/,
        );
        await save(header.id, 3, [share(first, '110')]);
        const rows = await signed();
        expect(rows.map(r => [r.target, r.isActive])).toEqual([
            ['110.000', true],
            ['40.500', false],
        ]);
        await service.cancel(f.ctx, String(header.id), 4, 'stopped');
        expect((await signed()).every(r => !r.isActive)).toBe(true);
    });

    it('lets one of two concurrent writers through, never both', async () => {
        const header = await effective();
        const results = await Promise.allSettled([
            save(header.id, 3, [share(first, '100.50'), share(second, '1')]),
            save(header.id, 3, [share(first, '1'), share(second, '100.50')]),
        ]);
        expect(results.map(r => r.status).sort()).toEqual(['fulfilled', 'rejected']);
        const rows = (await signed()).filter(r => r.isActive);
        expect(rows.reduce((sum, r) => sum + Number(r.target), 0)).toBeGreaterThanOrEqual(100.5);
    });

    it('refuses a wider part, a foreign contract and a counterparty of another partner', async () => {
        const header = await service.create(f.ctx, {
            partnerId: String(partnerId),
            kind: 'volume',
            scope: 'brand',
            brandManufacturerId: 'brand-1',
            target: '10',
            mode: 'target',
            validFrom: '2027-01-01',
            validTo: '2027-12-31',
        });
        await expect(save(header.id, 1, [share(first, '10')])).rejects.toThrow(/more products/);
        const brand = { scope: 'brand', brandManufacturerId: 'brand-1' };
        await expect(
            save(header.id, 1, [
                {
                    ...share(first, '10'),
                    ...brand,
                    contracts: [{ ...brand, contractId: String(second.contract), target: '10' }],
                },
            ]),
        ).rejects.toThrow(/not a live contract/);
        const stranger = await f.counterparty('stranger');
        await expect(
            save(header.id, 1, [
                { ...brand, counterpartyId: String(stranger), target: '10', contracts: [] },
            ]),
        ).rejects.toThrow(/does not belong/);
    });

    it('fails closed outside the partner scope or with a hidden counterparty', async () => {
        const header = await draft();
        f.state.hiddenCounterparties = [second.counterparty];
        await expect(save(header.id, 1, [share(first, '60')])).rejects.toThrow(/cannot see/);
        f.state.hiddenCounterparties = [];
        f.state.scope = { kind: 'own', administratorId: 7 };
        await expect(save(header.id, 1, [share(first, '60')])).rejects.toThrow(/not found/);
    });
});
