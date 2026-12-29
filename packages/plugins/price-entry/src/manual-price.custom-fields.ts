import { LanguageCode, type CustomFieldConfig } from '@vendure/core';

export const MANUAL_PRICE_CUSTOM_FIELDS: CustomFieldConfig[] = [
    {
        name: 'manualUnitPrice',
        type: 'int' as const,
        nullable: true,
        label: [{ languageCode: LanguageCode.en, value: 'Manual unit price override' }],
        description: [
            {
                languageCode: LanguageCode.en,
                value: 'Set by PriceAdjustmentService when a manager-adjusted price is applied — see CustomerPriceCalculationStrategy.',
            },
        ],
    },
    {
        name: 'manualPriceReason',
        type: 'string' as const,
        public: false,
        nullable: true,
        label: [{ languageCode: LanguageCode.en, value: 'Manual price override reason' }],
    },
    {
        name: 'manualPriceSetterErpId',
        type: 'string' as const,
        public: false,
        nullable: true,
        label: [{ languageCode: LanguageCode.en, value: 'ERP id of the manual price setter' }],
    },
];
