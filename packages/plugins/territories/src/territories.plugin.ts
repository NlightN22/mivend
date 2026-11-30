import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { AccessControlPlugin } from '@mivend/plugin-access-control';
import { ChangeJournalPlugin } from '@mivend/plugin-change-journal';
import { CounterpartyPlugin } from '@mivend/plugin-counterparty';
import { VersioningPlugin } from '@mivend/plugin-versioning';

import { AdministratorDirectory } from './administrator-directory';
import { territoriesApiExtensions } from './api/territories.schema';
import { EntityVersionScopeRegistrar } from './entity-version-scope.registrar';
import { SalesChannel } from './entities/sales-channel.entity';
import { Territory } from './entities/territory.entity';
import { TerritoryAssignee } from './entities/territory-assignee.entity';
import { TerritoryMember } from './entities/territory-member.entity';
import { SalesChannelResolver } from './sales-channel.resolver';
import { SalesChannelService } from './sales-channel.service';
import { TerritoriesResolver } from './territories.resolver';
import { TerritoryCompositionService } from './territory-composition.service';
import { TerritoryCoverageService } from './territory-coverage.service';
import { TerritoryFillService } from './territory-fill.service';
import { TerritoryJournalService } from './territory-journal.service';
import { TerritoryMemberService } from './territory-member.service';
import { TerritoryReadService } from './territory-read.service';
import { TerritoryScopeService } from './territory-scope.service';
import { TerritoryWriteService } from './territory-write.service';

@VendurePlugin({
    imports: [
        PluginCommonModule,
        AccessControlPlugin,
        CounterpartyPlugin,
        VersioningPlugin,
        ChangeJournalPlugin,
    ],
    entities: [SalesChannel, Territory, TerritoryMember, TerritoryAssignee],
    providers: [
        AdministratorDirectory,
        SalesChannelService,
        TerritoryScopeService,
        TerritoryReadService,
        TerritoryWriteService,
        TerritoryMemberService,
        TerritoryFillService,
        TerritoryCoverageService,
        EntityVersionScopeRegistrar,
        TerritoryJournalService,
        TerritoryCompositionService,
    ],
    exports: [TerritoryReadService, TerritoryCompositionService],
    adminApiExtensions: {
        schema: territoriesApiExtensions,
        resolvers: [TerritoriesResolver, SalesChannelResolver],
    },
    compatibility: '>0.0.0',
})
export class TerritoriesPlugin {}
