import type { FilterCondition } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { listOperators } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterToVendure';

export interface MemberLists {
    in: string[];
    notIn: string[];
}

// Server list arguments of one column: "is one of" conditions narrow each other, "is not one of" add up.
// The "Not specified" pick becomes the empty string the server reads as the null member.
export function memberLists(conditions: FilterCondition[], columnKey: string): MemberLists {
    const included: string[][] = [];
    const excluded = new Set<string>();
    for (const c of conditions) {
        if (c.columnKey !== columnKey || (c.operator !== 'in' && c.operator !== 'notIn')) continue;
        const picked = Array.isArray(c.value) ? c.value : [c.value];
        if (!picked.length || (picked.length === 1 && !picked[0])) continue;
        const values = listOperators(c.operator, picked)[c.operator] as string[];
        if (c.operator === 'in') included.push(values);
        else values.forEach(v => excluded.add(v));
    }
    return {
        in: included.length
            ? included.reduce((all, list) => all.filter(v => list.includes(v)))
            : [],
        notIn: [...excluded],
    };
}

export const orUndefined = (list: string[]): string[] | undefined =>
    list.length ? list : undefined;
