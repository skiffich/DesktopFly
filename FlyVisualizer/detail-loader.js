// Bound requests and memory while progressively refining the visible neighborhood.
import { binary } from './brain-client.js';
export function installDetailLoader(renderer) {
  const cache = new Map(),
    pending = new Set(),
    retryAt = new Map();
  let candidates = [],
    lastView = '';

  async function load(index) {
    try {
      const vertices = new Float32Array(await binary('/api/arbor?index=' + index));
      if (vertices.length % 8) throw Error('Invalid arbor');
      const contactResponse = await fetch('/api/contacts?index=' + index + '&limit=1024');
      if (!contactResponse.ok && contactResponse.status !== 404)
        throw Error('Contact request failed');
      const contacts = contactResponse.ok ? (await contactResponse.json()).contacts : [];
      cache.set(index, { index, vertices, contacts, loaded: performance.now() });
      retryAt.delete(index);
      while (cache.size > 40) {
        const oldest = [...cache.keys()].find((i) => !candidates.includes(i));
        if (oldest == null) break;
        cache.delete(oldest);
      }
      renderer.setAutoArbors([...cache.values()]);
    } catch {
      cache.delete(index);
      retryAt.set(index, performance.now() + 5000);
    } finally {
      pending.delete(index);
      pump();
    }
  }

  function pump() {
    while (pending.size < 3) {
      const index = candidates.find(
        (i) => !cache.has(i) && !pending.has(i) && !(retryAt.get(i) > performance.now())
      );
      if (index == null) return;
      pending.add(index);
      void load(index);
    }
  }

  return () => {
    if (!renderer.arborBounds) return;
    const view = [
      renderer.center,
      renderer.rotation,
      renderer.scale,
      renderer.settings.mode,
      renderer.lastAnchorIndex,
      renderer.selected
    ].join('|');
    if (view === lastView) {
      pump();
      return;
    }
    lastView = view;
    candidates = renderer.detailCandidates();
    for (const index of retryAt.keys()) {
      if (!candidates.includes(index)) retryAt.delete(index);
    }
    for (const index of candidates) {
      const item = cache.get(index);
      if (!item) continue;
      cache.delete(index);
      cache.set(index, item);
    }
    pump();
  };
}
