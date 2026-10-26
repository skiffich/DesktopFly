export const sensors = {
  x: 500, y: 400, heading: 0, cursorX: 1800, cursorY: 900,
  bounds: {left: 0, top: 0, right: 1920, bottom: 1080},
  retina: Array(144).fill(.4), motion: Array(144).fill(0), places: []
};

// Known directed connections make neural ablations independent of the large dataset.
export function fixture() {
  const nodes = Array.from({length: 144}, (_, i) => ({
    group: 'sensory', class: 'visual', side: i < 72 ? 'left' : 'right',
    position: [0, Math.floor(i % 72 / 8), i % 8]
  }));
  nodes.push(...Array.from({length: 144}, () => ({group:'optic', type:'L1'})),
    {group:'central', class:'DAN', type:'PAM01'},
    {group:'central', class:'DAN', type:'PPL101'},
    {group:'sensory', class:'mechanosensory'},
    {group:'sensory', class:'gustatory'},
    {group:'sensory', class:'olfactory'},
    {group:'descending', side:'left'}, {group:'descending', side:'right'},
    {group:'descending'}, {group:'central', type:'EPG'});
  return {
    graph: {nodes, offsets: Uint32Array.from({length:nodes.length + 1}, (_, i) => Math.min(i, 144)),
      targets: Uint32Array.from({length:144}, (_, i) => i + 144)},
    brain: {tick:0, current:new Float32Array(nodes.length), rates:new Float32Array(nodes.length),
      v:new Float32Array(nodes.length)}
  };
}
