import type en from '../en/settingsPanels';

const settingsPanels: typeof en = {
    priceTypeGaps: {
        columns: {
            counterparty: 'Контрагент',
            taxId: 'ИНН',
            reason: 'Причина',
            mainContract: 'Основной договор',
        },
        filterPlaceholder: 'Название или ИНН содержит…',
        searchPlaceholder: 'Поиск контрагентов…',
        empty: 'У всех контрагентов определён тип цены',
        reasons: {
            'no-partner': 'Нет партнёра, действует оптовая цена',
            'price-type-not-set': 'У партнёра не задан тип цены, действует оптовая цена',
        },
    },
    orderCheckHealth: {
        loadFailed: 'Не удалось загрузить счётчики требований ERP',
        empty: 'Сейчас нет заказов, не прошедших требования ERP.',
        orders: '{count} заказ | {count} заказа | {count} заказов',
        outOfDate: '{count} устарело',
    },
    erpReconciliation: {
        run: 'Запустить сверку сейчас',
        summary: 'Проверено {checked}, найдено {found}',
        summarySkipped: 'Проверено {checked}, найдено {found} (пропущено: {skipped})',
        runFailed: 'Не удалось выполнить сверку',
        empty: 'Нет открытых расхождений с ERP',
        detected: '{message} · обнаружено {date}',
    },
};

export default settingsPanels;
