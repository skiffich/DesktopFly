import { groupLabel } from './neural-labels.js';
import { t, getLanguage } from './i18n.js';
import { installActivityPanel, updateActivityPanel, updateProbe } from './activity-panel.js';
import { installDetailLoader } from './detail-loader.js';
import { loadCircuit } from './circuit.js';
import { BrainRenderer, PALETTE } from './renderer.js';
import { json, binary, control } from './brain-client.js';
const $ = (id) => document.getElementById(id);
let renderer,
  selected = null,
  direction = 'outgoing',
  state = null,
  searchTimer,
  selectionRequest = 0,
  searchRequest = 0,
  updateDetail = () => {},
  connection,
  notice;
function listConnections() {
  if (!selected) return;
  renderer.select(selected, direction);
  $('connectionHeading').textContent =
    direction === 'outgoing' ? t('Куди передається сигнал') : t('Звідки надходить сигнал');
  $('outgoing').setAttribute('aria-pressed', direction === 'outgoing');
  $('incoming').setAttribute('aria-pressed', direction === 'incoming');
  const list = selected[direction];
  $('connections').replaceChildren(
    ...list.slice(0, 12).map((edge) => {
      const button = document.createElement('button'),
        label = document.createElement('span'),
        weight = document.createElement('b'),
        details = document.createElement('small');
      label.textContent =
        (direction === 'outgoing' ? '→ ' : '← ') + (edge.otherLabel || t('Нейрон'));
      weight.textContent = edge.synapses + t(' синапсів');
      details.textContent = t('Ділянка {0}', edge.neuropil);
      button.append(label, weight, details);
      button.onclick = () => selectNeuron(direction === 'outgoing' ? edge.target : edge.source);
      return button;
    })
  );
}
function refreshCircuit() {
  if (!selected || !renderer.selectedLookup) return;
  const node = selected,
    dir = direction,
    request = selectionRequest;
  loadCircuit(
    renderer,
    node,
    dir,
    () => selectionRequest === request && selected?.index === node.index && direction === dir
  );
}
function showInspector(visible) {
  for (const id of ['stimulate', 'focusNeuron', 'clearNeuron']) $(id).disabled = !visible;
  for (const id of ['selectedContent', 'selectionPeek', 'codexLink']) $(id).hidden = !visible;
  $('emptyInspector').hidden = visible;
  $('viewMode').querySelector('[value=circuit]').disabled = !visible;
  document.querySelector('.stage').classList.toggle('has-selection', visible);
}
function clearSelection() {
  showInspector(false);
  selectionRequest++;
  selected = null;
  renderer.clearSelection();
  $('viewMode').value = renderer.settings.mode;
  $('selectedIndex').textContent = '—';
  $('neuronName').textContent = t('Виберіть нейрон');
  $('neuronId').textContent = t('Клік у мозку або пошук за типом / Root ID');
  for (const id of ['contactStatus', 'neuronFacts', 'connections', 'probe'])
    $(id).replaceChildren();
  $('explanation').textContent = t('Реальна анатомія та зв’язки. Активність генерує модель.');
}
function showSelection(node) {
  showInspector(true);
  $('probeState').textContent = t('Оновлення…');
  $('probeMeaning').textContent = '';
  $('probeSources').replaceChildren();
  $('potential').value = 0;
  $('potentialValue').textContent = t('0% порогу');
  document.querySelector('.left').classList.remove('searching');

  $('selectionPeek').textContent = (node.type || t('Нейрон')) + t(' · Деталі ↓');
  $('neuronTag').textContent =
    groupLabel(node.group) +
    ' · ' +
    (node.side === 'left' ? t('ліва півкуля') : node.side === 'right' ? t('права півкуля') : '');
  $('selectedIndex').textContent = '#' + node.index;
  $('neuronName').textContent = node.type || node.class || t('Нейрон');
  $('neuronId').textContent = node.id;

  $('codexLink').href =
    'https://codex.flywire.ai/app/cell_details?root_id=' +
    encodeURIComponent(node.id) +
    '&data_version=783';
  const facts = {
    'Група': node.group,
    'Клас': node.class || '—',
    'Півкуля': node.side || t('не визначена'),
    'Медіатор': node.nt || t('невідомий'),
    'Вхідних записів': node.incomingCount,
    'Вихідних записів': node.outgoingCount,
    'Anchor, µm': node.position.map((value) => (value / 1000).toFixed(1)).join(' / ')
  };
  $('neuronFacts').replaceChildren(
    ...Object.entries(facts).flatMap(([key, value]) => {
      const label = document.createElement('dt'),
        description = document.createElement('dd');
      label.textContent = t(key);
      description.textContent = value;
      return [label, description];
    })
  );
  $('explanation').textContent = t(
    'Вихідних записів: {0}; вхідних: {1}. Більше синапсів — більший внесок у моделі. {2}Анатомія не визначає функцію кожного зв’язку.',
    node.outgoingCount,
    node.incomingCount,
    node.nt === 'gaba' || node.nt === 'glutamate' ? t('Гальмівний знак — припущення моделі. ') : ''
  );
  listConnections();
}

export async function selectNeuron(index, options = {}) {
  if (index == null) {
    clearSelection();
    return;
  }
  const request = ++selectionRequest;
  try {
    const node = await json('/api/neuron?index=' + index);
    if (request !== selectionRequest) return;
    selected = node;
    showSelection(node);
    try {
      const skeleton = new Float32Array(await binary('/api/arbor?index=' + index));
      if (request !== selectionRequest) return;
      if (options.focus) renderer.pendingFocus = options.focus;
      renderer.setSkeleton(skeleton);
      refreshCircuit();
    } catch {
      if (request === selectionRequest)
        notice(t('Детальна морфологія цього нейрона ще не підготовлена.'));
    }
  } catch (error) {
    if (request === selectionRequest) notice(t('Не вдалося завантажити нейрон: ') + error.message);
  }
}
async function search() {
  const input = $('search'),
    filter = $('group'),
    results = $('results');
  if (document.activeElement === input) document.querySelector('.left').classList.add('searching');
  const request = ++searchRequest,
    query = input.value.trim(),
    group = filter.value;
  try {
    const rows = await json('/api/search?' + new URLSearchParams({ q: query, group }));
    if (request !== searchRequest || query !== input.value.trim() || group !== filter.value) return;
    Object.assign(results.dataset, { query, group });
    results.replaceChildren(
      ...rows.slice(0, query || group ? 12 : 6).map((node) => {
        const button = document.createElement('button'),
          title = document.createElement('span'),
          small = document.createElement('small');
        title.textContent = node.type || node.id;
        small.textContent =
          groupLabel(node.group) +
          ' · ' +
          (node.side === 'left' ? t('ліва') : node.side === 'right' ? t('права') : '—');
        button.append(title, small);
        button.onclick = () => {
          selectNeuron(node.index);
          if (matchMedia('(max-width:900px)').matches)
            window.scrollTo({ top: 0, behavior: 'smooth' });
        };
        return button;
      })
    );
  } catch (error) {
    if (request === searchRequest && query === input.value.trim() && group === filter.value)
      notice(t('Пошук: ') + error.message);
  }
}
async function updateState(next, spikes) {
  try {
    state = next;
    renderer.setSpikeTimes(new Int32Array(spikes), state);
    $('spikes').textContent = state.spikes.toLocaleString(getLanguage());
    $('simTime').textContent = (state.simulatedMs / 1000).toFixed(1) + ' s model';
    $('timing').textContent = state.stepMs.toFixed(1) + t(' ms / крок');
    updateActivityPanel(state, renderer);
    updateDetail();
    if (selected) {
      const requestedIndex = selected.index,
        probe = await json('/api/probe?index=' + requestedIndex);
      if (selected?.index === requestedIndex) {
        updateProbe(probe);
      }
    }
  } catch (error) {
    $('sceneMessage').textContent = t('Немає зв’язку з моделлю · перевірте локальний сервер');
  }
}
async function main() {
  if (location.protocol === 'file:')
    throw Error(
      t(
        'Запустіть Start-FlyWire.cmd та відкрийте http://127.0.0.1:4187. Live-мозку потрібен локальний сервер.'
      )
    );
  renderer = new BrainRenderer($('brain'), selectNeuron);
  const manifest = await json('/api/manifest');
  const [positions, groups] = await Promise.all([
    binary('/data/positions.bin'),
    binary('/data/groups.bin')
  ]);
  renderer.setBrain(new Float32Array(positions), new Uint8Array(groups));
  updateDetail = installDetailLoader(renderer);
  installActivityPanel(renderer, manifest);
  showInspector(false);
  $('viewMode').querySelector('[value=circuit]').disabled = true;
  $('gpuStatus').textContent = renderer.gpuDescription;
  for (const id of ['neurons', 'synapses', 'edges'])
    $(id).textContent = manifest[id].toLocaleString(getLanguage());
  $('sceneMessage').textContent = t('Повний FAFB v783 · усі нейрони в симуляції');
  for (const [i, group] of manifest.groups.entries()) {
    const option = document.createElement('option');
    option.value = group;
    option.textContent = groupLabel(group);
    $('group').append(option);
    const label = document.createElement('span'),
      swatch = document.createElement('i');
    swatch.style.background = PALETTE[i % 16];
    label.append(swatch, document.createTextNode(groupLabel(group)));
    $('legend').append(label);
  }
  window.addEventListener('flywire-languagechange', () => {
    for (const option of $('group').options)
      option.textContent = option.value ? groupLabel(option.value) : t('Усі групи');
    for (const [index, label] of [...$('legend').children].entries())
      label.lastChild.nodeValue = groupLabel(manifest.groups[index]);
    $('gpuStatus').textContent = renderer.gpuDescription;
    $('neurons').textContent = manifest.neurons.toLocaleString(getLanguage());
    $('synapses').textContent = manifest.synapses.toLocaleString(getLanguage());
    $('edges').textContent = manifest.edges.toLocaleString(getLanguage());
    if (selected) {
      showSelection(selected);
      refreshCircuit();
    }
    if (state) {
      updateActivityPanel(state, renderer);
    }
    search();
  });

  const sidebar = document.querySelector('.left'),
    input = $('search'),
    group = $('group');
  document.addEventListener('click', (event) => {
    if (!event.target.closest('.left>section')) sidebar.classList.remove('searching');
  });
  input.onkeydown = (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      search().then(() => {
        const results = $('results');
        if (results.dataset.query === input.value.trim() && results.dataset.group === group.value)
          results.querySelector('button')?.click();
      });
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      $('results').querySelector('button')?.focus();
    }
    if (event.key === 'Escape') {
      event.stopPropagation();
      sidebar.classList.remove('searching');
    }
  };
  input.onfocus = () => sidebar.classList.add('searching');
  input.oninput = () => {
    sidebar.classList.add('searching');
    clearTimeout(searchTimer);
    searchTimer = setTimeout(search, 250);
  };
  group.onchange = () => {
    sidebar.classList.toggle('searching', !!(input.value || group.value));
    renderer.settings.focusGroup = manifest.groups.indexOf(group.value);
    search();
  };
  $('home').onclick = () => renderer.home();
  $('focusNeuron').onclick = () => renderer.focusSelected();
  $('selectionPeek').onclick = () =>
    document.querySelector('.right').scrollIntoView({ behavior: 'smooth', block: 'start' });
  $('clearNeuron').onclick = clearSelection;
  $('stimulate').onclick = () => {
    if (!selected) return;
    const neuron = selected;
    control('stimulate', { index: neuron.index, strength: 3 })
      .then(() => notice(t('Подано тестовий сигнал → ') + (neuron.type || t('нейрон'))))
      .catch((error) => notice(error.message));
  };
  for (const next of ['outgoing', 'incoming'])
    $(next).onclick = () => {
      direction = next;
      listConnections();
      refreshCircuit();
    };
  search();
  connection.subscribe(updateState, () => {
    $('sceneMessage').textContent = t('Немає зв’язку з моделлю · перевірте локальний сервер');
  });
  if (manifest.morphology) {
    $('anatomyStatus').textContent = t('Завантаження скелетів усіх нейронів…');
    try {
      const [geometry, owners, paths] = await Promise.all([
        binary('/data/morphology.bin'),
        binary('/data/morphology-index.bin'),
        binary('/data/morphology-path.bin')
      ]);
      renderer.setAnatomy(
        new Float32Array(geometry),
        new Uint32Array(owners),
        new Float32Array(paths)
      );
      $('sceneLoading').hidden = true;
      $('anatomyStatus').textContent = t('Реальні відростки всього мозку · оглядовий LOD');
    } catch (error) {
      $('anatomyStatus').textContent = t('Морфологія недоступна: ') + error.message;
      $('sceneLoading').textContent = t('Не вдалося завантажити 3D-структуру');
    }
  } else
    $('anatomyStatus').textContent = t(
      'Наразі реальні anchor-точки; архів морфології ще готується.'
    );
}
export function startBrainView(session, showNotice) {
  connection = session;
  notice = showNotice;
  return main().catch((error) => {
    $('sceneMessage').textContent = error.message;
    notice(error.message);
  });
}
