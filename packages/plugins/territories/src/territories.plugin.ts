import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { AccessControlPlugin } from '@mivend/plugin-access-control';
import { CounterpartyPlugin } from '@mivend/plugin-counterparty';

import { AdministratorDirectory } from './administrator-directory';
import { territoriesApiExtensions } from './api/territories.schema';
import { Territory } from './entities/territory.entity';
import { TerritoryAssignee } from './entities/territory-assignee.entity';
import { TerritoryMember } from './entities/territory-member.entity';
import { TerritoriesResolver } from './territories.resolver';
import { TerritoryMemberService } from './territory-member.service';
import { TerritoryReadService } from './territory-read.service';
import { TerritoryScopeService } from './territory-scope.service';
import { TerritoryWriteService } from './territory-write.service';

@VendurePlugin({
    imports: [PluginCommonModule, AccessControlPlugin, CounterpartyPlugin],
    entities: [Territory, TerritoryMember, TerritoryAssignee],
    providers: [
        AdministratorDirectory,
        TerritoryScopeService,
        TerritoryReadService,
        TerritoryWriteService,
        TerritoryMemberService,
    ],
    exports: [TerritoryReadService],
    adminApiExtensions: { schema: territoriesApiExtensions, resolvers: [TerritoriesResolver] },
    compatibility: '>0.0.0',
})
export class TerritoriesPlugin {}
