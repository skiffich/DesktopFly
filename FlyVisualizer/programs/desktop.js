import { t } from '../i18n.js';
import { strongestFlow } from '../neural-labels.js';
export const placeName = (kind) =>
  ({
    bin: t('Кошик'),
    window: t('Край вікна'),
    'visual-line': t('Лінія зображення'),
    surface: t('Поверхня'),
    shelter: t('Місце для посадки'),
    waypoint: t('Точка польоту'),
    cursor: t('Курсор')
  })[kind] || t('Опора');
let panel;
let eyeCell = 0;
const $ = (id) => panel.querySelector('#' + id);
let latest = null,
  frozen = null,
  trail = [],
  frozenTrail = [],
  selection = { kind: 'fly', key: 'fly' },
  layers = { surfaces: true, vision: false, motion: false },
  boundsKey = '';
export function mapPoint(point, bounds, width, height) {
  const dx = bounds.right - bounds.left,
    dy = bounds.bottom - bounds.top;
  if (!(dx > 0 && dy > 0 && width > 0 && height > 0)) throw Error('Invalid map bounds');
  return { x: ((point.x - bounds.left) / dx) * width, y: ((point.y - bounds.top) / dy) * height };
}
const placeKey = (p) => `${p.kind}:${Math.round(p.x / 24)}:${Math.round(p.y / 16)}`;
export function observations(state) {
  const d = state?.desktop;
  if (!d?.connected || !d.bounds) return [];
  const items = [{ kind: 'fly', key: 'fly', label: t('Мушка'), x: d.x, y: d.y }];
  if (state.action.goal)
    items.push({ ...state.action.goal, kind: 'goal', key: 'goal', label: t('Поточна ціль') });
  for (const p of d.places || []) items.push({ ...p, key: placeKey(p), label: placeName(p.kind) });
  return items;
}
export function pickObservation(state, x, y, width, height, surfaces = true) {
  const b = state.desktop.bounds,
    items = observations(state);
  let best = null,
    distance = 14;
  for (const item of items) {
    if (!surfaces && !['fly', 'goal'].includes(item.kind)) continue;
    const p = mapPoint(item, b, width, height);
    let d = Math.hypot(x - p.x, y - p.y);
    if (item.x1 != null && item.x2 != null && item.kind !== 'goal') {
      const a = mapPoint({ x: item.x1, y: item.y }, b, width, height),
        z = mapPoint({ x: item.x2, y: item.y }, b, width, height);
      d = Math.hypot(x - Math.max(a.x, Math.min(z.x, x)), y - p.y);
    }
    if (d < distance) {
      distance = d;
      best = item;
    }
  }
  return best;
}
function installMap() {
  window.addEventListener('flywire-languagechange', draw);
  $('freezeMap').onclick = () => {
    if (!latest) return;
    frozen = frozen ? null : latest;
    frozenTrail = trail.slice();
    $('freezeMap').setAttribute('aria-pressed', !!frozen);
    $('freezeMap').textContent = frozen ? t('Повернути наживо') : t('Зупинити кадр');
    draw();
  };
  for (const button of panel.querySelectorAll('[data-map-layer]'))
    button.onclick = () => {
      const key = button.dataset.mapLayer;
      layers[key] = !layers[key];
      button.setAttribute('aria-pressed', layers[key]);
      draw();
    };
  const canvas = $('desktopMap');
  canvas.onclick = (e) => {
    const state = frozen || latest;
    if (!state?.desktop.connected) return;
    const rect = canvas.getBoundingClientRect(),
      x = ((e.clientX - rect.left) / rect.width) * canvas.width,
      y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    selection = pickObservation(state, x, y, canvas.width, canvas.height, layers.surfaces) || {
      kind: 'patch',
      key: 'patch',
      column: Math.max(0, Math.min(15, Math.floor((x / canvas.width) * 16))),
      row: Math.max(0, Math.min(8, Math.floor((y / canvas.height) * 9)))
    };
    draw();
  };
  canvas.onkeydown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      selection = { kind: 'fly', key: 'fly' };
      draw();
      return;
    }
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const items = observations(frozen || latest).filter(
      (item) => layers.surfaces || ['fly', 'goal'].includes(item.kind)
    );
    if (!items.length) return;
    const index = items.findIndex((item) => item.key === selection.key),
      step = ['ArrowLeft', 'ArrowUp'].includes(e.key) ? -1 : 1;
    selection = items[(index + step + items.length) % items.length];
    draw();
  };
  $('inspectTarget').onclick = () => {
    selection = { kind: 'goal', key: 'goal' };
    draw();
  };
}
function updateMap(state) {
  latest = state;
  const d = state.desktop;
  if (d.connected && d.bounds) {
    const key = JSON.stringify(d.bounds);
    if (key !== boundsKey) {
      trail = [];
      boundsKey = key;
    }
    if (trail.at(-1)?.time !== state.wallTime) trail.push({ x: d.x, y: d.y, time: state.wallTime });
    trail = trail.filter((p) => state.wallTime - p.time < 6000).slice(-100);
  }
  draw();
}
function explain(state) {
  const d = state.desktop,
    items = observations(state),
    item = items.find((p) => p.key === selection.key),
    mode = state.action.mode;
  const modes = {
    fly: t('Політ'),
    approach: t('Посадка'),
    idle: t('Огляд'),
    sniff: t('Досліджує опору'),
    crawl: t('Повзання'),
    takeoff: t('Зліт'),
    flee: t('Втеча'),
    offline: t('Очікування')
  };
  if (selection.kind === 'patch') {
    const index = selection.row * 16 + selection.column;
    return {
      title: t('Ділянка зору'),
      detail: t(
        'Яскравість {0}% · зміна {1}%. Мушка отримує ознаки, а не текст екрана.',
        Math.round((d.retina?.[index] || 0) * 100),
        Math.round((d.motion?.[index] || 0) * 100)
      )
    };
  }
  if (!item)
    return {
      title: selection.kind === 'goal' ? t('Цілі поки немає') : t('Опора більше не видима'),
      detail: t('Оберіть інше місце на карті.')
    };
  if (item.kind === 'fly')
    return {
      title: d.dead
        ? t('Прихлопнута')
        : d.paused || state.paused
          ? t('Пауза')
          : modes[mode] || t('Мушка'),
      detail: d.dead
        ? t('Нова мушка з’явиться через 10–25 секунд.')
        : {
            idle: t('Зупинилася на опорі й склала крила.'),
            sniff: t('Умовний нюх — модельний вхід, а не запах екрана.'),
            crawl: t('Рухається вздовж опори; на кінці лінії розвернеться.'),
            approach: t('Сповільнюється та вирівнює лапки з опорою.'),
            takeoff: t('Розкриває крила й відривається від поверхні.')
          }[mode] ||
          t(state.action.reason || '') ||
          t('Очікування сенсорного потоку')
    };
  if (item.kind === 'goal') {
    const goal = state.action.goal,
      distance = Math.round(Math.hypot(goal.x - d.x, goal.y - d.y));
    return {
      title: t('Ціль: ') + placeName(goal.kind),
      detail: t('{0} px від мушки · вибір враховує новизну місця, відстань і курсор.', distance)
    };
  }
  if (item.kind === 'bin') return {
    title: placeName('bin'),
    detail: item.full === true ? t('Кошик непорожній: сильніше умовне джерело запаху.')
      : item.full === false ? t('Кошик порожній: слабкий умовний запах.')
      : t('Заповненість кошика невідома.')
  };
  const description = {
    bin: t('Позначена опора кошика: на неї можна сісти й дослідити.'),
    window: t('Кандидат на посадку з геометрії вікна.'),
    'visual-line': t('Контрастна горизонтальна лінія. Це не розпізнаний текст.'),
    surface: t('Горизонтальний кандидат на посадку.'),
    shelter: t('Кандидат на місце посадки.')
  };
  return {
    title: placeName(item.kind),
    detail: description[item.kind] || t('Кандидат, виявлений локальними сенсорами.')
  };
}
function draw() {
  const state = frozen || latest;
  if (!state) return;
  const d = state.desktop,
    canvas = $('desktopMap'),
    ctx = canvas.getContext('2d');
  $('freezeMap').disabled = !frozen && !d.connected;
  const encoding = state.encoding;
  $('perceptionStatus').textContent = encoding
    ? t(
        'Курсор {0}% · зміни {1}%',
        Math.round(encoding.cursorThreat * 100),
        Math.round(encoding.motionThreat * 100)
      )
    : '';
  $('desktopFlows').hidden = !!frozen;
  const badge = $('mapStatus');
  badge.textContent = frozen
    ? t('Кадр зупинено · мушка рухається далі')
    : d.connected
      ? t('Наживо')
      : t('Немає сенсорного потоку');
  badge.dataset.frozen = !!frozen;
  $('inspectTarget').disabled = !d.connected || !state.action.goal;
  if (!d.connected || !d.bounds) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    $('observationTitle').textContent = t('Під’єднайте мушку');
    $('observationDetail').textContent = t('Запустіть Start-FlyWire.cmd');
    return;
  }
  const b = d.bounds,
    ratio = (b.right - b.left) / (b.bottom - b.top),
    height = Math.max(1, Math.round(Math.min(600, 800 / ratio))),
    width = Math.max(1, Math.round(height * ratio));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  canvas.style.aspectRatio = `${canvas.width} / ${canvas.height}`;
  const w = canvas.width,
    h = canvas.height,
    p = (point) => mapPoint(point, b, w, h);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#0a151e';
  ctx.fillRect(0, 0, w, h);
  for (let row = 0; row < 9; row++)
    for (let col = 0; col < 16; col++) {
      const i = row * 16 + col;
      if (layers.vision) {
        const value = Math.round((d.retina?.[i] || 0) * 145);
        ctx.fillStyle = `rgb(${value * 0.7},${value},${value * 0.96})`;
        ctx.fillRect((col * w) / 16, (row * h) / 9, w / 16, h / 9);
      }
      if (layers.motion && (d.motion?.[i] || 0) > 0.025) {
        ctx.fillStyle = `rgba(239,158,91,${Math.min(0.8, d.motion[i] * 2)})`;
        ctx.fillRect((col * w) / 16, (row * h) / 9, w / 16, h / 9);
      }
    }
  ctx.strokeStyle = '#28434b55';
  ctx.lineWidth = 1;
  for (let i = 1; i < 16; i++) {
    ctx.beginPath();
    ctx.moveTo((i * w) / 16, 0);
    ctx.lineTo((i * w) / 16, h);
    ctx.stroke();
  }
  for (let i = 1; i < 9; i++) {
    ctx.beginPath();
    ctx.moveTo(0, (i * h) / 9);
    ctx.lineTo(w, (i * h) / 9);
    ctx.stroke();
  }
  if (layers.surfaces)
    for (const place of d.places || []) {
      const a = p({ x: place.x1 ?? place.x - 8, y: place.y }),
        z = p({ x: place.x2 ?? place.x + 8, y: place.y });
      ctx.strokeStyle =
        place.kind === 'bin' ? '#f4c27e' : place.kind === 'window' ? '#8dc6b4' : '#557f98';
      ctx.lineWidth = placeKey(place) === selection.key ? 5 : 2;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(z.x, z.y);
      ctx.stroke();
    }
  const path = frozen ? frozenTrail : trail;
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#91ddc275';
  ctx.beginPath();
  path.forEach((point, i) => {
    const v = p(point),
      prior = path[i - 1];
    if (!i || Math.hypot(point.x - prior.x, point.y - prior.y) > (b.right - b.left) * 0.3)
      ctx.moveTo(v.x, v.y);
    else ctx.lineTo(v.x, v.y);
  });
  ctx.stroke();
  const fly = p(d),
    goal = state.action.goal;
  if (Number.isFinite(d.cursorX) && Number.isFinite(d.cursorY)) {
    const cursor = p({x: d.cursorX, y: d.cursorY});
    ctx.strokeStyle = state.encoding?.fleeing ? '#f29182' : '#b8abef';
    ctx.beginPath();
    ctx.arc(cursor.x, cursor.y, 5, 0, Math.PI * 2);
    ctx.moveTo(cursor.x - 8, cursor.y);
    ctx.lineTo(cursor.x + 8, cursor.y);
    ctx.moveTo(cursor.x, cursor.y - 8);
    ctx.lineTo(cursor.x, cursor.y + 8);
    ctx.stroke();
  }
  if (goal) {
    const target = p(goal);
    ctx.strokeStyle = '#f1c886a0';
    ctx.setLineDash([5, 7]);
    ctx.beginPath();
    ctx.moveTo(fly.x, fly.y);
    ctx.lineTo(target.x, target.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = '#edc488';
    ctx.lineWidth = 2;
    ctx.strokeRect(target.x - 6, target.y - 6, 12, 12);
  }
  ctx.save();
  ctx.translate(fly.x, fly.y);
  ctx.rotate(state.action.heading || 0);
  ctx.fillStyle = '#bcf3dc';
  ctx.beginPath();
  ctx.moveTo(9, 0);
  ctx.lineTo(-5, -5);
  ctx.lineTo(-2, 0);
  ctx.lineTo(-5, 5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  if (selection.kind === 'patch') {
    ctx.strokeStyle = '#f3d08d';
    ctx.lineWidth = 2;
    ctx.strokeRect(
      (selection.column * w) / 16 + 1,
      (selection.row * h) / 9 + 1,
      w / 16 - 2,
      h / 9 - 2
    );
  } else {
    const selected = observations(state).find((item) => item.key === selection.key);
    if (selected) {
      const v = p(selected);
      ctx.strokeStyle = '#c8ede3';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(v.x, v.y, 13, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  const info = explain(state);
  if ($('observationTitle').textContent !== info.title)
    $('observationTitle').textContent = info.title;
  if ($('observationDetail').textContent !== info.detail)
    $('observationDetail').textContent = info.detail;
}

const eventLabels = {
  motion: 'Зміна зображення',
  cursor: 'Курсор поруч',
  wall: 'Край екрана',
  land: 'Посадка',
  sniff: 'Умовний нюх',
  crawl: 'Повзання',
  takeoff: 'Зліт',
  explore: 'Дослідження'
};

function drawEyes(state) {
  const d = state?.desktop, channel = $('eyeMode').value;
  const values = d?.connected ? d[channel] : null;
  for (const [eye, id] of ['leftEye', 'rightEye'].entries()) {
    const ctx = $(id).getContext('2d');
    ctx.clearRect(0, 0, 160, 180);
    for (let i = 0; i < 72; i++) {
      const cell = eye * 72 + i, v = values?.[cell] ?? 0;
      ctx.fillStyle = channel === 'eyes'
        ? `rgb(${Math.round(v * 200)},${Math.round(v * 235)},${Math.round(v * 245)})`
        : channel === 'lightOn' ? `rgba(80,230,180,${.06 + v * .94})` : `rgba(255,160,100,${.06 + v * .94})`;
      ctx.fillRect(i % 8 * 20 + 1, Math.floor(i / 8) * 20 + 1, 18, 18);
      if (cell === eyeCell) {
        ctx.strokeStyle = '#f3d08d';
        ctx.strokeRect(i % 8 * 20 + .5, Math.floor(i / 8) * 20 + .5, 19, 19);
      }
      if (cell === state?.encoding?.cursorCell && d?.connected) {
        ctx.fillStyle = '#c2aaff';
        ctx.beginPath();
        ctx.arc(i % 8 * 20 + 10, Math.floor(i / 8) * 20 + 10, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  const pool = d?.connected ? d.retinalCells?.[eyeCell] : null;
  $('eyeNeuron').disabled = !pool?.neurons.length;
  $('eyeReading').textContent = values
    ? t('Світло {0}% · ON {1}% · OFF {2}% · входів {3}',
        Math.round((d.eyes?.[eyeCell] ?? 0) * 100), Math.round((d.lightOn?.[eyeCell] ?? 0) * 100),
        Math.round((d.lightOff?.[eyeCell] ?? 0) * 100), pool?.count ?? 0)
    : t('Очікування даних');
}
export const desktopProgram = {
  id: 'desktop',
  label: 'NeuroFly',
  async mount(root, { control, notice, showNeuron }) {
    const response = await fetch('/programs/desktop.html');
    if (!response.ok) throw Error('Desktop interface: HTTP ' + response.status);
    root.innerHTML = await response.text();
    panel = root;
    let connected = false;
    $('connectDesktop').onclick = async () => {
      $('connectDesktop').disabled = true;
      try {
        await control('program', { id: connected ? null : 'desktop' });
      } catch (error) {
        notice(error.message);
      } finally {
        $('connectDesktop').disabled = false;
      }
    };
    installMap();
    $('eyeMode').onchange = () => drawEyes(frozen || latest);
    for (const [eye, id] of ['leftEye', 'rightEye'].entries()) {
      const canvas = $(id);
      canvas.onclick = (event) => {
        const r = canvas.getBoundingClientRect();
        eyeCell = eye * 72 + Math.min(8, Math.max(0, Math.floor((event.clientY - r.top) / r.height * 9))) * 8
          + Math.min(7, Math.max(0, Math.floor((event.clientX - r.left) / r.width * 8)));
        drawEyes(frozen || latest);
      };
      canvas.onkeydown = (event) => {
        const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8 }[event.key];
        if (!step) return;
        event.preventDefault();
        eyeCell = eye * 72 + Math.max(0, Math.min(71, eyeCell % 72 + step));
        drawEyes(frozen || latest);
      };
    }
    $('eyeNeuron').onclick = () => {
      const index = (frozen || latest)?.desktop.retinalCells?.[eyeCell]?.neurons[0];
      if (index != null) showNeuron?.(index);
    };
    return {
      update(next) {
        connected = next.programId === 'desktop';
        const state = connected
          ? next
          : {
              ...next,
              desktop: { connected: false },
              outputs: {},
              action: {},
              encoding: null,
              behaviorEvents: []
            };
        $('connectDesktop').textContent = connected
          ? t('Від’єднати програму')
          : t('Під’єднати програму');
        const desktop = state.desktop;
        $('flyStatus').textContent = desktop.connected
          ? desktop.dead
            ? t('Мушка прихлопнута')
            : desktop.paused
              ? t('Мушка на паузі')
              : t('Мушка під’єднана')
          : t('Мушка не під’єднана');
        $('sensorAge').textContent = desktop.connected
          ? t('Локальні сенсори')
          : t('Запустіть Start-FlyWire.cmd');
        $('motors').replaceChildren(
          ...Object.entries(state.outputs).map(([side, value]) => {
            const span = document.createElement('span');
            span.textContent = side.toUpperCase() + ' ' + value.toFixed(2);
            return span;
          })
        );
        const flowLabel = strongestFlow(state);
        $('flowExplanation').textContent = flowLabel
          ? t('Потік моделі: ') + flowLabel
          : t('Очікування сенсорного входу');
        $('eventTrail').replaceChildren(
          ...(state.behaviorEvents || [])
            .filter((event) => (state.monotonicMs ?? event.time) - event.time < 15000)
            .slice(-4)
            .map((event) => {
              const item = document.createElement('span');
              item.textContent = t(eventLabels[event.kind] || event.kind);
              return item;
            })
        );
        updateMap(state);
        drawEyes(frozen || state);
        const shown = frozen || state;
        for (const name of ['curiosity', 'reward', 'threat'])
          $(name).value = shown.desktop.connected ? shown.encoding?.[name] ?? 0 : 0;
        const groups = shown.engagement || {};
        $('neuralEngagement').textContent = shown.desktop.connected
          ? t('Активні входи: зір {0} · нюх {1} · контакт {2} · PAM/PPL1 {3}',
              groups.visual?.active ?? 0, groups.olfactory?.active ?? 0,
              groups.gustatory?.active ?? 0, (groups.reward?.active ?? 0) + (groups.aversion?.active ?? 0))
          : '';
      }
    };
  }
};
