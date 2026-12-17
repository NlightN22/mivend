import { describe, expect, it } from 'vitest';

import type { Finding } from '@mivend/plugin-checks';

import {
    evaluateRequiredDocuments,
    missingOnly,
    type AttachedDocument,
    type DocumentTarget,
} from '../../signed-documents/required-documents';
import { SignedDocumentCheck } from '../../signed-documents/signed-document.check';

const target = (contractId: number): DocumentTarget => ({
    contractId,
    contractNumber: `C-${contractId}`,
    contractName: null,
});
const file = (contractId: number, kind: string): AttachedDocument => ({
    contractId,
    kind,
    fileUuid: `f-${contractId}-${kind}`,
    fileName: `${kind}.pdf`,
});
const RULES = [{ fileKind: 'supplementary-agreement' }];

describe('evaluateRequiredDocuments', () => {
    it('reports every contract without the required kind as missing', () => {
        const result = evaluateRequiredDocuments({
            rules: RULES,
            targets: [target(1), target(2)],
            attachments: [file(2, 'supplementary-agreement')],
        });
        expect(result.map(d => [d.contractId, d.missing])).toEqual([
            [1, ['supplementary-agreement']],
            [2, []],
        ]);
        expect(missingOnly(result).map(d => d.contractId)).toEqual([1]);
    });

    it('does not count a file of another kind or of another contract', () => {
        const result = evaluateRequiredDocuments({
            rules: RULES,
            targets: [target(1)],
            attachments: [file(1, 'scan'), file(2, 'supplementary-agreement')],
        });
        expect(result[0].missing).toEqual(['supplementary-agreement']);
        expect(result[0].attached).toEqual([]);
    });

    it('requires every kind of the rules, once each, and lists what is attached', () => {
        const result = evaluateRequiredDocuments({
            rules: [{ fileKind: 'b' }, { fileKind: 'a' }, { fileKind: 'a' }],
            targets: [target(1)],
            attachments: [file(1, 'a'), file(1, 'a')],
        });
        expect(result[0].required).toEqual(['a', 'b']);
        expect(result[0].missing).toEqual(['b']);
        expect(result[0].attached).toHaveLength(2);
    });

    it('requires nothing when no rule exists for the object type', () => {
        const result = evaluateRequiredDocuments({
            rules: [],
            targets: [target(1)],
            attachments: [],
        });
        expect(missingOnly(result)).toEqual([]);
    });

    it('has no targets, so nothing is missing', () => {
        expect(evaluateRequiredDocuments({ rules: RULES, targets: [], attachments: [] })).toEqual(
            [],
        );
    });
});

describe('SignedDocumentCheck', () => {
    const check = new SignedDocumentCheck({ registerCheck: () => undefined } as never);
    const run = (missing: boolean): Finding[] =>
        check.evaluate({
            roleCodes: [],
            branchId: null,
            params: {
                objectType: 'rebate-agreement',
                documents: evaluateRequiredDocuments({
                    rules: RULES,
                    targets: [target(1)],
                    attachments: missing ? [] : [file(1, 'supplementary-agreement')],
                }),
            },
        });

    it('gives one error finding per missing document with the contract in its facts', () => {
        expect(run(true)).toEqual([
            {
                severity: 'error',
                facts: {
                    objectType: 'rebate-agreement',
                    contractId: 1,
                    contractNumber: 'C-1',
                    fileKind: 'supplementary-agreement',
                },
                messageKey: 'manager.signed-document-required.missing',
            },
        ]);
    });

    it('gives no finding when every document is attached', () => {
        expect(run(false)).toEqual([]);
    });
});
