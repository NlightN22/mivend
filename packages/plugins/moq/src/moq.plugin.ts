import {
    LanguageCode,
    PluginCommonModule,
    RuntimeVendureConfig,
    VendurePlugin,
} from '@vendure/core';
import gql from 'graphql-tag';
import { AccessControlPlugin } from '@mivend/plugin-access-control';
import { ChecksPlugin } from '@mivend/plugin-checks';
import { CounterpartyPlugin } from '@mivend/plugin-counterparty';

import {
    MultiplicityEnforcedShopResolver,
    OrderPackagesOnlyAdminResolver,
    PackagingPolicyShopResolver,
} from './packaging-policy.resolver';
import { MultiplicityCheckRegistrar } from './multiplicity-check.registrar';
import { PackagingPolicyService } from './packaging-policy.service';
import { MultiplicityOrderInterceptor } from './multiplicity-order.interceptor';
import { multiplicityOrderProcess } from './multiplicity-order.process';
import './types';

// Pack-size / MOQ + branch-conditional packaging enforcement — see docs/order-flow.md's
// "Pack-size / MOQ" and mivend#103 sections. Deliberately its own small plugin (AGENTS.md).
@VendurePlugin({
    imports: [PluginCommonModule, AccessControlPlugin, ChecksPlugin, CounterpartyPlugin],
    providers: [PackagingPolicyService, MultiplicityCheckRegistrar],
    exports: [PackagingPolicyService],
    shopApiExtensions: {
        schema: gql`
            extend type Query {
                packagesOnlySales: Boolean!
                multiplicityEnforced: Boolean!
            }
        `,
        resolvers: [PackagingPolicyShopResolver, MultiplicityEnforcedShopResolver],
    },
    adminApiExtensions: {
        schema: gql`
            extend type Order {
                packagesOnlySales: Boolean!
                multiplicityEnforced: Boolean!
            }
        `,
        resolvers: [OrderPackagesOnlyAdminResolver],
    },
    configuration: (config: RuntimeVendureConfig) => {
        config.customFields.ProductVariant = [
            ...(config.customFields.ProductVariant ?? []),
            {
                name: 'multiplicity',
                type: 'int' as const,
                nullable: true,
                min: 0,
                label: [{ languageCode: LanguageCode.en, value: 'Multiplicity (pack size)' }],
                description: [
                    {
                        languageCode: LanguageCode.en,
                        value: 'Order quantity must be a multiple of this. Unset/0/negative = no constraint (data error, not enforced); 1 = no constraint; >1 = required step.',
                    },
                ],
            },
        ];
        config.orderOptions.orderInterceptors = [
            ...(config.orderOptions.orderInterceptors ?? []),
            new MultiplicityOrderInterceptor(),
        ];
        config.orderOptions.process = [
            ...(config.orderOptions.process ?? []),
            multiplicityOrderProcess,
        ];
        return config;
    },
    compatibility: '>0.0.0',
})
export class MoqPlugin {}
