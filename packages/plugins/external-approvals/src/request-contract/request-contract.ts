import Ajv from 'ajv';
import type { ErrorObject } from 'ajv';

import schema from './approval-request.schema.json';
import { crossFieldProblems } from './request-cross-rules';

const ajv = new Ajv({ allErrors: true, strict: false });
const validateApproval = ajv.compile(schema);
const validateTask = ajv.compile({ $ref: `${schema.$id}#/$defs/actionTask` });
const MAX_REPORTED = 5;

function describe(error: ErrorObject): string {
    const where = error.instancePath || '/';
    if (error.keyword === 'propertyNames') return `${where} has a part not allowed for this type`;
    if (error.keyword === 'if') return '';
    const extra =
        error.keyword === 'additionalProperties' ? ` ${error.params.additionalProperty}` : '';
    return `${where}${extra} ${error.message ?? 'is invalid'}`;
}

function report(errors: ErrorObject[] | null | undefined, extra: string[]): string[] {
    const found = [...(errors ?? []).map(describe).filter(Boolean), ...extra];
    return [...new Set(found)].slice(0, MAX_REPORTED);
}

// Empty when the approvals service would accept the body; a non-empty list is the reasons it would answer 400.
export function approvalBodyViolations(body: unknown, now: Date = new Date()): string[] {
    const valid = validateApproval(body);
    return report(validateApproval.errors, valid ? crossFieldProblems(body, now) : []);
}

export function actionTaskViolations(body: unknown): string[] {
    validateTask(body);
    return report(validateTask.errors, []);
}

export const CONTRACT_REJECTION = 'request body breaks the contract';

export function contractRejection(violations: string[]): string {
    return `${CONTRACT_REJECTION}: ${violations.join('; ')}`;
}
