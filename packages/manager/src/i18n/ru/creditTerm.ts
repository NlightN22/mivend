import type en from '../en/creditTerm';

const creditTerm: typeof en = {
    title: 'Запросы на отсрочку платежа',
    days: '{n} дн.',
    columns: {
        number: 'Номер',
        createdAt: 'Создан',
        customer: 'Контрагент',
        extraDays: 'Доп. дни',
        status: 'Статус',
        decidedAt: 'Решение',
        justification: 'Обоснование',
    },
    status: {
        submitted: 'На согласовании',
        approved: 'Одобрен',
        rejected: 'Отклонён',
        returned: 'Возвращён',
        cancelled: 'Отменён',
    },
    views: {
        all: 'Все',
        submitted: 'На согласовании',
        approved: 'Одобренные',
        rejected: 'Отклонённые',
    },
    list: {
        searchPlaceholder: 'Поиск по номеру',
        empty: 'Запросов на отсрочку нет',
        loadFailedTitle: 'Не удалось загрузить запросы',
        loadFailedMessage: 'Повторите попытку чуть позже.',
    },
    nav: 'Запросы на отсрочку',
};

export default creditTerm;
