import { ref, type Ref } from 'vue';
import {
    deletePositionRoleRule,
    fetchPositionRoleRules,
    setPositionRoleRule,
    type PositionRoleRuleRow,
} from '../api/positionRoleRules';
import { fetchAssignableRoles, type AssignableRole } from '../api/users';
import { fetchPositions, type DepartmentOption } from '../api/team';
import { tr } from '../utils/lazyLabels';
import type { PositionRoleRuleInput } from '../api/generated/graphql';

export interface UsePositionRoleRules {
    rules: Ref<PositionRoleRuleRow[]>;
    roles: Ref<AssignableRole[]>;
    positions: Ref<DepartmentOption[]>;
    loading: Ref<boolean>;
    saving: Ref<boolean>;
    error: Ref<string>;
    load: () => Promise<void>;
    save: (input: PositionRoleRuleInput) => Promise<boolean>;
    remove: (id: string) => Promise<void>;
}

export function usePositionRoleRules(): UsePositionRoleRules {
    const rules = ref<PositionRoleRuleRow[]>([]);
    const roles = ref<AssignableRole[]>([]);
    const positions = ref<DepartmentOption[]>([]);
    const loading = ref(true);
    const saving = ref(false);
    const error = ref('');

    async function reload(): Promise<void> {
        rules.value = await fetchPositionRoleRules();
    }

    async function guarded(fallbackKey: string, work: () => Promise<void>): Promise<boolean> {
        error.value = '';
        try {
            await work();
            return true;
        } catch (e) {
            error.value = e instanceof Error ? e.message : tr(fallbackKey);
            return false;
        }
    }

    async function load(): Promise<void> {
        loading.value = true;
        await guarded('positionRoles.loadFailed', async () => {
            const [r, p] = await Promise.all([fetchAssignableRoles(), fetchPositions(), reload()]);
            roles.value = r;
            positions.value = p;
        });
        loading.value = false;
    }

    async function save(input: PositionRoleRuleInput): Promise<boolean> {
        saving.value = true;
        const ok = await guarded('positionRoles.saveFailed', async () => {
            await setPositionRoleRule(input);
            await reload();
        });
        saving.value = false;
        return ok;
    }

    async function remove(id: string): Promise<void> {
        await guarded('positionRoles.deleteFailed', async () => {
            await deletePositionRoleRule(id);
            await reload();
        });
    }

    return { rules, roles, positions, loading, saving, error, load, save, remove };
}
