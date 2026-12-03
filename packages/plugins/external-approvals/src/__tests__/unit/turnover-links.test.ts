import { describe, expect, it } from 'vitest';

import { approvalBodyViolations } from '../../request-contract/request-contract';
import { buildCreditRequestBody } from '../../credit-request-body';
import { creditFacts } from '../fixtures/credit-facts';
import { bodyHash } from '../../canonical-json';
import { buildFloorRequestBody } from '../../floor-request-body';
import { buildTurnoverLinks } from '../../turnover-links';
import { bodyOptions } from '../fixtures/credit-facts';
import { floorFacts } from '../fixtures/floor-facts';

const base = 'https://manager.example.com';
const names = { customer: 'Customer 123 & Co', brands: ['Brand A'], products: ['Part 1/2'] };

describe('buildTurnoverLinks', () => {
    it('builds the three links with repeated encoded name params', () => {
        expect(buildTurnoverLinks(base, names)).toEqual({
            turnoverClientUrl: `${base}/analytics/orders?customers=Customer+123+%26+Co`,
            turnoverBrandUrl: `${base}/analytics/orders?customers=Customer+123+%26+Co&brands=Brand+A`,
            turnoverPositionUrl: `${base}/analytics/orders?customers=Customer+123+%26+Co&products=Part+1%2F2`,
        });
    });

    it('omits every link without a base URL or with a non-https one', () => {
        expect(buildTurnoverLinks(undefined, names)).toEqual({});
        expect(buildTurnoverLinks('http://manager.example.com', names)).toEqual({});
    });

    it('omits the links whose name is missing, keeping the others', () => {
        const links = buildTurnoverLinks(base, { ...names, brands: [null], products: [] });
        expect(Object.keys(links)).toEqual(['turnoverClientUrl']);
        expect(buildTurnoverLinks(base, { ...names, customer: ' ' })).toEqual({});
    });

    it('omits brand for mixed brands and position for several lines', () => {
        const links = buildTurnoverLinks(base, {
            ...names,
            brands: ['Brand A', 'Brand B'],
            products: ['P1', 'P2'],
        });
        expect(Object.keys(links)).toEqual(['turnoverClientUrl']);
    });

    it('drops a link longer than 1000 characters', () => {
        const links = buildTurnoverLinks(base, { ...names, products: ['x'.repeat(1000)] });
        expect(links.turnoverPositionUrl).toBeUndefined();
        expect(links.turnoverClientUrl).toBeDefined();
    });
});

describe('floor request body turnover links', () => {
    it('carries the links of the floor kind', () => {
        const body = buildFloorRequestBody(
            {
                ...floorFacts,
                lines: [
                    {
                        ...floorFacts.lines[0],
                        manufacturerName: 'Brand A',
                        translatedName: 'Product 1',
                    },
                ],
            },
            1,
            bodyOptions,
        );
        expect(body.turnoverClientUrl).toContain('/analytics/orders?customers=Customer+123+LLC');
        expect(body.turnoverBrandUrl).toContain('&brands=Brand+A');
        expect(body.turnoverPositionUrl).toContain('&products=Product+1');
    });

    it('is valid for the floor kind and refused on another kind', () => {
        const floor = buildFloorRequestBody(floorFacts, 1, bodyOptions);
        expect(approvalBodyViolations(floor)).toEqual([]);
        const credit = buildCreditRequestBody(creditFacts, 1, bodyOptions);
        expect(credit).not.toHaveProperty('turnoverClientUrl');
        const foreign = { ...credit, turnoverClientUrl: `${base}/analytics/orders` };
        expect(approvalBodyViolations(foreign)).not.toEqual([]);
    });

    it('leaves the position link out when the line has no translated name', () => {
        const body = buildFloorRequestBody(floorFacts, 1, bodyOptions);
        expect(body.turnoverPositionUrl).toBeUndefined();
    });

    it('uses the counterparty name from the facts, which the customer filter resolves by exact name', () => {
        const body = buildFloorRequestBody(
            { ...floorFacts, counterpartyName: 'Customer 123 LLC' },
            1,
            bodyOptions,
        );
        expect(new URL(body.turnoverClientUrl as string).searchParams.getAll('customers')).toEqual([
            'Customer 123 LLC',
        ]);
    });

    it('keeps the body hash equal with and without the turnover links', () => {
        const withLinks = buildFloorRequestBody(floorFacts, 1, bodyOptions);
        const { turnoverClientUrl, turnoverBrandUrl, turnoverPositionUrl, ...without } = {
            ...withLinks,
            turnoverBrandUrl: 'https://manager.example.com/b',
            turnoverPositionUrl: 'https://manager.example.com/p',
        };
        expect([turnoverClientUrl, turnoverBrandUrl, turnoverPositionUrl]).not.toContain(undefined);
        expect(withLinks.turnoverClientUrl).toBeDefined();
        expect(bodyHash(withLinks)).toBe(bodyHash(without));
    });
});
