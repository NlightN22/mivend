import { describe, expect, it } from 'vitest';

import { customerToken, seed, shop } from '../harness/actors';
import { RETURN_AMOUNT_MINOR, SALES_DOC_NUMBERS as N } from '../seed/fixture-plan';

const MY_RETURNS = `query($o: ClientReturnListOptions) { myReturns(options: $o) { totalItems items { number amount currencyCode orderCode } } }`;
type Returns = {
    myReturns: {
        totalItems: number;
        items: {
            number: string;
            amount: number | null;
            currencyCode: string | null;
            orderCode: string | null;
        }[];
    };
};

describe('my returns come from the ERP sales-document stream, scoped to the own counterparty', () => {
    it('a customer sees only posted, unmarked, undeleted returns of the own client with money and order', async () => {
        const r = await shop<Returns>(await customerToken('customer-a'), MY_RETURNS);
        expect(r.errors).toEqual([]);
        expect(r.data!.myReturns.totalItems).toBe(1);
        expect(r.data!.myReturns.items).toEqual([
            {
                number: N.returnPosted,
                amount: RETURN_AMOUNT_MINOR,
                currencyCode: 'RUB',
                orderCode: seed().ordering.orders['a-own'].code,
            },
        ]);
    });

    it("another customer never gets a foreign client's returns", async () => {
        const r = await shop<Returns>(await customerToken('customer-b'), MY_RETURNS);
        expect(r.data!.myReturns.items.map(i => i.number)).toEqual([N.returnOtherClient]);
    });

    it('paging counts all and returns the requested slice', async () => {
        const r = await shop<Returns>(await customerToken('customer-a'), MY_RETURNS, {
            o: { take: 1, skip: 1 },
        });
        expect(r.data!.myReturns).toEqual({ totalItems: 1, items: [] });
    });
});
