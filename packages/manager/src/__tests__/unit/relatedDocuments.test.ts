import { describe, expect, it } from 'vitest';
import {
    buildRelatedDocuments,
    newRebateAgreementLink,
    rebateAgreementLink,
} from '../../utils/relatedDocuments';

describe('buildRelatedDocuments', () => {
    it('lists nothing for a page without related documents', () => {
        expect(buildRelatedDocuments({})).toEqual([]);
    });

    it('follows the chain partner, commitment, agreement, settlements, ERP and links each', () => {
        const docs = buildRelatedDocuments({
            partner: { id: '7', name: 'partner-a' },
            commitment: { number: '512', partnerId: '7', id: '33' },
            agreement: { uuid: 'a1', number: '1001' },
            settlements: [{ uuid: 's1', number: '2001' }],
            erp: { status: 'posted', id: 'DOC-1' },
        });
        expect(docs.map(d => [d.kind, d.to])).toEqual([
            ['partner', '/partners/7?tab=finance'],
            ['commitment', '/partners/7/commitments/33'],
            ['agreement', '/commercial-terms/rebate-agreements/a1'],
            ['settlement', '/commercial-terms/rebate-settlements/s1'],
            ['erp', null],
        ]);
        expect(docs[4]).toMatchObject({ code: 'posted', text: 'DOC-1' });
    });

    it('shows a partner without an id as text and skips a partner without a name', () => {
        expect(
            buildRelatedDocuments({ partner: { id: null, name: 'partner-a' } })[0].to,
        ).toBeNull();
        expect(buildRelatedDocuments({ partner: { id: '7', name: null } })).toEqual([]);
    });

    it('links the program and keeps the scope as text until it has a page', () => {
        const docs = buildRelatedDocuments({
            program: { uuid: 'g1', number: '77' },
            scope: { summary: 'brand-a' },
        });
        expect(docs.map(d => [d.kind, d.text, d.to])).toEqual([
            ['program', '№ 77', '/commercial-terms/rebate-programs/g1'],
            ['scope', 'brand-a', null],
        ]);
    });
});

describe('rebate links', () => {
    it('builds the agreement page links', () => {
        expect(rebateAgreementLink('a1')).toBe('/commercial-terms/rebate-agreements/a1');
        expect(newRebateAgreementLink()).toBe('/commercial-terms/rebate-agreements/new');
        expect(newRebateAgreementLink({ uuid: 'p1', id: '7' })).toBe(
            '/commercial-terms/rebate-agreements/new?partner=p1&partnerId=7',
        );
    });
});
