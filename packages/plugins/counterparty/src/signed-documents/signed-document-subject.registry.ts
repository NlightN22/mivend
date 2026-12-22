import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';

// The plugin that owns an object type says whether a signed document may be attached to a contract for one object.
export interface SignedDocumentSubject {
    canAttach(ctx: RequestContext, subjectUuid: string, contractId: number): Promise<boolean>;
    // The caller sees the object and the contract is one of its own: enough to attach its signed document to a contract outside the caller's counterparties.
    canAccessContract?(
        ctx: RequestContext,
        subjectUuid: string,
        contractId: number,
    ): Promise<boolean>;
}

@Injectable()
export class SignedDocumentSubjectRegistry {
    private readonly subjects = new Map<string, SignedDocumentSubject>();

    register(objectType: string, subject: SignedDocumentSubject): void {
        if (this.subjects.has(objectType))
            throw new Error(`Duplicate signed-document subject ${objectType}`);
        this.subjects.set(objectType, subject);
    }

    get(objectType: string): SignedDocumentSubject | undefined {
        return this.subjects.get(objectType);
    }
}
