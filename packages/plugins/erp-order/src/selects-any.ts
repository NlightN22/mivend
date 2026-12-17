import type { FragmentDefinitionNode, GraphQLResolveInfo, SelectionSetNode } from 'graphql';

function walk(
    set: SelectionSetNode | undefined,
    fragments: Record<string, FragmentDefinitionNode>,
    names: ReadonlySet<string>,
    seen: Set<string>,
): boolean {
    for (const node of set?.selections ?? []) {
        if (node.kind === 'Field') {
            if (names.has(node.name.value)) return true;
            if (walk(node.selectionSet, fragments, names, seen)) return true;
        } else if (node.kind === 'InlineFragment') {
            if (walk(node.selectionSet, fragments, names, seen)) return true;
        } else if (!seen.has(node.name.value)) {
            seen.add(node.name.value);
            if (walk(fragments[node.name.value]?.selectionSet, fragments, names, seen)) return true;
        }
    }
    return false;
}

// True when the request selects any of the field names anywhere below the resolved field.
export function selectsAny(info: GraphQLResolveInfo, names: readonly string[]): boolean {
    const wanted = new Set(names);
    return info.fieldNodes.some(node => walk(node.selectionSet, info.fragments, wanted, new Set()));
}
