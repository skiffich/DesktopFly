import { t } from './i18n.js';

const labels = {
  sensory: 'Сенсорні',
  optic: 'Зорові',
  central: 'Центральні',
  descending: 'Низхідні',
  visual_projection: 'Зорові проєкційні',
  visual_centrifugal: 'Зорові відцентрові',
  endocrine: 'Нейроендокринні',
  motor: 'Моторні',
  ascending: 'Висхідні'
};
export const groupLabel = (name) => t(labels[name] || name);

export function strongestFlow(state) {
  const groups = state.groups || [],
    flow = state.flow || [];
  let strongest = 0.01,
    label = '';
  for (let source = 0; source < groups.length; source++)
    for (let target = 0; target < groups.length; target++) {
      const value = flow[source * groups.length + target];
      if (source !== target && value > strongest) {
        strongest = value;
        label = groupLabel(groups[source].name) + ' → ' + groupLabel(groups[target].name);
      }
    }
  return label;
}
