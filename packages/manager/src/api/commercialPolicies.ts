import { adminApi } from './client';
import { customerGroupSuggest } from './customersSuggest';
import { fetchPartners } from './partnersList';
import {
    CommercialPolicyCardDocument,
    CommercialPolicyVersionsDocument,
    PublishCommercialPolicyDocument,
    RetireCommercialPolicyDocument,
    SaveCommercialPolicyDraftDocument,
    type CommercialPolicyCardQuery,
    type CommercialPolicyVersionFieldsFragment,
    type CommercialPolicyVersionListOptions,
    type SaveCommercialPolicyDraftInput,
} from './generated/graphql';
import type { RangeOption } from './territoryProduct';
import type { PolicyKind } from '../utils/commercialPolicyForm';

export type PolicyVersion = CommercialPolicyVersionFieldsFragment;
export type PolicyCard = NonNullable<CommercialPolicyCardQuery['commercialPolicy']>;

export interface PolicyListQuery {
    kind: PolicyKind;
    search: string;
    status: string;
    page: number;
    pageSize: number;
    sortField: string;
    sortDir: string;
}

export async function fetchPolicyVersions(
    query: PolicyListQuery,
): Promise<{ items: PolicyVersion[]; totalItems: number }> {
    const data = await adminApi(CommercialPolicyVersionsDocument, {
        kind: query.kind,
        options: {
            take: query.pageSize,
            skip: (query.page - 1) * query.pageSize,
            search: query.search || undefined,
            filter: query.status === 'all' ? undefined : { status: { eq: query.status } },
            sort: query.sortField
                ? ({
                      [query.sortField]: query.sortDir === 'ASC' ? 'ASC' : 'DESC',
                  } as CommercialPolicyVersionListOptions['sort'])
                : undefined,
        },
    });
    return data.commercialPolicyVersions;
}

export async function fetchPolicyCard(uuid: string): Promise<PolicyCard | null> {
    return (await adminApi(CommercialPolicyCardDocument, { uuid })).commercialPolicy ?? null;
}

export async function savePolicyDraft(input: SaveCommercialPolicyDraftInput): Promise<string> {
    return (await adminApi(SaveCommercialPolicyDraftDocument, { input })).saveCommercialPolicyDraft
        .uuid;
}

export async function publishPolicy(uuid: string, expectedRevision: number): Promise<void> {
    await adminApi(PublishCommercialPolicyDocument, { uuid, expectedRevision });
}

export async function retirePolicy(uuid: string): Promise<void> {
    await adminApi(RetireCommercialPolicyDocument, { uuid });
}

export async function searchPolicyPartners(term: string): Promise<RangeOption[]> {
    const text = term.trim();
    if (!text) return [];
    const result = await fetchPartners({ filter: { name: { contains: text } }, take: 20 });
    return result.items.map(p => ({ id: p.uuid, label: p.name }));
}

export async function searchPolicyGroups(term: string): Promise<RangeOption[]> {
    const text = term.trim();
    if (!text) return [];
    const tokens = await customerGroupSuggest()(text, new AbortController().signal);
    return tokens.map(token => {
        const at = token.indexOf(':');
        return { id: decodeURIComponent(token.slice(0, at)), label: token.slice(at + 1) };
    });
}
