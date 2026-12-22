import type { ContractCloseReason } from '@mivend/plugin-counterparty';

import { contractUrlFor, customerUrlFor, linksField, type RequestLink } from '../request-links';

export const CONTRACT_EXPIRY_KIND = 'contract.expiry';
export const CONTRACT_BLOCKED_KIND = 'contract.closing-blocked';
export type ContractTermKind = typeof CONTRACT_EXPIRY_KIND | typeof CONTRACT_BLOCKED_KIND;

export const contractTermLockKey = (contractUuid: string): string =>
    `contract-term-task:${contractUuid}`;

// Work keys a task by source and business key alone, so the two kinds of one term need different keys.
export function contractTermKey(
    kind: ContractTermKind,
    contractUuid: string,
    endDate: string,
    earlierTasks: number,
): string {
    const blocked = kind === CONTRACT_BLOCKED_KIND ? ':blocked' : '';
    const episode = earlierTasks === 0 ? '' : `:${earlierTasks + 1}`;
    return `${contractUuid}:${endDate}${blocked}${episode}`;
}

const REASON_TITLES: Record<ContractCloseReason, string> = {
    'open-debt': 'Есть непогашенная задолженность',
    'open-documents': 'Есть незакрытые документы',
    'open-rebate-agreement': 'Есть действующее соглашение о ретробонусе',
    'open-special-terms': 'Есть действующие особые условия',
    'open-limit-change': 'Есть незавершенное изменение кредитного лимита',
};

export interface ContractTermFacts {
    contractId: number;
    contractUuid: string;
    contractNumber: string;
    counterpartyId: number;
    counterpartyErpId: string;
    counterpartyName: string | null;
    partnerUuid: string | null;
    partnerNumber: string | null;
    partnerName: string | null;
    ownerErpId: string | null;
}

export interface ExpiryState {
    mode: 'auto-renewal' | 'no-renewal';
    endDate: string;
    // The last day something can be done: the refusal day under auto-renewal, else the end.
    deadline: string;
    daysLeft: number;
}

export interface ContractTermBody {
    source: string;
    kind: ContractTermKind;
    businessKey: string;
    revision: number;
    assignee: { system: 'erp'; id: string };
    documentUrl?: string;
    links?: RequestLink[];
    contractExpiry?: Record<string, unknown>;
    contractClosingBlocked?: Record<string, unknown>;
    closed?: true;
}

export interface TaskHead {
    sourceId: string;
    businessKey: string;
    revision: number;
    ownerErpId: string;
}

const clip = (text: string, max: number): string => text.trim().slice(0, max);
const shown = (day: string): string => day.split('-').reverse().join('.');

function head(kind: ContractTermKind, task: TaskHead): ContractTermBody {
    return {
        source: task.sourceId,
        kind,
        businessKey: task.businessKey,
        revision: task.revision,
        assignee: { system: 'erp', id: task.ownerErpId },
    };
}

function subject(facts: ContractTermFacts): Record<string, unknown> {
    return {
        contract: { uuid: facts.contractUuid, number: clip(facts.contractNumber, 64) },
        // A counterparty has no uuid; the ERP id is its exchange key.
        counterparty: {
            name: clip(facts.counterpartyName?.trim() || facts.counterpartyErpId, 200),
            erpId: clip(facts.counterpartyErpId, 128),
        },
        ...(facts.partnerUuid &&
            facts.partnerNumber && {
                partner: {
                    uuid: facts.partnerUuid,
                    number: clip(facts.partnerNumber, 64),
                    name: clip(facts.partnerName?.trim() || facts.partnerNumber, 200),
                },
            }),
    };
}

const contractLinks = (
    base: string | undefined,
    facts: ContractTermFacts,
): { links?: RequestLink[] } =>
    linksField([
        ['contract', contractUrlFor(base, facts.contractId)],
        ['counterparty', customerUrlFor(base, facts.counterpartyId)],
    ]);

const link = (url: string | undefined): { documentUrl?: string } =>
    url ? { documentUrl: url } : {};

function actionText(facts: ContractTermFacts, state: ExpiryState): string {
    const number = facts.contractNumber;
    return state.mode === 'auto-renewal'
        ? `Договор ${number} продлевается автоматически, срок заканчивается ${shown(state.endDate)}. Если продление не нужно, откажитесь от него не позднее ${shown(state.deadline)}.`
        : `Срок договора ${number} заканчивается ${shown(state.endDate)}. Перезаключите договор или продлите срок.`;
}

export function buildExpiryBody(
    task: TaskHead,
    managerPublicUrl: string | undefined,
    facts: ContractTermFacts,
    state: ExpiryState,
): ContractTermBody {
    return {
        ...head(CONTRACT_EXPIRY_KIND, task),
        ...link(contractUrlFor(managerPublicUrl, facts.contractId)),
        ...contractLinks(managerPublicUrl, facts),
        contractExpiry: {
            ...subject(facts),
            endDate: state.endDate,
            mode: state.mode,
            ...(state.mode === 'auto-renewal' && { lastRefusalDate: state.deadline }),
            daysLeft: Math.min(Math.max(0, state.daysLeft), 36_500),
            actionText: clip(actionText(facts, state), 2000),
        },
    };
}

export function buildBlockedBody(
    task: TaskHead,
    managerPublicUrl: string | undefined,
    facts: ContractTermFacts,
    endDate: string,
    reasons: readonly ContractCloseReason[],
): ContractTermBody {
    return {
        ...head(CONTRACT_BLOCKED_KIND, task),
        ...link(contractUrlFor(managerPublicUrl, facts.contractId)),
        ...contractLinks(managerPublicUrl, facts),
        contractClosingBlocked: {
            ...subject(facts),
            endDate,
            reasons: reasons.map(code => ({ code, title: REASON_TITLES[code] })),
        },
    };
}

export const buildContractTermCloseBody = (
    kind: ContractTermKind,
    task: TaskHead,
): ContractTermBody => ({ ...head(kind, task), closed: true });
