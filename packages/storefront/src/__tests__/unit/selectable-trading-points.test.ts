import { describe, expect, it } from 'vitest';
import { selectableTradingPoints } from '../../pages/checkout/selectableTradingPoints';

const site = (id: string, isActive: boolean, own: boolean) => ({
    own,
    counterpartyName: 'Sibling LLC',
    point: { id, name: `n${id}`, address: `a${id}`, isActive },
});

describe('selectableTradingPoints', () => {
    it('drops inactive points and keeps the order of active ones', () =>
        expect(
            selectableTradingPoints([
                site('1', true, true),
                site('2', false, true),
                site('3', true, true),
            ]).map(p => p.id),
        ).toEqual(['1', '3']));

    it('names the other counterparty only for a site that is not its own', () =>
        expect(
            selectableTradingPoints([site('1', true, true), site('2', true, false)]).map(
                p => p.otherCounterparty,
            ),
        ).toEqual([null, 'Sibling LLC']));
});
