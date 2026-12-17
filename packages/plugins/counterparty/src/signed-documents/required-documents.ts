export interface RequiredDocumentRule {
    fileKind: string;
}

export interface DocumentTarget {
    contractId: number;
    contractNumber: string;
    contractName: string | null;
}

export interface AttachedDocument {
    contractId: number;
    kind: string;
    fileUuid: string;
    fileName: string;
}

export interface TargetDocuments extends DocumentTarget {
    required: string[];
    attached: Array<{ kind: string; fileUuid: string; fileName: string }>;
    missing: string[];
}

// The caller passes only attachments already bound to the object being checked.
export function evaluateRequiredDocuments(input: {
    rules: RequiredDocumentRule[];
    targets: DocumentTarget[];
    attachments: AttachedDocument[];
}): TargetDocuments[] {
    const required = [...new Set(input.rules.map(r => r.fileKind))].sort();
    return input.targets.map(target => {
        const attached = input.attachments
            .filter(a => a.contractId === target.contractId && required.includes(a.kind))
            .map(a => ({ kind: a.kind, fileUuid: a.fileUuid, fileName: a.fileName }));
        const present = new Set(attached.map(a => a.kind));
        return { ...target, required, attached, missing: required.filter(k => !present.has(k)) };
    });
}

export function missingOnly(documents: TargetDocuments[]): TargetDocuments[] {
    return documents.filter(d => d.missing.length > 0);
}
