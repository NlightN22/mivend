import { computed, onMounted, ref, watch, type ComputedRef, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import {
    endSliceMember,
    fetchSliceMembers,
    fetchSliceSetByCode,
    removeSliceMember,
    renameSliceSet,
    requestSliceSetApproval,
    type SliceMember,
    type SliceSet,
} from '../api/salesSlices';
import { monthEnd } from '../utils/salesMonths';
import { useUrlSyncedState } from './useUrlSyncedState';

export interface SliceSetCard {
    set: Ref<SliceSet | null>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    reloadSet: () => void;
    members: Ref<SliceMember[]>;
    membersTotal: Ref<number>;
    membersLoading: Ref<boolean>;
    membersFailed: Ref<boolean>;
    search: Ref<string>;
    asOfMonth: Ref<string>;
    page: Ref<number>;
    pageSize: Ref<number>;
    reloadMembers: () => void;
    actionFailed: Ref<boolean>;
    rename: (name: string) => Promise<boolean>;
    requestApproval: () => Promise<boolean>;
    endMember: (member: SliceMember, month: string) => Promise<boolean>;
    removeMember: (member: SliceMember) => Promise<boolean>;
    notFound: ComputedRef<boolean>;
}

const MEMBER_URL = { msearch: '', asof: '', mpageSize: '20' };

// One set and its members, paged by the server. The searched text, the month the members must be valid in and
// the page live in the URL, so a filtered view is a link.
export function useSliceSetCard(code: () => string): SliceSetCard {
    const { fromQuery, toQuery } = useUrlSyncedState(MEMBER_URL, '');
    const state = { ...MEMBER_URL };
    const page = ref(1);
    fromQuery(state, page);
    const search = ref(state.msearch);
    const asOfMonth = ref(state.asof);
    const pageSize = ref(Number(state.mpageSize) > 0 ? Number(state.mpageSize) : 20);

    const set = ref<SliceSet | null>(null);
    const failed = ref(false);
    const loaded = ref(false);
    const { loading, run: runSet } = useLatestRequest(
        async () => {
            try {
                return { found: await fetchSliceSetByCode(code()) };
            } catch (e) {
                console.warn('[slice-sets] could not load the set:', e);
                return null;
            }
        },
        result => {
            failed.value = result === null;
            set.value = result?.found ?? null;
            loaded.value = true;
        },
    );
    const reloadSet = (): void => void runSet();

    const members = ref<SliceMember[]>([]);
    const membersTotal = ref(0);
    const membersFailed = ref(false);
    const { loading: membersLoading, run: runMembers } = useLatestRequest(
        async () => {
            if (!set.value) return { items: [], totalItems: 0 };
            try {
                return await fetchSliceMembers({
                    setId: set.value.id,
                    search: search.value,
                    asOfMonth: asOfMonth.value,
                    page: page.value,
                    pageSize: pageSize.value,
                });
            } catch (e) {
                console.warn('[slice-sets] could not load the members:', e);
                return null;
            }
        },
        result => {
            membersFailed.value = result === null;
            members.value = result?.items ?? [];
            membersTotal.value = result?.totalItems ?? 0;
        },
    );
    const reloadMembers = (): void => void runMembers();

    watch([search, asOfMonth, pageSize], () => {
        page.value = 1;
    });
    watch([set, search, asOfMonth, pageSize, page], () => {
        reloadMembers();
        toQuery(
            { msearch: search.value, asof: asOfMonth.value, mpageSize: String(pageSize.value) },
            page,
        );
    });
    watch(code, reloadSet);
    onMounted(reloadSet);

    const actionFailed = ref(false);
    async function act(call: () => Promise<unknown>, reload: () => void): Promise<boolean> {
        actionFailed.value = false;
        try {
            await call();
            reload();
            return true;
        } catch (e) {
            console.warn('[slice-sets] the change failed:', e);
            actionFailed.value = true;
            return false;
        }
    }

    return {
        set,
        loading,
        failed,
        reloadSet,
        members,
        membersTotal,
        membersLoading,
        membersFailed,
        search,
        asOfMonth,
        page,
        pageSize,
        reloadMembers,
        actionFailed,
        requestApproval: () => act(() => requestSliceSetApproval(set.value?.id ?? ''), reloadSet),
        rename: name => act(() => renameSliceSet(set.value?.id ?? '', name), reloadSet),
        endMember: (member, month) =>
            act(
                () => endSliceMember(member.id, monthEnd(month)),
                () => {
                    reloadMembers();
                    reloadSet();
                },
            ),
        removeMember: member =>
            act(
                () => removeSliceMember(member.id),
                () => {
                    reloadMembers();
                    reloadSet();
                },
            ),
        notFound: computed(() => loaded.value && !failed.value && set.value === null),
    };
}
