import { describe, expect, it } from 'vitest';

import { describeWorkTask, workKindLabelKey } from '../../api/workTaskLabels';

describe('describeWorkTask', () => {
    const translate = (key: string): string => `[${key}]`;

    it('shows the translated type, the document number and the counterparty', () => {
        expect(
            describeWorkTask(
                {
                    approvalType: 'credit.limit-exceeded',
                    title: 'Order approval',
                    documentNumber: '1001',
                    counterparty: 'Customer 123',
                },
                translate,
            ),
        ).toBe('[dashboardParts.approvalKind.creditLimitExceeded] · 1001 · Customer 123');
    });

    it('shows an unknown kind code as it is, not the Work title, and skips missing parts', () => {
        expect(
            describeWorkTask(
                {
                    approvalType: 'brand-new',
                    title: 'Brand new',
                    documentNumber: null,
                    counterparty: null,
                },
                translate,
            ),
        ).toBe('brand-new');
    });
});

describe('workKindLabelKey', () => {
    it('maps every contract kind to a label key and nothing else', () => {
        expect(workKindLabelKey('price.below-floor')).toBe(
            'dashboardParts.approvalKind.priceBelowFloor',
        );
        expect(workKindLabelKey('territory.product-transfer')).toBe(
            'dashboardParts.approvalKind.territoryProductTransfer',
        );
        expect(workKindLabelKey('toString')).toBeNull();
        expect(workKindLabelKey('brand.new')).toBeNull();
    });
});
