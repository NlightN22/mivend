import { Injectable } from '@nestjs/common';
import { GlobalSettingsService, RequestContext } from '@vendure/core';

import { readTerritorySettings, type TerritorySettings } from './settings-rules';

@Injectable()
export class TerritorySettingsService {
    constructor(private readonly globalSettings: GlobalSettingsService) {}

    async get(ctx: RequestContext): Promise<TerritorySettings> {
        const settings = await this.globalSettings.getSettings(ctx);
        return readTerritorySettings(settings.customFields as { [key: string]: unknown });
    }
}
