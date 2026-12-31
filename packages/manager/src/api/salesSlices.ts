import { AdminApiError, adminApi } from './client';
import {
    AddSalesSliceMembersDocument,
    CreateSalesSliceSetDocument,
    EndSalesSliceMemberDocument,
    RemoveSalesSliceMemberDocument,
    RenameSalesSliceSetDocument,
    RequestSalesSliceSetApprovalDocument,
    SalesSliceSetCardDocument,
    SalesSliceSetMembersDocument,
    SalesSliceSetOptionsDocument,
    SalesSliceSetsPageDocument,
    SalesSliceSubjectOptionsDocument,
    type SalesSliceDimension,
    type SalesSliceMemberFieldsFragment,
    type SalesSliceSetFieldsFragment,
} from './generated/graphql';
import { asDateTime } from '../utils/salesMonths';

export type SliceSet = SalesSliceSetFieldsFragment;
export type SliceMember = SalesSliceMemberFieldsFragment;
export type { SalesSliceDimension };

export const SLICE_DIMENSIONS: SalesSliceDimension[] = [
    'brand',
    'productGroup',
    'customerGroup',
    'priceType',
    'organization',
    'product',
];

export type MemberDimension = Exclude<SalesSliceDimension, 'product'>;

export const SLICE_PAGE_SIZE = 20;

export interface SliceSetsQuery {
    search: string;
    dimension: SalesSliceDimension | '';
    page: number;
    pageSize: number;
}

export async function fetchSliceSets(
    query: SliceSetsQuery,
): Promise<{ items: SliceSet[]; totalItems: number }> {
    const data = await adminApi(SalesSliceSetsPageDocument, {
        options: {
            skip: (query.page - 1) * query.pageSize,
            take: query.pageSize,
            search: query.search || undefined,
            dimension: query.dimension || undefined,
        },
    });
    return data.salesSliceSets;
}

export interface SliceSetOption {
    code: string;
    name: string;
    dimension: SalesSliceDimension;
    status: string;
}

// The dictionary the KPI form picks from, one set per dimension.
export async function fetchSliceSetOptions(): Promise<SliceSetOption[]> {
    return (await adminApi(SalesSliceSetOptionsDocument, {})).salesSliceSets.items;
}

export async function fetchSliceSetByCode(code: string): Promise<SliceSet | null> {
    try {
        return (await adminApi(SalesSliceSetCardDocument, { code })).salesSliceSet;
    } catch (e) {
        if (e instanceof AdminApiError && e.code === 'ENTITY_NOT_FOUND') return null;
        throw e;
    }
}

export interface SliceMembersQuery {
    setId: string;
    search: string;
    // A month ('YYYY-MM') the members must be valid in; empty = every member.
    asOfMonth: string;
    page: number;
    pageSize: number;
}

export async function fetchSliceMembers(
    query: SliceMembersQuery,
): Promise<{ items: SliceMember[]; totalItems: number }> {
    const data = await adminApi(SalesSliceSetMembersDocument, {
        setId: query.setId,
        options: {
            skip: (query.page - 1) * query.pageSize,
            take: query.pageSize,
            search: query.search || undefined,
            asOf: query.asOfMonth ? asDateTime(`${query.asOfMonth}-01`) : undefined,
        },
    });
    return data.salesSliceSetMembers;
}

export interface SubjectOption {
    subjectId: string;
    name: string;
    path: string;
    depth: number;
}

export async function searchSliceSubjects(
    dimension: SalesSliceDimension,
    search: string,
): Promise<SubjectOption[]> {
    const data = await adminApi(SalesSliceSubjectOptionsDocument, {
        dimension,
        search: search.trim(),
    });
    return data.salesSliceSubjectOptions;
}

export async function createSliceSet(
    name: string,
    dimension: SalesSliceDimension,
): Promise<SliceSet> {
    const data = await adminApi(CreateSalesSliceSetDocument, { input: { name, dimension } });
    return data.createSalesSliceSet;
}

export async function renameSliceSet(id: string, name: string): Promise<SliceSet> {
    return (await adminApi(RenameSalesSliceSetDocument, { id, name })).renameSalesSliceSet;
}

export async function requestSliceSetApproval(id: string): Promise<SliceSet> {
    return (await adminApi(RequestSalesSliceSetApprovalDocument, { id }))
        .requestSalesSliceSetApproval;
}

export interface NewMember {
    subjectId: string;
    validFrom: string;
    validTo: string | null;
}

export async function addSliceMembers(setId: string, members: NewMember[]): Promise<void> {
    await adminApi(AddSalesSliceMembersDocument, {
        setId,
        members: members.map(m => ({
            subjectId: m.subjectId,
            validFrom: asDateTime(m.validFrom),
            validTo: m.validTo ? asDateTime(m.validTo) : null,
        })),
    });
}

export async function endSliceMember(memberId: string, validTo: string): Promise<void> {
    await adminApi(EndSalesSliceMemberDocument, { memberId, validTo: asDateTime(validTo) });
}

export async function removeSliceMember(memberId: string): Promise<void> {
    await adminApi(RemoveSalesSliceMemberDocument, { memberId });
}
