import { i18n } from '../i18n';
import type { AgeUnits } from './exchangeHealthView';

export function ageUnits(): AgeUnits {
    const { t } = i18n.global;
    return {
        s: t('exchangeHealth.units.s'),
        min: t('exchangeHealth.units.min'),
        h: t('exchangeHealth.units.h'),
        d: t('exchangeHealth.units.d'),
    };
}

export function stateLabel(state: string): string {
    const { t, te } = i18n.global;
    const key = `exchangeHealth.states.${state}`;
    return te(key) ? t(key) : state;
}

function labelOrCode(prefix: string, code: string): string {
    const { t, te } = i18n.global;
    const key = `exchangeHealth.integration.${prefix}.${code}`;
    return te(key) ? t(key) : code;
}

export const scopeLabel = (scope: string): string => labelOrCode('scopes', scope);
export const reasonLabel = (code: string): string => labelOrCode('reasonCodes', code);

export function degradedText(line: {
    scope: string;
    entity: string | null;
    reasonCode: string;
}): string {
    const { t } = i18n.global;
    const params = {
        scope: scopeLabel(line.scope),
        entity: line.entity ?? '',
        reason: reasonLabel(line.reasonCode),
    };
    return t(
        line.entity
            ? 'exchangeHealth.integration.degradedLine'
            : 'exchangeHealth.integration.degradedLineNoEntity',
        params,
    );
}
