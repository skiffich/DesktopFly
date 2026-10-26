import { t, getLanguage } from './i18n.js';
import { json, binary } from './brain-client.js';
export async function loadCircuit(renderer, node, direction, isCurrent) {
  const status = document.getElementById('contactStatus');
  status.textContent = t('Завантаження синапсів…');
  try {
    const contacts = await json(`/api/contacts?index=${node.index}&direction=${direction}`);
    if (!isCurrent()) return;

    const neighbor = direction === 'outgoing' ? 'target' : 'source';
    const candidates = [...new Set(node[direction].map((edge) => edge[neighbor]))]
      .filter((index) => index !== node.index)
      .slice(0, 8);
    const arbors = [];
    for (let start = 0; start < candidates.length; start += 4) {
      const batch = await Promise.all(
        candidates.slice(start, start + 4).map(async (index) => ({
          index,
          vertices: new Float32Array(await binary('/api/arbor?index=' + index))
        }))
      );
      if (!isCurrent()) return;
      arbors.push(...batch);
    }
    renderer.setCircuitArbors(arbors);
    renderer.setContacts(contacts);
    status.textContent =
      contacts.total.toLocaleString(getLanguage()) +
      t(' синаптичних контактів') +
      (contacts.shown < contacts.total
        ? t(' · показано ') + contacts.shown.toLocaleString(getLanguage())
        : '');
    status.title = t(
      'Реальні pre/post координати. У режимі кола — детальні гілки восьми найсильніших сусідів. Аксони й дендрити окремо не анотовані.'
    );
  } catch (error) {
    if (isCurrent()) status.textContent = t('Синапси недоступні: ') + error.message;
  }
}
