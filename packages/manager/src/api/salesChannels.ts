import { adminApi } from './client';
import {
    CreateSalesChannelDocument,
    RenameSalesChannelDocument,
    SalesChannelsDocument,
    SetSalesChannelActiveDocument,
    type SalesChannelFieldsFragment,
} from './generated/graphql';

export type SalesChannel = SalesChannelFieldsFragment;

// The directory is a short dictionary, so one page of the server maximum holds all of it.
const PAGE = 200;

export async function fetchSalesChannels(
    options: { search?: string; activeOnly?: boolean } = {},
): Promise<SalesChannel[]> {
    const data = await adminApi(SalesChannelsDocument, {
        options: {
            take: PAGE,
            search: options.search?.trim() || undefined,
            activeOnly: options.activeOnly || undefined,
        },
    });
    return data.salesChannels.items;
}

export async function createSalesChannel(name: string): Promise<SalesChannel> {
    return (await adminApi(CreateSalesChannelDocument, { name })).createSalesChannel;
}

export async function renameSalesChannel(id: string, name: string): Promise<SalesChannel> {
    return (await adminApi(RenameSalesChannelDocument, { id, name })).renameSalesChannel;
}

export async function setSalesChannelActive(id: string, active: boolean): Promise<SalesChannel> {
    return (await adminApi(SetSalesChannelActiveDocument, { id, active })).setSalesChannelActive;
}
