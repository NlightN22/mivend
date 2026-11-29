import { te, tr } from './lazyLabels';

// The server sends a metric by code; the label is the client's translation, the server name only for an unknown code.
export function metricLabel(code: string, serverName: string): string {
    const key = `salesPlans.metrics.${code}`;
    return te(key) ? tr(key) : serverName;
}
