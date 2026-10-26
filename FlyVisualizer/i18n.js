// Ukrainian source strings are the fallback; English needs no runtime dependency.
export const english = {
  'Апаратне прискорення WebGL2 недоступне.': 'WebGL2 hardware acceleration is unavailable.',
  'ПОМИЛКА GPU': 'GPU ERROR',
  'ЯДРО ПРАЦЮЄ · GPU': 'CORE RUNNING · GPU',
  'Відгук на імпульс': 'Pulse response',
  'Спостерігаємо…': 'Observing…',
  'Нейрон не спрацював': 'Neuron did not fire',
  'Відгук записано': 'Response recorded',
  'Внесок вибраного нейрона відокремлено; спрацювання сусідів можуть мати й інші причини.': 'The selected neuron’s contribution is isolated; neighbors may also fire for other reasons.',
  '{0} синапсів · {1}': '{0} synapses · {1}',
  'Спрацювання не зафіксовано': 'No firing observed',
  'Спрацювання після сигналу': 'Firing observed after signal delivery',
  'Поріг': 'Threshold',
  '800 мс': '800 ms',
  'Збудження після тестового імпульсу': 'Excitation following a test pulse',
  '+ підсилення': '+ excitation',
  '− гальмування': '− inhibition',
  '↯ спрацювання': '↯ firing',
  'Вихідних зв’язків немає.': 'No outgoing connections.',
  'Нейронна реакція уникнення': 'Neural avoidance response',
  'Очікування нейронного виходу': 'Waiting for neural output',
  'Сигнал цілі ↗': 'Target signal ↗',
  'Показати нейрон, з якого читається сигнал цілі': 'Show the neuron contributing to the target readout',
  '{0} px · обрано за нейронною відповіддю': '{0} px · selected from the neural response',
  'Про модель': 'About the model',
  'Два поля 8 × 9: близьке вгорі, далеке внизу. ON/OFF — поява й зникнення світла. Сенсорні відповідності, запах і винагорода модельні. Кадри обробляються локально без збереження.': 'Two 8 × 9 fields: near at the top, far at the bottom. ON/OFF shows light onset and offset. Sensory mapping, smell and reward are simulated. Frames are processed locally without storage.',
  '{0}% · {1} нейронів': '{0}% · {1} neurons',
  '⊕ Курсор': '⊕ Cursor',
  'Курсор': 'Cursor',
  'Цікавість': 'Curiosity',
  'Винагорода': 'Reward',
  'Небезпека': 'Danger',
  'Курсор має умовний запах і модельну винагороду. Непорожній видимий кошик приваблює сильніше; вміст файлів не читається.': 'The cursor has a virtual odor and model reward. A visible nonempty bin is more attractive; file contents are not read.',
  'Активні входи: зір {0} · нюх {1} · контакт {2} · PAM/PPL1 {3}': 'Active inputs: vision {0} · smell {1} · contact {2} · PAM/PPL1 {3}',
  'Цікавість: кружляння біля курсора': 'Curiosity: circling the cursor',
  'Два ока': 'Two eyes',
  'Канали зору': 'Visual channels',
  'Світло': 'Light',
  'ON · світлішає': 'ON · brighter',
  'OFF · темнішає': 'OFF · darker',
  'Ліве': 'Left',
  'Праве': 'Right',
  'Ліве око': 'Left eye',
  'Праве око': 'Right eye',
  'Оберіть ділянку ока.': 'Select an eye region.',
  'Нейрон у 3D': 'Neuron in 3D',
  'Ближче вгорі, далі внизу. Поля повертаються разом із мушкою. Просторовий адаптер, не точна ретинотопія.': 'Near at the top, far at the bottom. Fields turn with the fly. Spatial adapter, not measured retinotopy.',
  'Світло {0}% · ON {1}% · OFF {2}% · входів {3}': 'Light {0}% · ON {1}% · OFF {2}% · inputs {3}',
  'Зір — два поля 8 × 9 з каналами ON/OFF. Зміни зображення, курсор і геометрія опор подаються в модель. Низхідна нейронна активність впливає на рух; адаптер задає посадку, повзання й втечу.': 'Vision uses two 8 × 9 fields with ON/OFF channels. Image changes, the cursor and surface geometry feed the model. Descending neural activity affects movement; the adapter controls landing, crawling and escape.',
  'Кошик непорожній: сильніше умовне джерело запаху.':'Nonempty bin: a stronger virtual odor source.',
  'Кошик порожній: слабкий умовний запах.':'Empty bin: a weak virtual odor.',
  'Заповненість кошика невідома.':'Bin fullness is unknown.',
  'Під’єднати програму': 'Connect program',
  'Від’єднати програму': 'Disconnect program',
  'Мова': 'Language',
  'Мозок': 'Brain',
  'Десктопна мушка': 'Desktop fly',
  'З’єднання…': 'Connecting…',
  'Ⅱ Пауза мозку': 'Ⅱ Pause brain',
  'Знайти нейрон': 'Find a neuron',
  'Усі групи': 'All groups',
  'Вигляд і дані': 'View and data',
  'нейронів': 'neurons',
  'синапсів': 'synapses',
  'Видимість анатомії': 'Anatomy visibility',
  'Тривалість хвилі, с': 'Wave duration, s',
  'Завантаження анатомії…': 'Loading anatomy…',
  'Зум поступово відкриває детальні гілки. Хвилі показані сповільнено; їхня швидкість умовна.':
    'Zoom progressively reveals detailed branches. Waves are slowed down; their speed is illustrative.',
  'Групи нейронів': 'Neuron groups',
  'FAFB v783 · модель LIF, крок 10 мс. Параметри й сенсорні адаптери умовні. Анатомія не визначає функцію кожного зв’язку.':
    "FAFB v783 · LIF model, 10 ms step. Parameters and sensory adapters are engineered. Anatomy does not determine each connection's function.",
  'Керування': 'Controls',
  'Shift або ПКМ — перенос · F — наблизити нейрон · Home — увесь мозок · Esc — зняти вибір.':
    'Shift or right-drag: pan · F: fit neuron · Home: fit brain · Esc: deselect.',
  'Завантаження 3D-мозку…': 'Loading 3D brain…',
  'Імпульси': 'Impulses',
  'Анатомія': 'Anatomy',
  'Коло вибраного нейрона': 'Selected neuron circuit',
  'Завантаження…': 'Loading…',
  'Відростки': 'Neurites',
  'Вибраний нейрон': 'Selected neuron',
  'Увесь мозок ↗': 'Whole brain ↗',
  'Тягніть — обертання · Колесо — наближення': 'Drag to rotate · Scroll to zoom',
  'Анатомія реальна · активність моделі': 'Real anatomy · simulated activity',
  'Активність груп · Гц моделі': 'Group activity · model Hz',
  'Сенсорні': 'Sensory',
  'Зорові': 'Visual',
  'Центральні': 'Central',
  'Низхідні': 'Descending',
  'імпульсів / крок': 'spikes / step',
  'НЕЙРОН': 'NEURON',
  'Виберіть нейрон': 'Select a neuron',
  'Клікніть відросток у мозку або знайдіть нейрон за назвою.':
    'Click a neurite in the brain or search for a neuron.',
  'Наблизити': 'Focus',
  'Тестовий імпульс': 'Test impulse',
  'Що відбувається': 'Current state',
  'Збудження': 'Excitation',
  '0% порогу': '0% of threshold',
  'Куди передається сигнал': 'Where the signal goes',
  'Вихідні': 'Outgoing',
  'Вхідні': 'Incoming',
  'Дані нейрона': 'Neuron data',
  'У FlyWire Codex ↗': 'Open in FlyWire Codex ↗',
  'Світ очима мушки': "The fly's view",
  'Оберіть місце на карті й дізнайтеся, що воно для неї означає.':
    'Select a place on the map to inspect how the fly perceives it.',
  'Мушка не під’єднана': 'Fly disconnected',
  'Локальні сенсори': 'Local sensors',
  'Опори': 'Supports',
  'Зір': 'Vision',
  'Зміни': 'Motion',
  'Зупинити кадр': 'Freeze map',
  'Очікування даних': 'Waiting for data',
  '➤ Мушка': '➤ Fly',
  '□ Ціль': '□ Target',
  'Слід — останні 6 секунд': 'Trail: last 6 seconds',
  'Що за ціль?': 'Inspect target',
  'Оберіть мушку або опору': 'Select the fly or a support',
  'Клікніть місце на карті.': 'Click a place on the map.',
  'Як це працює': 'How it works',
  'Зір — це карта яскравості 16 × 9. Зміни зображення, курсор і геометрія опор подаються в модель. Низхідна нейронна активність впливає на рух; адаптер задає посадку, повзання й втечу.':
    'Vision is a 16 × 9 luminance map. Image changes, the cursor and support geometry feed the model. Descending activity affects movement; an adapter controls landing, crawling and escape.',
  'Реальна анатомія, умовні фізіологія й сенсорні відповідності. Це не запис роботи живої мушки. Кадри аналізуються локально, без OCR і збереження зображень.':
    'Real anatomy with engineered physiology and sensory mappings. This is not a recording of a living fly. Frames are analyzed locally without OCR or image storage.',
  'Нейронний вихід': 'Neural output',
  'Розділи': 'Sections',
  'Тип або ID нейрона': 'Neuron type or ID',
  'Пошук нейрона': 'Search neurons',
  'Група нейронів': 'Neuron group',
  '3D мозок: перетягування обертає, Shift переносить, колесо наближає, клік вибирає':
    '3D brain: drag to rotate, Shift-drag to pan, scroll to zoom, click to select',
  'Режим відображення мозку': 'Brain display mode',
  'Початковий ракурс · Home': 'Reset view · Home',
  'Кількість імпульсів мережі в часі': 'Network spike count over time',
  'Зняти вибір · Escape': 'Deselect · Escape',
  'Зняти вибір нейрона': 'Deselect neuron',
  'Наблизити нейрон · F': 'Fit neuron · F',
  'Подати тестовий імпульс моделі': 'Inject a test impulse into the model',
  'Збудження відносно порогу імпульсу': 'Excitation relative to the firing threshold',
  'Шари карти': 'Map layers',
  'Інтерактивна карта мушки: клік обирає місце, стрілки перемикають об’єкти':
    'Interactive fly map: click to select a place, arrow keys to cycle objects',
  'Звідки надходить сигнал': 'Where the signal comes from',
  'Нейрон': 'Neuron',
  ' синапсів': ' synapses',
  'Ділянка {0}': 'Region {0}',
  'Клік у мозку або пошук за типом / Root ID': 'Click in the brain or search by type / Root ID',
  'Реальна анатомія та зв’язки. Активність генерує модель.':
    'Real anatomy and connectivity. Activity is generated by the model.',
  'Оновлення…': 'Updating…',
  ' · Деталі ↓': ' · Details ↓',
  'ліва півкуля': 'left hemisphere',
  'права півкуля': 'right hemisphere',
  'Група': 'Group',
  'Клас': 'Class',
  'Півкуля': 'Hemisphere',
  'не визначена': 'unspecified',
  'Медіатор': 'Transmitter',
  'невідомий': 'unknown',
  'Вхідних записів': 'Incoming records',
  'Вихідних записів': 'Outgoing records',
  'Вихідних записів: {0}; вхідних: {1}. Більше синапсів — більший внесок у моделі. {2}Анатомія не визначає функцію кожного зв’язку.':
    "Outgoing records: {0}; incoming: {1}. More synapses increase the contribution in this model. {2}Anatomy does not determine each connection's function.",
  'Гальмівний знак — припущення моделі. ': 'The inhibitory sign is a model assumption. ',
  'Детальна морфологія цього нейрона ще не підготовлена.':
    'Detailed morphology is not available for this neuron.',
  'Не вдалося завантажити нейрон: ': 'Could not load neuron: ',
  'ліва': 'left',
  'права': 'right',
  'Пошук: ': 'Search: ',
  'Мушка прихлопнута': 'Fly swatted',
  'Мушка на паузі': 'Fly paused',
  'Мушка під’єднана': 'Fly connected',
  'Запустіть Start-FlyWire.cmd': 'Run Start-FlyWire.cmd',
  'ЯДРО НА ПАУЗІ': 'CORE PAUSED',
  'ЯДРО ПРАЦЮЄ': 'CORE RUNNING',
  '▷ Продовжити': '▷ Resume',
  'Ⅱ Пауза': 'Ⅱ Pause',
  ' ms / крок': ' ms / step',
  'Немає зв’язку з моделлю · перевірте локальний сервер':
    'Model disconnected · check the local server',
  'НЕМАЄ ЗВ’ЯЗКУ З ЯДРОМ': 'CORE DISCONNECTED',
  'Запустіть Start-FlyWire.cmd та відкрийте http://127.0.0.1:4187. Live-мозку потрібен локальний сервер.':
    'Run Start-FlyWire.cmd and open http://127.0.0.1:4187. The simulation requires the local server.',
  'Повний FAFB v783 · усі нейрони в симуляції': 'Full FAFB v783 · all neurons simulated',
  'Подано тестовий сигнал → ': 'Test impulse injected → ',
  'нейрон': 'neuron',
  'Завантаження скелетів усіх нейронів…': 'Loading neuron skeletons…',
  'Реальні відростки всього мозку · оглядовий LOD': 'Whole-brain neurites · overview LOD',
  'Морфологія недоступна: ': 'Morphology unavailable: ',
  'Не вдалося завантажити 3D-структуру': 'Could not load the 3D structure',
  'Наразі реальні anchor-точки; архів морфології ще готується.':
    'Showing real anchor points; morphology is not prepared yet.',
  'Зорові проєкційні': 'Visual projection',
  'Зорові відцентрові': 'Visual centrifugal',
  'Нейроендокринні': 'Neuroendocrine',
  'Моторні': 'Motor',
  'Висхідні': 'Ascending',
  'Імпульс': 'Spike',
  'Поріг досягнуто — нейрон спрацював.': 'The threshold was reached; the neuron fired.',
  'Відновлюється': 'Refractory',
  'Коротка пауза після імпульсу.': 'A short recovery period after a spike.',
  'Гальмування': 'Inhibition',
  'Вхідний струм знижує збудження.': 'Input current reduces excitation.',
  'Накопичує сигнал': 'Integrating input',
  'Вхідний струм підвищує збудження.': 'Input current increases excitation.',
  'Очікує': 'Idle',
  'Збудження недостатньо для імпульсу.': 'Excitation is below the firing threshold.',
  '% порогу': '% of threshold',
  ' моделі': ' in the model',
  'підсилює': 'excites',
  'стримує': 'inhibits',
  'Недавні пресинаптичні внески': 'Recent presynaptic contributions',
  'V {0} / поріг {1} · струм {2} · крок {3}': 'V {0} / threshold {1} · current {2} · step {3}',
  'Зміна зображення': 'Image change',
  'Курсор поруч': 'Cursor nearby',
  'Край екрана': 'Screen edge',
  'Посадка': 'Landing',
  'Умовний нюх': 'Virtual smell',
  'Повзання': 'Crawling',
  'Зліт': 'Takeoff',
  'Дослідження': 'Exploration',
  'Модель на паузі': 'Model paused',
  'Найсильніший потік: ': 'Strongest flow: ',
  'Немає помітного потоку між групами': 'No significant flow between groups',
  'Потік моделі: ': 'Model flow: ',
  'Очікування сенсорного входу': 'Waiting for sensory input',
  'Виберіть нейрон для перегляду кола': 'Select a neuron to inspect its circuit',
  'Нейронне коло · відростки та синапси': 'Neural circuit · neurites and synapses',
  'Деталізація поблизу · ': 'Nearby detail · ',
  ' нейронів': ' neurons',
  'Увесь мозок · наблизьте, щоб побачити гілки': 'Whole brain · zoom in to reveal branches',
  ' недавніх': ' recent',
  'Кошик': 'Recycle bin',
  'Край вікна': 'Window edge',
  'Лінія зображення': 'Image line',
  'Поверхня': 'Surface',
  'Місце для посадки': 'Landing site',
  'Точка польоту': 'Waypoint',
  'Опора': 'Support',
  'Мушка': 'Fly',
  'Поточна ціль': 'Current target',
  'Повернути наживо': 'Resume live map',
  'Політ': 'Flying',
  'Огляд': 'Inspecting',
  'Досліджує опору': 'Exploring a support',
  'Втеча': 'Escaping',
  'Очікування': 'Waiting',
  'Ділянка зору': 'Visual patch',
  'Яскравість {0}% · зміна {1}%. Мушка отримує ознаки, а не текст екрана.':
    'Brightness {0}% · change {1}%. The fly receives features, not screen text.',
  'Цілі поки немає': 'No target yet',
  'Опора більше не видима': 'Support no longer visible',
  'Оберіть інше місце на карті.': 'Select another place on the map.',
  'Прихлопнута': 'Swatted',
  'Пауза': 'Paused',
  'Нова мушка з’явиться через 10–25 секунд.': 'A new fly will appear in 10–25 seconds.',
  'Зупинилася на опорі й склала крила.': 'Stopped on a support with its wings folded.',
  'Умовний нюх — модельний вхід, а не запах екрана.':
    'Virtual smell is a model input, not a screen odor.',
  'Рухається вздовж опори; на кінці лінії розвернеться.':
    'Crawls along a support and turns at its end.',
  'Сповільнюється та вирівнює лапки з опорою.': 'Slows down and aligns its feet with the support.',
  'Розкриває крила й відривається від поверхні.': 'Unfolds its wings and leaves the surface.',
  'Очікування сенсорного потоку': 'Waiting for sensor data',
  'Ціль: ': 'Target: ',
  '{0} px від мушки · вибір враховує новизну місця, відстань і курсор.':
    '{0} px from the fly · selection considers novelty, distance and the cursor.',
  'Позначена опора кошика: на неї можна сісти й дослідити.':
    'A marked bin support for landing and exploration.',
  'Кандидат на посадку з геометрії вікна.': 'A landing candidate derived from window geometry.',
  'Контрастна горизонтальна лінія. Це не розпізнаний текст.':
    'A contrasting horizontal line, not recognized text.',
  'Горизонтальний кандидат на посадку.': 'A horizontal landing candidate.',
  'Кандидат на місце посадки.': 'A candidate landing site.',
  'Кандидат, виявлений локальними сенсорами.': 'A candidate detected by local sensors.',
  'Курсор {0}% · зміни {1}%': 'Cursor {0}% · image change {1}%',
  'Кадр зупинено · мушка рухається далі': 'Map frozen · fly still moving',
  'Наживо': 'Live',
  'Немає сенсорного потоку': 'No sensor data',
  'Під’єднайте мушку': 'Connect the fly',
  'Завантаження синапсів…': 'Loading synapses…',
  ' синаптичних контактів': ' synaptic contacts',
  ' · показано ': ' · shown ',
  'Реальні pre/post координати. У режимі кола — детальні гілки восьми найсильніших сусідів. Аксони й дендрити окремо не анотовані.':
    'Real pre/post coordinates. Circuit mode shows detailed branches of eight strongest neighbors. Axons and dendrites are not annotated separately.',
  'Синапси недоступні: ': 'Synapses unavailable: ',
  'Потрібен браузер із WebGL2.': 'A browser with WebGL2 is required.',
  ' · кеш анатомії': ' · anatomy cache',
  'Неповні дані морфології': 'Incomplete morphology data',
  'Обхід краю екрана': 'Avoiding the screen edge',
  'Політ до наступної опори': 'Flying to the next support',
  'Гальмування й точна посадка': 'Slowing down for a precise landing',
  'Підготовка до зльоту': 'Preparing for takeoff',
  'Зліт із поверхні': 'Taking off from a surface',
  'Переляк: зміна зображення': 'Startled by an image change',
  'Уникнення курсора': 'Avoiding the cursor',
  'Крила складені · огляд': 'Wings folded · inspecting',
  'Дослідження поверхні · умовний нюх': 'Exploring a surface · virtual smell',
  'Крила складені · повзання вздовж опори': 'Wings folded · crawling along a support',
  'Очікування сенсорів': 'Waiting for sensors',
  'Пауза мушки': 'Fly paused',
  'Немає свіжих сенсорів': 'No recent sensor data'
};

let language = 'uk';
const reverse = new Map(Object.entries(english).map(([key, value]) => [value, key]));
const prefixes = Object.entries(english).filter(([key]) => key.endsWith(': '));
export const getLanguage = () => language;
export function setLanguage(value) {
  language = value === 'en' ? 'en' : 'uk';
}
export function t(key, ...values) {
  const text = language === 'en' && Object.hasOwn(english, key) ? english[key] : key;
  return text.replace(/\{(\d+)\}/g, (token, index) =>
    values[index] == null ? token : String(values[index])
  );
}

// Exact text-node translation preserves nested controls, event handlers and camera state.
export function translateDocument(root = document) {
  root.documentElement.lang = language;
  const translate = (text) => {
    const original = text.trim();
    const key = original.replace(/\s+/g, ' ');
    const source = Object.hasOwn(english, key) ? key : reverse.get(key);
    if (source != null) return text.replace(original, () => t(source));
    for (const [source, translated] of prefixes) {
      const prefix = text.startsWith(source)
        ? source
        : text.startsWith(translated)
          ? translated
          : null;
      if (prefix) return t(source) + text.slice(prefix.length);
    }
    return text;
  };
  const walker = root.createTreeWalker(root.body, 4);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (!['SCRIPT', 'STYLE'].includes(node.parentElement?.tagName))
      node.nodeValue = translate(node.nodeValue);
  }
  for (const element of root.querySelectorAll('[title],[aria-label],[placeholder]')) {
    for (const name of ['title', 'aria-label', 'placeholder']) {
      if (element.hasAttribute(name))
        element.setAttribute(name, translate(element.getAttribute(name)));
    }
  }
}

export function installLanguageSwitch() {
  try {
    setLanguage(localStorage.getItem('flywire.language'));
  } catch {
    /* Storage may be disabled. */
  }
  const select = document.getElementById('language');
  select.value = language;
  translateDocument();
  select.onchange = () => {
    setLanguage(select.value);
    try {
      localStorage.setItem('flywire.language', language);
    } catch {
      /* Keep the session preference. */
    }
    translateDocument();
    window.dispatchEvent(new Event('flywire-languagechange'));
  };
}
