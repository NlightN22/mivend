import type { ScanCode } from './scan-code';

export type VerificationStatus = 'found' | 'partial' | 'mismatch' | 'no-code' | 'unreadable';

export interface IssuedRecord {
    uuid: string;
    number: string;
    contractId: number;
    amendmentId: number | null;
    bodySha256: string | null;
    // Pages of the stored issued PDF; null when it could not be read.
    pdfPages: number | null;
}

export interface ScanRead {
    pages: number;
    pageCodes: ScanCode[][];
}

export interface ScanExpectation {
    contractId: number;
    amendmentId: number | null;
}

export interface ScanVerdict {
    status: VerificationStatus;
    facts: {
        pages: number;
        pagesWithoutCode: number;
        documentNumber: string | null;
        issuedPages: number | null;
        failed: string[];
    };
}

// Advisory only: it compares the printed code with the issued record and never judges the signature.
export function evaluateScan(
    read: ScanRead,
    record: IssuedRecord | null,
    expected: ScanExpectation,
): ScanVerdict {
    const codes = read.pageCodes.flat();
    const pagesWithoutCode = read.pageCodes.filter(p => p.length === 0).length;
    const base = { pages: read.pages, pagesWithoutCode, documentNumber: null, issuedPages: null };
    if (codes.length === 0) return { status: 'no-code', facts: { ...base, failed: [] } };
    const mismatch: string[] = [];
    if (new Set(codes.map(c => c.uuid)).size > 1) mismatch.push('several-documents');
    const code = codes[0];
    if (!record) mismatch.push('document-unknown');
    else {
        if (record.contractId !== expected.contractId) mismatch.push('other-contract');
        else if (expected.amendmentId !== null && record.amendmentId !== expected.amendmentId) {
            mismatch.push('other-amendment');
        }
        if (record.number !== code.number) mismatch.push('number-differs');
        if (record.bodySha256 && !record.bodySha256.toLowerCase().startsWith(code.hash8)) {
            mismatch.push('hash-differs');
        }
    }
    const partial: string[] = [];
    if (pagesWithoutCode > 0) partial.push('pages-without-code');
    const issuedPages = record?.pdfPages ?? null;
    if (issuedPages !== null && issuedPages !== read.pages) partial.push('page-count-differs');
    const facts = {
        ...base,
        documentNumber: record?.number ?? null,
        issuedPages,
        failed: [...mismatch, ...partial],
    };
    if (mismatch.length) return { status: 'mismatch', facts };
    return { status: partial.length ? 'partial' : 'found', facts };
}
