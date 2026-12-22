import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';

import { ContractFileRefusalError } from '../contract-file/contract-file-errors';
import { SignedDocumentSubjectRegistry } from './signed-document-subject.registry';
import { SignedDocumentService } from './signed-document.service';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface FileSubject {
    subjectType: string;
    subjectUuid: string;
}

// A kind some object type requires is attached only for an object of that type; other kinds name no object.
@Injectable()
export class SignedDocumentAttachGuard {
    constructor(
        private readonly documents: SignedDocumentService,
        private readonly subjects: SignedDocumentSubjectRegistry,
    ) {}

    async grantsContractAccess(
        ctx: RequestContext,
        input: {
            kind: string;
            contractId: number;
            subjectType?: string | null;
            subjectUuid?: string | null;
        },
    ): Promise<boolean> {
        const { subjectType, subjectUuid } = input;
        if (!subjectType || !subjectUuid || !UUID_RE.test(subjectUuid)) return false;
        const types = await this.documents.objectTypesFor(ctx, input.kind);
        if (!types.includes(subjectType)) return false;
        const subject = this.subjects.get(subjectType);
        return (
            (await subject?.canAccessContract?.(
                ctx,
                subjectUuid.toLowerCase(),
                input.contractId,
            )) === true
        );
    }

    async assert(
        ctx: RequestContext,
        input: {
            kind: string;
            contractId: number;
            subjectType?: string | null;
            subjectUuid?: string | null;
        },
    ): Promise<FileSubject | null> {
        const types = await this.documents.objectTypesFor(ctx, input.kind);
        const { subjectType, subjectUuid } = input;
        if (types.length === 0) {
            if (subjectType || subjectUuid)
                throw new ContractFileRefusalError('subjectKindMismatch');
            return null;
        }
        if (
            !subjectType ||
            !subjectUuid ||
            !types.includes(subjectType) ||
            !UUID_RE.test(subjectUuid)
        ) {
            throw new ContractFileRefusalError('subjectKindMismatch');
        }
        const allowed = await this.subjects
            .get(subjectType)
            ?.canAttach(ctx, subjectUuid.toLowerCase(), input.contractId);
        if (!allowed) throw new ContractFileRefusalError('subjectNotAttachable');
        return { subjectType, subjectUuid: subjectUuid.toLowerCase() };
    }
}
