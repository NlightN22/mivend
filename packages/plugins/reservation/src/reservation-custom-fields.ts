import { LanguageCode, RuntimeVendureConfig } from '@vendure/core';

import { DEFAULT_STOCK_TIER_LOW_MAX, DEFAULT_STOCK_TIER_MEDIUM_MAX } from './stock-tier';
import { DEFAULT_ORDER_RESERVATION_STATE } from './types';

export function addReservationCustomFields(config: RuntimeVendureConfig): void {
    config.customFields.Order = [
        ...(config.customFields.Order ?? []),
        {
            name: 'reservationState',
            type: 'string' as const,
            nullable: false,
            defaultValue: DEFAULT_ORDER_RESERVATION_STATE,
            public: false,
            label: [{ languageCode: LanguageCode.en, value: 'Reservation state' }],
            description: [
                {
                    languageCode: LanguageCode.en,
                    value: 'NOT_REQUIRED | AWAITING_CONFIRMATION | RESERVED | EXPIRED | RELEASED | FAILED — see docs/order-flow.md.',
                },
            ],
        },
        {
            name: 'reservationFailureReason',
            type: 'string' as const,
            nullable: true,
            public: false,
            label: [{ languageCode: LanguageCode.en, value: 'Reservation failure reason' }],
            description: [
                {
                    languageCode: LanguageCode.en,
                    value: 'Why the last automatic reserve failed (INSUFFICIENT_STOCK | ERP_EXPORT_DATA_MISSING | NOT_ELIGIBLE | UNEXPECTED); cleared by a successful reserve.',
                },
            ],
        },
        {
            name: 'reservationFailureDetail',
            type: 'text' as const,
            nullable: true,
            public: false,
            label: [{ languageCode: LanguageCode.en, value: 'Reservation failure detail' }],
        },
        {
            name: 'reservationFailedAt',
            type: 'datetime' as const,
            nullable: true,
            public: false,
            label: [{ languageCode: LanguageCode.en, value: 'Reservation failed at' }],
        },
        {
            name: 'hasCheckFindings',
            type: 'boolean' as const,
            nullable: false,
            defaultValue: false,
            public: false,
            label: [{ languageCode: LanguageCode.en, value: 'Has check findings' }],
            description: [
                {
                    languageCode: LanguageCode.en,
                    value: 'Denormalized from the stored order check results, for the order list filter (#237).',
                },
            ],
        },
        {
            name: 'cancelRequestedAt',
            type: 'datetime' as const,
            nullable: true,
            public: false,
            label: [{ languageCode: LanguageCode.en, value: 'Cancel requested at' }],
        },
        {
            name: 'cancelReason',
            type: 'string' as const,
            nullable: true,
            public: false,
            label: [{ languageCode: LanguageCode.en, value: 'Cancel reason' }],
        },
        {
            name: 'cancelRequestStatus',
            type: 'string' as const,
            nullable: true,
            public: true,
            label: [{ languageCode: LanguageCode.en, value: 'Cancel request status' }],
            description: [
                {
                    languageCode: LanguageCode.en,
                    value: 'REQUESTED | REFUSED | CANCELLED — the ERP answer to the order cancel request.',
                },
            ],
        },
        {
            name: 'cancelRefusalReason',
            type: 'text' as const,
            nullable: true,
            public: false,
            label: [{ languageCode: LanguageCode.en, value: 'Cancel refusal reason' }],
        },
    ];
    config.customFields.GlobalSettings = [
        ...(config.customFields.GlobalSettings ?? []),
        {
            name: 'autoReserveOnPlacement',
            type: 'boolean' as const,
            nullable: true,
            public: false,
            defaultValue: false,
            label: [
                {
                    languageCode: LanguageCode.en,
                    value: 'Reserve stock and send to ERP right when the order is placed',
                },
            ],
            description: [
                {
                    languageCode: LanguageCode.en,
                    value: 'Skips manual confirmation for non-prepaid orders.',
                },
            ],
        },
        {
            name: 'stockTierLowMax',
            type: 'int' as const,
            nullable: true,
            public: false,
            defaultValue: DEFAULT_STOCK_TIER_LOW_MAX,
            label: [{ languageCode: LanguageCode.en, value: 'Stock tier: "low" up to (units)' }],
        },
        {
            name: 'stockTierMediumMax',
            type: 'int' as const,
            nullable: true,
            public: false,
            defaultValue: DEFAULT_STOCK_TIER_MEDIUM_MAX,
            label: [{ languageCode: LanguageCode.en, value: 'Stock tier: "medium" up to (units)' }],
        },
    ];
}
