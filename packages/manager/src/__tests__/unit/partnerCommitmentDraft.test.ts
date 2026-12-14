import { describe, expect, it } from 'vitest';
import en from '../../i18n/en/partnerCommitmentTree';
import ru from '../../i18n/ru/partnerCommitmentTree';
import {
    coverageOf,
    distributionParts,
    draftComplete,
    emptyContract,
    emptyPart,
    plainNumber,
} from '../../utils/partnerCommitmentDraft';

const keys = (value: object, prefix = ''): string[] =>
    Object.entries(value).flatMap(([key, v]) =>
        typeof v === 'object' ? keys(v as object, `${prefix}${key}.`) : [`${prefix}${key}`],
    );

describe('partner commitment draft', () => {
    it('covers decimals exactly and reports the gap or the surplus', () => {
        expect(coverageOf('0.3', [{ target: '0.1' }, { target: '0.2' }]).undistributed).toBe(0);
        expect(coverageOf('10', [{ target: '4' }])).toMatchObject({ undistributed: 6, surplus: 0 });
        expect(coverageOf('10', [{ target: '12' }]).surplus).toBe(2);
    });

    it('is complete only with a counterparty, a contract and positive targets', () => {
        const part = { ...emptyPart(), counterpartyId: '1', target: '5' };
        expect(draftComplete([part])).toBe(true);
        expect(draftComplete([{ ...part, contracts: [emptyContract()] }])).toBe(false);
        expect(draftComplete([{ ...part, scope: 'brand' }])).toBe(false);
    });

    it('sends only the reference of the chosen scope and no empty dates', () => {
        const part = { ...emptyPart(), brandManufacturerId: 'b', target: ' 5 ' };
        part.contracts = [{ ...emptyContract(), contractId: '2', target: '5' }];
        const [sent] = distributionParts([part]);
        expect(sent).toMatchObject({ target: '5', brandManufacturerId: null });
        expect(sent.contracts[0]).toMatchObject({ validFrom: null, validTo: null });
        expect(plainNumber('100.500')).toBe('100.5');
        expect(plainNumber('100')).toBe('100');
    });

    it('has the same texts in both languages', () => {
        expect(keys(ru)).toEqual(keys(en));
    });
});
