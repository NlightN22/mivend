import { describe, expect, it } from 'vitest';

import {
    blankDocumentScope,
    everyoneDraft,
    newDocumentTree,
    scopeReady,
} from '../../utils/documentScope';

describe('applicability scope of a commercial document', () => {
    it('sends nothing and blocks nothing while the limit is off', () => {
        const scope = blankDocumentScope();
        expect(scopeReady(scope)).toBe(true);
        expect(newDocumentTree(scope)).toBeNull();
    });

    it('stops a document whose limit is switched on and unfinished', () => {
        const scope = { ...blankDocumentScope(), enabled: true, issue: 'coverage' as const };
        expect(scopeReady(scope)).toBe(false);
    });

    it('sends the finished conditions', () => {
        const scope = { ...blankDocumentScope(), enabled: true, draft: everyoneDraft() };
        expect(scopeReady(scope)).toBe(true);
        expect(newDocumentTree(scope)?.criteria.map(c => c.sliceKey)).toEqual(['all']);
    });
});
