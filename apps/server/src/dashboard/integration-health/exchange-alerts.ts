import { DashboardAlertDefinition, api, graphql } from '@vendure/dashboard';

import { affectedScopes, isExchangeUnreadable } from './exchange-health-view.js';

const exchangeStateAlertDocument = graphql(`
    query ExchangeHealthForAlert {
        exchangeHealth {
            state
            reason
            health {
                scopes {
                    scope
                    status
                }
            }
        }
    }
`);

function exchangeAlert(
    wanted: 'DOWN' | 'DEGRADED',
    id: string,
    severity: 'error' | 'warning',
    title: string,
    description: string,
): DashboardAlertDefinition<string[]> {
    return {
        id,
        check: async () => {
            try {
                const data = await api.query(exchangeStateAlertDocument);
                const { state, health } = data.exchangeHealth;
                return affectedScopes(state, health?.scopes, wanted);
            } catch {
                // Fail closed like the other integration checks: never crash the shell for other extensions.
                return [];
            }
        },
        shouldShow: scopes => (scopes?.length ?? 0) > 0,
        severity,
        title: () => title,
        description: scopes => `${description} Affected: ${(scopes ?? []).join(', ')}.`,
        actions: [
            {
                label: 'View exchange health',
                onClick: ({ dismiss }) => {
                    dismiss();
                    window.location.href = '/integration-health';
                },
            },
        ],
        recheckInterval: 60_000,
    };
}

export const exchangeDownAlert = exchangeAlert(
    'DOWN',
    'erp-exchange-down',
    'error',
    'The ERP exchange is down',
    'The ERP is silent for too long, or entities are not reaching Kafka (dead-lettered or long unpublished).',
);

export const exchangeDegradedAlert = exchangeAlert(
    'DEGRADED',
    'erp-exchange-degraded',
    'warning',
    'The ERP exchange is degraded',
    'A backlog is older than its threshold, a command is not acknowledged, or an entity has mapping errors.',
);

export const exchangeUnknownAlert: DashboardAlertDefinition<boolean> = {
    id: 'erp-exchange-unknown',
    check: async () => {
        try {
            const { exchangeHealth } = await api.query(exchangeStateAlertDocument);
            return isExchangeUnreadable(exchangeHealth.state, exchangeHealth.reason);
        } catch {
            return false;
        }
    },
    shouldShow: show => show === true,
    severity: 'warning',
    title: () => 'The ERP exchange health cannot be read',
    description: () =>
        'The Integration Service is unreachable, rejects the ops key or the poll has stopped; the exchange state is unknown.',
    actions: [
        {
            label: 'View exchange health',
            onClick: ({ dismiss }) => {
                dismiss();
                window.location.href = '/integration-health';
            },
        },
    ],
    recheckInterval: 60_000,
};
