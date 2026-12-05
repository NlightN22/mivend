export default {
    tabs: { lines: 'Строки плана', customers: 'Клиенты', products: 'Товары' },
    columns: {
        customerTotal: 'Итого по клиенту',
        customer: 'Клиент',
        membership: 'Состав',
        amount: 'План',
        proposal: 'Предложение',
        fact: 'Факт',
        gap: 'Факт минус план',
        product: 'Товар',
        productCode: 'Код',
        productTerritory: 'Товарная территория',
        validFrom: 'С',
        validTo: 'По',
    },
    membership: { member: 'Участник территории', added: 'Добавлен строкой' },
    customers: {
        search: 'Название клиента…',
        empty: 'В этом составе нет клиентов.',
    },
    products: {
        search: 'Клиент, товар или код…',
        empty: 'Нет товаров, зафиксированных за товарными территориями.',
        about: {
            product:
                'Пары «клиент — товар» этого плана в том виде, в каком их зафиксировала ревизия.',
            primary:
                'Пары, переданные товарным территориям. Все остальные товары клиентов остаются в этом плане и не перечисляются.',
        },
    },
    factFailed: 'Не удалось загрузить факт.',
    loadFailedTitle: 'Не удалось загрузить состав',
    loadFailedMessage: 'Проверьте соединение и повторите.',
};
