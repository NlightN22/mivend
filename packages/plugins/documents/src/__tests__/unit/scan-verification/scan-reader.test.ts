import { describe, expect, it } from 'vitest';

import {
    countPdfPages,
    MAX_SCAN_PAGES,
    readScan,
    ScanUnreadableError,
} from '../../../scan-verification/scan-reader';
import { CODE_TEXT, scanPdf, scanPng } from '../../fixtures/scan-fixtures';

const codes = (r: { pageCodes: Array<Array<{ number: string }>> }): string[] =>
    r.pageCodes.map(p => p.map(c => c.number).join(','));

describe('readScan', () => {
    it('reads the code of every PDF page and counts the pages without one', async () => {
        const r = await readScan(scanPdf([CODE_TEXT, null, CODE_TEXT]), 'application/pdf');
        expect(r.pages).toBe(3);
        expect(codes(r)).toEqual(['0700000042', '', '0700000042']);
    });

    it('counts the pages of a PDF', async () => {
        expect(await countPdfPages(scanPdf([null, null]))).toBe(2);
    });

    it('reads a PNG photo, straight and slightly rotated', async () => {
        for (const degrees of [0, 4]) {
            const r = await readScan(await scanPng(CODE_TEXT, degrees), 'image/png');
            expect(r.pages).toBe(1);
            expect(codes(r)).toEqual(['0700000042']);
        }
    });

    it('returns no code for a page with other codes or none', async () => {
        const r = await readScan(await scanPng(null), 'image/png');
        expect(codes(r)).toEqual(['']);
        const other = await readScan(scanPdf(['https://example.test/x']), 'application/pdf');
        expect(codes(other)).toEqual(['']);
    });

    it('refuses bytes that are not a file of the claimed type', async () => {
        await expect(readScan(Buffer.from('not a pdf'), 'application/pdf')).rejects.toMatchObject({
            reason: 'bad-file',
        });
        await expect(readScan(Buffer.from('not a png'), 'image/png')).rejects.toBeInstanceOf(
            ScanUnreadableError,
        );
    });

    it('refuses a PDF with more pages than the budget', async () => {
        const pages = Array<string | null>(MAX_SCAN_PAGES + 1).fill(null);
        await expect(readScan(scanPdf(pages), 'application/pdf')).rejects.toMatchObject({
            reason: 'too-many-pages',
        });
    });

    it('stops waiting for a read that exceeds the time budget', async () => {
        await expect(readScan(scanPdf([CODE_TEXT]), 'application/pdf', 0)).rejects.toMatchObject({
            reason: 'timeout',
        });
        await expect(readScan(await scanPng(CODE_TEXT), 'image/png', 0)).rejects.toMatchObject({
            reason: 'timeout',
        });
    });
});
