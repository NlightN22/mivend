import { ref, type Ref } from 'vue';
import type { PositionRoleRuleRow } from '../api/positionRoleRules';
import type { PositionRoleRuleInput } from '../api/generated/graphql';
import { usePositionRoleRules, type UsePositionRoleRules } from './usePositionRoleRules';

export interface UsePositionRolesPage extends UsePositionRoleRules {
    formOpen: Ref<boolean>;
    editing: Ref<PositionRoleRuleRow | null>;
    openForm: (rule: PositionRoleRuleRow | null) => void;
    submit: (input: PositionRoleRuleInput) => Promise<void>;
    applyAll: (inputs: PositionRoleRuleInput[]) => Promise<boolean>;
}

export function usePositionRolesPage(): UsePositionRolesPage {
    const rules = usePositionRoleRules();
    const formOpen = ref(false);
    const editing = ref<PositionRoleRuleRow | null>(null);

    function openForm(rule: PositionRoleRuleRow | null): void {
        editing.value = rule;
        formOpen.value = true;
    }

    async function submit(input: PositionRoleRuleInput): Promise<void> {
        if (await rules.save(input)) formOpen.value = false;
    }

    // Stops at the first failure: the error stays visible and the rest is left for the human to retry.
    async function applyAll(inputs: PositionRoleRuleInput[]): Promise<boolean> {
        for (const input of inputs) {
            if (!(await rules.save(input))) return false;
        }
        return true;
    }

    return { ...rules, formOpen, editing, openForm, submit, applyAll };
}
