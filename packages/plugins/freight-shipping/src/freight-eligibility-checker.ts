import { CounterpartyService } from '@mivend/plugin-counterparty';
import { LanguageCode, ShippingEligibilityChecker } from '@vendure/core';

let counterpartyService: CounterpartyService;

export const freightEligibilityChecker = new ShippingEligibilityChecker({
    code: 'freight-eligibility-checker',
    description: [{ languageCode: LanguageCode.en, value: 'The buyer is a counterparty' }],
    args: {},
    init(injector) {
        counterpartyService = injector.get(CounterpartyService);
    },
    check: async (ctx, order) => {
        const customerId = order.customer?.id ?? order.customerId;
        if (!customerId) return false;
        const counterparty = await counterpartyService.getForCustomer(ctx, customerId);
        // A client without a usable point may still choose courier; `delivery.freight-trading-point` holds the order.
        return !!counterparty;
    },
});
