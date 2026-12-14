import { adminApi } from './client';
import { ScopeSliceCatalogDocument, type ScopeSliceCatalogQuery } from './generated/graphql';

export type SettingsScopeSlice = ScopeSliceCatalogQuery['scopeSlices'][number];

export async function fetchScopeSlices(): Promise<SettingsScopeSlice[]> {
    return (await adminApi(ScopeSliceCatalogDocument)).scopeSlices;
}
