import { LanguageCode, PluginCommonModule, VendurePlugin } from '@vendure/core';
import { AccessControlPlugin } from '@mivend/plugin-access-control';
import { CounterpartyPlugin } from '@mivend/plugin-counterparty';

import { AdministratorDirectory } from './administrator-directory';
import { territoriesApiExtensions } from './api/territories.schema';
import { SalesChannel } from './entities/sales-channel.entity';
import { Territory } from './entities/territory.entity';
import { TerritoryAssignee } from './entities/territory-assignee.entity';
import { TerritoryMember } from './entities/territory-member.entity';
import { SalesChannelResolver } from './sales-channel.resolver';
import { SalesChannelService } from './sales-channel.service';
import { TerritoriesResolver } from './territories.resolver';
import { TerritoryCoverageService } from './territory-coverage.service';
import { TerritoryFillService } from './territory-fill.service';
import { TerritoryMemberService } from './territory-member.service';
import { TerritoryReadService } from './territory-read.service';
import { TerritorySettingsService } from './territory-settings.service';
import { TerritoryScopeService } from './territory-scope.service';
import { TerritoryWriteService } from './territory-write.service';

interface GlobalSettingsDays {
    name: string;
    type: 'int';
    defaultValue: number;
    min: number;
    label: Array<{ languageCode: LanguageCode; value: string }>;
}

@VendurePlugin({
    imports: [PluginCommonModule, AccessControlPlugin, CounterpartyPlugin],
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
        TerritorySettingsService,
    ],
    exports: [TerritoryReadService],
    adminApiExtensions: {
        schema: territoriesApiExtensions,
        resolvers: [TerritoriesResolver, SalesChannelResolver],
    },
    configuration: config => {
        const days = (name: string, description: string): GlobalSettingsDays => ({
            name,
            type: 'int' as const,
            defaultValue: 7,
            min: 1,
            label: [{ languageCode: LanguageCode.en, value: description }],
        });
        config.customFields.GlobalSettings = [
            ...(config.customFields.GlobalSettings ?? []),
            days(
                'territoryUnassignedGraceDays',
                'Days a counterparty may stay without a territory',
            ),
            days(
                'territoryUnassignedEscalationDays',
                'Further days before the general director is notified',
            ),
        ];
        return config;
    },
    compatibility: '>0.0.0',
})
export class TerritoriesPlugin {}
