/*
 * CONFIG: весь баланс игры в одном месте.
 *
 * Как менять баланс:
 *  - Деньги пишутся в евро через E(...), внутри игры это целые центы.
 *  - Всё обязательное списывается каждый вечер: жильё, еда и транспорт (цены в день).
 *  - wageScale: общий множитель зарплат, самая быстрая ручка баланса (0.4 = все доходы за тап ×0.4).
 *  - foods / transports / housing: цены в день и влияние на энергию (еда ещё и на шанс простуды).
  *  - jobs: 12 уровней карьеры, на каждом несколько вакансий; perks: постоянные бонусы всех навыков.
 *  - statuses: пороги чистого капитала для званий.
 *  - market: рынки. stocks.list (цена, дрейф mu и волатильность sigma в день, дивиденды), cars, estate (цена и аренда в день),
 *    business (цена, прибыль в день, рост цены за каждую следующую единицу), lottery. req = какие навыки и одежда нужны.
 *  - currency: символ валюты (сменить на '$' одной строкой).
 */
(function (root) {
  'use strict';
  const G = (root.Game = root.Game || {});
  const E = (euros) => Math.round(euros * 100); // евро -> целые центы

  G.CONFIG = {
    title: 'От диплома до миллиарда',
    currency: '€',

    // ---------- Страна и валюта ----------
    // Все цены и доходы в игре заданы в евро. Другие валюты НЕ пересчитываются: меняется только знак (1 € = 1 $ = 1 £ и т. д.).
    currencies: [
      { id: 'EUR', name: 'Евро', sym: '€' },
      { id: 'USD', name: 'Доллар США', sym: '$' },
      { id: 'GBP', name: 'Фунт стерлингов', sym: '£' },
      { id: 'CHF', name: 'Швейцарский франк', sym: 'CHF ' },
      { id: 'PLN', name: 'Польский злотый', sym: ' zł', after: true },
      { id: 'CZK', name: 'Чешская крона', sym: ' Kč', after: true },
      { id: 'SEK', name: 'Шведская крона', sym: ' kr', after: true },
      { id: 'UAH', name: 'Украинская гривна', sym: '₴' },
    ],
    // of = родительный падеж для фраз вроде «самый богатый человек Польши»
    countries: [
      { id: 'de', name: 'Германия', of: 'Германии', cur: 'EUR' },
      { id: 'fr', name: 'Франция', of: 'Франции', cur: 'EUR' },
      { id: 'it', name: 'Италия', of: 'Италии', cur: 'EUR' },
      { id: 'es', name: 'Испания', of: 'Испании', cur: 'EUR' },
      { id: 'nl', name: 'Нидерланды', of: 'Нидерландов', cur: 'EUR' },
      { id: 'pl', name: 'Польша', of: 'Польши', cur: 'PLN' },
      { id: 'cz', name: 'Чехия', of: 'Чехии', cur: 'CZK' },
      { id: 'ua', name: 'Украина', of: 'Украины', cur: 'UAH' },
      { id: 'gb', name: 'Великобритания', of: 'Великобритании', cur: 'GBP' },
      { id: 'ch', name: 'Швейцария', of: 'Швейцарии', cur: 'CHF' },
      { id: 'se', name: 'Швеция', of: 'Швеции', cur: 'SEK' },
      { id: 'us', name: 'США', of: 'США', cur: 'USD' },
    ],
    startCountry: 'de',

    // ---------- Персонажи игрока ----------
    // Лицо рисуется кодом из этих параметров: skin, hair (цвет), style, beard (stubble|full|goatee), mustache, glasses.
    characters: [
      { id: 'alex', name: 'Алекс', gender: 'm', face: { skin: '#F1C9A5', hair: '#3A2A22', style: 'short' } },
      { id: 'maria', name: 'Мария', gender: 'f', face: { skin: '#F1C9A5', hair: '#5B3A29', style: 'long' } },
      { id: 'david', name: 'Дэвид', gender: 'm', face: { skin: '#8D5A3C', hair: '#16110E', style: 'short', beard: 'stubble' } },
      { id: 'aisha', name: 'Айша', gender: 'f', face: { skin: '#7A4B32', hair: '#1A1210', style: 'bun' } },
      { id: 'kenji', name: 'Кенджи', gender: 'm', face: { skin: '#EBC39A', hair: '#15110F', style: 'side', glasses: true } },
      { id: 'sofia', name: 'София', gender: 'f', face: { skin: '#F6D6BA', hair: '#B5651D', style: 'ponytail' } },
      { id: 'omar', name: 'Омар', gender: 'm', face: { skin: '#B87A52', hair: '#1A1512', style: 'short', beard: 'full' } },
      { id: 'limei', name: 'Ли Мэй', gender: 'f', face: { skin: '#F0CFA6', hair: '#101010', style: 'bob', glasses: true } },
      { id: 'tomas', name: 'Томас', gender: 'm', face: { skin: '#F4D2B4', hair: '#D9B26A', style: 'curly' } },
      { id: 'nina', name: 'Нина', gender: 'f', face: { skin: '#C48862', hair: '#2B1B14', style: 'curly' } },
    ],
    saveKey: 'zero-to-oligarch.save',
    prefsKey: 'zero-to-oligarch.prefs',
    saveVersion: 9,

    // Старт
    startCash: E(3000),
    startHousing: 'dorm',
    startFood: 'cheap',
    startTransport: 'walk',
    startJob: 'courier',

    // Правила дня
    wageScale: 0.4, // общий множитель зарплат: 1 = как в черновике, меньше = медленнее рост
    unfedEnergyPenalty: 0.3, // без еды утром энергия меньше на 30%
    enduranceEnergyPerLevel: 4, // Выносливость: +энергия за уровень выше первого
    skillMaxLevel: 10,
    skillCostGrowth: 1.6, // цена и время обучения растут ×1.6 за каждый уровень до skillSteepFrom
    skillSteepGrowth: 2.7, // а с уровня skillSteepFrom растут ×2.7: вершина карьеры должна быть далёкой
    skillSteepFrom: 5,
    historyLimit: 1500, // сколько дней хранить для графика

    // Случайные события
    eventChancePerDay: 0.3, // примерно одно событие раз в 3 дня
    eventGraceDays: 2, // первые дни без событий
    sickEnergyPenalty: 0.4, // болезнь: утром энергии меньше на 40%
    taxRate: 0.05, // налоговая берёт 5% с заработанного с прошлой проверки
    rentHikeStep: 0.07, // рост аренды: +7% навсегда
    rentHikeMax: 1.5, // аренда не вырастет больше чем в 1.5 раза
    // Ситуации с выбором (events.js) участвуют в том же розыгрыше. Деньги в них считаются в «дневных заработках»,
    // поэтому подстраиваются под игрока. weightScale = во сколько раз чаще или реже они выпадают относительно простых событий.
    choice: { weightScale: 1, minScale: E(30), netWorthShare: 0.0005 },
    events: [
      { id: 'bonus', weight: 2, minDay: 3 },
      { id: 'illness', weight: 1.5, minDay: 3 },
      { id: 'gift', weight: 1.5, minDay: 3 },
      { id: 'tax', weight: 1, minDay: 10 },
      { id: 'rentHike', weight: 1, minDay: 10 },
    ],

    // Тапы
    batchTaps: 10,
    holdStartMs: 350,
    holdRepeatMs: 110,

    foods: [
      // energyPct = прибавка к утренней энергии в процентах от жилья и выносливости, sickMult = во сколько раз чаще или реже простуда
      { id: 'none', name: 'Голодать', cost: E(0), energyPct: 0, sickMult: 2.5, blurb: 'Сэкономишь, но утром сил на 30% меньше, а болеешь в 2,5 раза чаще.' },
      { id: 'cheap', name: 'Эконом', cost: E(8), energyPct: 0, sickMult: 1.3, blurb: 'Макароны, гречка и оптимизм. Сил без прибавки, простуда чуть чаще.' },
      { id: 'normal', name: 'Обычная', cost: E(15), energyPct: 0.08, sickMult: 0.8, blurb: 'Нормальный обед и ужин. Утром на 8% энергии больше, болеешь реже.' },
      { id: 'good', name: 'Хорошая', cost: E(30), energyPct: 0.16, sickMult: 0.3, blurb: 'Свежее и полезное. Утром на 16% энергии больше, а болеешь почти втрое реже обычного.' },
    ],

    transports: [
      { id: 'walk', name: 'Пешком', cost: E(0), energy: 10, blurb: 'Бесплатно, но дорога съедает 10 энергии.' },
      { id: 'bus', name: 'Общественный', cost: E(4), energy: 3, blurb: 'Проездной в кармане. Дорога съедает всего 3 энергии.' },
      { id: 'car', name: 'Свой автомобиль', cost: E(0), energy: 0, locked: true, blurb: 'Дорога без потери энергии, а дорогая машина ещё и добавляет сил. Купи её в автосалоне ниже.' },
    ],

    // rent = аренда в ДЕНЬ (в черновике было в неделю: 35 / 70 / 140 / 280 / 500 / 2000), energy = утренняя энергия
    housing: [
      { id: 'dorm', name: 'Комната в общежитии', rent: E(5), energy: 60, blurb: 'Сосед храпит, зато недорого.' },
      { id: 'commune', name: 'Комната в коммуналке', rent: E(10), energy: 70, blurb: 'Общая кухня и очередь в душ.' },
      { id: 'studio', name: 'Студия', rent: E(20), energy: 85, blurb: 'Всё в одной комнате, но комната твоя.' },
      { id: 'flat1', name: '1-комнатная квартира', rent: E(40), energy: 100, blurb: 'Наконец-то дверь между кроватью и кухней.' },
      { id: 'flat2', name: '2-комнатная квартира', rent: E(70), energy: 115, blurb: 'Места хватит и гостям, и амбициям.' },
      { id: 'penthouse', name: 'Пентхаус', rent: E(285), energy: 140, blurb: 'Вид на весь город. Счёт за аренду тоже впечатляет.' },
    ],

    // Карьера: 12 уровней, на каждом несколько вакансий. tier = уровень лестницы, tap = базовый доход за тап,
    // skill = профильный навык, bonus = +% к доходу за уровень профильного навыка выше первого (у «сдельных» вакансий он выше,
    // а базовый доход ниже), req = что нужно, чтобы взять вакансию. Образование и Коммуникации ещё и поднимают доход на любой работе.
    jobs: [
      { id: 'courier', tier: 0, name: 'Курьер', tap: E(1.5), skill: 'endurance', bonus: 0.05, req: {}, blurb: 'Ноги, рюкзак и чужой аппетит. Порог входа нулевой.' },

      { id: 'seller', tier: 1, name: 'Продавец-консультант', tap: E(3), skill: 'communication', bonus: 0.05, req: { communication: 2, clothes: 1 }, blurb: 'Улыбка по расписанию и «чем могу помочь?».' },
      { id: 'waiter', tier: 1, name: 'Официант', tap: E(2.5), skill: 'endurance', bonus: 0.1, req: { endurance: 3, clothes: 1 }, blurb: 'Чаевые зависят от выносливости: чем бодрее, тем щедрее гости.' },
      { id: 'operator', tier: 1, name: 'Оператор поддержки', tap: E(2.8), skill: 'education', bonus: 0.07, req: { education: 2, clothes: 1 }, blurb: 'Тысяча одинаковых вопросов и одна терпеливая гарнитура.' },

      { id: 'assistant', tier: 2, name: 'Ассистент в офисе', tap: E(4.5), skill: 'education', bonus: 0.05, req: { education: 3, clothes: 1 }, blurb: 'Кофе, таблицы и умение делать вид, что всё под контролем.' },
      { id: 'admin', tier: 2, name: 'Администратор', tap: E(4.1), skill: 'communication', bonus: 0.07, req: { communication: 3, education: 2, clothes: 1 }, blurb: 'Все приходят с проблемами, а уходят с улыбкой. Почти все.' },
      { id: 'foreman', tier: 2, name: 'Бригадир смены', tap: E(3.8), skill: 'endurance', bonus: 0.1, req: { endurance: 4, communication: 2, clothes: 1 }, blurb: 'Ты первым приходишь и последним уходишь, зато с ключами.' },

      { id: 'salesmgr', tier: 3, name: 'Менеджер по продажам', tap: E(5.5), skill: 'communication', bonus: 0.1, req: { communication: 4, education: 2, clothes: 2 }, blurb: 'Процент с продаж: говорить умеешь, значит, и зарабатываешь.' },
      { id: 'accountant', tier: 3, name: 'Бухгалтер', tap: E(6.5), skill: 'finance', bonus: 0.05, req: { finance: 2, education: 3, clothes: 2 }, blurb: 'Цифры сходятся, потому что ты так решил.' },
      { id: 'logist', tier: 3, name: 'Логист', tap: E(6), skill: 'endurance', bonus: 0.07, req: { endurance: 5, education: 3, clothes: 2 }, blurb: 'Фуры, склады и график, где каждая минута на счету.' },

      { id: 'specialist', tier: 4, name: 'Специалист', tap: E(9), skill: 'education', bonus: 0.05, req: { education: 4, clothes: 2 }, blurb: 'Тебя наконец называют по имени, а не «эй, ты».' },
      { id: 'recruiter', tier: 4, name: 'Рекрутёр', tap: E(8.3), skill: 'communication', bonus: 0.07, req: { communication: 5, education: 3, clothes: 2 }, blurb: 'Находишь людей, которые ищут работу, и работу, которая ищет людей.' },
      { id: 'jranalyst', tier: 4, name: 'Младший аналитик', tap: E(7.7), skill: 'finance', bonus: 0.1, req: { finance: 3, education: 4, clothes: 2 }, blurb: 'Графики, отчёты и первый в жизни дашборд.' },

      { id: 'projmgr', tier: 5, name: 'Проектный менеджер', tap: E(12), skill: 'education', bonus: 0.07, req: { education: 5, communication: 3, clothes: 3 }, blurb: 'Сроки, бюджеты и человек, который всё время «почти закончил».' },
      { id: 'broker', tier: 5, name: 'Брокер-стажёр', tap: E(11), skill: 'trading', bonus: 0.1, req: { trading: 3, finance: 2, clothes: 3 }, blurb: 'Сделки по телефону, нервы по тарифу «безлимит».' },
      { id: 'keyacc', tier: 5, name: 'Менеджер по ключевым клиентам', tap: E(13), skill: 'communication', bonus: 0.05, req: { communication: 5, education: 4, clothes: 3 }, blurb: 'Клиенты большие, звонки долгие, обеды деловые.' },

      { id: 'manager', tier: 6, name: 'Руководитель отдела', tap: E(18), skill: 'communication', bonus: 0.05, req: { communication: 6, education: 5, clothes: 3 }, blurb: 'Совещания, цели и ответственность за чужие ошибки.' },
      { id: 'finanalyst', tier: 6, name: 'Финансовый аналитик', tap: E(17), skill: 'finance', bonus: 0.07, req: { finance: 5, education: 5, clothes: 3 }, blurb: 'Модели, прогнозы и дисклеймер мелким шрифтом.' },
      { id: 'realtor', tier: 6, name: 'Риелтор-эксперт', tap: E(15.5), skill: 'trading', bonus: 0.1, req: { trading: 5, communication: 4, clothes: 3 }, blurb: 'Знаешь, какая квартира стоит дороже, чем она кажется.' },

      { id: 'headdept', tier: 7, name: 'Начальник управления', tap: E(25), skill: 'education', bonus: 0.05, req: { education: 7, communication: 5, clothes: 4 }, blurb: 'Под тобой три отдела и один очень большой кабинет.' },
      { id: 'investmgr', tier: 7, name: 'Инвестиционный менеджер', tap: E(22), skill: 'finance', bonus: 0.1, req: { finance: 6, trading: 4, clothes: 4 }, blurb: 'Чужие деньги, твои решения и бонус за результат.' },
      { id: 'bizdev', tier: 7, name: 'Директор по развитию', tap: E(23), skill: 'business', bonus: 0.07, req: { business: 5, communication: 5, clothes: 4 }, blurb: 'Ищешь новые рынки, пока другие обживают старые.' },

      { id: 'director', tier: 8, name: 'Директор департамента', tap: E(35), skill: 'business', bonus: 0.05, req: { business: 6, education: 7, clothes: 4 }, blurb: 'Решения за тебя уже никто не принимает.' },
      { id: 'commdir', tier: 8, name: 'Коммерческий директор', tap: E(32), skill: 'communication', bonus: 0.07, req: { communication: 7, business: 4, clothes: 4 }, blurb: 'Контракты, рукопожатия и план продаж на твоей совести.' },
      { id: 'findir', tier: 8, name: 'Финансовый директор', tap: E(30), skill: 'finance', bonus: 0.1, req: { finance: 7, education: 6, clothes: 4 }, blurb: 'Без твоей подписи в компании не уходит ни копейки.' },

      { id: 'vp', tier: 9, name: 'Вице-президент', tap: E(50), skill: 'education', bonus: 0.05, req: { education: 8, business: 6, clothes: 5 }, blurb: 'Приёмная больше, чем твоя первая квартира.' },
      { id: 'cio', tier: 9, name: 'Директор по инвестициям', tap: E(44), skill: 'trading', bonus: 0.1, req: { trading: 7, finance: 7, clothes: 5 }, blurb: 'Покупаешь компании так же легко, как другие кофе.' },

      { id: 'coo', tier: 10, name: 'Операционный директор', tap: E(70), skill: 'business', bonus: 0.05, req: { business: 8, education: 8, clothes: 5 }, blurb: 'Всё работает, потому что ты так устроил.' },
      { id: 'boardfin', tier: 10, name: 'Член правления по финансам', tap: E(62), skill: 'finance', bonus: 0.1, req: { finance: 8, trading: 6, clothes: 5 }, blurb: 'Твой голос на совете весит как два.' },

      { id: 'president', tier: 11, name: 'Президент компании', tap: E(100), skill: 'business', bonus: 0.05, req: { business: 9, communication: 8, clothes: 5 }, blurb: 'Лицо компании на всех обложках.' },
      { id: 'partner', tier: 11, name: 'Управляющий партнёр', tap: E(88), skill: 'trading', bonus: 0.1, req: { trading: 9, finance: 8, clothes: 5 }, blurb: 'Твоё имя стоит в названии фирмы.' },

      { id: 'ceo', tier: 12, name: 'Генеральный директор', tap: E(140), skill: 'business', bonus: 0.05, req: { business: 10, education: 9, clothes: 5 }, blurb: 'Вершина карьеры. Дальше только собственные деньги.' },
      { id: 'chair', tier: 12, name: 'Председатель совета директоров', tap: E(125), skill: 'education', bonus: 0.1, req: { education: 10, communication: 9, clothes: 5 }, blurb: 'Ты определяешь, куда идёт компания, а не работаешь в ней.' },
    ],

    // Постоянные бонусы навыков (кроме профильных на работе и разблокировок). Все навыки полезны на любом уровне.
    perks: {
      educationIncome: 0.03, // Образование: +3% к доходу за тап на любой работе за уровень
      communicationIncome: 0.02, // Коммуникации: +2% к доходу за тап на любой работе за уровень (и ниже комиссия при продаже)
      enduranceSick: 0.04, // Выносливость: простуда реже на 4% за уровень (и больше энергии)
      financeBills: 0.01, // Финансовая грамотность: ежедневные счета меньше на 1% за уровень (и ниже комиссия, больше дивидендов)
      tradingRent: 0.03, // Оценка и сделки: аренда недвижимости выше на 3% за уровень (и ниже комиссия при продаже)
    },

    clothes: [
      { level: 0, name: 'Базовая', cost: E(0) },
      { level: 1, name: 'Повседневная', cost: E(100) },
      { level: 2, name: 'Аккуратная', cost: E(350) },
      { level: 3, name: 'Деловая', cost: E(1200) },
      { level: 4, name: 'Дорогой костюм', cost: E(5000) },
      { level: 5, name: 'Люкс', cost: E(20000) },
    ],

    // baseCost / baseEnergy: цена в деньгах и в энергии за первый уровень, дальше ×skillCostGrowth за уровень.
    // courses: названия курсов по уровням. soon: true закрывает навык для обучения (сейчас все открыты).
    skills: [
      {
        id: 'education', start: 'Диплом бакалавра', name: 'Образование', baseCost: E(250), baseEnergy: 55,
        blurb: 'Открывает должности. Каждый уровень даёт +3% к доходу за тап на любой работе, а на профильных ещё больше.',
        // courses[i] = программа, которую проходишь, чтобы подняться с уровня i+1 на i+2
        courses: ['Онлайн-курс по профессии', 'Курсы повышения квалификации', 'Профессиональная сертификация', 'Магистратура', 'Углублённая специализация', 'Курсы MBA', 'Executive MBA', 'Исследовательская программа', 'Докторская степень'],
      },
      {
        id: 'communication', start: 'Базовые навыки общения', name: 'Коммуникации', baseCost: E(200), baseEnergy: 45,
        blurb: 'Открывает должности. Каждый уровень даёт +2% к доходу за тап на любой работе и чуть снижает комиссию при продаже имущества.',
        courses: ['Тренинг по деловому общению', 'Курс переговоров', 'Курс продаж B2B', 'Публичные выступления', 'Школа лидерства', 'Управление командами', 'Медиация и разрешение конфликтов', 'Программа для топ-менеджеров', 'Стратегические коммуникации'],
      },
      {
        id: 'endurance', start: 'Обычная физическая форма', name: 'Здоровье и выносливость', baseCost: E(100), baseEnergy: 15,
        blurb: 'Каждый уровень добавляет энергии по утрам и снижает шанс простуды. Профильный навык для курьера, официанта, бригадира и логиста.',
        courses: ['Утренние пробежки', 'Абонемент в спортзал', 'Персональный тренер', 'Плавание и йога', 'Курс сна и восстановления', 'Консультации спортивного врача', 'Подготовка к полумарафону', 'Нутрициолог', 'Полный чекап в клинике'],
      },
      {
        id: 'finance', start: 'Знаешь, где банкомат, и только', name: 'Финансовая грамотность', baseCost: E(200), baseEnergy: 30,
        blurb: 'Открывает биржу, снижает комиссию брокера и поднимает дивиденды. Каждый уровень ещё и урезает ежедневные счета на 1%. Позже улучшит ставки в банке.',
        courses: ['Курс личных финансов', 'Основы инвестирования', 'Курс по фондовому рынку', 'Фундаментальный и технический анализ', 'CFA, уровень I', 'CFA, уровень II', 'CFA, уровень III', 'Управление портфелем', 'Риск-менеджмент'],
      },
      {
        id: 'trading', start: 'Опыта сделок пока нет', name: 'Оценка и сделки', baseCost: E(250), baseEnergy: 35,
        blurb: 'Открывает дорогие авто и недвижимость, снижает комиссию при их продаже. Каждый уровень поднимает арендный доход на 3%.',
        courses: ['Курс по оценке имущества', 'Школа риелторов', 'Основы договорного права', 'Юридический курс по сделкам', 'Инвестиции в недвижимость', 'Аукционы и ценообразование', 'Сертификат оценщика', 'Курс по слияниям и поглощениям', 'Переговоры уровня совета директоров'],
      },
      {
        id: 'business', start: 'Идей много, опыта нет', name: 'Предпринимательство', baseCost: E(300), baseEnergy: 40,
        blurb: 'Открывает бизнесы и поднимает их прибыль на 4% за уровень. Профильный навык для руководящих должностей.',
        courses: ['Школа стартапов', 'Курс по малому бизнесу', 'Бухгалтерия для предпринимателей', 'Бизнес-акселератор', 'Управление проектами', 'Операционный менеджмент', 'Стратегия и масштабирование', 'Корпоративные финансы', 'Программа для основателей'],
      },
    ],


    // ---------- Рынки ----------
    // Цены обновляются каждый вечер. Покупка и продажа идут по цене закрытия текущего дня.
    market: {
      sellFeeBase: 0.06, // комиссия при продаже авто и недвижимости
      sellFeePerTrading: 0.005, // минус за уровень Торговли выше первого
      sellFeePerCommunication: 0.002, // минус за уровень Коммуникации выше первого
      sellFeeMin: 0.01,

      stocks: {
        minFinance: 2, // уровень Финансовой грамотности для доступа к бирже
        feeBase: 0.015, // комиссия брокера при покупке и продаже
        feePerFinance: 0.001, // минус за уровень Финансов выше первого
        feeMin: 0.003,
        dividendPerFinance: 0.05, // +5% к дивидендам за уровень Финансов выше первого
        corr: 0.4, // насколько акции двигаются вместе с рынком
        shockChance: 0.012, // шанс общего обвала или ралли в день
        shockMin: 0.04,
        shockMax: 0.09,
        crashShare: 0.65, // доля обвалов среди таких дней
        minPrice: 50, // цена не падает ниже €0.50
        warmupDays: 30, // сколько дней истории цен нарисовать до старта
        historyDays: 60, // сколько дней хранить для мини-графика
        // mu = ожидаемая доходность в день, sigma = разброс цены за день, div = дивиденд в день от цены
        list: [
          { id: 'nrg', ticker: 'NRG', name: 'Нордэнерго', price: E(48), mu: 0.0006, sigma: 0.01, div: 0.0003, blurb: 'Электростанции и сети. Скучно и надёжно.' },
          { id: 'bnk', ticker: 'BNK', name: 'Банк Вестра', price: E(72), mu: 0.0007, sigma: 0.013, div: 0.0003, blurb: 'Старый банк с тихой репутацией.' },
          { id: 'mrt', ticker: 'MRT', name: 'Мартел Ритейл', price: E(35), mu: 0.0008, sigma: 0.016, div: 0.0002, blurb: 'Сеть магазинов у дома.' },
          { id: 'avt', ticker: 'AVT', name: 'Автоворк', price: E(26), mu: 0.001, sigma: 0.022, div: 0.0001, blurb: 'Электромобили. Цена прыгает вместе с новостями.' },
          { id: 'tch', ticker: 'TCH', name: 'Техна', price: E(120), mu: 0.0012, sigma: 0.028, div: 0, blurb: 'Технологии роста. Шансы большие, нервы тоже.' },
          { id: 'moon', ticker: 'MOON', name: 'Лунакоин', price: E(8), mu: 0.001, sigma: 0.06, div: 0, blurb: 'Цифровая монета. Может взлететь, а может исчезнуть.' },
        ],
      },

      cars: [
        { id: 'used', name: 'Подержанный хэтчбек', price: E(3000), upkeep: E(7), comfort: 0, dep: 0.0008, req: { trading: 2 }, blurb: 'Едет, и ладно.' },
        { id: 'sedan', name: 'Семейный седан', price: E(15000), upkeep: E(14), comfort: 3, dep: 0.0006, req: { trading: 3, clothes: 2 }, blurb: 'Удобное сиденье и тишина в салоне.' },
        { id: 'business', name: 'Бизнес-седан', price: E(60000), upkeep: E(30), comfort: 6, dep: 0.0005, req: { trading: 5, clothes: 3 }, blurb: 'Кожаный салон, массаж сидений.' },
        { id: 'sport', name: 'Спорткар', price: E(250000), upkeep: E(80), comfort: 10, dep: 0.0004, req: { trading: 7, clothes: 4 }, blurb: 'Громко, быстро, заметно.' },
        { id: 'limo', name: 'Лимузин с водителем', price: E(1200000), upkeep: E(250), comfort: 15, dep: 0.0003, req: { trading: 9, clothes: 5 }, blurb: 'Едешь и работаешь, не касаясь руля.' },
      ],

      estate: {
        trend: 0.0002, // рост цен на недвижимость в день в среднем
        revert: 0.03, // как быстро индекс возвращается к тренду
        sigma: 0.004, // колебания индекса в день
        shockBeta: 0.25, // как сильно общий обвал бьёт по недвижимости
        rentFollow: 0.5, // насколько аренда следует за ценой
        list: [
          { id: 'garage', name: 'Гараж', price: E(9000), rent: E(40), req: { trading: 2 }, blurb: 'Железные ворота и стабильный арендатор.' },
          { id: 'studio', name: 'Студия в новостройке', price: E(40000), rent: E(180), req: { trading: 3, clothes: 2 }, blurb: 'Сдаётся студентам и командировочным.' },
          { id: 'flat', name: 'Квартира в центре', price: E(150000), rent: E(650), req: { trading: 4, clothes: 3 }, blurb: 'Окна на площадь, очередь из арендаторов.' },
          { id: 'office', name: 'Офисный этаж', price: E(600000), rent: E(1890), req: { trading: 6, clothes: 3 }, blurb: 'Долгие договоры с приличными компаниями.' },
          { id: 'mall', name: 'Торговый центр', price: E(5000000), rent: E(10000), req: { trading: 8, clothes: 4 }, blurb: 'Сотни арендаторов и вечный шум фуд-корта.' },
          { id: 'tower', name: 'Небоскрёб', price: E(50000000), rent: E(60000), req: { trading: 10, clothes: 5 }, blurb: 'Твоё имя на крыше видно из соседнего города.' },
        ],
      },

      business: {
        priceGrowth: 1.15, // каждая следующая единица одного вида дороже на 15%
        maxCount: 5,
        resale: 0.75, // при продаже возвращается 75% цены последней купленной единицы
        profitPerLevel: 0.04, // +4% прибыли за уровень Предпринимательства выше первого
        noise: 0.35, // разброс дневной прибыли
        crisisChance: 0.02, // шанс неудачного дня
        crisisMult: 2, // неудачный день: минус столько дневных прибылей
        list: [
          { id: 'kiosk', name: 'Киоск', price: E(6000), profit: E(60), req: { business: 2 }, blurb: 'Кофе, пресса и твоя первая касса.' },
          { id: 'cafe', name: 'Кофейня', price: E(25000), profit: E(260), req: { business: 3, clothes: 2 }, blurb: 'Запах свежей выпечки и очередь с утра.' },
          { id: 'minimarket', name: 'Мини-маркет', price: E(100000), profit: E(1100), req: { business: 4, clothes: 2 }, blurb: 'Работает круглосуточно, пока ты спишь.' },
          { id: 'studio', name: 'Студия разработки', price: E(400000), profit: E(3960), req: { business: 6, clothes: 3 }, blurb: 'Десять программистов и один очень довольный клиент.' },
          { id: 'factory', name: 'Фабрика', price: E(3000000), profit: E(24000), req: { business: 8, clothes: 4 }, blurb: 'Конвейер, смены и прибыль каждый вечер.' },
          { id: 'holding', name: 'Холдинг', price: E(30000000), profit: E(192000), req: { business: 9, clothes: 5 }, blurb: 'Несколько компаний под одной крышей.' },
          { id: 'corp', name: 'Корпорация', price: E(400000000), profit: E(1920000), req: { business: 10, clothes: 5 }, blurb: 'Логотип на каждом втором телефоне страны.' },
        ],
      },

      lottery: {
        ticket: E(5),
        // p = шанс, x = выигрыш в ценах билета. Ожидаемый возврат около 50%.
        prizes: [
          { p: 0.001, x: 200, name: 'Джекпот' },
          { p: 0.01, x: 10, name: 'Крупный выигрыш' },
          { p: 0.05, x: 2, name: 'Выигрыш' },
          { p: 0.12, x: 1, name: 'Билет вернулся' },
        ],
      },
    },

    // from = порог чистого капитала
    // ---------- Банк ----------
    // Вклады платят проценты каждый вечер на карту. Срочные вклады закрываются сами в срок, досрочно со штрафом.
    // Кредиты гасятся каждый день: равная доля долга плюс проценты на остаток. Платёж входит в ежедневные счета.
    bank: {
      deposits: [
        { id: 'flex', name: 'Накопительный счёт', rate: 0.0003, term: 0, blurb: 'Деньги можно снять в любой момент. Ставка скромная, зато без условий.' },
        { id: 't30', name: 'Вклад на 30 дней', rate: 0.0005, term: 30, blurb: 'Ставка выше, но деньги заперты на месяц.' },
        { id: 't90', name: 'Вклад на 90 дней', rate: 0.0007, term: 90, blurb: 'Три месяца терпения и ставка в два с лишним раза выше накопительного счёта.' },
        { id: 't180', name: 'Вклад на 180 дней', rate: 0.0009, term: 180, blurb: 'Самая высокая ставка для тех, кому деньги пока не нужны.' },
      ],
      depositRatePerFinance: 0.04, // +4% к ставкам за уровень Финансовой грамотности выше первого
      earlyFee: 0.01, // досрочное закрытие срочного вклада: 1% суммы и проценты уже получены
      minDeposit: E(10),
      loan: {
        terms: [30, 90, 180, 365],
        baseRate: 0.0035, // ставка в день при самом низком рейтинге (0.35% в день)
        rateDiscount: 0.0017, // на сколько ставка падает при самом высоком рейтинге
        fee: 0.01, // комиссия за выдачу удерживается из суммы
        maxLoans: 3,
        minLoan: E(100),
        limitBase: 0.2, // лимит = (limitBase + limitSlope × доля рейтинга) × капитал, но не меньше minBase
        limitSlope: 0.9,
        minBase: E(2000),
      },
      rating: {
        min: 300,
        max: 850,
        base: 520,
        wealthPts: 40, // баллы за капитал: 40 × log10(1 + капитал / 1000 €)
        perFinance: 5, // баллы за уровень Финансовой грамотности выше первого
        repaidBonus: 10, // за каждый полностью погашенный кредит
        repaidMax: 100,
        forcedPenalty: 30, // штраф, если платёж по счетам пришлось закрывать продажей имущества
        penaltyDecay: 0.5, // штраф рассасывается на столько баллов в день
        levels: [
          { from: 0, name: 'Низкий' },
          { from: 580, name: 'Средний' },
          { from: 670, name: 'Хороший' },
          { from: 740, name: 'Отличный' },
        ],
      },
    },

    // ---------- Соперники ----------
    // Десять богачей страны. Их состояние растёт с дрейфом growth в день и случайными колебаниями sigma.
    // Победа: чистый капитал игрока не ниже winWorth и он занимает первое место в списке.
    winWorth: E(1000000000),
    rivals: [
      { id: 'steiner', name: 'Виктор Штайнер', title: 'Промышленный холдинг', start: E(420000000), growth: 0.00105, sigma: 0.008, face: { skin: '#EBC4A0', hair: '#9AA0A6', style: 'bald', mustache: true, glasses: true, age: 3, suit: '#2B3447' } },
      { id: 'martin', name: 'Элен Мартен', title: 'Сеть отелей и курортов', start: E(300000000), growth: 0.00120, sigma: 0.009, face: { gender: 'f', skin: '#F0CBA8', hair: '#B9BCC2', style: 'bob', age: 2, suit: '#5A2E3E', lips: '#B23A48' } },
      { id: 'ferretti', name: 'Лука Ферретти', title: 'Мода и розничная торговля', start: E(180000000), growth: 0.00145, sigma: 0.010, face: { skin: '#E2AF86', hair: '#14110F', style: 'side', beard: 'goatee', age: 1, suit: '#1B2A4A' } },
      { id: 'kowalska', name: 'Анна Ковальская', title: 'Логистика и порты', start: E(110000000), growth: 0.00165, sigma: 0.010, face: { gender: 'f', skin: '#F6D6BA', hair: '#A8522A', style: 'bun', glasses: true, age: 1, suit: '#1F3B33', lips: '#C0505A' } },
      { id: 'berg', name: 'Магнус Берг', title: 'Энергетика', start: E(65000000), growth: 0.00195, sigma: 0.011, face: { skin: '#F4D2B4', hair: '#C9A15A', style: 'short', beard: 'full', age: 2, suit: '#37423A' } },
      { id: 'ortega', name: 'Хуан Ортега', title: 'Агробизнес', start: E(38000000), growth: 0.00215, sigma: 0.011, face: { skin: '#B98055', hair: '#1A1512', style: 'curly', mustache: true, age: 2, suit: '#3A2A22' } },
      { id: 'nielsen', name: 'Ингрид Нильсен', title: 'Фармацевтика', start: E(20000000), growth: 0.00245, sigma: 0.012, face: { gender: 'f', skin: '#F8DCC4', hair: '#E8D9B8', style: 'long', age: 1, suit: '#2D4F6B', lips: '#C0505A' } },
      { id: 'vandijk', name: 'Йост ван Дейк', title: 'Недвижимость и девелопмент', start: E(9000000), growth: 0.00275, sigma: 0.012, face: { skin: '#EEC7A0', hair: '#C86A32', style: 'bald', beard: 'full', age: 1, suit: '#222A38' } },
      { id: 'popescu', name: 'Раду Попеску', title: 'IT и телеком', start: E(4000000), growth: 0.00305, sigma: 0.013, face: { skin: '#D9A87E', hair: '#1D1814', style: 'short', beard: 'stubble', glasses: true, age: 1, suit: '#2A2F3A' } },
      { id: 'lavrentis', name: 'Николаос Лаврентис', title: 'Судоходство', start: E(1500000), growth: 0.00345, sigma: 0.014, face: { skin: '#C99668', hair: '#8E8E8E', style: 'curly', beard: 'full', age: 3, suit: '#3B2F2F' } },
    ],

    statuses: [
      { id: 'novice', name: 'Новичок', from: E(0) },
      { id: 'worker', name: 'Работник', from: E(5000) },
      { id: 'specialist', name: 'Специалист', from: E(25000) },
      { id: 'wealthy', name: 'Состоятельный', from: E(100000) },
      { id: 'rich', name: 'Богатый', from: E(500000) },
      { id: 'millionaire', name: 'Миллионер', from: E(1000000) },
      { id: 'oligarch', name: 'Олигарх', from: E(100000000) },
      { id: 'magnate', name: 'Магнат', from: E(1000000000) },
    ],

    texts: {
      flavor: {
        courier: [
          'Пицца остыла, зато чаевые тёплые.',
          'Девятый этаж, лифт сломан. Классика.',
          'Клиент сказал «спасибо». Почти как премия.',
          'Навигатор уверен, что дом здесь. Дом так не считает.',
          'Рюкзак тяжелеет, кошелёк пока нет.',
        ],
        _default: ['Работа идёт. Деньги тоже.', 'Ещё немного, и можно думать о повышении.'],
      },
      dayEnd: [
        'Ещё один день позади. Спина гудит, кошелёк пока тоже.',
        'Счета не ждут, их уже списали.',
        'День прожит без катастроф. Для начала карьеры отличный результат.',
        'Город засыпает, а твои расходы бодрствуют.',
      ],
      soon: {
        bank: { title: 'Банк', text: 'Кредиты, депозиты и кредитный рейтинг. Осторожно: долги растут быстрее зарплаты.' },
      },
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
