/*
 * Случайные события. Происходят вечером после оплаты счетов, поэтому сами по себе не приводят к банкротству.
 * Вероятность, веса и минимальный день лежат в CONFIG.events. Каждое событие объясняется коротким текстом.
 */
(function (root) {
  'use strict';
  const G = (root.Game = root.Game || {});
  const L = G.logic;
  const U = G.util;
  const C = () => G.CONFIG;
  const E = (euros) => Math.round(euros * 100);
  const euros = (cents) => Math.round(cents / 100) * 100; // округление до целых евро
  const one = (arr, rnd) => arr[Math.floor(rnd() * arr.length)];

  const DEFS = {
    bonus: {
      eligible: (s, ctx) => (ctx.earned || 0) > 0,
      apply(s, rnd) {
        const day = L.tapIncome(s) * s.energyMax;
        const gain = Math.max(E(10), euros(day * (0.3 + rnd() * 0.5)));
        const text = one(
          [G.t('Начальство заметило, как ты стараешься, и выписало премию.'), G.t('Клиент написал благодарность, а бухгалтерия решила не отставать.'), G.t('Хороший месяц у компании, и немного досталось тебе.')],
          rnd
        );
        return { title: G.t('Премия'), text: text + G.t(' Плюс ') + U.money(gain) + '.', cash: gain, earned: gain };
      },
    },
    illness: {
      eligible: () => true,
      apply(s, rnd) {
        const text = one(
          [G.t('Сквозняки и чихающие соседи по маршрутке сделали своё дело.'), G.t('Организм вежливо, но настойчиво попросил выходной.'), G.t('Осень, дождь и мокрые носки. Классика.')],
          rnd
        );
        const pct = Math.round(C().sickEnergyPenalty * 100);
        return { title: G.t('Простуда'), text: text + G.t(' Завтра энергии на ') + pct + G.t('% меньше.'), cash: 0, patch: { sick: true } };
      },
    },
    gift: {
      eligible: () => true,
      apply(s, rnd) {
        const gain = E(20 + Math.floor(rnd() * 13) * 5);
        const text = one(
          [G.t('Бабушка прислала перевод «на нормальную еду».'), G.t('Старый друг наконец вернул долг. Ты уже и не ждал.'), G.t('Дядя вспомнил про твой диплом и расчувствовался.')],
          rnd
        );
        return { title: G.t('Подарок'), text: text + G.t(' Плюс ') + U.money(gain) + '.', cash: gain };
      },
    },
    tax: {
      eligible: (s) => s.stats.earned - s.taxedAt >= E(300),
      apply(s) {
        const base = s.stats.earned - s.taxedAt;
        const tax = Math.min(s.cash, Math.round(base * C().taxRate));
        return {
          title: G.t('Налоговая'),
          text: G.t('Налоговая вспомнила про твои доходы. ') + Math.round(C().taxRate * 100) + G.t('% с заработанного: минус ') + U.money(tax) + '.',
          cash: -tax,
          patch: { taxedAt: s.stats.earned },
        };
      },
    },
    rentHike: {
      eligible: (s) => !L.housingOf(s).owned && (s.rentMult || 1) < C().rentHikeMax,
      apply(s) {
        const mult = Math.min(C().rentHikeMax, Math.round((s.rentMult || 1) * (1 + C().rentHikeStep) * 100) / 100);
        const pct = Math.round(C().rentHikeStep * 100);
        return {
          title: G.t('Аренда растёт'),
          text: G.t('Хозяева решили, что рынок жилья «пересмотрел ожидания». Аренда везде дорожает на ') + pct + G.t('% и это надолго.'),
          cash: 0,
          patch: { rentMult: mult },
        };
      },
    },
  };

  L.events = DEFS;

  // ---------- Ситуации с выбором и побочные квесты ----------
  // Размеры денег задаются в «дневных заработках» k и пересчитываются под текущий уровень игрока (L.eventScale).
  // energy: доля дневной энергии (−0.2 = минус 20%). xp: доля текущего курса навыка (0.3 = 30% курса).
  // next: { id, days } продолжение истории через несколько дней. options: null значит просто итог без выбора.
  const out = (w, text, fx) => Object.assign({ w, text }, fx || {});
  const opt = (label, hint, outcomes, extra) => Object.assign({ label, hint, outcomes }, extra || {});
  const CH = {
    wallet: {
      title: G.t('Пропал кошелёк'), weight: 0.7, minDay: 3, when: (s) => s.cash >= E(50),
      text: G.t('Ты полез за проездным, а кошелька в кармане нет. Последний раз он был в руках где-то между работой и остановкой.'),
      options: [
        opt(G.t('Вернуться по маршруту и искать'), G.t('Потеряешь силы, но шанс найти есть'), [
          out(50, G.t('Кошелёк нашёлся под лавкой на остановке. Всё на месте, только нервы потрёпаны.'), { energy: -0.15 }),
          out(50, G.t('Ты обошёл весь маршрут зря. Кошелька нет, а силы ушли.'), { energy: -0.2, cash: -0.8 }),
        ]),
        opt(G.t('Повесить объявление на остановке'), G.t('Небольшая плата за печать, шанс на честного человека'), [
          out(45, G.t('Позвонил честный человек и вернул кошелёк. Ты оставил ему вознаграждение.'), {}),
          out(55, G.t('Никто не позвонил. Деньги и карточки пропали.'), { cash: -1 }),
        ], { cost: 0.1 }),
        opt(G.t('Заблокировать карты и махнуть рукой'), G.t('Быстро и спокойно, но наличные пропали'), [out(100, G.t('Карты заблокированы за минуту. Наличных жалко, зато нервы целы.'), { cash: -0.6, energy: 0.05 })]),
      ],
    },
    neighbor: {
      title: G.t('Сосед просит помочь'), quest: true, weight: 0.7, minDay: 4,
      text: G.t('Сосед по этажу таскает коробки и смотрит на тебя глазами уставшего кота. «Помоги, а? Я потом отблагодарю».'),
      options: [
        opt(G.t('Помочь с переездом'), G.t('Силы уйдут, зато заведёшь друга'), [out(100, G.t('Вы вдвоём втащили шкаф на пятый этаж. Сосед пообещал не забыть.'), { energy: -0.2, next: { id: 'neighbor_thanks', days: 4 } })]),
        opt(G.t('Вежливо отказаться'), G.t('Сохранишь силы'), [
          out(80, G.t('Сосед вздохнул и справился сам.'), { energy: 0.05 }),
          out(20, G.t('Сосед обиделся и теперь громко включает музыку по утрам.'), { energy: -0.05 }),
        ]),
      ],
    },
    neighbor_thanks: {
      title: G.t('Сосед помнит добро'), quest: true, weight: 0, follow: true,
      text: G.t('Сосед постучал в дверь: «Мой знакомый ищет помощника на пару вечеров, платит хорошо. Или давай просто разделим пиццу?»'),
      options: [
        opt(G.t('Взять подработку'), G.t('Деньги в обмен на силы'), [out(100, G.t('Две вечерние смены прошли быстро, тебе заплатили.'), { energy: -0.25, cash: 2 })]),
        opt(G.t('Разделить пиццу'), G.t('Отдохнёшь и поболтаешь'), [out(100, G.t('Пицца, разговоры и новый приятель на лестничной клетке. Силы вернулись.'), { energy: 0.15, xp: { communication: 0.25 } })]),
      ],
    },
    startup: {
      title: G.t('Друг зовёт в стартап'), quest: true, weight: 0.7, minDay: 8, when: (s) => s.cash >= E(60),
      text: G.t('Старый друг горит идеей приложения для поиска парковки. Ему не хватает денег на сервер, и он смотрит на тебя с надеждой.'),
      options: [
        opt(G.t('Вложить деньги'), G.t('Риск потерять вложение, шанс неплохо заработать'), [out(100, G.t('Друг благодарно жмёт руку и обещает присылать отчёты.'), { next: { id: 'startup_2', days: 5 } })], { cost: 1 }),
        opt(G.t('Помочь советом, без денег'), G.t('Потратишь силы, но научишься'), [out(100, G.t('Ты расписал ему план по пунктам. Друг счастлив, а ты вспомнил, что умеешь анализировать.'), { energy: -0.1, xp: { business: 0.2 } })]),
        opt(G.t('Отказаться'), G.t('Ничего не теряешь'), [out(100, G.t('Ты пожал плечами. Друг не обиделся: идея ему и без тебя нравится.'), {})]),
      ],
    },
    startup_2: {
      title: G.t('Стартап друга: новости'), quest: true, weight: 0, follow: true,
      text: G.t('Друг пишет: приложение запустили, скачали пару тысяч раз, но инвестор требует ещё денег на рекламу.'),
      options: [
        opt(G.t('Вложить ещё'), G.t('Рискованно: либо большой выигрыш, либо потеря'), [
          out(40, G.t('Приложение выстрелило, и его купил крупный сервис. Твоя доля принесла хорошую прибыль.'), { cash: 6 }),
          out(60, G.t('Рекламу сожгли, а пользователей не прибавилось. Деньги растворились.'), {}),
        ], { cost: 1 }),
        opt(G.t('Забрать свою долю'), G.t('Спокойно вернёшь часть денег'), [out(100, G.t('Друг вернул часть вложения и немного обиделся.'), { cash: 0.7 })]),
        opt(G.t('Ничего не делать'), G.t('Пусть всё идёт само'), [
          out(50, G.t('Через неделю сервис тихо закрыли. Хорошо, что ты не лез дальше.'), {}),
          out(50, G.t('Приложение набрало аудиторию без твоих денег, и тебе перепала благодарность.'), { cash: 1.5 }),
        ]),
      ],
    },
    party: {
      title: G.t('Корпоратив'), weight: 0.6, minDay: 8, when: (s) => s.job !== 'courier',
      text: G.t('Коллеги зовут в бар отметить закрытие квартала. Придёт и начальство.'),
      options: [
        opt(G.t('Пойти и общаться'), G.t('Связи в обмен на силы, есть риск перебрать'), [
          out(60, G.t('Ты познакомился с нужными людьми, а начальник запомнил твоё имя.'), { energy: -0.15, xp: { communication: 0.35 } }),
          out(25, G.t('Ты слегка переборщил. Наутро тяжело, зато анекдот про тебя гуляет по офису.'), { energy: -0.3, xp: { communication: 0.15 } }),
          out(15, G.t('Шутка про начальника не зашла. Неловко вышло.'), { energy: -0.15, cash: -0.3 }),
        ]),
        opt(G.t('Зайти ненадолго'), G.t('Немного связей и почти без потерь'), [out(100, G.t('Пара разговоров, пара бокалов сока и домой вовремя.'), { energy: -0.05, xp: { communication: 0.15 } })]),
        opt(G.t('Остаться дома'), G.t('Сохранишь силы'), [out(100, G.t('Чай, тишина и сериал. Силы целы.'), { energy: 0.1 })]),
      ],
    },
    course: {
      title: G.t('Скидка на курс'), weight: 0.6, minDay: 5, when: (s) => s.cash >= E(40),
      text: G.t('Образовательная платформа прислала промокод: курс по профессии со скидкой 70%, но только сегодня.'),
      options: [
        opt(G.t('Купить курс'), G.t('Деньги ради знаний, качество не гарантировано'), [
          out(75, G.t('Курс оказался толковым, ты заметно продвинулся.'), { xp: { education: 0.5 } }),
          out(25, G.t('Курс оказался набором очевидных слайдов. Денег жалко.'), { xp: { education: 0.1 } }),
        ], { cost: 0.8 }),
        opt(G.t('Найти бесплатные лекции'), G.t('Бесплатно, но потратишь силы'), [out(100, G.t('Ты нашёл открытые лекции и просидел вечер за ноутбуком.'), { energy: -0.15, xp: { education: 0.3 } })]),
        opt(G.t('Пропустить'), G.t('Ничего не меняется'), [out(100, G.t('Промокод сгорел. Скидки, как автобусы, всегда приходят снова.'), {})]),
      ],
    },
    dog: {
      title: G.t('Потерянная собака'), weight: 0.6, minDay: 3,
      text: G.t('У подъезда сидит мокрый пёс с ошейником. Он смотрит так, будто знает, что ты добрый.'),
      options: [
        opt(G.t('Найти хозяина'), G.t('Потратишь силы ради доброго дела'), [
          out(70, G.t('Хозяин нашёлся в соседнем дворе, чуть не плакал и щедро поблагодарил.'), { energy: -0.2, cash: 1.2 }),
          out(30, G.t('Хозяин просто сказал «спасибо». Зато на душе тепло.'), { energy: -0.15 }),
        ]),
        opt(G.t('Накормить и идти дальше'), G.t('Небольшая трата и спокойная совесть'), [out(100, G.t('Пёс доел и проводил тебя до остановки. Теплее стало обоим.'), { energy: 0.05 })], { cost: 0.1 }),
        opt(G.t('Пройти мимо'), G.t('Ничего не теряешь'), [out(100, G.t('Ты ускорил шаг. Пёс остался сидеть, а совесть тихо вздохнула.'), { energy: -0.03 })]),
      ],
    },
    controller: {
      title: G.t('Контролёр в автобусе'), weight: 0.6, minDay: 3, when: (s) => s.transport === 'bus',
      text: G.t('В автобус вошёл контролёр, а проездной остался дома на тумбочке.'),
      options: [
        opt(G.t('Заплатить штраф'), G.t('Дорого, но без нервов'), [out(100, G.t('Штраф оплачен, квитанция в кармане.'), {})], { cost: 0.4 }),
        opt(G.t('Объяснить, что проездной есть'), G.t('Шанс отделаться, но можно и пострадать'), [
          out(50, G.t('Контролёр проверил по базе и отпустил. Повезло.'), { energy: -0.03 }),
          out(50, G.t('Базу не нашли, а штраф вырос из-за споров.'), { cash: -0.8, energy: -0.05 }),
        ]),
        opt(G.t('Выйти и пройти пешком'), G.t('Бесплатно, но уйдут силы'), [out(100, G.t('Остаток пути прошёл пешком. Воздух свежий, ноги гудят.'), { energy: -0.12 })]),
      ],
    },
    carbreak: {
      title: G.t('Машина не заводится'), weight: 0.6, minDay: 5, when: (s) => !!s.car && s.transport === 'car',
      text: G.t('Утром мотор только кашлянул и затих. Во дворе уже пара зевак с советами.'),
      options: [
        opt(G.t('Вызвать сервис'), G.t('Дорого, но надёжно'), [out(100, G.t('Мастер приехал, поменял пару деталей, и машина как новая.'), {})], { cost: 1.2 }),
        opt(G.t('Починить по видео'), G.t('Можно сэкономить, а можно сломать сильнее'), [
          out(50, G.t('Видео помогло, и ты сэкономил на мастере. Руки в масле, гордость на высоте.'), { energy: -0.2, xp: { trading: 0.1 } }),
          out(50, G.t('Ты что-то сломал сильнее. Пришлось звать мастера, и вышло дороже.'), { energy: -0.2, cash: -2 }),
        ]),
        opt(G.t('Поехать на автобусе'), G.t('Сегодня без машины'), [out(100, G.t('Машина осталась во дворе, а ты поехал на автобусе. Дорога утомила.'), { energy: -0.1 })]),
      ],
    },
    tenant: {
      title: G.t('Арендатор просит отсрочку'), quest: true, weight: 0.7, minDay: 10, when: (s) => Object.keys(s.estate || {}).length > 0,
      text: G.t('Арендатор пишет: «Деньги задержат, но я заплачу, честно. Дайте неделю».'),
      options: [
        opt(G.t('Дать отсрочку'), G.t('Может обернуться хорошо или плохо'), [
          out(60, G.t('Арендатор пообещал рассчитаться через неделю.'), { next: { id: 'tenant_paid', days: 5 } }),
          out(40, G.t('Арендатор пропал вместе с задолженностью.'), { cash: -0.5 }),
        ]),
        opt(G.t('Потребовать оплату сегодня'), G.t('Получишь немного, но отношения испортятся'), [out(100, G.t('Арендатор вздохнул и сразу перевёл часть денег. Настроение у вас обоих не очень.'), { cash: 0.4 })]),
        opt(G.t('Простить долг'), G.t('Репутация дороже денег'), [out(100, G.t('Арендатор вне себя от благодарности и рассказал знакомым, какой ты хороший хозяин.'), { energy: 0.1, xp: { communication: 0.2 } })]),
      ],
    },
    tenant_paid: {
      title: G.t('Арендатор вернулся с долгом'), quest: true, weight: 0, follow: true, text: '',
      options: null,
      outcomes: [out(100, G.t('Арендатор перевёл долг и добавил небольшую благодарность за терпение.'), { cash: 1 })],
    },
    complaint: {
      title: G.t('Жалоба клиента'), weight: 0.6, minDay: 10, when: (s) => Object.keys(s.business || {}).length > 0,
      text: G.t('Клиент оставил гневный отзыв о твоём бизнесе, и его уже читают другие.'),
      options: [
        opt(G.t('Извиниться и вернуть деньги'), G.t('Недорого, но успех не гарантирован'), [
          out(70, G.t('Клиент смягчился, переписал отзыв, и в заведение пошли новые посетители.'), { cash: 1 }),
          out(30, G.t('Клиент взял деньги и оставил отзыв как был.'), {}),
        ], { cost: 0.6 }),
        opt(G.t('Ответить публично'), G.t('Рискованно: победишь или проиграешь спор'), [
          out(50, G.t('Ты спокойно разобрал жалобу, и читатели встали на твою сторону.'), { cash: 1, xp: { business: 0.2 } }),
          out(50, G.t('Спор разросся, и посетителей стало меньше.'), { cash: -1.5 }),
        ]),
        opt(G.t('Проигнорировать'), G.t('Ничего не делаешь'), [out(100, G.t('Отзыв повисел и затерялся, но пара клиентов ушла.'), { cash: -0.5 })]),
      ],
    },
    tip: {
      title: G.t('Горячий совет по акциям'), weight: 0.6, minDay: 12, when: (s) => (s.skills.finance || 1) >= 2 && s.cash >= E(80),
      text: G.t('Знакомый шепчет: «Одна компания вот-вот объявит рекорд. Купи сегодня, завтра будешь богат». Он уже третий раз так говорит.'),
      options: [
        opt(G.t('Поверить и вложиться'), G.t('Шанс заработать, но чаще это слухи'), [
          out(35, G.t('Совет сработал: котировки подскочили, ты вышел с прибылью.'), { cash: 4 }),
          out(65, G.t('Ничего не произошло, а потом цена упала. Ты вышел почти ни с чем.'), { cash: 0.3 }),
        ], { cost: 1.5 }),
        opt(G.t('Проверить слух самому'), G.t('Силы за урок'), [
          out(70, G.t('В отчётах ничего нет. Слух оказался пустым, а ты потренировал анализ.'), { energy: -0.12, xp: { finance: 0.35 } }),
          out(30, G.t('Ты нашёл реальную новость и успел вовремя: небольшая прибыль.'), { energy: -0.12, cash: 1.5, xp: { finance: 0.25 } }),
        ]),
        opt(G.t('Отмахнуться'), G.t('Не рисковать'), [out(100, G.t('Ты сказал «спасибо, подумаю» и забыл через минуту.'), {})]),
      ],
    },
    shift: {
      title: G.t('Подработка в выходной'), weight: 0.7, minDay: 3,
      text: G.t('Знакомый зовёт подменить его на смене в воскресенье. Платят сразу.'),
      options: [
        opt(G.t('Выйти на смену'), G.t('Силы в обмен на деньги'), [
          out(85, G.t('Смена прошла бодро, и в конце дня тебе заплатили.'), { energy: -0.3, cash: 2 }),
          out(15, G.t('Смена оказалась тяжёлой, но платят всё равно.'), { energy: -0.4, cash: 2 }),
        ]),
        opt(G.t('Отказаться и отдохнуть'), G.t('Восстановишься'), [out(100, G.t('Ты выспался и погулял по городу. Хороший день без забот.'), { energy: 0.15 })]),
      ],
    },
    loan: {
      title: G.t('Друг просит в долг'), quest: true, weight: 0.7, minDay: 6, when: (s) => s.cash >= E(60),
      text: G.t('Приятель мнётся: «Мне не хватает до зарплаты. Одолжишь?»'),
      options: [
        opt(G.t('Одолжить'), G.t('Скорее всего вернёт, но не наверняка'), [
          out(70, G.t('Приятель клянётся вернуть через неделю и записывает сумму в блокнот.'), { next: { id: 'loan_back', days: 6 } }),
          out(30, G.t('Приятель взял деньги и неделю не отвечает на сообщения.'), {}),
        ], { cost: 1 }),
        opt(G.t('Отказать'), G.t('Деньги целы, осадок остаётся'), [
          out(80, G.t('Приятель понял и ушёл, но осадок остался.'), { energy: -0.03 }),
          out(20, G.t('Приятель обиделся и перестал звать на встречи.'), { energy: -0.08 }),
        ]),
        opt(G.t('Помочь советом'), G.t('Потратишь силы, но поможешь'), [out(100, G.t('Вы составили бюджет на неделю. Ему стало легче, а тебе приятно.'), { energy: -0.08, xp: { finance: 0.15 } })]),
      ],
    },
    loan_back: {
      title: G.t('Приятель возвращает долг'), quest: true, weight: 0, follow: true, text: '', options: null,
      outcomes: [
        out(80, G.t('Приятель вернул долг и угостил кофе, и даже добавил немного сверху.'), { cash: 1.3 }),
        out(20, G.t('Приятель вернул только половину и долго извинялся.'), { cash: 0.5 }),
      ],
    },
    flood: {
      title: G.t('Ты затопил соседей'), weight: 0.6, minDay: 8, when: (s) => !L.housingOf(s).owned,
      text: G.t('Из душа по стене потекло, и снизу уже звонят в дверь: «У нас с потолка капает!»'),
      options: [
        opt(G.t('Заплатить за ремонт сразу'), G.t('Дорого, но без споров'), [out(100, G.t('Соседи успокоились, ремонт готов.'), {})], { cost: 1.2 }),
        opt(G.t('Договориться по-хорошему'), G.t('Можно сэкономить, а можно переплатить'), [
          out(55, G.t('Вы пожали руки и поделили расходы пополам.'), { cash: -0.5 }),
          out(45, G.t('Соседи оказались несговорчивыми, и пришлось платить больше.'), { cash: -1.8 }),
        ]),
        opt(G.t('Перевести стрелки на хозяина'), G.t('Рискованно: хозяин может обидеться'), [
          out(60, G.t('Хозяин признал, что труба старая, и всё оплатил.'), { energy: -0.05 }),
          out(40, G.t('Хозяин переложил вину на тебя и прислал счёт.'), { cash: -1, energy: -0.05 }),
        ]),
      ],
    },
    rentdispute: {
      title: G.t('Хозяин завысил счёт'), weight: 0.6, minDay: 10, when: (s) => !L.housingOf(s).owned,
      text: G.t('В квитанции за коммуналку лишние пункты. Хозяин уверяет, что всё честно.'),
      options: [
        opt(G.t('Оспорить счёт'), G.t('Силы за шанс вернуть деньги'), [
          out(65, G.t('Ты нашёл ошибку в расчётах, и хозяин признал неточность.'), { energy: -0.12, cash: 0.8, xp: { communication: 0.15 } }),
          out(35, G.t('Спор ни к чему не привёл, а время ушло.'), { energy: -0.15 }),
        ]),
        opt(G.t('Заплатить и не спорить'), G.t('Небольшая переплата, но спокойно'), [out(100, G.t('Ты заплатил и выбросил квитанцию. Нервы целы.'), {})], { cost: 0.4 }),
      ],
    },
    mentor: {
      title: G.t('Наставник'), quest: true, weight: 0.7, minDay: 6,
      text: G.t('Опытный коллега предлагает пару раз в неделю разбирать твои рабочие задачи. «Бесплатно, мне самому интересно».'),
      options: [
        opt(G.t('Согласиться'), G.t('Силы в обмен на рост, а потом, возможно, и на награду'), [out(100, G.t('Вы разбирали кейсы после смен. Ты уже видишь, где раньше ошибался.'), { energy: -0.18, xp: { education: 0.4, communication: 0.2 }, next: { id: 'mentor_ref', days: 7 } })]),
        opt(G.t('Вежливо отказаться'), G.t('Сохранишь силы'), [out(100, G.t('Ты ответил, что пока справляешься сам. Коллега кивнул.'), { energy: 0.03 })]),
      ],
    },
    mentor_ref: {
      title: G.t('Наставник замолвил слово'), quest: true, weight: 0, follow: true, text: '', options: null,
      outcomes: [
        out(60, G.t('Наставник дал за тебя рекомендацию, и руководитель выписал небольшую премию.'), { cash: 2, xp: { communication: 0.2 } }),
        out(40, G.t('Наставник просто пожал руку: ты вырос, и это видно.'), { xp: { education: 0.3 } }),
      ],
    },
    gym: {
      title: G.t('Подарочный абонемент'), weight: 0.6, minDay: 6,
      text: G.t('Коллега уезжает и отдаёт тебе абонемент в спортзал на месяц. «Пропадёт же».'),
      options: [
        opt(G.t('Ходить в зал'), G.t('Силы сегодня, выносливость на будущее'), [out(100, G.t('Ты честно отходил неделю. Дышится легче, и плечи расправились.'), { energy: -0.2, xp: { endurance: 0.5 } })]),
        opt(G.t('Отдать другу'), G.t('Другу приятно, тебе спокойнее'), [out(100, G.t('Друг был счастлив и пообещал угостить обедом.'), { energy: 0.05, xp: { communication: 0.1 } })]),
        opt(G.t('Перепродать'), G.t('Небольшие деньги'), [out(100, G.t('Абонемент ушёл за полцены в тот же вечер.'), { cash: 0.5 })]),
      ],
    },
  };

  L.choiceEvents = CH;
  L.choiceDef = (id) => CH[id] || null;
  L.choiceIds = () => Object.keys(CH);

  // Размер «дневного заработка» для расчёта денег в ситуациях
  L.eventScale = (s) => Math.max(C().choice.minScale, L.fullDayIncome(s), Math.round(L.netWorth(s) * C().choice.netWorthShare));
  const kMoney = (s, k) => Math.round((k * L.eventScale(s)) / 100) * 100; // в целых евро

  // Сколько стоит вариант сейчас
  L.optionCost = (s, o) => (o.cost ? kMoney(s, o.cost) : 0);

  // Навык растёт на долю текущего курса. Возвращает { state, pts, leveled, level }.
  L.addSkillPoints = function (s, id, frac) {
    const level = L.skillLevel(s, id);
    if (level >= C().skillMaxLevel) return { state: s, pts: 0, leveled: false, level };
    const need = L.skillNeed(id, level);
    const have = (s.skillProgress && s.skillProgress[id]) || 0;
    const add = Math.max(1, Math.round(frac * need.energy));
    const leveled = have + add >= need.energy;
    return {
      state: { ...s, skills: leveled ? { ...s.skills, [id]: level + 1 } : s.skills, skillProgress: { ...s.skillProgress, [id]: leveled ? 0 : have + add } },
      pts: add,
      leveled,
      level: leveled ? level + 1 : level,
    };
  };

  const FX_NAMES = {};
  // Применяет итог: деньги, энергию, болезнь, опыт, продолжение. Деньги не уходят ниже нуля.
  function applyOutcome(s, o, cost, defTitle) {
    const gain = o.cash ? kMoney(s, o.cash) : 0;
    const before = s.cash;
    // Потери от ситуации не отбирают деньги на счета ближайшего дня: банкротом человека делает не случай, а его решения.
    // Плата за выбранный вариант (cost) игрок уже согласился отдать, поэтому она в это ограничение не входит.
    const afterCost = s.cash - cost;
    const floor = Math.min(afterCost, L.forecast(s).total);
    let st = { ...s, cash: Math.max(floor, afterCost + gain) };
    const net = st.cash - before;
    if (cost > 0) st.stats = { ...st.stats, spent: st.stats.spent + cost };
    const eDelta = o.energy ? Math.round(o.energy * s.energyMax) : 0;
    st.energy = U.clamp(s.energy + eDelta, 0, Math.round(s.energyMax * 1.25));
    const xp = [];
    for (const id of Object.keys(o.xp || {})) {
      const r = L.addSkillPoints(st, id, o.xp[id]);
      st = r.state;
      xp.push({ id, name: C().skills.find((x) => x.id === id).name, pts: r.pts, leveled: r.leveled, level: r.level });
    }
    let follow = null;
    if (o.next) {
      st = { ...st, later: (st.later || []).concat([{ id: o.next.id, due: s.day + o.next.days }]) };
      follow = { id: o.next.id, days: o.next.days, title: CH[o.next.id].title };
    }
    return { state: st, result: { title: defTitle, text: o.text, cash: net, energy: st.energy - s.energy, xp, follow } };
  }

  function pickOutcome(list, rnd) {
    const total = list.reduce((a, x) => a + x.w, 0);
    let x = rnd() * total;
    for (const o of list) {
      x -= o.w;
      if (x < 0) return o;
    }
    return list[list.length - 1];
  }

  // Начало ситуации: событие переходит в ожидание выбора игрока
  L.startChoice = (s, id) => ({ ...s, choice: { id, day: s.day } });

  // Игрок выбрал вариант. Вариант может стоить денег заранее.
  L.resolveChoice = function (s, index) {
    if (!s.choice) return { ok: false, reason: 'none', state: s };
    const def = CH[s.choice.id];
    const o = def && def.options && def.options[index];
    if (!o) return { ok: false, reason: 'bad-index', state: s };
    const cost = L.optionCost(s, o);
    if (cost > s.cash) return { ok: false, reason: 'no-cash', state: s, price: cost };
    let seed = s.rng >>> 0;
    const rnd = () => {
      const r = L.nextRand(seed);
      seed = r.seed;
      return r.value;
    };
    const outcome = pickOutcome(o.outcomes, rnd);
    const a = applyOutcome({ ...s, choice: null }, outcome, cost, def.title);
    a.state.rng = seed;
    a.state.today = { ...a.state.today, choice: (a.state.today.choice || 0) + (a.state.cash - s.cash) }; // итог ситуации идёт в итог дня
    a.state.lastChoice = { ...a.result, option: o.label, day: s.day };
    a.result.option = o.label;
    a.result.paid = cost;
    return { ok: true, state: a.state, result: a.result };
  };

  // Если игрок завершил день, не ответив, берём первый бесплатный вариант
  L.defaultOptionIndex = (def) => {
    const i = def.options.findIndex((o) => !o.cost);
    return i >= 0 ? i : def.options.length - 1;
  };

  // Продолжение истории, срок которого пришёл. Возвращает { state, ev } для отчёта дня или { state, choice }.
  L.takeFollowUp = function (s, rnd) {
    const later = s.later || [];
    const i = later.findIndex((x) => x.due <= s.day);
    if (i < 0) return null;
    const f = later[i];
    const def = CH[f.id];
    const rest = later.filter((_, k) => k !== i);
    let st = { ...s, later: rest };
    if (!def) return { state: st, ev: null };
    if (def.options) return { state: L.startChoice(st, f.id), choice: { id: f.id, title: def.title, quest: !!def.quest } };
    const a = applyOutcome(st, pickOutcome(def.outcomes, rnd), 0, def.title);
    return { state: a.state, ev: { id: f.id, title: def.title, text: a.result.text, cash: a.result.cash, energy: a.result.energy, xp: a.result.xp, quest: true } };
  };


  // s: состояние после оплаты счетов, day: день, который только что закончился,
  // rnd: функция случайных чисел, ctx: { earned } заработок за этот день
  L.rollEvent = function (s, day, rnd, ctx) {
    const c = C();
    ctx = ctx || {};
    if (day <= c.eventGraceDays) return null;
    if (rnd() >= c.eventChancePerDay) return null;
    const pool = c.events.filter((e) => day >= (e.minDay || 0) && DEFS[e.id] && DEFS[e.id].eligible(s, ctx)).map((e) => ({ id: e.id, weight: e.weight, auto: true }));
    for (const id of Object.keys(CH)) {
      const d = CH[id];
      if (d.follow || !d.weight || day < (d.minDay || 0) || (d.when && !d.when(s))) continue;
      pool.push({ id, weight: d.weight * c.choice.weightScale, auto: false });
    }
    if (!pool.length) return null;
    const w = (e) => e.weight * (e.id === 'illness' ? L.foodOf(s).sickMult * (1 - C().perks.enduranceSick * (L.skillLevel(s, 'endurance') - 1)) : 1); // от еды зависит шанс простуды
    const total = pool.reduce((a, e) => a + w(e), 0);
    let x = rnd() * total;
    let chosen = pool[pool.length - 1];
    for (const e of pool) {
      x -= w(e);
      if (x < 0) { chosen = e; break; }
    }
    if (!chosen.auto) return { id: chosen.id, choice: true, title: CH[chosen.id].title, quest: !!CH[chosen.id].quest };
    return Object.assign({ id: chosen.id }, DEFS[chosen.id].apply(s, rnd, ctx));
  };
})(typeof window !== 'undefined' ? window : globalThis);
