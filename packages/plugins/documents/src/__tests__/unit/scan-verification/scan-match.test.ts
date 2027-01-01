import { describe, expect, it } from 'vitest';

import type { ScanCode } from '../../../scan-verification/scan-code';
import {
    evaluateScan,
    type IssuedRecord,
    type ScanExpectation,
} from '../../../scan-verification/scan-match';
import { DOC_UUID } from '../../fixtures/scan-fixtures';

const code: ScanCode = { uuid: DOC_UUID, number: '0700000042', hash8: 'a1b2c3d4' };
const record: IssuedRecord = {
    uuid: DOC_UUID,
    number: '0700000042',
    contractId: 10,
    amendmentId: null,
    bodySha256: 'a1b2c3d4' + 'f'.repeat(56),
    pdfPages: 2,
};
const expected: ScanExpectation = { contractId: 10, amendmentId: null };
const twoPages = { pages: 2, pageCodes: [[code], [code]] };

describe('evaluateScan', () => {
    it('finds the issued document when code, contract, number, hash and pages agree', () => {
        const v = evaluateScan(twoPages, record, expected);
        expect(v.status).toBe('found');
        expect(v.facts).toMatchObject({ documentNumber: '0700000042', issuedPages: 2, failed: [] });
    });

    it('is no-code for a readable scan without any of our codes', () => {
        const v = evaluateScan({ pages: 3, pageCodes: [[], [], []] }, null, expected);
        expect(v).toMatchObject({ status: 'no-code', facts: { pages: 3, pagesWithoutCode: 3 } });
    });

    it('is partial when a page has no code or the page count differs', () => {
        const a = evaluateScan({ pages: 2, pageCodes: [[code], []] }, record, expected);
        expect(a).toMatchObject({ status: 'partial', facts: { pagesWithoutCode: 1 } });
        expect(a.facts.failed).toEqual(['pages-without-code']);
        const b = evaluateScan({ pages: 3, pageCodes: [[code], [code], [code]] }, record, expected);
        expect(b.status).toBe('partial');
        expect(b.facts.failed).toEqual(['page-count-differs']);
    });

    it('does not compare pages when the issued PDF could not be read', () => {
        const v = evaluateScan(
            { pages: 5, pageCodes: Array(5).fill([code]) },
            { ...record, pdfPages: null },
            expected,
        );
        expect(v.status).toBe('found');
    });

    it.each([
        ['an unknown document', null, 'document-unknown'],
        ['another contract', { ...record, contractId: 11 }, 'other-contract'],
        ['another number', { ...record, number: '0700000043' }, 'number-differs'],
        [
            'another body hash',
            { ...record, bodySha256: 'deadbeef' + '0'.repeat(56) },
            'hash-differs',
        ],
    ])('is a mismatch for %s', (_name, rec, reason) => {
        const v = evaluateScan(twoPages, rec as IssuedRecord | null, expected);
        expect(v.status).toBe('mismatch');
        expect(v.facts.failed).toContain(reason);
    });

    it('is a mismatch when the codes name several documents', () => {
        const other = { ...code, uuid: '11111111-1111-4111-8111-111111111111' };
        const v = evaluateScan({ pages: 2, pageCodes: [[code], [other]] }, record, expected);
        expect(v.status).toBe('mismatch');
        expect(v.facts.failed).toContain('several-documents');
    });

    it('checks the amendment of an amendment file', () => {
        const amended = { ...record, amendmentId: 5 };
        expect(evaluateScan(twoPages, amended, { contractId: 10, amendmentId: 5 }).status).toBe(
            'found',
        );
        const v = evaluateScan(twoPages, amended, { contractId: 10, amendmentId: 6 });
        expect(v.status).toBe('mismatch');
        expect(v.facts.failed).toContain('other-amendment');
    });

    it('accepts a record without a stored body hash (issued before the hash existed)', () => {
        expect(evaluateScan(twoPages, { ...record, bodySha256: null }, expected).status).toBe(
            'found',
        );
    });
});
