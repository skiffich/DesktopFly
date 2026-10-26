async function request(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) throw Error(`HTTP ${response.status}`);
  return response;
}

export async function json(url, options) {
  return (await request(url, options)).json();
}

export async function binary(url) {
  return (await request(url)).arrayBuffer();
}

export function control(name, data) {
  return json('/api/' + name, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-FlyWire-Control': '1' },
    body: JSON.stringify(data)
  });
}

// One shared stream feeds the brain view and independent application tabs.
export function connectBrain() {
  const listeners = new Set();
  let latest = null,
    timer,
    closed = false;
  function report(listener, error) {
    try {
      listener.error(error);
    } catch (error) {
      console.error(error);
    }
  }
  function deliver(listener) {
    if (closed || !listeners.has(listener) || listener.busy) return;
    const frame = latest;
    listener.busy = true;
    Promise.resolve()
      .then(() => {
        if (!closed && listeners.has(listener)) return listener.update(...frame);
      })
      .catch((error) => report(listener, error))
      .finally(() => (listener.busy = false));
  }
  async function poll() {
    if (closed) return;
    try {
      latest = await Promise.all([json('/api/state'), binary('/api/spike-times')]);
      if (!closed) for (const listener of listeners) deliver(listener);
    } catch (error) {
      latest = null;
      if (!closed) for (const listener of listeners) report(listener, error);
    }
    if (!closed) timer = setTimeout(poll, 100);
  }
  poll();
  return {
    control,
    subscribe(update, error = () => {}) {
      if (closed) return () => {};
      const listener = { update, error };
      listeners.add(listener);
      if (latest) deliver(listener);
      return () => listeners.delete(listener);
    },
    close() {
      closed = true;
      clearTimeout(timer);
      listeners.clear();
    }
  };
}
