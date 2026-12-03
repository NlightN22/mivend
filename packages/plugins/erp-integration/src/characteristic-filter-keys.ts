export type CharacteristicKind = 'number' | 'boolean' | 'text' | 'reference';

export interface TypedKeyAggregate {
    key: string;
    count: number;
    numbers: number;
    bools: number;
    texts: number;
    boolTexts: number;
    min: string | null;
    max: string | null;
}

export interface ReferenceKeyAggregate {
    key: string;
    count: number;
}

export interface CharacteristicFilterKey {
    key: string;
    kind: CharacteristicKind;
    count: number;
    min: number | null;
    max: number | null;
    sampleValues: string[];
}

const SAMPLE_LIMIT = 5;

// Any number wins, then catalog values, then a boolean-only key; everything else is text.
function inferKind(
    typed: TypedKeyAggregate | undefined,
    hasReference: boolean,
): CharacteristicKind {
    if (typed && typed.numbers > 0) return 'number';
    if (hasReference) return 'reference';
    if (typed && typed.bools + typed.boolTexts > 0 && typed.texts === typed.boolTexts) {
        return 'boolean';
    }
    return 'text';
}

export function classifyKeys(
    typed: TypedKeyAggregate[],
    references: ReferenceKeyAggregate[],
    samples: Map<string, string[]>,
): CharacteristicFilterKey[] {
    const typedByKey = new Map(typed.map(t => [t.key, t]));
    const refByKey = new Map(references.map(r => [r.key, r]));
    const keys = [...new Set([...typedByKey.keys(), ...refByKey.keys()])].sort();
    return keys.map(key => {
        const t = typedByKey.get(key);
        const ref = refByKey.get(key);
        const kind = inferKind(t, ref !== undefined);
        const count = kind === 'reference' ? (ref?.count ?? 0) : (t?.count ?? 0);
        return {
            key,
            kind,
            count,
            min: kind === 'number' && t?.min != null ? Number(t.min) : null,
            max: kind === 'number' && t?.max != null ? Number(t.max) : null,
            sampleValues: kind === 'text' ? (samples.get(key) ?? []).slice(0, SAMPLE_LIMIT) : [],
        };
    });
}
