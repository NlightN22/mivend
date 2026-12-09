import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { AccessControlPlugin } from '@mivend/plugin-access-control';
import { CounterpartyPlugin } from '@mivend/plugin-counterparty';
import { NumberingPlugin } from '@mivend/plugin-numbering';

import { partnersApiExtensions } from './api/partners.schema';
import { Partner } from './entities/partner.entity';
import { PartnerCounterparty } from './entities/partner-counterparty.entity';
import { PartnerLinkService } from './partner-link.service';
import { PartnerPopulationPreviewService } from './partner-population-preview.service';
import { PartnerPopulationReaderService } from './partner-population-reader.service';
import { PartnerReadService } from './partner-read.service';
import { PartnerScopeService } from './partner-scope.service';
import { PartnerWriteService } from './partner-write.service';
import { PartnersResolver } from './partners.resolver';

@VendurePlugin({
    imports: [PluginCommonModule, AccessControlPlugin, CounterpartyPlugin, NumberingPlugin],
    entities: [Partner, PartnerCounterparty],
    providers: [
        PartnerScopeService,
        PartnerReadService,
        PartnerWriteService,
        PartnerLinkService,
        PartnerPopulationReaderService,
        PartnerPopulationPreviewService,
    ],
    adminApiExtensions: {
        schema: partnersApiExtensions,
        resolvers: [PartnersResolver],
    },
    compatibility: '>0.0.0',
})
export class PartnersPlugin {}
