import { te, tr } from './lazyLabels';

// A subject without a directory entry (the whole company) is labelled by the client from its code.
export function subjectLabel(line: { subjectId: string; subjectName?: string | null }): string {
    const key = `salesPlans.subjects.${line.subjectId}`;
    return line.subjectName ?? (te(key) ? tr(key) : line.subjectId);
}
