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
 *    business (цена, прибыль в день, рост цены за каждую следующую единицу). req = какие навыки и одежда нужны.
 *  - currency: символ валюты (сменить на '$' одной строкой).
 */
(function (root) {
  'use strict';
  const G = (root.Game = root.Game || {});
  const E = (euros) => Math.round(euros * 100); // евро -> целые центы

  G.CONFIG = {
    title: G.t('От диплома до миллиона'),
    currency: '€',

    version: '1.0.2',

    // Аналитика: анонимные события воронки уходят на тот же сервер, что и рейтинг (только при включённом участии в рейтинге).
    // nets: [имя, порог в центах]. returnDays: на какой календарный день после первого запуска считается возврат.
    analytics: {
      on: true,
      returnDays: [1, 2, 3, 5, 7, 14, 30],
      gameDays: [10, 30, 100, 365, 1000],
      nets: [['10k', E(10000)], ['100k', E(100000)], ['1m', E(1000000)], ['10m', E(10000000)], ['100m', E(100000000)], ['1b', E(1000000000)]],
    },

    // Просьба об оценке в App Store: один раз, когда капитал игрока впервые достиг atNet (только в приложении)
    review: { on: true, atNet: E(100000), delayMs: 2500 },

    // Рейтинг игроков через Google Таблицу (Apps Script, server/Code.gs). Пустой url выключает рейтинг игроков.
    leaderboard: {
      url: 'https://script.google.com/macros/s/AKfycbwJ3kDkmnKzEK0LOGUt6NMeaTILx-q6BPOyyS8UlhG_WTv75gkI-1lWRGLfqNeY47XDhg/exec',
      refreshMs: 120000,
      hosts: ['horssky.github.io'], // где рейтинг включён (файл, localhost и превью его не трогают)
    },

    // ---------- Страна и валюта ----------
    // Все цены и доходы в игре заданы в евро. Другие валюты НЕ пересчитываются: меняется только знак (1 € = 1 $ = 1 £ и т. д.).
    currencies: [
      { id: 'EUR', name: G.t('Евро'), sym: '€' },
      { id: 'USD', name: G.t('Доллар США'), sym: '$' },
      { id: 'GBP', name: G.t('Фунт стерлингов'), sym: '£' },
      { id: 'CHF', name: G.t('Швейцарский франк'), sym: 'CHF ' },
      { id: 'PLN', name: G.t('Польский злотый'), sym: ' zł', after: true },
      { id: 'CZK', name: G.t('Чешская крона'), sym: ' Kč', after: true },
      { id: 'SEK', name: G.t('Шведская крона'), sym: ' kr', after: true },
      { id: 'UAH', name: G.t('Украинская гривна'), sym: '₴' },
      { id: 'CNY', name: G.t('Китайский юань'), sym: 'CN¥' },
      { id: 'JPY', name: G.t('Японская иена'), sym: 'JP¥' },
    ],
    // of = родительный падеж для фраз вроде «самый богатый человек Польши»
    countries: [
      { id: 'de', name: G.t('Германия'), of: G.t('Германии'), cur: 'EUR' },
      { id: 'fr', name: G.t('Франция'), of: G.t('Франции'), cur: 'EUR' },
      { id: 'it', name: G.t('Италия'), of: G.t('Италии'), cur: 'EUR' },
      { id: 'es', name: G.t('Испания'), of: G.t('Испании'), cur: 'EUR' },
      { id: 'nl', name: G.t('Нидерланды'), of: G.t('Нидерландов'), cur: 'EUR' },
      { id: 'pl', name: G.t('Польша'), of: G.t('Польши'), cur: 'PLN' },
      { id: 'cz', name: G.t('Чехия'), of: G.t('Чехии'), cur: 'CZK' },
      { id: 'ua', name: G.t('Украина'), of: G.t('Украины'), cur: 'UAH' },
      { id: 'gb', name: G.t('Великобритания'), of: G.t('Великобритании'), cur: 'GBP' },
      { id: 'ch', name: G.t('Швейцария'), of: G.t('Швейцарии'), cur: 'CHF' },
      { id: 'se', name: G.t('Швеция'), of: G.t('Швеции'), cur: 'SEK' },
      { id: 'us', name: G.t('США'), of: G.t('США'), cur: 'USD' },
      { id: 'cn', name: G.t('Китай'), of: G.t('Китая'), cur: 'CNY' },
      { id: 'jp', name: G.t('Япония'), of: G.t('Японии'), cur: 'JPY' },
    ],
    startCountry: 'de',

    // ---------- Персонажи игрока ----------
    // Лицо рисуется кодом из этих параметров: skin, hair (цвет), style, beard (stubble|full|goatee), mustache, glasses.
    characters: [
      { id: 'alex', name: G.t('Алекс'), gender: 'm', face: { skin: '#F1C9A5', hair: '#3A2A22', style: 'short' } },
      { id: 'maria', name: G.t('Мария'), gender: 'f', face: { skin: '#F1C9A5', hair: '#5B3A29', style: 'long' } },
      { id: 'david', name: G.t('Дэвид'), gender: 'm', face: { skin: '#8D5A3C', hair: '#16110E', style: 'short', beard: 'stubble' } },
      { id: 'aisha', name: G.t('Айша'), gender: 'f', face: { skin: '#7A4B32', hair: '#1A1210', style: 'bun' } },
      { id: 'kenji', name: G.t('Кенджи'), gender: 'm', face: { skin: '#EBC39A', hair: '#15110F', style: 'side', glasses: true } },
      { id: 'sofia', name: G.t('София'), gender: 'f', face: { skin: '#F6D6BA', hair: '#B5651D', style: 'ponytail' } },
      { id: 'omar', name: G.t('Омар'), gender: 'm', face: { skin: '#B87A52', hair: '#1A1512', style: 'short', beard: 'full' } },
      { id: 'limei', name: G.t('Ли Мэй'), gender: 'f', face: { skin: '#F0CFA6', hair: '#101010', style: 'bob', glasses: true } },
      { id: 'tomas', name: G.t('Томас'), gender: 'm', face: { skin: '#F4D2B4', hair: '#D9B26A', style: 'curly' } },
      { id: 'nina', name: G.t('Нина'), gender: 'f', face: { skin: '#C48862', hair: '#2B1B14', style: 'curly' } },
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
      { id: 'none', name: G.t('Голодать'), cost: E(0), energyPct: 0, sickMult: 2.5, blurb: G.t('Сэкономишь, но утром сил на 30% меньше, а болеешь в 2,5 раза чаще.') },
      { id: 'cheap', name: G.t('Эконом'), cost: E(8), energyPct: 0, sickMult: 1.3, blurb: G.t('Макароны, гречка и оптимизм. Сил без прибавки, простуда чуть чаще.') },
      { id: 'normal', name: G.t('Обычная'), cost: E(15), energyPct: 0.08, sickMult: 0.8, blurb: G.t('Нормальный обед и ужин. Утром на 8% энергии больше, болеешь реже.') },
      { id: 'good', name: G.t('Хорошая'), cost: E(30), energyPct: 0.16, sickMult: 0.3, blurb: G.t('Свежее и полезное. Утром на 16% энергии больше, а болеешь почти втрое реже обычного.') },
    ],

    transports: [
      { id: 'walk', name: G.t('Пешком'), cost: E(0), energy: 10, blurb: G.t('Бесплатно, но дорога съедает 10 энергии.') },
      { id: 'bus', name: G.t('Общественный'), cost: E(4), energy: 3, blurb: G.t('Проездной в кармане. Дорога съедает всего 3 энергии.') },
      { id: 'car', name: G.t('Свой автомобиль'), cost: E(0), energy: 0, locked: true, blurb: G.t('Дорога без потери энергии, а дорогая машина ещё и добавляет сил. Купи её в автосалоне ниже.') },
    ],

    // rent = аренда в ДЕНЬ (в черновике было в неделю: 35 / 70 / 140 / 280 / 500 / 2000), energy = утренняя энергия
    housing: [
      { id: 'dorm', name: G.t('Комната в общежитии'), rent: E(5), energy: 60, blurb: G.t('Сосед храпит, зато недорого.') },
      { id: 'commune', name: G.t('Комната в коммуналке'), rent: E(10), energy: 70, blurb: G.t('Общая кухня и очередь в душ.') },
      { id: 'studio', name: G.t('Студия'), rent: E(20), energy: 85, blurb: G.t('Всё в одной комнате, но комната твоя.') },
      { id: 'flat1', name: G.t('1-комнатная квартира'), rent: E(40), energy: 100, blurb: G.t('Наконец-то дверь между кроватью и кухней.') },
      { id: 'flat2', name: G.t('2-комнатная квартира'), rent: E(70), energy: 115, blurb: G.t('Места хватит и гостям, и амбициям.') },
      { id: 'penthouse', name: G.t('Пентхаус'), rent: E(285), energy: 140, blurb: G.t('Вид на весь город. Счёт за аренду тоже впечатляет.') },
    ],

    // Карьера: 12 уровней, на каждом несколько вакансий. tier = уровень лестницы, tap = базовый доход за тап,
    // skill = профильный навык, bonus = +% к доходу за уровень профильного навыка выше первого (у «сдельных» вакансий он выше,
    // а базовый доход ниже), req = что нужно, чтобы взять вакансию. Образование и Коммуникации ещё и поднимают доход на любой работе.
    jobs: [
      { id: 'courier', tier: 0, name: G.t('Курьер'), tap: E(1.5), skill: 'endurance', bonus: 0.05, req: {}, blurb: G.t('Ноги, рюкзак и чужой аппетит. Порог входа нулевой.') },

      { id: 'seller', tier: 1, name: G.t('Продавец-консультант'), tap: E(3), skill: 'communication', bonus: 0.05, req: { communication: 2, clothes: 1 }, blurb: G.t('Улыбка по расписанию и «чем могу помочь?».') },
      { id: 'waiter', tier: 1, name: G.t('Официант'), tap: E(2.5), skill: 'endurance', bonus: 0.1, req: { endurance: 3, clothes: 1 }, blurb: G.t('Чаевые зависят от выносливости: чем бодрее, тем щедрее гости.') },
      { id: 'operator', tier: 1, name: G.t('Оператор поддержки'), tap: E(2.8), skill: 'education', bonus: 0.07, req: { education: 2, clothes: 1 }, blurb: G.t('Тысяча одинаковых вопросов и одна терпеливая гарнитура.') },

      { id: 'assistant', tier: 2, name: G.t('Ассистент в офисе'), tap: E(4.5), skill: 'education', bonus: 0.05, req: { education: 3, clothes: 1 }, blurb: G.t('Кофе, таблицы и умение делать вид, что всё под контролем.') },
      { id: 'admin', tier: 2, name: G.t('Администратор'), tap: E(4.1), skill: 'communication', bonus: 0.07, req: { communication: 3, education: 2, clothes: 1 }, blurb: G.t('Все приходят с проблемами, а уходят с улыбкой. Почти все.') },
      { id: 'foreman', tier: 2, name: G.t('Бригадир смены'), tap: E(3.8), skill: 'endurance', bonus: 0.1, req: { endurance: 4, communication: 2, clothes: 1 }, blurb: G.t('Ты первым приходишь и последним уходишь, зато с ключами.') },

      { id: 'salesmgr', tier: 3, name: G.t('Менеджер по продажам'), tap: E(5.5), skill: 'communication', bonus: 0.1, req: { communication: 4, education: 2, clothes: 2 }, blurb: G.t('Процент с продаж: говорить умеешь, значит, и зарабатываешь.') },
      { id: 'accountant', tier: 3, name: G.t('Бухгалтер'), tap: E(6.5), skill: 'finance', bonus: 0.05, req: { finance: 2, education: 3, clothes: 2 }, blurb: G.t('Цифры сходятся, потому что ты так решил.') },
      { id: 'logist', tier: 3, name: G.t('Логист'), tap: E(6), skill: 'endurance', bonus: 0.07, req: { endurance: 5, education: 3, clothes: 2 }, blurb: G.t('Фуры, склады и график, где каждая минута на счету.') },

      { id: 'specialist', tier: 4, name: G.t('Специалист'), tap: E(9), skill: 'education', bonus: 0.05, req: { education: 4, clothes: 2 }, blurb: G.t('Тебя наконец называют по имени, а не «эй, ты».') },
      { id: 'recruiter', tier: 4, name: G.t('Рекрутёр'), tap: E(8.3), skill: 'communication', bonus: 0.07, req: { communication: 5, education: 3, clothes: 2 }, blurb: G.t('Находишь людей, которые ищут работу, и работу, которая ищет людей.') },
      { id: 'jranalyst', tier: 4, name: G.t('Младший аналитик'), tap: E(7.7), skill: 'finance', bonus: 0.1, req: { finance: 3, education: 4, clothes: 2 }, blurb: G.t('Графики, отчёты и первый в жизни дашборд.') },

      { id: 'projmgr', tier: 5, name: G.t('Проектный менеджер'), tap: E(12), skill: 'education', bonus: 0.07, req: { education: 5, communication: 3, clothes: 3 }, blurb: G.t('Сроки, бюджеты и человек, который всё время «почти закончил».') },
      { id: 'broker', tier: 5, name: G.t('Брокер-стажёр'), tap: E(11), skill: 'trading', bonus: 0.1, req: { trading: 3, finance: 2, clothes: 3 }, blurb: G.t('Сделки по телефону, нервы по тарифу «безлимит».') },
      { id: 'keyacc', tier: 5, name: G.t('Менеджер по ключевым клиентам'), tap: E(13), skill: 'communication', bonus: 0.05, req: { communication: 5, education: 4, clothes: 3 }, blurb: G.t('Клиенты большие, звонки долгие, обеды деловые.') },

      { id: 'manager', tier: 6, name: G.t('Руководитель отдела'), tap: E(18), skill: 'communication', bonus: 0.05, req: { communication: 6, education: 5, clothes: 3 }, blurb: G.t('Совещания, цели и ответственность за чужие ошибки.') },
      { id: 'finanalyst', tier: 6, name: G.t('Финансовый аналитик'), tap: E(17), skill: 'finance', bonus: 0.07, req: { finance: 5, education: 5, clothes: 3 }, blurb: G.t('Модели, прогнозы и дисклеймер мелким шрифтом.') },
      { id: 'realtor', tier: 6, name: G.t('Риелтор-эксперт'), tap: E(15.5), skill: 'trading', bonus: 0.1, req: { trading: 5, communication: 4, clothes: 3 }, blurb: G.t('Знаешь, какая квартира стоит дороже, чем она кажется.') },

      { id: 'headdept', tier: 7, name: G.t('Начальник управления'), tap: E(25), skill: 'education', bonus: 0.05, req: { education: 7, communication: 5, clothes: 4 }, blurb: G.t('Под тобой три отдела и один очень большой кабинет.') },
      { id: 'investmgr', tier: 7, name: G.t('Инвестиционный менеджер'), tap: E(22), skill: 'finance', bonus: 0.1, req: { finance: 6, trading: 4, clothes: 4 }, blurb: G.t('Чужие деньги, твои решения и бонус за результат.') },
      { id: 'bizdev', tier: 7, name: G.t('Директор по развитию'), tap: E(23), skill: 'business', bonus: 0.07, req: { business: 5, communication: 5, clothes: 4 }, blurb: G.t('Ищешь новые рынки, пока другие обживают старые.') },

      { id: 'director', tier: 8, name: G.t('Директор департамента'), tap: E(35), skill: 'business', bonus: 0.05, req: { business: 6, education: 7, clothes: 4 }, blurb: G.t('Решения за тебя уже никто не принимает.') },
      { id: 'commdir', tier: 8, name: G.t('Коммерческий директор'), tap: E(32), skill: 'communication', bonus: 0.07, req: { communication: 7, business: 4, clothes: 4 }, blurb: G.t('Контракты, рукопожатия и план продаж на твоей совести.') },
      { id: 'findir', tier: 8, name: G.t('Финансовый директор'), tap: E(30), skill: 'finance', bonus: 0.1, req: { finance: 7, education: 6, clothes: 4 }, blurb: G.t('Без твоей подписи в компании не уходит ни копейки.') },

      { id: 'vp', tier: 9, name: G.t('Вице-президент'), tap: E(50), skill: 'education', bonus: 0.05, req: { education: 8, business: 6, clothes: 5 }, blurb: G.t('Приёмная больше, чем твоя первая квартира.') },
      { id: 'cio', tier: 9, name: G.t('Директор по инвестициям'), tap: E(44), skill: 'trading', bonus: 0.1, req: { trading: 7, finance: 7, clothes: 5 }, blurb: G.t('Покупаешь компании так же легко, как другие кофе.') },

      { id: 'coo', tier: 10, name: G.t('Операционный директор'), tap: E(70), skill: 'business', bonus: 0.05, req: { business: 8, education: 8, clothes: 5 }, blurb: G.t('Всё работает, потому что ты так устроил.') },
      { id: 'boardfin', tier: 10, name: G.t('Член правления по финансам'), tap: E(62), skill: 'finance', bonus: 0.1, req: { finance: 8, trading: 6, clothes: 5 }, blurb: G.t('Твой голос на совете весит как два.') },

      { id: 'president', tier: 11, name: G.t('Президент компании'), tap: E(100), skill: 'business', bonus: 0.05, req: { business: 9, communication: 8, clothes: 5 }, blurb: G.t('Лицо компании на всех обложках.') },
      { id: 'partner', tier: 11, name: G.t('Управляющий партнёр'), tap: E(88), skill: 'trading', bonus: 0.1, req: { trading: 9, finance: 8, clothes: 5 }, blurb: G.t('Твоё имя стоит в названии фирмы.') },

      { id: 'ceo', tier: 12, name: G.t('Генеральный директор'), tap: E(140), skill: 'business', bonus: 0.05, req: { business: 10, education: 9, clothes: 5 }, blurb: G.t('Вершина карьеры. Дальше только собственные деньги.') },
      { id: 'chair', tier: 12, name: G.t('Председатель совета директоров'), tap: E(125), skill: 'education', bonus: 0.1, req: { education: 10, communication: 9, clothes: 5 }, blurb: G.t('Ты определяешь, куда идёт компания, а не работаешь в ней.') },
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
      { level: 0, name: G.t('Базовая'), cost: E(0) },
      { level: 1, name: G.t('Повседневная'), cost: E(100) },
      { level: 2, name: G.t('Аккуратная'), cost: E(350) },
      { level: 3, name: G.t('Деловая'), cost: E(1200) },
      { level: 4, name: G.t('Дорогой костюм'), cost: E(5000) },
      { level: 5, name: G.t('Люкс'), cost: E(20000) },
    ],

    // baseCost / baseEnergy: цена в деньгах и в энергии за первый уровень, дальше ×skillCostGrowth за уровень.
    // courses: названия курсов по уровням. soon: true закрывает навык для обучения (сейчас все открыты).
    skills: [
      {
        id: 'education', start: G.t('Диплом бакалавра'), name: G.t('Образование'), baseCost: E(250), baseEnergy: 55,
        blurb: G.t('Открывает должности. Каждый уровень даёт +3% к доходу за тап на любой работе, а на профильных ещё больше.'),
        // courses[i] = программа, которую проходишь, чтобы подняться с уровня i+1 на i+2
        courses: [G.t('Онлайн-курс по профессии'), G.t('Курсы повышения квалификации'), G.t('Профессиональная сертификация'), G.t('Магистратура'), G.t('Углублённая специализация'), G.t('Курсы MBA'), 'Executive MBA', G.t('Исследовательская программа'), G.t('Докторская степень')],
      },
      {
        id: 'communication', start: G.t('Базовые навыки общения'), name: G.t('Коммуникации'), baseCost: E(200), baseEnergy: 45,
        blurb: G.t('Открывает должности. Каждый уровень даёт +2% к доходу за тап на любой работе и чуть снижает комиссию при продаже имущества.'),
        courses: [G.t('Тренинг по деловому общению'), G.t('Курс переговоров'), G.t('Курс продаж B2B'), G.t('Публичные выступления'), G.t('Школа лидерства'), G.t('Управление командами'), G.t('Медиация и разрешение конфликтов'), G.t('Программа для топ-менеджеров'), G.t('Стратегические коммуникации')],
      },
      {
        id: 'endurance', start: G.t('Обычная физическая форма'), name: G.t('Здоровье и выносливость'), baseCost: E(100), baseEnergy: 15,
        blurb: G.t('Каждый уровень добавляет энергии по утрам и снижает шанс простуды. Профильный навык для курьера, официанта, бригадира и логиста.'),
        courses: [G.t('Утренние пробежки'), G.t('Абонемент в спортзал'), G.t('Персональный тренер'), G.t('Плавание и йога'), G.t('Курс сна и восстановления'), G.t('Консультации спортивного врача'), G.t('Подготовка к полумарафону'), G.t('Нутрициолог'), G.t('Полный чекап в клинике')],
      },
      {
        id: 'finance', start: G.t('Знаешь, где банкомат, и только'), name: G.t('Финансовая грамотность'), baseCost: E(200), baseEnergy: 30,
        blurb: G.t('Открывает биржу, снижает комиссию брокера и поднимает дивиденды. Каждый уровень ещё и урезает ежедневные счета на 1%. Позже улучшит ставки в банке.'),
        courses: [G.t('Курс личных финансов'), G.t('Основы инвестирования'), G.t('Курс по фондовому рынку'), G.t('Фундаментальный и технический анализ'), G.t('CFA, уровень I'), G.t('CFA, уровень II'), G.t('CFA, уровень III'), G.t('Управление портфелем'), G.t('Риск-менеджмент')],
      },
      {
        id: 'trading', start: G.t('Опыта сделок пока нет'), name: G.t('Оценка и сделки'), baseCost: E(250), baseEnergy: 35,
        blurb: G.t('Открывает дорогие авто и недвижимость, снижает комиссию при их продаже. Каждый уровень поднимает арендный доход на 3%.'),
        courses: [G.t('Курс по оценке имущества'), G.t('Школа риелторов'), G.t('Основы договорного права'), G.t('Юридический курс по сделкам'), G.t('Инвестиции в недвижимость'), G.t('Аукционы и ценообразование'), G.t('Сертификат оценщика'), G.t('Курс по слияниям и поглощениям'), G.t('Переговоры уровня совета директоров')],
      },
      {
        id: 'business', start: G.t('Идей много, опыта нет'), name: G.t('Предпринимательство'), baseCost: E(300), baseEnergy: 40,
        blurb: G.t('Открывает бизнесы и поднимает их прибыль на 4% за уровень. Профильный навык для руководящих должностей.'),
        courses: [G.t('Школа стартапов'), G.t('Курс по малому бизнесу'), G.t('Бухгалтерия для предпринимателей'), G.t('Бизнес-акселератор'), G.t('Управление проектами'), G.t('Операционный менеджмент'), G.t('Стратегия и масштабирование'), G.t('Корпоративные финансы'), G.t('Программа для основателей')],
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
          { id: 'nrg', ticker: 'NRG', name: G.t('Нордэнерго'), price: E(48), mu: 0.0006, sigma: 0.01, div: 0.0003, blurb: G.t('Электростанции и сети. Скучно и надёжно.') },
          { id: 'bnk', ticker: 'BNK', name: G.t('Банк Вестра'), price: E(72), mu: 0.0007, sigma: 0.013, div: 0.0003, blurb: G.t('Старый банк с тихой репутацией.') },
          { id: 'mrt', ticker: 'MRT', name: G.t('Мартел Ритейл'), price: E(35), mu: 0.0008, sigma: 0.016, div: 0.0002, blurb: G.t('Сеть магазинов у дома.') },
          { id: 'avt', ticker: 'AVT', name: G.t('Автоворк'), price: E(26), mu: 0.001, sigma: 0.022, div: 0.0001, blurb: G.t('Электромобили. Цена прыгает вместе с новостями.') },
          { id: 'tch', ticker: 'TCH', name: G.t('Техна'), price: E(120), mu: 0.0012, sigma: 0.028, div: 0, blurb: G.t('Технологии роста. Шансы большие, нервы тоже.') },
          { id: 'moon', ticker: 'MOON', name: G.t('Лунакоин'), price: E(8), mu: 0.001, sigma: 0.06, div: 0, blurb: G.t('Цифровая монета. Может взлететь, а может исчезнуть.') },
        ],
      },

      cars: [
        { id: 'used', name: G.t('Подержанный хэтчбек'), price: E(3000), upkeep: E(7), comfort: 0, dep: 0.0008, req: { trading: 2 }, blurb: G.t('Едет, и ладно.') },
        { id: 'sedan', name: G.t('Семейный седан'), price: E(15000), upkeep: E(14), comfort: 3, dep: 0.0006, req: { trading: 3, clothes: 2 }, blurb: G.t('Удобное сиденье и тишина в салоне.') },
        { id: 'business', name: G.t('Бизнес-седан'), price: E(60000), upkeep: E(30), comfort: 6, dep: 0.0005, req: { trading: 5, clothes: 3 }, blurb: G.t('Кожаный салон, массаж сидений.') },
        { id: 'sport', name: G.t('Спорткар'), price: E(250000), upkeep: E(80), comfort: 10, dep: 0.0004, req: { trading: 7, clothes: 4 }, blurb: G.t('Громко, быстро, заметно.') },
        { id: 'limo', name: G.t('Лимузин с водителем'), price: E(1200000), upkeep: E(250), comfort: 15, dep: 0.0003, req: { trading: 9, clothes: 5 }, blurb: G.t('Едешь и работаешь, не касаясь руля.') },
      ],

      estate: {
        trend: 0.0002, // рост цен на недвижимость в день в среднем
        revert: 0.03, // как быстро индекс возвращается к тренду
        sigma: 0.004, // колебания индекса в день
        shockBeta: 0.25, // как сильно общий обвал бьёт по недвижимости
        rentFollow: 0.5, // насколько аренда следует за ценой
        list: [
          { id: 'garage', name: G.t('Гараж'), price: E(9000), rent: E(40), req: { trading: 2 }, blurb: G.t('Железные ворота и стабильный арендатор.') },
          { id: 'studio', name: G.t('Студия в новостройке'), price: E(40000), rent: E(180), req: { trading: 3, clothes: 2 }, blurb: G.t('Сдаётся студентам и командировочным.') },
          { id: 'flat', name: G.t('Квартира в центре'), price: E(150000), rent: E(650), req: { trading: 4, clothes: 3 }, blurb: G.t('Окна на площадь, очередь из арендаторов.') },
          { id: 'office', name: G.t('Офисный этаж'), price: E(600000), rent: E(1890), req: { trading: 6, clothes: 3 }, blurb: G.t('Долгие договоры с приличными компаниями.') },
          { id: 'mall', name: G.t('Торговый центр'), price: E(5000000), rent: E(10000), req: { trading: 8, clothes: 4 }, blurb: G.t('Сотни арендаторов и вечный шум фуд-корта.') },
          { id: 'tower', name: G.t('Небоскрёб'), price: E(50000000), rent: E(60000), req: { trading: 10, clothes: 5 }, blurb: G.t('Твоё имя на крыше видно из соседнего города.') },
        ],
      },

      // Массовая покупка: кнопки ×5, ×10, ×50 и «Все» открываются уровнем навыка (недвижимость: «Оценка и сделки», бизнес: «Предпринимательство»)
      bulk: { estateSkill: 'trading', bizSkill: 'business', steps: [{ n: 5, lvl: 3 }, { n: 10, lvl: 4 }, { n: 50, lvl: 5 }, { n: 'all', lvl: 6 }] },

      // Благотворительность: поздняя игра. Каждый проект финансируется один раз и даёт «Влияние» (+1 уровень).
      // Каждый уровень: +perkPassive к аренде и прибыли бизнеса, +perkTap к доходу за тап. Раздел виден от капитала openAt.
      charity: {
        openAt: E(1000000),
        perkPassive: 0.02,
        perkTap: 0.02,
        list: [
          { id: 'scholar', name: G.t('Стипендиальный фонд'), cost: E(500000), blurb: G.t('Оплачивает учёбу способным ребятам из твоего города.') },
          { id: 'library', name: G.t('Городская библиотека'), cost: E(1500000), blurb: G.t('Тихий зал, где теперь есть место и для тебя.') },
          { id: 'clinic', name: G.t('Детская поликлиника'), cost: E(4000000), blurb: G.t('Новое оборудование и очередь, которая наконец сокращается.') },
          { id: 'park', name: G.t('Парк у реки'), cost: E(10000000), blurb: G.t('Аллеи, лавочки и твоя табличка на самой дальней из них.') },
          { id: 'school', name: G.t('Школа будущего'), cost: E(25000000), blurb: G.t('Лаборатории, мастерские и классы без потёкших потолков.') },
          { id: 'stadium', name: G.t('Городской стадион'), cost: E(60000000), blurb: G.t('Трибуны на тысячи мест и бесплатные секции для детей.') },
          { id: 'hospital', name: G.t('Больница с научным центром'), cost: E(150000000), blurb: G.t('Лечат здесь, а лекарства придумывают тоже здесь.') },
          { id: 'university', name: G.t('Университет твоего имени'), cost: E(350000000), blurb: G.t('Кампус, гранты и выпускники, которые тебя не забудут.') },
          { id: 'museum', name: G.t('Музей искусств'), cost: E(800000000), blurb: G.t('Картины из частных коллекций теперь видят все.') },
          { id: 'observatory', name: G.t('Космическая обсерватория'), cost: E(2000000000), blurb: G.t('Телескоп смотрит дальше, чем умеют мечтать твои конкуренты.') },
          { id: 'energy', name: G.t('Фонд чистой энергии'), cost: E(5000000000), blurb: G.t('Ветер и солнце для целых регионов.') },
          { id: 'world', name: G.t('Всемирный фонд твоего имени'), cost: E(15000000000), blurb: G.t('Помощь там, где она нужнее всего. Вершина влияния.') },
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
          { id: 'kiosk', name: G.t('Киоск'), price: E(6000), profit: E(60), req: { business: 2 }, blurb: G.t('Кофе, пресса и твоя первая касса.') },
          { id: 'cafe', name: G.t('Кофейня'), price: E(25000), profit: E(260), req: { business: 3, clothes: 2 }, blurb: G.t('Запах свежей выпечки и очередь с утра.') },
          { id: 'minimarket', name: G.t('Мини-маркет'), price: E(100000), profit: E(1100), req: { business: 4, clothes: 2 }, blurb: G.t('Работает круглосуточно, пока ты спишь.') },
          { id: 'studio', name: G.t('Студия разработки'), price: E(400000), profit: E(3960), req: { business: 6, clothes: 3 }, blurb: G.t('Десять программистов и один очень довольный клиент.') },
          { id: 'factory', name: G.t('Фабрика'), price: E(3000000), profit: E(24000), req: { business: 8, clothes: 4 }, blurb: G.t('Конвейер, смены и прибыль каждый вечер.') },
          { id: 'holding', name: G.t('Холдинг'), price: E(30000000), profit: E(192000), req: { business: 9, clothes: 5 }, blurb: G.t('Несколько компаний под одной крышей.') },
          { id: 'hotels', name: G.t('Сеть отелей'), price: E(100000000), profit: E(550000), req: { business: 10, clothes: 5 }, blurb: G.t('Огни на каждом углу и гости из десятков стран.') },
          { id: 'corp', name: G.t('Корпорация'), price: E(400000000), profit: E(1920000), req: { business: 10, clothes: 5 }, blurb: G.t('Логотип на каждом втором телефоне страны.') },
        ],
      },
    },

    // from = порог чистого капитала
    // ---------- Банк ----------
    // Вклады платят проценты каждый вечер на карту. Срочные вклады закрываются сами в срок, досрочно со штрафом.
    // Кредиты гасятся каждый день: равная доля долга плюс проценты на остаток. Платёж входит в ежедневные счета.
    bank: {
      deposits: [
        { id: 'flex', name: G.t('Накопительный счёт'), rate: 0.0003, term: 0, blurb: G.t('Деньги можно снять в любой момент. Ставка скромная, зато без условий.') },
        { id: 't30', name: G.t('Вклад на 30 дней'), rate: 0.0005, term: 30, blurb: G.t('Ставка выше, но деньги заперты на месяц.') },
        { id: 't90', name: G.t('Вклад на 90 дней'), rate: 0.0007, term: 90, blurb: G.t('Три месяца терпения и ставка в два с лишним раза выше накопительного счёта.') },
        { id: 't180', name: G.t('Вклад на 180 дней'), rate: 0.0009, term: 180, blurb: G.t('Самая высокая ставка для тех, кому деньги пока не нужны.') },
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
          { from: 0, name: G.t('Низкий') },
          { from: 580, name: G.t('Средний') },
          { from: 670, name: G.t('Хороший') },
          { from: 740, name: G.t('Отличный') },
        ],
      },
    },

    // ---------- Соперники ----------
    // Десять богачей страны. Их состояние растёт с дрейфом growth в день и случайными колебаниями sigma.
    // Победа: игрок становится первым в списке самых богатых людей страны (порог суммы не нужен).
    winWorth: 0,
    rivals: [
      { id: 'steiner', name: G.t('Виктор Штайнер'), title: G.t('Промышленный холдинг'), start: E(420000000), growth: 0.00105, sigma: 0.008, face: { skin: '#EBC4A0', hair: '#9AA0A6', style: 'bald', mustache: true, glasses: true, age: 3, suit: '#2B3447' } },
      { id: 'martin', name: G.t('Элен Мартен'), title: G.t('Сеть отелей и курортов'), start: E(300000000), growth: 0.00120, sigma: 0.009, face: { gender: 'f', skin: '#F0CBA8', hair: '#B9BCC2', style: 'bob', age: 2, suit: '#5A2E3E', lips: '#B23A48' } },
      { id: 'ferretti', name: G.t('Лука Ферретти'), title: G.t('Мода и розничная торговля'), start: E(180000000), growth: 0.00145, sigma: 0.010, face: { skin: '#E2AF86', hair: '#14110F', style: 'side', beard: 'goatee', age: 1, suit: '#1B2A4A' } },
      { id: 'kowalska', name: G.t('Анна Ковальская'), title: G.t('Логистика и порты'), start: E(110000000), growth: 0.00165, sigma: 0.010, face: { gender: 'f', skin: '#F6D6BA', hair: '#A8522A', style: 'bun', glasses: true, age: 1, suit: '#1F3B33', lips: '#C0505A' } },
      { id: 'berg', name: G.t('Магнус Берг'), title: G.t('Энергетика'), start: E(65000000), growth: 0.00195, sigma: 0.011, face: { skin: '#F4D2B4', hair: '#C9A15A', style: 'short', beard: 'full', age: 2, suit: '#37423A' } },
      { id: 'ortega', name: G.t('Хуан Ортега'), title: G.t('Агробизнес'), start: E(38000000), growth: 0.00215, sigma: 0.011, face: { skin: '#B98055', hair: '#1A1512', style: 'curly', mustache: true, age: 2, suit: '#3A2A22' } },
      { id: 'nielsen', name: G.t('Ингрид Нильсен'), title: G.t('Фармацевтика'), start: E(20000000), growth: 0.00245, sigma: 0.012, face: { gender: 'f', skin: '#F8DCC4', hair: '#E8D9B8', style: 'long', age: 1, suit: '#2D4F6B', lips: '#C0505A' } },
      { id: 'vandijk', name: G.t('Йост ван Дейк'), title: G.t('Недвижимость и девелопмент'), start: E(9000000), growth: 0.00275, sigma: 0.012, face: { skin: '#EEC7A0', hair: '#C86A32', style: 'bald', beard: 'full', age: 1, suit: '#222A38' } },
      { id: 'popescu', name: G.t('Раду Попеску'), title: G.t('IT и телеком'), start: E(4000000), growth: 0.00305, sigma: 0.013, face: { skin: '#D9A87E', hair: '#1D1814', style: 'short', beard: 'stubble', glasses: true, age: 1, suit: '#2A2F3A' } },
      { id: 'lavrentis', name: G.t('Николаос Лаврентис'), title: G.t('Судоходство'), start: E(1500000), growth: 0.00345, sigma: 0.014, face: { skin: '#C99668', hair: '#8E8E8E', style: 'curly', beard: 'full', age: 3, suit: '#3B2F2F' } },
    ],

    statuses: [
      { id: 'novice', name: G.t('Новичок'), from: E(0) },
      { id: 'worker', name: G.t('Работник'), from: E(5000) },
      { id: 'specialist', name: G.t('Специалист'), from: E(25000) },
      { id: 'wealthy', name: G.t('Состоятельный'), from: E(100000) },
      { id: 'rich', name: G.t('Богатый'), from: E(500000) },
      { id: 'millionaire', name: G.t('Миллионер'), from: E(1000000) },
      { id: 'oligarch', name: G.t('Олигарх'), from: E(100000000) },
      { id: 'magnate', name: G.t('Магнат'), from: E(1000000000) },
    ],

    texts: {
      flavor: {
        courier: [
          G.t('Пицца остыла, зато чаевые тёплые.'),
          G.t('Девятый этаж, лифт сломан. Классика.'),
          G.t('Клиент сказал «спасибо». Почти как премия.'),
          G.t('Навигатор уверен, что дом здесь. Дом так не считает.'),
          G.t('Рюкзак тяжелеет, кошелёк пока нет.'),
        ],
        _default: [G.t('Работа идёт. Деньги тоже.'), G.t('Ещё немного, и можно думать о повышении.')],
      },
      dayEnd: [
        G.t('Ещё один день позади. Спина гудит, кошелёк пока тоже.'),
        G.t('Счета не ждут, их уже списали.'),
        G.t('День прожит без катастроф. Для начала карьеры отличный результат.'),
        G.t('Город засыпает, а твои расходы бодрствуют.'),
      ],
      soon: {
        bank: { title: G.t('Банк'), text: G.t('Кредиты, депозиты и кредитный рейтинг. Осторожно: долги растут быстрее зарплаты.') },
      },
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
