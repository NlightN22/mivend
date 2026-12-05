import { describe, expect, it } from 'vitest';

import {
    buildRangeGainBody,
    rangeGainKeyOf,
    toRangeGainItems,
} from '../../territory-task/range-gain-body';
import { businessKeyOf } from '../../territory-task/territory-task-body';

const item = (productCount: number, samples: number) => ({
    territoryUuid: 'uuid-1',
    territoryName: 'Territory A',
    productCount,
    sampleProducts: Array.from({ length: samples }, (_, i) => `Product ${i}`),
});

describe('territory.range-gain body', () => {
    it('sends at most ten samples and never more than the product count', () => {
        expect(toRangeGainItems([item(40, 12)])[0].sampleProducts).toHaveLength(10);
        expect(toRangeGainItems([item(2, 5)])[0].sampleProducts).toHaveLength(2);
    });

    it('sends at most 500 territories and clips long names', () => {
        const many = Array.from({ length: 501 }, () => item(1, 0));
        expect(toRangeGainItems(many)).toHaveLength(500);
        const [long] = toRangeGainItems([{ ...item(1, 0), sampleProducts: ['x'.repeat(300)] }]);
        expect(long.sampleProducts[0]).toHaveLength(200);
    });

    it('has a business key apart from the unassigned list of the same person', () => {
        expect(rangeGainKeyOf('erp-1', 1)).not.toBe(businessKeyOf('erp-1', 1));
    });

    it('addresses the head and links to the coverage page over https only', () => {
        const input = {
            sourceId: 'mivend',
            assigneeErpId: 'erp-1',
            episode: 2,
            revision: 3,
            items: toRangeGainItems([item(1, 1)]),
        };
        expect(
            buildRangeGainBody({ ...input, managerPublicUrl: 'https://portal.example.com' }),
        ).toMatchObject({
            kind: 'territory.range-gain',
            businessKey: 'range-gain:erp-1:2',
            revision: 3,
            assignee: { system: 'erp', id: 'erp-1' },
            documentUrl: 'https://portal.example.com/territory-product-coverage',
        });
        expect(
            buildRangeGainBody({ ...input, managerPublicUrl: 'http://portal.example.com' }),
        ).not.toHaveProperty('documentUrl');
    });
});
