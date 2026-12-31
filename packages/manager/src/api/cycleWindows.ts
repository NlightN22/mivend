import { adminApi } from './client';
import {
    CycleWindowProgressDocument,
    CycleWindowsDocument,
    PartnerCycleProfileDocument,
    RemoveCycleWindowDocument,
    SaveCycleWindowDocument,
    SetPartnerCycleProfileDocument,
    type CycleWindowInput,
    type CycleWindowProgressQuery,
    type CycleWindowsQuery,
    type PartnerCycleProfileInput,
    type PartnerCycleProfileQuery,
} from './generated/graphql';

export type CycleWindow = CycleWindowsQuery['cycleWindows'][number];
export type CycleWindowProgress = NonNullable<CycleWindowProgressQuery['cycleWindowProgress']>;
export type PartnerCycleProfile = PartnerCycleProfileQuery['partnerCycleProfile'];
export type { CycleWindowInput, PartnerCycleProfileInput };

export async function fetchCycleWindows(filter: {
    territoryId?: string;
    partnerId?: string;
}): Promise<CycleWindow[]> {
    return (await adminApi(CycleWindowsDocument, filter)).cycleWindows;
}

export async function fetchCycleWindowProgress(id: string): Promise<CycleWindowProgress | null> {
    return (await adminApi(CycleWindowProgressDocument, { id })).cycleWindowProgress ?? null;
}

export async function saveCycleWindow(input: CycleWindowInput): Promise<CycleWindow> {
    return (await adminApi(SaveCycleWindowDocument, { input })).saveCycleWindow;
}

export async function removeCycleWindow(id: string): Promise<boolean> {
    return (await adminApi(RemoveCycleWindowDocument, { id })).removeCycleWindow;
}

export async function fetchPartnerCycleProfile(partnerId: string): Promise<PartnerCycleProfile> {
    return (await adminApi(PartnerCycleProfileDocument, { partnerId })).partnerCycleProfile;
}

export async function setPartnerCycleProfile(
    input: PartnerCycleProfileInput,
): Promise<PartnerCycleProfile> {
    return (await adminApi(SetPartnerCycleProfileDocument, { input })).setPartnerCycleProfile;
}
