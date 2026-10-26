import { t } from './i18n.js';
const $ = id => document.getElementById(id);
let recording = '', selectedNeuron = null, rows = [];

export function experimentStatus(experiment) {
  if (!experiment.done) return t('Спостерігаємо…');
  return experiment.sourceTick === null ? t('Нейрон не спрацював') : t('Відгук записано');
}

function createRow(target, selectNeuron) {
  const button = document.createElement('button');
  const label = document.createElement('span');
  const value = document.createElement('b');
  const spike = document.createElement('small');
  label.textContent = target.label;
  button.dataset.neuron = target.index;
  button.append(label, value, spike);
  button.onclick = () => {
    selectNeuron(target.index, {focus: 'fit'});
    $('brain').scrollIntoView({behavior: 'smooth', block: 'start'});
  };
  return {button, value, spike};
}

export function showExperiment(experiment, selected, selectNeuron) {
  const target = experiment?.targets.find(p => p.index === selected);
  const panel = $('pulseExperiment');
  panel.hidden = !experiment || (experiment.index !== selected && !target);
  if (panel.hidden) return;

  const id = experiment.index + ':' + experiment.start;
  const newRecording = recording !== id;
  if (newRecording) {
    rows = experiment.targets.map(p => createRow(p, selectNeuron));
    $('pulseTargets').replaceChildren(...rows.map(row => row.button));
    panel.scrollIntoView({behavior: 'smooth', block: 'nearest'});
  }
  if (newRecording || selectedNeuron !== selected) $('connectionBrowser').open = false;
  recording = id;
  selectedNeuron = selected;

  $('pulseTitle').textContent = target ? experiment.label + ' → ' + target.label : t('Відгук на імпульс');
  $('pulseStatus').textContent = experimentStatus(experiment);
  panel.title = t('Внесок вибраного нейрона відокремлено; спрацювання сусідів можуть мати й інші причини.');
  $('pulseEmpty').hidden = experiment.targets.length > 0;
  experiment.targets.forEach((p, i) => {
    const {button, value, spike} = rows[i];
    button.classList.toggle('active', p.index === selected);
    value.textContent = p.contribution === null ? '—' :
      (p.contribution >= 0 ? '+' : '') + p.contribution.toFixed(2);
    value.className = p.contribution < 0 ? 'inhibitory' : 'excitatory';
    spike.textContent = p.spikeTick === null ? '·' : '↯';
    button.title = t('{0} синапсів · {1}', p.synapses,
      p.spikeTick === null ? t('Спрацювання не зафіксовано') : t('Спрацювання після сигналу'));
  });
  drawTrace(experiment, target);
}

function drawTrace(experiment, target) {
  const canvas = $('pulseTrace'), ctx = canvas.getContext('2d');
  const width = Math.max(1, canvas.clientWidth), height = 96;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const x = tick => 8 + (tick - experiment.start) / (experiment.end - experiment.start) * (width - 16);
  const y = value => 8 + (1 - Math.max(-2, Math.min(1, value))) / 3 * (height - 24);

  ctx.strokeStyle = '#46616c';
  ctx.setLineDash([3, 4]);
  ctx.beginPath();
  ctx.moveTo(8, y(1));
  ctx.lineTo(width - 8, y(1));
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#8aa5b2';
  ctx.font = '10px system-ui';
  ctx.fillText(t('Поріг'), 8, y(1) + 12);
  ctx.fillText('0', 8, height - 2);
  ctx.fillText(t('800 мс'), width - 45, height - 2);

  function line(trace, color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    trace.forEach(([tick, value], i) => {
      if (i === 0) ctx.moveTo(x(tick), y(value));
      else ctx.lineTo(x(tick), y(value));
    });
    ctx.stroke();
  }
  line(experiment.trace, target ? '#627983' : '#a7dfce');
  if (target) line(target.trace, target.contribution < 0 ? '#efb07d' : '#a7dfce');
  const fired = target ? target.spikeTick : experiment.sourceTick;
  if (fired !== null) {
    ctx.fillStyle = '#f4d18e';
    ctx.beginPath();
    ctx.arc(x(fired), y(1), 3, 0, Math.PI * 2);
    ctx.fill();
  }
}
