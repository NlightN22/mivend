import { describe, expect, it } from 'vitest';
import { orderClientName } from '../../api/dashboard';

const customer = { firstName: 'Portal', lastName: 'Account' };

describe('orderClientName', () => {
    it('names the counterparty of the order, not its portal account', () => {
        expect(
            orderClientName({
                customer,
                counterparty: { shortName: 'Sample counterparty', currentPartner: null },
            }),
        ).toBe('Sample counterparty');
    });

    it('falls back to the account name, then to nothing', () => {
        expect(orderClientName({ customer, counterparty: null })).toBe('Portal Account');
        expect(orderClientName({ customer: null, counterparty: null })).toBeNull();
    });
});
