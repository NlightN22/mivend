import type en from '../en/settlements';

const settlements: typeof en = {
    page: {
        breadcrumb: 'Рабочее пространство / Взаиморасчёты',
        title: 'Взаиморасчёты',
        paymentsLink: 'Онлайн-платежи',
    },
    list: {
        searchPlaceholder: 'Номер, контрагент или заказ…',
        empty: 'Нет документов, подходящих под фильтры',
        loadFailedTitle: 'Не удалось загрузить документы расчётов',
        loadFailedMessage: 'Проверьте соединение и попробуйте ещё раз.',
        alsoOrders: 'Также заказы: {orders}',
        all: 'Все',
        showAllCustomers: 'Показать всех контрагентов',
        filteredToCustomer: 'Показан один контрагент.',
        filteredToCustomerNamed: 'Показан один контрагент ({customer}).',
        columns: {
            number: 'Номер',
            date: 'Дата',
            type: 'Тип',
            customer: 'Контрагент',
            contract: 'Договор',
            organization: 'Организация',
            order: 'Заказ',
            proformaInvoice: 'Счёт на оплату',
            amount: 'Сумма',
        },
    },
};

export default settlements;
