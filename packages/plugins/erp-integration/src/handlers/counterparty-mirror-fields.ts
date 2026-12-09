import type { ActiveStateFields } from '@mivend/plugin-counterparty';
import type { CounterpartyMirrorFields } from '@mivend/plugin-counterparty';

const json = (value: unknown): string | undefined =>
    value === undefined ? undefined : JSON.stringify(value);

// Absent keeps the mirrored value; an empty string means no head, stored as null.
const optionalText = (payload: Record<string, unknown>, key: string): string | null | undefined =>
    key in payload ? (payload[key] ? String(payload[key]) : null) : undefined;

// Exactly what the event carried (undefined = not sent), keyed the way the mirror names it.
export function mirrorFields(
    fields: ActiveStateFields,
    payload: Record<string, unknown>,
): CounterpartyMirrorFields {
    return {
        name: fields.name,
        fullName: fields.fullName,
        inn: fields.inn,
        kpp: fields.kpp,
        ogrnip: fields.ogrnip,
        okpo: fields.okpo,
        legalType: fields.legalType,
        legalFormId: fields.legalFormId,
        regionId: fields.regionId,
        managerId: fields.managerErpId,
        holdingErpId: optionalText(payload, 'holdingId'),
        holdingName: optionalText(payload, 'holdingName'),
        managerIds: Array.isArray(payload.managerIds) ? json(payload.managerIds) : undefined,
    };
}
