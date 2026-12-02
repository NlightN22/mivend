import { concatAST } from 'graphql';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { AccessControlPlugin } from '@mivend/plugin-access-control';
import { ChangeJournalPlugin } from '@mivend/plugin-change-journal';
import { CounterpartyPlugin } from '@mivend/plugin-counterparty';
import { NumberingPlugin } from '@mivend/plugin-numbering';
import { VersioningPlugin } from '@mivend/plugin-versioning';

import { AdministratorDirectory } from './administrator-directory';
import { territoriesApiExtensions } from './api/territories.schema';
import { territoryProductSchema } from './api/product.schema';
import { territoryTransferSchema } from './api/transfer.schema';
import { ProductConflictsService } from './product/product-conflicts.service';
import { ProductRangeService } from './product/product-range.service';
import { ProductRulesService } from './product/product-rules.service';
import { ProductSliceService } from './product/product-slice.service';
import { TerritoryProductResolver } from './territory-product.resolver';
import { EntityVersionScopeRegistrar } from './entity-version-scope.registrar';
import { SalesChannel } from './entities/sales-channel.entity';
import { TerritoryControl } from './entities/territory-control.entity';
import { TerritoryControlService } from './territory-control.service';
import { Territory } from './entities/territory.entity';
import { TerritoryAssignee } from './entities/territory-assignee.entity';
import { TerritoryCounterpartyProduct } from './entities/territory-counterparty-product.entity';
import { TerritoryProductRange } from './entities/territory-product-range.entity';
import { TerritoryProductRule } from './entities/territory-product-rule.entity';
import { TerritoryMember } from './entities/territory-member.entity';
import { TerritoryTransferRequest } from './entities/territory-transfer-request.entity';
import { SalesChannelResolver } from './sales-channel.resolver';
import { SalesChannelService } from './sales-channel.service';
import { TerritoriesResolver } from './territories.resolver';
import { TerritoryCompositionService } from './territory-composition.service';
import { TerritoryCoverageService } from './territory-coverage.service';
import { TerritoryUnassignedFeedService } from './territory-unassigned-feed.service';
import { TerritoryFillService } from './territory-fill.service';
import { TerritoryJournalService } from './territory-journal.service';
import { TerritoryMemberService } from './territory-member.service';
import { TerritoryReadService } from './territory-read.service';
import { TerritoryScopeService } from './territory-scope.service';
import { TerritoryTransferApplyService } from './territory-transfer-apply.service';
import { TerritoryTransferReadService } from './territory-transfer-read.service';
import { TerritoryTransferResolver } from './territory-transfer.resolver';
import { TerritoryTransferTargetsService } from './territory-transfer-targets.service';
import { TerritoryTransferService } from './territory-transfer.service';
import { TerritoryWriteService } from './territory-write.service';
import { TransferRequestPort } from './transfer-request.port';

@VendurePlugin({
    imports: [
        PluginCommonModule,
        AccessControlPlugin,
        CounterpartyPlugin,
        VersioningPlugin,
        ChangeJournalPlugin,
        NumberingPlugin,
    ],
    entities: [
        SalesChannel,
        TerritoryControl,
        Territory,
        TerritoryMember,
        TerritoryAssignee,
        TerritoryTransferRequest,
        TerritoryProductRule,
        TerritoryProductRange,
        TerritoryCounterpartyProduct,
    ],
    providers: [
        AdministratorDirectory,
        SalesChannelService,
        TerritoryControlService,
        TerritoryScopeService,
        TerritoryReadService,
        TerritoryWriteService,
        TerritoryMemberService,
        TerritoryFillService,
        TerritoryCoverageService,
        TerritoryUnassignedFeedService,
        EntityVersionScopeRegistrar,
        TerritoryJournalService,
        TerritoryCompositionService,
        TerritoryTransferService,
        TerritoryTransferApplyService,
        TerritoryTransferReadService,
        TerritoryTransferTargetsService,
        TransferRequestPort,
        ProductRangeService,
        ProductSliceService,
        ProductRulesService,
        ProductConflictsService,
    ],
    exports: [
        TerritoryReadService,
        TerritoryCompositionService,
        TerritoryTransferApplyService,
        TransferRequestPort,
        TerritoryUnassignedFeedService,
    ],
    adminApiExtensions: {
        schema: concatAST([
            territoriesApiExtensions,
            territoryTransferSchema,
            territoryProductSchema,
        ]),
        resolvers: [
            TerritoriesResolver,
            SalesChannelResolver,
            TerritoryTransferResolver,
            TerritoryProductResolver,
        ],
    },
    compatibility: '>0.0.0',
})
export class TerritoriesPlugin {}
