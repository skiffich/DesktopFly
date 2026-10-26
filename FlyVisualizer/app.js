import { t, installLanguageSwitch } from './i18n.js';
import { connectBrain } from './brain-client.js';
import { startBrainView, selectNeuron } from './brain-view.js';
import { installProgramTabs } from './program-tabs.js';
import { desktopProgram } from './programs/desktop.js';

// Register local application modules here. Brain visualization needs none of them.
const programs = [desktopProgram];
let noticeTimer;
function notice(message) {
  clearTimeout(noticeTimer);
  const element = document.getElementById('notice');
  element.textContent = message;
  element.style.display = 'block';
  noticeTimer = setTimeout(() => (element.style.display = 'none'), 5000);
}
installLanguageSwitch();
const brain = connectBrain();
let paused = false;
brain.subscribe(
  (state) => {
    paused = state.paused;
    const status = document.getElementById('connection');
    status.textContent = state.compute?.error ? t('ПОМИЛКА GPU') : state.paused ? t('ЯДРО НА ПАУЗІ')
      : state.compute ? t('ЯДРО ПРАЦЮЄ · GPU') : t('ЯДРО ПРАЦЮЄ');
    status.className = state.compute?.error ? 'status error' : 'status live';
    status.title = state.compute?.error || state.compute?.device || 'CPU';
    document.getElementById('pause').textContent = paused ? t('▷ Продовжити') : t('Ⅱ Пауза');
  },
  () => {
    const status = document.getElementById('connection');
    status.textContent = t('НЕМАЄ ЗВ’ЯЗКУ З ЯДРОМ');
    status.className = 'status error';
  }
);
document.getElementById('pause').onclick = () =>
  brain.control('pause', { paused: !paused }).catch((error) => notice(error.message));
startBrainView(brain, notice);
installProgramTabs(programs, { control: brain.control, notice, showNeuron(index) {
  document.getElementById('brainTab').click();
  selectNeuron(index, {focus: 'fit'});
  window.scrollTo({top: 0, behavior: 'smooth'});
} })
  .then((update) => brain.subscribe(update))
  .catch((error) => notice(error.message));
