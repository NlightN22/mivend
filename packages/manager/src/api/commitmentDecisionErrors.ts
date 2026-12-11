import { AdminApiError } from './client';

const ERROR_KEYS: Record<string, string> = {
    COMMITMENT_DECISION_NOT_FOUND: 'commitmentDecision.errors.notFound',
    COMMITMENT_DECISION_NOT_UNREACHABLE: 'commitmentDecision.errors.notUnreachable',
    COMMITMENT_DECISION_ALREADY_DECIDED: 'commitmentDecision.errors.alreadyDecided',
    COMMITMENT_DECISION_REASON_REQUIRED: 'commitmentDecision.errors.reasonRequired',
    COMMITMENT_DECISION_REASON_TOO_LONG: 'commitmentDecision.errors.reasonTooLong',
    COMMITMENT_DECISION_UNKNOWN_RESOLUTION: 'commitmentDecision.errors.unknownResolution',
};

export const COMMITMENT_DECISION_ERROR_KEYS = Object.values(ERROR_KEYS);

// An unknown code keeps the server's own text.
export function commitmentDecisionErrorMessage(
    e: unknown,
    translate: (key: string) => string,
): string {
    const key = e instanceof AdminApiError && e.code ? ERROR_KEYS[e.code] : undefined;
    if (key) return translate(key);
    return e instanceof Error ? e.message : String(e);
}
