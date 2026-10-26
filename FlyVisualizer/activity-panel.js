import { t } from './i18n.js';
import { PALETTE } from './renderer.js';
import { strongestFlow } from './neural-labels.js';
const $ = (id) => document.getElementById(id);
const history = [];
export function explainProbe(probe) {
  const ratio = Math.max(0, Math.min(1, probe.potential / Math.max(0.001, probe.threshold)));
  if (probe.fired)
    return { ratio, label: t('Імпульс'), meaning: t('Поріг досягнуто — нейрон спрацював.') };
  if (probe.refractory)
    return { ratio, label: t('Відновлюється'), meaning: t('Коротка пауза після імпульсу.') };
  if (probe.current < -0.01)
    return { ratio, label: t('Гальмування'), meaning: t('Вхідний струм знижує збудження.') };
  if (probe.current > 0.01)
    return { ratio, label: t('Накопичує сигнал'), meaning: t('Вхідний струм підвищує збудження.') };
  return { ratio, label: t('Очікує'), meaning: t('Збудження недостатньо для імпульсу.') };
}

export function updateProbe(probe) {
  const info = explainProbe(probe);
  const percentage = Math.round(info.ratio * 100) + t('% порогу');
  $('potential').value = info.ratio;
  $('potential').title = percentage + t(' моделі');
  $('potentialValue').textContent = percentage;
  $('probeState').textContent = info.label;
  $('probeState').dataset.fired = probe.fired;
  $('probeState').title = info.meaning;
  $('probeSources').replaceChildren(
    ...probe.contributions.slice(0, 3).map((contribution) => {
      const row = document.createElement('div');
      const label = document.createElement('span');
      const effect = document.createElement('span');
      label.textContent = contribution.label;
      effect.textContent = contribution.value >= 0 ? t('підсилює') : t('стримує');
      effect.className = contribution.value >= 0 ? 'excitatory' : 'inhibitory';
      row.append(label, effect);
      return row;
    })
  );
  if (probe.contributions.length) {
    const note = document.createElement('small');
    note.textContent = t('Недавні пресинаптичні внески');
    $('probeSources').prepend(note);
  }
}
const names = ['sensory', 'optic', 'central', 'descending'];

export function installActivityPanel(renderer, data) {
  const mode = $('viewMode');
  mode.onchange = () => (renderer.settings.mode = mode.value);
  for (const name of names)
    $('rate-' + name).style.color = PALETTE[Math.max(0, data.groups.indexOf(name))];
}

export function updateActivityPanel(state) {
  const rates = Object.fromEntries(
    (state.groups || []).map((group) => [group.name, group.meanRate * 8])
  );
  if (history.at(-1)?.time !== state.wallTime) {
    history.push({ spikes: state.spikes, time: state.wallTime });
    if (history.length > 180) history.shift();
  }
  for (const name of names) $('rate-' + name).textContent = (rates[name] || 0).toFixed(2);
  const flowLabel = strongestFlow(state);
  $('networkMeaning').textContent = state.paused
    ? t('Модель на паузі')
    : flowLabel
      ? t('Найсильніший потік: ') + flowLabel
      : t('Немає помітного потоку між групами');
  drawTrace();
}

function drawTrace() {
  const canvas = $('trace'),
    ctx = canvas.getContext('2d'),
    width = Math.max(1, canvas.clientWidth),
    height = 80,
    dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const maximum = Math.max(1, ...history.map((point) => point.spikes));
  ctx.strokeStyle = '#a7dfce';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  history.forEach((point, i) => {
    const x =
        ((point.time - history[0].time) / Math.max(1, history.at(-1).time - history[0].time)) *
        width,
      y = height - 6 - (point.spikes / maximum) * (height - 12);
    if (i) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  });
  ctx.stroke();
}
