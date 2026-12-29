import { Injectable, OnModuleInit } from '@nestjs/common';
import { CheckRegistry, MANAGER_STAGES, MANAGER_SUBJECT_TYPE } from '@mivend/plugin-checks';
import type { Finding, ManagerActionSubject } from '@mivend/plugin-checks';

import type { TargetDocuments } from './required-documents';

export const SIGNED_DOCUMENT_CHECK_CODE = 'manager.signed-document-required';

export interface SignedDocumentParams {
    objectType: string;
    documents: TargetDocuments[];
}

// One generic control for every object type that needs a signed document; the stage names the action it gates.
@Injectable()
export class SignedDocumentCheck implements OnModuleInit {
    constructor(private registry: CheckRegistry) {}

    onModuleInit(): void {
        this.registry.registerCheck<ManagerActionSubject<SignedDocumentParams>>({
            code: SIGNED_DOCUMENT_CHECK_CODE,
            subjectType: MANAGER_SUBJECT_TYPE,
            stages: [MANAGER_STAGES.activateRebateAgreement, MANAGER_STAGES.fileSignedCommitment],
            description: 'A covered contract has no signed document attached',
            defaultConsequence: 'block',
            evaluate: subject => this.evaluate(subject),
        });
    }

    evaluate(subject: ManagerActionSubject<SignedDocumentParams>): Finding[] {
        return subject.params.documents.flatMap(d =>
            d.missing.map(kind => ({
                severity: 'error' as const,
                facts: {
                    objectType: subject.params.objectType,
                    contractId: d.contractId,
                    contractNumber: d.contractNumber,
                    fileKind: kind,
                },
                messageKey: 'manager.signed-document-required.missing',
            })),
        );
    }
}
