import { adminApi } from './client';
import {
    RebateProgramTemplatesDocument,
    ScopeSliceCatalogDocument,
    type RebateProgramTemplatesQuery,
    type ScopeSliceCatalogQuery,
} from './generated/graphql';

export type SettingsRebateTemplate = RebateProgramTemplatesQuery['rebateTemplates'][number];
export type SettingsScopeSlice = ScopeSliceCatalogQuery['scopeSlices'][number];

export async function fetchAllRebateTemplates(): Promise<SettingsRebateTemplate[]> {
    return (await adminApi(RebateProgramTemplatesDocument)).rebateTemplates;
}

export async function fetchScopeSlices(): Promise<SettingsScopeSlice[]> {
    return (await adminApi(ScopeSliceCatalogDocument)).scopeSlices;
}
