import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { EquipmentSettlementService } from '../../contract-forms/equipment-settlement.service';
import { outcomeText } from '../../contract-forms/settlement-act-outcomes';
import { settlementActValues } from '../../contract-forms/contract-equipment-settlement';

const ctx = {} as RequestContext;
const UUID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const carry = {
    equipmentDescription: 'Fridge',
    brandManufacturerId: 'm1',
    writeOffPercent: '10',
    termFrom: '2031-01-01',
    termTo: '2033-12-31',
};
const base = { annexUuid: UUID, outcome: 'carry_over', language: 'ru' as const, carryOver: carry };

function build(): {
    service: EquipmentSettlementService;
    lock: ReturnType<typeof vi.fn>;
} {
    const lock = vi.fn();
    const service = new EquipmentSettlementService(
        { withTransaction: lock, getRepository: lock } as never,
        {} as never,
        {} as never,
        {} as never,
    );
    return { service, lock };
}

describe('EquipmentSettlementService refusals before anything is locked', () => {
    it('refuses an unknown outcome', async () => {
        const { service, lock } = build();
        await expect(service.issue(ctx, { ...base, outcome: 'forgive' })).rejects.toThrow(
            /Unknown settlement outcome/,
        );
        expect(lock).not.toHaveBeenCalled();
    });

    it('needs the returned equipment for a return', async () => {
        const { service } = build();
        await expect(
            service.issue(ctx, { ...base, outcome: 'return', returnedEquipment: ' ' }),
        ).rejects.toThrow(/returned equipment/);
    });

    it.each([
        { brandManufacturerId: '' },
        { writeOffPercent: '101' },
        { writeOffPercent: 'x' },
        { termFrom: '' },
        { termTo: '2030-12-31' },
        { termTo: '31.12.2033' },
    ])('refuses a carry-over with invalid terms %j', async over => {
        const { service, lock } = build();
        await expect(
            service.issue(ctx, { ...base, carryOver: { ...carry, ...over } }),
        ).rejects.toThrow(/brand, a share/);
        expect(lock).not.toHaveBeenCalled();
    });

    it('needs the description of the next annex', async () => {
        const { service } = build();
        await expect(
            service.issue(ctx, { ...base, carryOver: { ...carry, equipmentDescription: ' ' } }),
        ).rejects.toThrow(/description is required/);
    });
});

describe('settlement act values', () => {
    const source = {
        annexNumber: '1000000007',
        annexDate: '2026-01-10',
        termEnd: '2030-01-09',
        valueMinor: '1250050',
        shortfallMinor: '250050',
        currency: 'RUB',
        returnedEquipment: 'Fridge <b>',
        newAnnex: { number: '1000000099', date: '2030-02-01' },
    };

    it('prints the repaid part, the shortfall and the sentence of the chosen outcome in both languages', () => {
        const ru = settlementActValues({ ...source, outcome: 'carry_over' }, 'ru');
        expect(ru).toMatchObject({
            repaid: '10000.00',
            shortfall: '2500.50',
            termEnd: '09.01.2030',
        });
        expect(ru.outcomeText).toContain('Приложение № 1000000099 от 01.02.2030');
        expect(ru.outcomeText).toContain('Приложение № 1000000007');
        const en = settlementActValues({ ...source, outcome: 'return' }, 'en');
        expect(en.outcomeText).toContain('Fridge <b>');
        expect(outcomeText('write_off', 'en', {} as never)).toContain('written off');
    });
});
