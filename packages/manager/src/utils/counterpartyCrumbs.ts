import { counterpartyCardPath, type CardPartner } from './counterpartyCard';

export interface CounterpartyCrumb {
    label: string;
    to?: string;
}

export function counterpartyCrumbs(
    t: (key: string) => string,
    partner: CardPartner | null,
    counterparty: { id: string; name: string },
    tab?: string,
    listPath?: string,
): CounterpartyCrumb[] {
    const path = counterpartyCardPath(counterparty.id, partner?.id);
    const self = { label: counterparty.name, to: tab ? `${path}?tab=${tab}` : undefined };
    return partner
        ? [
              { label: t('partners.page.breadcrumb'), to: '/partners' },
              { label: partner.name, to: `/partners/${partner.id}` },
              self,
          ]
        : [
              {
                  label: t(
                      listPath === '/partners'
                          ? 'partners.page.breadcrumb'
                          : 'customers.detail.breadcrumb',
                  ),
                  to: listPath,
              },
              self,
          ];
}
