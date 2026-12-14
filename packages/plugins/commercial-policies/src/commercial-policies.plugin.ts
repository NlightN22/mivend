import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { AccessControlPlugin } from '@mivend/plugin-access-control';
import { NumberingPlugin } from '@mivend/plugin-numbering';

import { CommercialPolicyQueryService } from './commercial-policy-query.service';
import { CommercialPolicyReadService } from './commercial-policy-read.service';
import { CommercialPolicyResolver } from './commercial-policy.resolver';
import { commercialPolicySchema } from './commercial-policy.schema';
import { CommercialPolicyService } from './commercial-policy.service';
import { CommercialPolicyVersion } from './entities/commercial-policy-version.entity';
import { CommercialPolicy } from './entities/commercial-policy.entity';

@VendurePlugin({
    imports: [PluginCommonModule, AccessControlPlugin, NumberingPlugin],
    entities: [CommercialPolicy, CommercialPolicyVersion],
    providers: [CommercialPolicyService, CommercialPolicyQueryService, CommercialPolicyReadService],
    exports: [CommercialPolicyReadService],
    adminApiExtensions: {
        schema: commercialPolicySchema,
        resolvers: [CommercialPolicyResolver],
    },
    compatibility: '>0.0.0',
})
export class CommercialPoliciesPlugin {}
