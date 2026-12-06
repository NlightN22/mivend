import { documentNumberOf, httpsLink } from '../request-links';
import type { UserRef } from '../types';

export const SLICE_SET_APPROVAL_TYPE = 'slice-set.approval';

export interface SliceSetFacts {
    approvalRequestId: number;
    requestNumber: string;
    revision: number;
    setUuid: string;
    setCode: string;
    setName: string;
    dimension: string;
    activeMemberCount: number;
    activeRuleCount: number;
    initiatorErpId: string;
}

export interface SliceSetBody {
    source: string;
    approvalType: typeof SLICE_SET_APPROVAL_TYPE;
    documentId: string;
    documentVersion: number;
    documentNumber?: string;
    initiator: UserRef;
    documentUrl?: string;
    sliceSet: {
        code: string;
        name: string;
        dimension: string;
        activeMemberCount: number;
        activeRuleCount: number;
        setUrl?: string;
    };
}

export function buildSliceSetBody(
    facts: SliceSetFacts,
    options: { sourceId: string; managerPublicUrl?: string },
): SliceSetBody {
    const setUrl = httpsLink(options.managerPublicUrl, `/planning/slice-sets/${facts.setCode}`);
    const documentNumber = documentNumberOf(facts.requestNumber);
    return {
        source: options.sourceId,
        approvalType: SLICE_SET_APPROVAL_TYPE,
        documentId: facts.setUuid,
        documentVersion: facts.revision,
        ...(documentNumber && { documentNumber }),
        initiator: { system: 'erp', id: facts.initiatorErpId },
        ...(setUrl && { documentUrl: setUrl }),
        sliceSet: {
            code: facts.setCode,
            name: facts.setName.slice(0, 200),
            dimension: facts.dimension,
            activeMemberCount: facts.activeMemberCount,
            activeRuleCount: facts.activeRuleCount,
            ...(setUrl && { setUrl }),
        },
    };
}
