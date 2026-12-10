import type en from '../en/erpDocuments';

const erpDocuments: typeof en = {
    page: {
        breadcrumb: 'Рабочее пространство / Документы',
    },
    customerClaim: { title: 'Рекламации контрагентов' },
    salesCorrection: { title: 'Корректировки реализации' },
    orderCorrection: { title: 'Корректировки заказов' },
    powerOfAttorney: {
        title: 'Доверенности',
        unlimited: 'Без срока',
        contractDeleted: 'Договор удалён',
        scanPresent: 'Скан есть',
        scanMissing: 'Скана нет',
        status: { active: 'Действует', expired: 'Истекла' },
        list: {
            searchPlaceholder: 'Номер, доверенное лицо или контрагент…',
            empty: 'Нет доверенностей, подходящих под фильтры',
            loadFailedTitle: 'Не удалось загрузить доверенности',
        },
        columns: {
            number: 'Номер',
            holder: 'Доверенное лицо',
            validFrom: 'С',
            validUntil: 'До',
            status: 'Статус',
            customer: 'Контрагент',
            contract: 'Договор',
            scan: 'Скан',
        },
    },
    link: 'Связанные документы ({count})',
    list: {
        searchPlaceholder: 'Номер, заказ или контрагент…',
        empty: 'Нет документов, подходящих под фильтры',
        loadFailedTitle: 'Не удалось загрузить документы',
        loadFailedMessage: 'Проверьте соединение и повторите попытку.',
        showAll: 'Показать все документы',
        filteredToOrder: 'Показан один заказ.',
        filteredToCustomer: 'Показан один контрагент.',
    },
    columns: {
        number: 'Номер',
        date: 'Дата',
        customer: 'Контрагент',
        order: 'Заказ',
        products: 'Товары',
        contract: 'Договор',
        organization: 'Организация',
        comment: 'Комментарий',
        amount: 'Сумма',
    },
};

export default erpDocuments;
