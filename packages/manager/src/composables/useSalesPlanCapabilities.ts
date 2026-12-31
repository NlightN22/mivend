import { ref, type Ref } from 'vue';
import { adminApi } from '../api/client';
import { SalesPlanCapabilitiesDocument } from '../api/generated/graphql';

// While the answer is loading or failed, nothing is offered: a button that may be refused stays hidden.
export function useSalesPlanCapabilities(): {
    canCreate: Ref<boolean>;
    canCreateCompany: Ref<boolean>;
    loaded: Ref<boolean>;
} {
    const canCreate = ref(false);
    const canCreateCompany = ref(false);
    const loaded = ref(false);
    adminApi(SalesPlanCapabilitiesDocument, {})
        .then(data => {
            canCreate.value = data.salesPlanCapabilities.canCreate;
            canCreateCompany.value = data.salesPlanCapabilities.canCreateCompany;
            loaded.value = true;
        })
        .catch(e => {
            console.warn('[sales-plans] could not load the capabilities:', e);
            loaded.value = true;
        });
    return { canCreate, canCreateCompany, loaded };
}
