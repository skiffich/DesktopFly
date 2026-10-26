import { t } from './i18n.js';
const $ = id => document.getElementById(id);
let key = '';

export function experimentStatus(experiment) {
  return !experiment.done ? t('Спостерігаємо…') : experiment.sourceTick === null
    ? t('Нейрон не спрацював') : t('Відгук записано');
}

export function showExperiment(experiment, selected, selectNeuron) {
  const target = experiment?.targets.find(p => p.index === selected);
  const visible = experiment && (experiment.index === selected || target);
  $('pulseExperiment').hidden = !visible;
  if (!visible) return;
  const nextKey = experiment.index + ':' + experiment.start + ':' + selected;
  if (key !== nextKey) {
    const newRecording = !key.startsWith(experiment.index + ':' + experiment.start + ':');
    key = nextKey;
    $('connectionBrowser').open = false;
    $('pulseTargets').replaceChildren(...experiment.targets.map(p => {
      const button = document.createElement('button');
      button.dataset.neuron = p.index;
      button.append(document.createElement('span'), document.createElement('b'), document.createElement('small'));
      button.onclick = () => {
        selectNeuron(p.index, {focus:'fit'});
        $('brain').scrollIntoView({behavior:'smooth',block:'start'});
      };
      return button;
    }));
    if (newRecording) $('pulseExperiment').scrollIntoView({behavior:'smooth',block:'nearest'});
  }
  $('pulseTitle').textContent = target ? experiment.label + ' → ' + target.label : t('Відгук на імпульс');
  $('pulseStatus').textContent = experimentStatus(experiment);
  $('pulseExperiment').title = t('Внесок вибраного нейрона відокремлено; спрацювання сусідів можуть мати й інші причини.');
  $('pulseEmpty').hidden = experiment.targets.length > 0;
  for (const p of experiment.targets) {
    const button = $('pulseTargets').querySelector('[data-neuron="' + p.index + '"]');
    button.classList.toggle('active', p.index === selected);
    button.children[0].textContent = p.label;
    button.children[1].textContent = p.contribution === null ? '—' :
      (p.contribution >= 0 ? '+' : '') + p.contribution.toFixed(2);
    button.children[1].className = p.contribution < 0 ? 'inhibitory' : 'excitatory';
    button.children[2].textContent = p.spikeTick === null ? '·' : '↯';
    button.title = t('{0} синапсів · {1}', p.synapses,
      p.spikeTick === null ? t('Спрацювання не зафіксовано') : t('Спрацювання після сигналу'));
  }
  const canvas = $('pulseTrace'), ctx = canvas.getContext('2d');
  const w = Math.max(1, canvas.clientWidth), h = 96, dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = w * dpr; canvas.height = h * dpr;
  ctx.setTransform(dpr,0,0,dpr,0,0);
  const x = tick => 8 + (tick - experiment.start) / (experiment.end - experiment.start) * (w - 16);
  const y = value => 8 + (1 - Math.max(-2, Math.min(1, value))) / 3 * (h - 24);
  ctx.clearRect(0, 0, w, h);
  ctx.strokeStyle = '#46616c'; ctx.setLineDash([3,4]);
  ctx.beginPath(); ctx.moveTo(8,y(1)); ctx.lineTo(w-8,y(1)); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = '#8aa5b2'; ctx.font = '10px system-ui';
  ctx.fillText(t('Поріг'),8,y(1)+12); ctx.fillText('0',8,h-2); ctx.fillText(t('800 мс'),w-45,h-2);
  for (const [trace, color] of [[experiment.trace, target ? '#627983' : '#a7dfce'],
    ...(target ? [[target.trace, target.contribution < 0 ? '#efb07d' : '#a7dfce']] : [])]) {
    ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.beginPath();
    trace.forEach(([tick,value],i) => i ? ctx.lineTo(x(tick),y(value)) : ctx.moveTo(x(tick),y(value)));
    ctx.stroke();
  }
  const fired = target ? target.spikeTick : experiment.sourceTick;
  if (fired !== null) {
    ctx.fillStyle = '#f4d18e'; ctx.beginPath(); ctx.arc(x(fired),y(1),3,0,Math.PI*2); ctx.fill();
  }
}
