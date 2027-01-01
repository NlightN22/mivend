import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';
import type { Contract, ContractEquipmentBlockService } from '@mivend/plugin-counterparty';

import {
    equipmentAnnexValues,
    minorToDecimal,
} from '../../contract-forms/contract-equipment-annex';
import { loadEquipmentAnnex } from '../../contract-forms/contract-equipment-annex-source';
import {
    CONTRACT_EQUIPMENT_ANNEX_KIND,
    CONTRACT_FORM_PLACEHOLDERS,
} from '../../contract-forms/contract-form-kinds';
import { contractFormValues } from '../../contract-forms/contract-form-values';
import { defaultBody } from '../../templates/default-bodies';
import { renderTemplate, validateTemplateBody } from '../../templates/template-engine';

const ctx = {} as RequestContext;
const contract = { number: '0000042', contractDate: '2026-01-10', currency: 'RUB' } as Contract;
const okBlock = {
    state: 'OK',
    brandManufacturerId: 'm1',
    valueMinor: '1250050',
    writeOffPercent: '15.00',
    validFrom: '2026-01-10',
    validTo: '2030-01-09',
    remainingMinor: '900000',
};

const connection = (brand: string | null): never =>
    ({
        getRepository: () => ({ query: vi.fn(async () => (brand ? [{ name: brand }] : [])) }),
    }) as never;
const blocks = (block: unknown): ContractEquipmentBlockService =>
    ({
        forContracts: vi.fn(async () => (block ? [block] : [])),
    }) as unknown as ContractEquipmentBlockService;

describe('equipment annex source', () => {
    it('formats minor units', () => {
        expect(minorToDecimal('1250050')).toBe('12500.50');
        expect(minorToDecimal('5')).toBe('0.05');
    });

    it('reads the block at the print date and the brand name', async () => {
        const e = await loadEquipmentAnnex(
            connection('Brand One'),
            ctx,
            blocks(okBlock),
            contract,
            ' Fridge x2 ',
        );
        expect(e).toMatchObject({
            description: 'Fridge x2',
            brandName: 'Brand One',
            remainingMinor: '900000',
        });
    });

    it('refuses without a block, without a description and while the turnover is unavailable', async () => {
        const run = (block: unknown, text: string | null): Promise<unknown> =>
            loadEquipmentAnnex(connection(null), ctx, blocks(block), contract, text);
        await expect(run(null, 'x')).rejects.toThrow(/no equipment/);
        await expect(run(okBlock, '  ')).rejects.toThrow(/description is required/);
        await expect(run(okBlock, 'x'.repeat(4001))).rejects.toThrow(/description is required/);
        await expect(
            run({ ...okBlock, state: 'UNAVAILABLE', remainingMinor: null }, 'x'),
        ).rejects.toThrow(/could not be read/);
    });
});

describe('equipment annex values and default bodies', () => {
    const equipment = {
        description: 'Fridge <b>',
        brandName: 'Brand One',
        brandManufacturerId: 'm1',
        valueMinor: '1250050',
        writeOffPercent: '15.00',
        validFrom: '2026-01-10',
        validTo: '2030-01-09',
        remainingMinor: '900000',
    };
    const values = (lang: 'ru' | 'en'): ReturnType<typeof contractFormValues> =>
        contractFormValues(
            CONTRACT_EQUIPMENT_ANNEX_KIND,
            {
                contract: { ...contract, signerName: 'B. Signer' } as Contract,
                counterparty: { legalName: 'Buyer LLC', inn: '1', legalAddress: 'S' },
                organization: { legalName: 'Seller LLC' } as never,
                commitments: [],
                amendment: null,
                equipment,
                number: '1000000007',
                issueDate: '2026-12-30',
            },
            lang,
        );

    it('builds exactly the declared placeholders, also without equipment', () => {
        const declared = CONTRACT_FORM_PLACEHOLDERS[CONTRACT_EQUIPMENT_ANNEX_KIND].map(
            p => p.code,
        ).sort();
        expect(Object.keys(values('ru')).sort()).toEqual(declared);
        expect(Object.keys(equipmentAnnexValues(null, 'ru'))).toHaveLength(7);
    });

    it('prints dates and money per language', () => {
        expect(values('ru')).toMatchObject({
            equipmentValue: '12500.50',
            shortfall: '9000.00',
            termStart: '10.01.2026',
            termEnd: '09.01.2030',
        });
        expect(values('en')).toMatchObject({ termStart: '2026-01-10', brandName: 'Brand One' });
    });

    it.each(['ru', 'en'] as const)(
        'default %s body validates, renders and escapes the description',
        lang => {
            const body = defaultBody(CONTRACT_EQUIPMENT_ANNEX_KIND, lang) as string;
            validateTemplateBody(CONTRACT_EQUIPMENT_ANNEX_KIND, body);
            const html = renderTemplate(CONTRACT_EQUIPMENT_ANNEX_KIND, body, values(lang));
            expect(html).not.toContain('{{');
            expect(html).toContain('Fridge &lt;b&gt;');
            expect(html).toContain('1000000007');
        },
    );
});
