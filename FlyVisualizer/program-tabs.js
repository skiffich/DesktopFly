import { t, translateDocument } from './i18n.js';

// Navigation observes programs; selecting a tab never changes brain ownership.
export async function installProgramTabs(programs, context) {
  const nav = document.querySelector('[role=tablist]');
  const tabs = [
    { button: document.getElementById('brainTab'), panel: document.getElementById('brainPage') }
  ];
  const instances = [];
  for (const program of programs) {
    if (
      !/^[a-z][a-z0-9-]*$/.test(program.id) ||
      tabs.some((tab) => tab.button.dataset.page === program.id)
    )
      throw Error('Invalid or duplicate program ID');
    const button = document.createElement('button'),
      panel = document.createElement('section');
    button.id = program.id + 'Tab';
    button.dataset.page = program.id;
    button.textContent = t(program.label);
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-controls', program.id + 'Page');
    panel.id = program.id + 'Page';
    panel.dataset.panel = program.id;
    panel.hidden = true;
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', button.id);
    nav.append(button);
    document.getElementById('notice').before(panel);
    tabs.push({ button, panel });
    try {
      instances.push(
        await program.mount(panel, {
          ...context,
          send: (input) => context.control('input', { program: program.id, input })
        })
      );
    } catch (error) {
      panel.textContent = error.message;
      context.notice(error.message);
    }
  }
  const activate = (index) => {
    tabs.forEach(({ button, panel }, i) => {
      button.setAttribute('aria-selected', i === index);
      button.tabIndex = i === index ? 0 : -1;
      panel.hidden = i !== index;
    });
    window.dispatchEvent(new Event('resize'));
  };
  tabs.forEach(({ button }, index) => {
    button.onclick = () => activate(index);
    button.onkeydown = (event) => {
      const next =
        event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? tabs.length - 1
            : event.key === 'ArrowLeft'
              ? (index + tabs.length - 1) % tabs.length
              : event.key === 'ArrowRight'
                ? (index + 1) % tabs.length
                : null;
      if (next === null) return;
      event.preventDefault();
      activate(next);
      tabs[next].button.focus();
    };
  });
  activate(0);
  translateDocument();
  let latest;
  const update = (state) => {
    latest = state;
    for (const instance of instances) {
      try {
        instance.update?.(state);
      } catch (error) {
        context.notice(error.message);
      }
    }
  };
  window.addEventListener('flywire-languagechange', () => {
    if (latest) update(latest);
  });
  return update;
}
