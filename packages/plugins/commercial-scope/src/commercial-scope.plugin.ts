import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { AccessControlPlugin } from '@mivend/plugin-access-control';
import { CounterpartyPlugin } from '@mivend/plugin-counterparty';
import { ErpOrderPlugin } from '@mivend/plugin-erp-order';
import { PartnersPlugin } from '@mivend/plugin-partners';
import { PriceEntryPlugin } from '@mivend/plugin-price-entry';
import { RebatePlugin } from '@mivend/plugin-rebate';
import gql from 'graphql-tag';

import { ApplicabilityScope } from './entities/applicability-scope.entity';
import { ScopeCriterion } from './entities/scope-criterion.entity';
import { ScopeFrozenMember } from './entities/scope-frozen-member.entity';
import { ScopeGroup } from './entities/scope-group.entity';
import { ScopeHistory } from './entities/scope-history.entity';
import { ScopeSliceVersion } from './entities/scope-slice-version.entity';
import { ScopeSlice } from './entities/scope-slice.entity';
import { commercialScopeSchema } from './commercial-scope.schema';
import { CommercialScopeResolver } from './commercial-scope.resolver';
import { DocumentScopeAdapter } from './document-scope.adapter';
import { RebateScopeAdapter } from './rebate-scope.adapter';
import { RebateGoodsScopeAdapter } from './rebate-goods-scope.adapter';
import { RebateTurnoverFilterAdapter } from './rebate-turnover-filter.adapter';
import { ScopeEvaluationService } from './scope-evaluation.service';
import { ScopeFreezeService } from './scope-freeze.service';
import { ScopeOwnerLock } from './scope-owner-lock';
import { ScopeOptionsService } from './scope-options';
import { ScopePreviewService } from './scope-preview.service';
import { ScopeSaveService } from './scope-save.service';
import { ScopeSavedEvaluationService } from './scope-saved-evaluation.service';
import { ScopeVisibility } from './scope-visibility';
import { SliceCatalogService } from './slice-catalog.service';
import { SliceFreshnessService } from './slice-freshness.service';

@VendurePlugin({
    imports: [
        PluginCommonModule,
        AccessControlPlugin,
        CounterpartyPlugin,
        ErpOrderPlugin,
        PartnersPlugin,
        PriceEntryPlugin,
        RebatePlugin,
    ],
    entities: [
        ApplicabilityScope,
        ScopeCriterion,
        ScopeFrozenMember,
        ScopeGroup,
        ScopeHistory,
        ScopeSlice,
        ScopeSliceVersion,
    ],
    providers: [
        DocumentScopeAdapter,
        RebateScopeAdapter,
        RebateGoodsScopeAdapter,
        RebateTurnoverFilterAdapter,
        ScopeEvaluationService,
        ScopeFreezeService,
        ScopeOwnerLock,
        ScopeOptionsService,
        ScopePreviewService,
        ScopeSaveService,
        ScopeSavedEvaluationService,
        ScopeVisibility,
        SliceCatalogService,
        SliceFreshnessService,
    ],
    exports: [ScopeSavedEvaluationService, ScopeSaveService, ScopeFreezeService],
    adminApiExtensions: {
        schema: gql`
            ${commercialScopeSchema}
        `,
        resolvers: [CommercialScopeResolver],
    },
    compatibility: '>0.0.0',
})
export class CommercialScopePlugin {}
