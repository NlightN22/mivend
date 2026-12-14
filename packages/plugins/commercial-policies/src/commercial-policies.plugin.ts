import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { AccessControlPlugin } from '@mivend/plugin-access-control';
import { CounterpartyPlugin } from '@mivend/plugin-counterparty';
import { NumberingPlugin } from '@mivend/plugin-numbering';
import { PartnersPlugin } from '@mivend/plugin-partners';

import { CommercialPolicyQueryService } from './commercial-policy-query.service';
import { CommercialPolicyReadService } from './commercial-policy-read.service';
import { CommercialPolicyResolver } from './commercial-policy.resolver';
import { commercialPolicySchema } from './commercial-policy.schema';
import { CommercialPolicyService } from './commercial-policy.service';
import { CommercialPolicyVersion } from './entities/commercial-policy-version.entity';
import { CommercialPolicy } from './entities/commercial-policy.entity';
import { PolicyScopeAccess } from './policy-scope-access';

@VendurePlugin({
    imports: [
        PluginCommonModule,
        AccessControlPlugin,
        CounterpartyPlugin,
        NumberingPlugin,
        PartnersPlugin,
    ],
    entities: [CommercialPolicy, CommercialPolicyVersion],
    providers: [
        CommercialPolicyService,
        CommercialPolicyQueryService,
        CommercialPolicyReadService,
        PolicyScopeAccess,
    ],
    exports: [CommercialPolicyReadService],
    adminApiExtensions: {
        schema: commercialPolicySchema,
        resolvers: [CommercialPolicyResolver],
    },
    compatibility: '>0.0.0',
})
export class CommercialPoliciesPlugin {}
