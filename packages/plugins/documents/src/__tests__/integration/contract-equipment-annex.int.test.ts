import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { block, createAnnexHarness, ctx, type AnnexHarness } from './equipment-annex-harness';

vi.mock('../../contract-forms/contract-form-source', () => ({
    loadCounterparty: async () => ({ legalName: 'Buyer', inn: '1', legalAddress: 'A' }),
    loadOrganization: async () => null,
    loadPriceTypeName: async () => null,
    withScopeNames: async (_c: unknown, _x: unknown, rows: unknown[]) => rows,
}));

const KIND = 'contract-equipment-annex';
let h: AnnexHarness;

beforeAll(async () => {
    h = await createAnnexHarness('contract_equipment_annex');
});
afterAll(() => h.close());
beforeEach(() => h.reset());

describe('equipment annex issue', () => {
    it('issues an annex linked to the contract with the block figures, terms, language and hashes', async () => {
        const row = await h.annexes.issue(ctx, '5', {
            equipmentDescription: 'Fridge, 2 pcs',
            language: 'en',
        });
        expect(row).toMatchObject({
            templateKind: KIND,
            contractId: 5,
            language: 'en',
            bodySha256: 'a'.repeat(64),
            contentSha256: 'b'.repeat(64),
            annexValueMinor: '1250050',
            annexBrandId: 'm1',
            annexTermTo: '2030-01-09',
            previousAnnexUuid: null,
            settlement: null,
        });
        expect(row.number).toMatch(/^\d+$/);
        expect(h.state.values[0]).toMatchObject({
            equipmentDescription: 'Fridge, 2 pcs',
            equipmentValue: '12500.50',
            brandName: 'Brand One',
            documentNumber: row.number,
        });
        expect(h.state.values[0]).not.toHaveProperty('shortfall');
    });

    it('makes a new document with its own uuid and number on every print', async () => {
        const [a, b] = await Promise.all([h.original(), h.original()]);
        expect(a.uuid).not.toBe(b.uuid);
        expect(a.number).not.toBe(b.number);
        expect(await h.count()).toBe(2);
    });

    it('is refused without equipment, without a description and for a hidden contract, and stores nothing', async () => {
        h.state.blocks = [];
        await expect(h.original()).rejects.toThrow(/no equipment/);
        h.state.blocks = [block];
        await expect(
            h.annexes.issue(ctx, '5', { equipmentDescription: '', language: 'ru' }),
        ).rejects.toThrow(/description is required/);
        h.state.visible = false;
        await expect(h.original()).rejects.toThrow(/Contract not found/);
        expect(await h.count()).toBe(0);
    });
});
