import { tr } from '../utils/lazyLabels';
import { Ref, ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import {
    fetchUnsortedAdministrators,
    type UnsortedAdministratorRow,
} from '../api/visibilityGrants';

export interface UseUnsorted {
    error: Ref<string>;
    administrators: Ref<UnsortedAdministratorRow[]>;
    administratorTotal: Ref<number>;
    administratorPage: Ref<number>;
    administratorPageSize: Ref<number>;
    administratorsLoading: Ref<boolean>;
    loadAdministrators: () => Promise<void>;
}

export function useUnsorted(): UseUnsorted {
    const error = ref('');
    const administrators = ref<UnsortedAdministratorRow[]>([]);
    const administratorTotal = ref(0);
    const administratorPage = ref(1);
    const administratorPageSize = ref(20);

    const { loading: administratorsLoading, run: runAdministrators } = useLatestRequest(
        () =>
            fetchUnsortedAdministrators({
                skip: (administratorPage.value - 1) * administratorPageSize.value,
                take: administratorPageSize.value,
            }),
        r => {
            administrators.value = r.items;
            administratorTotal.value = r.totalItems;
        },
    );

    async function guarded(run: () => Promise<void>): Promise<void> {
        try {
            await run();
        } catch (e) {
            error.value = e instanceof Error ? e.message : tr('settingsAccess.unsorted.loadFailed');
        }
    }

    return {
        error,
        administrators,
        administratorTotal,
        administratorPage,
        administratorPageSize,
        administratorsLoading,
        loadAdministrators: () => guarded(runAdministrators),
    };
}
