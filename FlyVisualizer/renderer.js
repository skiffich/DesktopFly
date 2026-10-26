import { t } from './i18n.js';
import { arborIndex } from './contact-layout.js';
import {
  boundsOf,
  planeVector,
  projectPoint,
  initialRotation,
  rotationMatrix,
  trackball,
  trackballRotation,
  multiplyQuaternion,
  normalizeQuaternion
} from './camera.js';
export const PALETTE = [
  '#b79dec',
  '#56b9d2',
  '#c9aa78',
  '#ffc16d',
  '#649ed6',
  '#ff9576',
  '#8fc0ba',
  '#6ce5d6',
  '#caba8e',
  '#b5abc9',
  '#b59c8b',
  '#89a9a1',
  '#acb975',
  '#b77e8f',
  '#81a5c4',
  '#a8d4d1'
];
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

function arborBuffers(arbors) {
  const count = arbors.reduce((sum, arbor) => sum + arbor.vertices.length / 4, 0);
  const positions = new Float32Array(count * 3);
  const owners = new Uint32Array(count);
  const paths = new Float32Array(count);
  let vertex = 0;
  for (const { index, vertices } of arbors) {
    for (let i = 0; i < vertices.length; i += 4) {
      positions.set(vertices.subarray(i, i + 3), vertex * 3);
      owners[vertex] = index;
      paths[vertex++] = vertices[i + 3];
    }
  }
  return { positions, owners, paths };
}

export class BrainRenderer {
  constructor(canvas, onPick) {
    this.canvas = canvas;
    this.gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: true,
      failIfMajorPerformanceCaveat: true,
      powerPreference: 'high-performance'
    });
    if (!this.gl) throw Error(t('Апаратне прискорення WebGL2 недоступне.'));
    this.onPick = onPick;
    this.rotation = initialRotation();
    this.camera = 3;
    this.settings = {};
    this.selected = -1;
    this.frameCount = 0;
    this.fps = 0;
    this.lastFps = performance.now();
    this.lastDraw = this.lastFps;
    const gl = this.gl,
      vs = `#version 300 es
      precision highp float; precision highp int;
      in vec3 a_position; in uint a_index;in float a_path;
      uniform vec3 u_center; uniform float u_scale; uniform mat3 u_rotation; uniform float u_camera; uniform float u_aspect;
      uniform sampler2D u_lod;uniform int u_resolution;uniform float u_coarseFade;uniform sampler2D u_waves;uniform float u_now;uniform float u_waveDuration;uniform sampler2D u_groups; uniform sampler2D u_context; uniform vec3 u_palette[16]; uniform int u_selected; uniform float u_pointSize; uniform float u_opacity; uniform int u_layer;uniform int u_focusGroup;uniform bool u_circuit;
      out vec4 v_color;out float v_path;out float v_waveStart;flat out uint v_index;
      void main(){
        v_index=a_index;vec3 p=(a_position-u_center)/u_scale;vec3 q=u_rotation*p;
        float depth=u_camera-q.z;gl_Position=vec4(q.x*2.0/u_aspect,-q.y*2.0+depth*.18,depth*1.000002-.02000002,depth);
        ivec2 pixel=ivec2(int(a_index)%512,int(a_index)/512);int group=0;bool selected=int(a_index)==u_selected;
        if(u_layer>0||u_focusGroup>=0||u_circuit)group=int(round(texelFetch(u_groups,pixel,0).r*255.0));

        v_path=a_path;v_waveStart=u_layer==6?texelFetch(u_waves,pixel,0).r:-10000.;vec3 color=u_palette[min(group,15)];float alpha=u_opacity;float size=u_pointSize;
        if(u_layer==0){color=vec3(.20,.31,.39);}
        if(u_layer==1){color*=.6;}


        if(u_layer==4){color=vec3(1.,.73,.32);}
        if(u_layer==6){color=mix(color,vec3(1.,.96,.75),.45);}
        if(u_focusGroup>=0&&group!=u_focusGroup&&!selected)alpha*=.035;
        if(u_circuit&&texelFetch(u_context,pixel,0).r<.5&&!selected)alpha*=.015;
        if(selected&&u_layer==1){color=vec3(1.,.78,.4);alpha=.9;size=5.;}
        if(u_layer==6){float age=(u_now-v_waveStart)/u_waveDuration;if(age<0.||age>1.2){alpha=0.;gl_Position=vec4(2.,2.,2.,1.);}}float lod=texelFetch(u_lod,pixel,0).r;if(u_resolution==1)alpha*=(1.-lod)*u_coarseFade;if(u_resolution==2)alpha*=lod;v_color=vec4(color,alpha);gl_PointSize=clamp(size/depth*2.,.7,9.);
      }`;
    const fs = `#version 300 es
      precision highp float;precision highp int;flat in uint v_index;uniform bool u_picking;in vec4 v_color;in float v_path;in float v_waveStart;uniform bool u_points;uniform int u_layer;uniform float u_now;uniform float u_waveDuration;out vec4 outputColor;
      void main(){if(u_picking){if(v_color.a<.1)discard;uint id=v_index+1u;outputColor=vec4(float(id&255u),float((id>>8)&255u),float((id>>16)&255u),255.)/255.;return;}float alpha=v_color.a;if(u_layer==6){float age=(u_now-v_waveStart)/u_waveDuration;if(age<0.||age>1.2)discard;float d=(v_path-age)/.055;alpha*=exp(-d*d)*.98;}if(alpha<.001)discard;if(u_points){float r=length(gl_PointCoord-.5)*2.;if(r>1.)discard;alpha*=1.-smoothstep(.2,1.,r);}outputColor=vec4(v_color.rgb,alpha);}`;
    this.program = this.createProgram(vs, fs);
    this.uniform = {};
    for (const name of [
      'center',
      'scale',
      'rotation',
      'camera',
      'aspect',
      'groups',
      'context',
      'palette[0]',
      'selected',
      'pointSize',
      'opacity',
      'points',
      'layer',
      'focusGroup',
      'circuit',
      'waves',
      'now',
      'waveDuration',
      'picking',
      'lod',
      'resolution',
      'coarseFade'
    ])
      this.uniform[name] = gl.getUniformLocation(this.program, 'u_' + name);
    gl.useProgram(this.program);
    gl.uniform3fv(this.uniform['palette[0]'], PALETTE.flatMap(rgb));
    for (const [name, unit] of [
      ['groups', 1],
      ['context', 2],
      ['waves', 3],
      ['lod', 6]
    ])
      gl.uniform1i(this.uniform[name], unit);
    this.groupTexture = gl.createTexture();
    this.contextTexture = gl.createTexture();
    this.waveTexture = gl.createTexture();
    this.lodTexture = gl.createTexture();
    this.visualNow = 0;
    this.waveDuration = 1.15;
    this.lastSeenTick = -1;
    this.settings.mode = 'activity';
    this.settings.focusGroup = -1;
    this.settings.anatomyOpacity = 0.009;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.DEPTH_TEST);
    this.multiDraw = gl.getExtension('WEBGL_multi_draw');
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    this.gpuInfo =
      'WebGL 2 · ' +
      (debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) +
      ' · ' +
      (this.multiDraw ? 'multi-draw' : 'GPU index batches');
    canvas.dataset.gpu = this.gpuInfo;
    this.bindInput();
    requestAnimationFrame((t) => this.draw(t));
  }
  createProgram(vertex, fragment) {
    const gl = this.gl,
      program = gl.createProgram(),
      shaders = [];
    try {
      for (const [type, source] of [
        [gl.VERTEX_SHADER, vertex],
        [gl.FRAGMENT_SHADER, fragment]
      ]) {
        const shader = gl.createShader(type);
        shaders.push(shader);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
          throw Error(gl.getShaderInfoLog(shader));
        gl.attachShader(program, shader);
      }
      gl.linkProgram(program);
      for (const shader of shaders) gl.detachShader(program, shader);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS))
        throw Error(gl.getProgramInfoLog(program));
      return program;
    } catch (error) {
      gl.deleteProgram(program);
      throw error;
    } finally {
      for (const shader of shaders) gl.deleteShader(shader);
    }
  }
  get gpuDescription() {
    return this.gpuInfo + t(' · кеш анатомії');
  }
  texture(texture, data, unit) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.R8,
      512,
      this.textureHeight,
      0,
      gl.RED,
      gl.UNSIGNED_BYTE,
      data
    );
  }
  geometry(positions, indices, paths = new Float32Array(indices.length)) {
    this.sceneRevision = (this.sceneRevision || 0) + 1;
    const gl = this.gl,
      vao = gl.createVertexArray(),
      buffers = [];
    gl.bindVertexArray(vao);
    for (const [name, data, size, isInteger] of [
      ['a_position', positions, 3, false],
      ['a_index', indices, 1, true],
      ['a_path', paths, 1, false]
    ]) {
      const buffer = gl.createBuffer();
      buffers.push(buffer);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      const location = gl.getAttribLocation(this.program, name);
      gl.enableVertexAttribArray(location);
      if (isInteger) gl.vertexAttribIPointer(location, size, gl.UNSIGNED_INT, 0, 0);
      else gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
    }
    return { vao, buffers, count: indices.length };
  }
  disposeGeometry(geometry) {
    if (!geometry) return;
    this.gl.deleteVertexArray(geometry.vao);
    for (const buffer of geometry.buffers) this.gl.deleteBuffer(buffer);
  }
  setBrain(positions, groups) {
    this.positions = positions;
    this.n = groups.length;
    const { center, radius } = boundsOf(positions);
    this.center = center;
    this.scale = radius;
    this.baseCenter = center.slice();
    this.baseScale = radius;
    this.textureHeight = Math.ceil(this.n / 512);
    const capacity = 512 * this.textureHeight;
    this.textureCapacity = capacity;
    const groupPixels = new Uint8Array(capacity);
    groupPixels.set(groups);
    this.texture(this.groupTexture, groupPixels, 1);
    this.texture(this.contextTexture, new Uint8Array(capacity), 2);
    this.waveStarts = new Float32Array(capacity).fill(-10000);
    this.seenSpikes = new Int32Array(this.n).fill(-100000);
    this.uploadWaves();
    this.lodPixels = new Uint8Array(capacity);
    this.texture(this.lodTexture, this.lodPixels, 6);
    this.ready = true;
  }
  setAnatomy(positions, indices, paths) {
    if (positions.length !== indices.length * 3 || !paths || paths.length !== indices.length)
      throw Error(t('Неповні дані морфології'));
    this.arborPositions = positions;
    this.arborRanges = new Uint32Array(this.n * 2);
    let at = 0;
    while (at < indices.length) {
      const owner = indices[at],
        start = at;
      while (at < indices.length && indices[at] === owner) at++;
      this.arborRanges[owner * 2] = start;
      this.arborRanges[owner * 2 + 1] = at - start;
    }
    this.disposeGeometry(this.anatomy);
    this.anatomy = this.geometry(positions, indices, paths);
    this.rebuildFlow();
    this.arborBounds = new Float32Array(this.n * 4);
    for (let owner = 0; owner < this.n; owner++) {
      const start = this.arborRanges[owner * 2],
        length = this.arborRanges[owner * 2 + 1],
        min = [Infinity, Infinity, Infinity],
        max = [-Infinity, -Infinity, -Infinity];
      for (let v = start; v < start + length; v++)
        for (let a = 0; a < 3; a++) {
          const p = positions[v * 3 + a];
          min[a] = Math.min(min[a], p);
          max[a] = Math.max(max[a], p);
        }
      if (length) {
        for (let a = 0; a < 3; a++) this.arborBounds[owner * 4 + a] = (min[a] + max[a]) / 2;
        this.arborBounds[owner * 4 + 3] = Math.hypot(...max.map((v, a) => (v - min[a]) / 2));
      }
    }
  }
  setSkeleton(vertices) {
    if (vertices.length % 8) throw Error('Invalid arbor geometry');
    const { positions, owners, paths } = arborBuffers([{ index: this.selected, vertices }]);
    this.selectedLookup = arborIndex(vertices);
    this.detailPositions = positions;
    this.disposeGeometry(this.skeleton);
    this.skeleton = owners.length ? this.geometry(positions, owners, paths) : null;
    if (this.pendingFocus) {
      this.focusSelected(this.pendingFocus === 'anchor');
      this.pendingFocus = null;
    }
  }
  select(node, direction) {
    const changed = this.selected !== node.index;
    this.selected = node.index;
    const list = (direction === 'incoming' ? node.incoming : node.outgoing).slice(0, 80),
      context = new Uint8Array(this.textureCapacity);
    context[node.index] = 255;
    for (const edge of list) {
      context[edge.source] = 255;
      context[edge.target] = 255;
    }
    this.contextMask = context;
    this.texture(this.contextTexture, context, 2);
    if (changed) {
      for (const name of ['skeleton', 'neighbors', 'contacts', 'contactWaves']) {
        this.disposeGeometry(this[name]);
        this[name] = null;
      }
      this.detailPositions = null;
      this.selectedLookup = null;
      this.arborLookups = null;
    }
    this.rebuildFlow();
  }
  uploadWaves() {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.waveTexture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.R32F,
      512,
      this.textureHeight,
      0,
      gl.RED,
      gl.FLOAT,
      this.waveStarts
    );
  }
  setSpikeTimes(ticks, state) {
    if (ticks.length !== this.n) throw Error('Invalid spike timestamps');
    this.simPaused = state.paused;
    if (state.tick < this.lastSeenTick) {
      this.waveStarts.fill(-10000);
      this.seenSpikes.fill(-100000);
    }
    this.lastSeenTick = state.tick;
    const now = this.visualNow / 1000;
    this.recentCount = 0;
    for (let i = 0; i < this.n; i++) {
      const age = state.tick - ticks[i];
      // Matches the former decayed-activity threshold: round(255 * exp(-age / 6)) > 30.
      if (age >= 0 && age <= 12) this.recentCount++;
      if (
        ticks[i] > this.seenSpikes[i] &&
        age < 25 &&
        now - this.waveStarts[i] > this.waveDuration * 1.15
      )
        this.waveStarts[i] = now;
      this.seenSpikes[i] = ticks[i];
    }
    this.uploadWaves();
    this.rebuildFlow();
  }
  rebuildFlow() {
    if (!this.arborRanges) return;
    const now = this.visualNow / 1000,
      starts = [],
      counts = [];
    let vertices = 0;
    for (let i = 0; i < this.n; i++)
      if (
        i !== this.selected &&
        now - this.waveStarts[i] >= 0 &&
        now - this.waveStarts[i] < this.waveDuration * 1.2
      ) {
        const length = this.arborRanges[i * 2 + 1];
        if (length) {
          starts.push(this.arborRanges[i * 2]);
          counts.push(length);
          vertices += length;
        }
      }
    this.waveDrawStarts = Int32Array.from(starts);
    this.waveDrawCounts = Int32Array.from(counts);
    if (!this.multiDraw) {
      const indices = new Uint32Array(vertices);
      let at = 0;
      for (let i = 0; i < starts.length; i++)
        for (let v = 0; v < counts[i]; v++) indices[at++] = starts[i] + v;
      const gl = this.gl;
      if (!this.waveIndexBuffer) this.waveIndexBuffer = gl.createBuffer();
      gl.bindVertexArray(this.anatomy.vao);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.waveIndexBuffer);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.DYNAMIC_DRAW);
      this.waveIndexCount = indices.length;
    }
  }
  drawFlow() {
    if (!this.anatomy || !this.waveDrawCounts?.length) return;
    const gl = this.gl;
    gl.bindVertexArray(this.anatomy.vao);
    if (this.multiDraw)
      this.multiDraw.multiDrawArraysWEBGL(
        gl.LINES,
        this.waveDrawStarts,
        0,
        this.waveDrawCounts,
        0,
        this.waveDrawCounts.length
      );
    else gl.drawElements(gl.LINES, this.waveIndexCount, gl.UNSIGNED_INT, 0);
  }
  detailCandidates() {
    if (!this.arborBounds || this.settings.mode === 'circuit' || this.scale / this.baseScale > 0.45)
      return [];
    const candidates = [],
      rect = this.canvas.getBoundingClientRect(),
      aspect = rect.width / Math.max(1, rect.height);
    for (let i = 0; i < this.n; i++) {
      if (i === this.selected) continue;
      const at = i * 4,
        radius = this.arborBounds[at + 3];
      if (!radius) continue;
      const center = Array.from(this.arborBounds.subarray(at, at + 3)),
        p = projectPoint(center, this, aspect);
      if (!p) continue;
      const radiusScreen = ((radius / this.scale) * 2) / p.depth;
      if (Math.abs(p.x) > 1.2 + radiusScreen / aspect || Math.abs(p.y - 0.18) > 1.2 + radiusScreen)
        continue;
      const distance = Math.hypot(...center.map((v, a) => v - this.center[a]));
      candidates.push({ index: i, score: Math.max(0, distance - radius) + distance * 0.05 });
    }
    candidates.sort((a, b) => a.score - b.score);
    const result = candidates.slice(0, 16).map((c) => c.index);
    if (
      this.lastAnchorIndex != null &&
      this.lastAnchorIndex !== this.selected &&
      !result.includes(this.lastAnchorIndex)
    )
      result.unshift(this.lastAnchorIndex);
    return result.slice(0, 16);
  }
  setAutoArbors(arbors) {
    this.autoArbors = arbors;
    const { positions, owners, paths } = arborBuffers(arbors);
    this.disposeGeometry(this.autoDetail);
    this.autoDetail = owners.length ? this.geometry(positions, owners, paths) : null;
    const contactPositions = [],
      contactOwners = [],
      contactPaths = [];
    for (const item of arbors) {
      if (!item.lookup) item.lookup = arborIndex(item.vertices);
      for (const contact of item.contacts || []) {
        const distance = item.lookup(contact.pre);
        contactPositions.push(...contact.pre, ...contact.post);
        contactOwners.push(item.index, item.index);
        contactPaths.push(distance, distance);
      }
    }
    this.disposeGeometry(this.autoContacts);
    this.autoContacts = contactOwners.length
      ? this.geometry(
          Float32Array.from(contactPositions),
          Uint32Array.from(contactOwners),
          Float32Array.from(contactPaths)
        )
      : null;
  }
  updateLod(now) {
    if (!this.lodPixels) return;
    const ratio = this.scale / this.baseScale,
      t = Math.max(0, Math.min(1, (0.45 - ratio) / 0.3)),
      blend = t * t * (3 - 2 * t),
      values = new Map();
    if (this.settings.mode !== 'circuit')
      for (const item of this.autoArbors || [])
        if (item.index !== this.selected)
          values.set(item.index, Math.round(255 * blend * Math.min(1, (now - item.loaded) / 450)));
    let changed = false;
    for (const index of new Set([...(this.lodActive || []), ...values.keys()])) {
      const value = values.get(index) || 0;
      if (this.lodPixels[index] !== value) {
        changed = true;
        this.lodPixels[index] = value;
      }
    }
    this.lodActive = [...values.keys()];
    if (changed) {
      this.lodVersion = (this.lodVersion || 0) + 1;
      const gl = this.gl;
      gl.activeTexture(gl.TEXTURE6);
      gl.bindTexture(gl.TEXTURE_2D, this.lodTexture);
      gl.texSubImage2D(
        gl.TEXTURE_2D,
        0,
        0,
        0,
        512,
        this.textureHeight,
        gl.RED,
        gl.UNSIGNED_BYTE,
        this.lodPixels
      );
    }
  }
  setCircuitArbors(arbors) {
    this.arborLookups = new Map([[this.selected, this.selectedLookup]]);
    for (const { index, vertices } of arbors) this.arborLookups.set(index, arborIndex(vertices));
    const { positions, owners, paths } = arborBuffers(arbors);
    this.disposeGeometry(this.neighbors);
    this.neighbors = owners.length ? this.geometry(positions, owners, paths) : null;
  }
  setContacts(data) {
    this.disposeGeometry(this.contacts);
    this.disposeGeometry(this.contactWaves);
    const positions = [],
      owners = [],
      wavePositions = [],
      waveOwners = [],
      paths = [];
    for (const contact of data.contacts) {
      positions.push(...contact.pre, ...contact.post);
      owners.push(contact.source, contact.target);
      const lookup = this.arborLookups?.get(contact.source);
      if (lookup) {
        const d = lookup(contact.pre);
        wavePositions.push(...contact.pre, ...contact.post);
        waveOwners.push(contact.source, contact.source);
        paths.push(d, d);
      }
    }
    this.contacts = owners.length
      ? this.geometry(Float32Array.from(positions), Uint32Array.from(owners))
      : null;
    this.contactWaves = waveOwners.length
      ? this.geometry(
          Float32Array.from(wavePositions),
          Uint32Array.from(waveOwners),
          Float32Array.from(paths)
        )
      : null;
  }
  clearSelection() {
    this.selected = -1;
    this.pendingFocus = null;
    this.detailPositions = null;
    for (const name of ['skeleton', 'neighbors', 'contacts', 'contactWaves']) {
      this.disposeGeometry(this[name]);
      this[name] = null;
    }
    this.contextMask = new Uint8Array(this.textureCapacity);
    this.texture(this.contextTexture, this.contextMask, 2);
    if (this.settings.mode === 'circuit') this.settings.mode = 'activity';
    this.rebuildFlow();
  }
  focusTo(center, radius) {
    this.inertia = null;
    this.zoomAnchor = null;
    this.focusTween = {
      start: performance.now(),
      center: this.center.slice(),
      scale: this.scale,
      camera: this.camera,
      target: center.slice(),
      targetScale: Math.max(
        this.baseScale * 0.00001,
        (radius * 1.15) / Math.min(1, this.canvas.clientWidth / this.canvas.clientHeight)
      )
    };
  }
  focusSelected(anchor = false) {
    if (this.selected < 0) return;
    const point = Array.from(this.positions.subarray(this.selected * 3, this.selected * 3 + 3));
    if (anchor || !this.detailPositions?.length) this.focusTo(point, this.baseScale * 0.025);
    else {
      const box = boundsOf(this.detailPositions);
      this.focusTo(box.center, box.radius);
    }
  }
  updateCamera(now) {
    if (!this.focusTween) return;
    const t = this.focusTween,
      u = Math.min(1, (now - t.start) / (t.duration || 450)),
      ease = 1 - Math.pow(1 - u, 3);
    this.center = t.center.map((v, i) => v + (t.target[i] - v) * ease);
    this.scale = Math.exp(Math.log(t.scale) * (1 - ease) + Math.log(t.targetScale) * ease);
    this.camera = t.camera + (3 - t.camera) * ease;
    if (u === 1) this.focusTween = null;
  }
  anchorAt(clientX, clientY) {
    const index = this.pick(clientX, clientY, false);
    this.lastAnchorIndex = index;
    const rect = this.canvas.getBoundingClientRect(),
      aspect = rect.width / rect.height,
      x = ((clientX - rect.left) / rect.width) * 2 - 1,
      y = 1 - ((clientY - rect.top) / rect.height) * 2;
    let best = null,
      distance = Infinity;
    const points =
        index === this.selected && this.detailPositions
          ? this.detailPositions
          : this.arborPositions,
      start =
        index === this.selected && this.detailPositions
          ? 0
          : (this.arborRanges?.[index * 2] || 0) * 3,
      length =
        index === this.selected && this.detailPositions
          ? points.length
          : (this.arborRanges?.[index * 2 + 1] || 0) * 3;
    if (index != null)
      for (let i = start; i < start + length; i += 6) {
        const aa = Array.from(points.subarray(i, i + 3)),
          bb = Array.from(points.subarray(i + 3, i + 6)),
          pa = projectPoint(aa, this, aspect),
          pb = projectPoint(bb, this, aspect);
        if (!pa || !pb) continue;
        const dx = (pb.x - pa.x) * aspect,
          dy = pb.y - pa.y,
          px = (x - pa.x) * aspect,
          py = y - pa.y,
          den = dx * dx + dy * dy,
          t = den ? Math.max(0, Math.min(1, (px * dx + py * dy) / den)) : 0,
          d = (px - t * dx) ** 2 + (py - t * dy) ** 2;
        if (d < distance) {
          distance = d;
          const corrected = t / pb.depth / ((1 - t) / pa.depth + t / pb.depth);
          best = aa.map((v, k) => v + (bb[k] - v) * corrected);
        }
      }
    if (best) return best;
    const offset = planeVector(x, -y + 0.18, this, aspect);
    return this.center.map((v, i) => v + offset[i]);
  }
  zoom(delta, clientX, clientY) {
    if (!this.positions) return;
    const now = performance.now();
    this.inertia = null;
    if (
      !this.zoomAnchor ||
      now - this.zoomAnchor.time > 350 ||
      Math.hypot(clientX - this.zoomAnchor.x, clientY - this.zoomAnchor.y) > 35
    )
      this.zoomAnchor = {
        point: this.anchorAt(clientX, clientY),
        x: clientX,
        y: clientY,
        time: now
      };
    this.zoomAnchor.time = now;
    const old = this.focusTween?.duration === 150 ? this.focusTween.targetScale : this.scale,
      center = this.focusTween?.duration === 150 ? this.focusTween.target : this.center,
      next = Math.max(
        this.baseScale * 1e-5,
        Math.min(
          this.baseScale * 100,
          old * Math.exp(Math.max(-1.2, Math.min(1.2, delta * 0.0012)))
        )
      ),
      ratio = next / old,
      anchor = this.zoomAnchor.point;
    this.focusTween = {
      start: now,
      duration: 150,
      center: this.center.slice(),
      scale: this.scale,
      camera: this.camera,
      target: anchor.map((v, i) => v + (center[i] - v) * ratio),
      targetScale: next
    };
  }
  pan(dx, dy) {
    const rect = this.canvas.getBoundingClientRect(),
      offset = planeVector(
        (-dx / rect.width) * 2,
        (-dy / rect.height) * 2,
        this,
        rect.width / rect.height
      );
    this.center = this.center.map((v, i) => v + offset[i]);
    this.focusTween = null;
  }
  bindInput() {
    let drag = null;
    const canvas = this.canvas;
    canvas.tabIndex = 0;
    canvas.oncontextmenu = (e) => e.preventDefault();
    const sphere = (x, y) => {
      const rect = canvas.getBoundingClientRect(),
        size = Math.min(rect.width, rect.height);
      return trackball(
        ((x - rect.left - rect.width / 2) * 2) / size,
        ((y - rect.top - rect.height / 2) * 2) / size
      );
    };
    canvas.onpointerdown = (e) => {
      this.inertia = null;
      this.focusTween = null;
      this.zoomAnchor = null;
      drag = {
        x: e.clientX,
        y: e.clientY,
        time: performance.now(),
        total: 0,
        pan: e.shiftKey || e.button === 1 || e.button === 2
      };
      canvas.setPointerCapture(e.pointerId);
    };
    canvas.onpointermove = (e) => {
      if (!drag) return;
      const now = performance.now(),
        dx = e.clientX - drag.x,
        dy = e.clientY - drag.y;
      drag.total += Math.abs(dx) + Math.abs(dy);
      if (drag.pan) this.pan(dx, dy);
      else {
        const delta = trackballRotation(sphere(drag.x, drag.y), sphere(e.clientX, e.clientY));
        this.rotation = normalizeQuaternion(multiplyQuaternion(delta, this.rotation));
        const sine = Math.hypot(...delta.slice(0, 3)),
          angle = 2 * Math.atan2(sine, Math.abs(delta[3]));
        drag.velocity =
          sine > 0.000001
            ? {
                axis: delta.slice(0, 3).map((v) => v / sine),
                speed: Math.min(0.012, angle / Math.max(8, now - drag.time))
              }
            : null;
      }
      drag.x = e.clientX;
      drag.y = e.clientY;
      drag.time = now;
    };
    canvas.onpointerup = (e) => {
      if (drag && drag.total < 5 && !drag.pan) this.pick(e.clientX, e.clientY);
      else if (drag && !drag.pan && performance.now() - drag.time < 80)
        this.inertia = drag.velocity;
      drag = null;
    };
    canvas.onpointercancel = () => (drag = null);
    canvas.ondblclick = (e) => {
      const index = this.pick(e.clientX, e.clientY, false);
      if (index != null) this.onPick(index, { focus: 'anchor' });
    };
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientHeight : 1;
        this.zoom(e.deltaY * unit, e.clientX, e.clientY);
      },
      { passive: false }
    );
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (this.selected >= 0) {
          this.onPick(null);
          e.preventDefault();
        }
        return;
      }
      if (
        !canvas.getClientRects().length ||
        e.target.matches('input,textarea,select,[role=tab]') ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey
      )
        return;
      if (e.key.startsWith('Arrow')) {
        this.inertia = null;
        this.focusTween = null;
        const dx = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0,
          dy = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
        if (e.shiftKey) this.pan(dx * 24, dy * 24);
        else
          this.rotation = normalizeQuaternion(
            multiplyQuaternion(
              trackballRotation(trackball(0, 0), trackball(dx * 0.08, dy * 0.08)),
              this.rotation
            )
          );
        e.preventDefault();
      }
      if (e.key.toLowerCase() === 'f') {
        this.focusSelected();
        e.preventDefault();
      }
      if (e.key === 'Home') {
        this.home();
        e.preventDefault();
      }
      if (['+', '=', '-'].includes(e.key)) {
        const r = canvas.getBoundingClientRect();
        this.zoom(e.key === '-' ? 160 : -160, r.left + r.width / 2, r.top + r.height / 2);
        e.preventDefault();
      }
    });
  }
  updateInertia(delta) {
    if (!this.inertia) return;
    const { axis, speed } = this.inertia,
      angle = (speed * delta) / 2;
    this.rotation = normalizeQuaternion(
      multiplyQuaternion([...axis.map((v) => v * Math.sin(angle)), Math.cos(angle)], this.rotation)
    );
    this.inertia.speed *= Math.exp(-delta / 150);
    if (this.inertia.speed < 0.00002) this.inertia = null;
  }
  pick(clientX, clientY, notify = true) {
    if (!this.anatomy) return null;
    const gl = this.gl,
      rect = this.canvas.getBoundingClientRect(),
      w = this.canvas.width,
      h = this.canvas.height;
    if (w < 9 || h < 9) return null;
    if (!this.pickFramebuffer) {
      this.pickFramebuffer = gl.createFramebuffer();
      this.pickTexture = gl.createTexture();
      this.pickDepth = gl.createRenderbuffer();
    }
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, this.pickTexture);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.pickFramebuffer);
    if (this.pickWidth !== w || this.pickHeight !== h) {
      this.pickWidth = w;
      this.pickHeight = h;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        this.pickTexture,
        0
      );
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.pickDepth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
      gl.framebufferRenderbuffer(
        gl.FRAMEBUFFER,
        gl.DEPTH_ATTACHMENT,
        gl.RENDERBUFFER,
        this.pickDepth
      );
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
        throw Error('Pick target unavailable');
    }
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.BLEND);
    gl.disable(gl.DITHER);
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(this.program);
    const u = this.uniform;
    gl.uniform1i(u.picking, 1);
    gl.uniform1f(u.coarseFade, 1);
    gl.uniform1i(u.resolution, 1);
    gl.uniform1i(u.layer, 0);
    gl.uniform1i(u.points, 0);
    gl.uniform1f(u.opacity, 1);
    const draw = (geometry) => {
      if (geometry) {
        gl.bindVertexArray(geometry.vao);
        gl.drawArrays(gl.LINES, 0, geometry.count);
      }
    };
    if (this.settings.mode === 'circuit') {
      gl.uniform1i(u.resolution, 0);
      draw(this.neighbors);
      draw(this.skeleton);
    } else {
      draw(this.anatomy);
      gl.uniform1i(u.resolution, 2);
      draw(this.autoDetail);
      gl.uniform1i(u.resolution, 0);
      draw(this.skeleton);
    }
    const radius = 4,
      x = Math.max(
        radius,
        Math.min(w - radius - 1, Math.round(((clientX - rect.left) / rect.width) * w))
      ),
      y = Math.max(
        radius,
        Math.min(h - radius - 1, Math.round(((rect.bottom - clientY) / rect.height) * h))
      ),
      size = radius * 2 + 1,
      pixels = new Uint8Array(size * size * 4);
    gl.readPixels(x - radius, y - radius, size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    let best = null,
      distance = Infinity;
    for (let j = 0; j < size; j++)
      for (let i = 0; i < size; i++) {
        const at = (j * size + i) * 4,
          id = pixels[at] + pixels[at + 1] * 256 + pixels[at + 2] * 65536 - 1,
          d = (i - radius) ** 2 + (j - radius) ** 2;
        if (id >= 0 && id < this.n && d < distance) {
          best = id;
          distance = d;
        }
      }
    gl.uniform1i(u.picking, 0);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.DITHER);
    gl.enable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (notify) this.onPick(best === this.selected ? null : best);
    return best;
  }
  home() {
    this.rotation = initialRotation();
    this.focusTo(this.baseCenter, this.baseScale);
  }
  background(width, height, key, render) {
    const gl = this.gl;
    if (!this.backgroundProgram) {
      this.backgroundProgram = this.createProgram(
        `#version 300 es
        precision highp float;out vec2 uv;void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));uv=p;gl_Position=vec4(p*2.-1.,0.,1.);}`,
        `#version 300 es
        precision highp float;in vec2 uv;uniform sampler2D image;out vec4 color;void main(){color=texture(image,uv);}`
      );
      this.backgroundVao = gl.createVertexArray();
      this.backgroundTexture = gl.createTexture();
      this.backgroundFramebuffer = gl.createFramebuffer();
    }
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, this.backgroundTexture);
    if (this.backgroundWidth !== width || this.backgroundHeight !== height) {
      this.backgroundWidth = width;
      this.backgroundHeight = height;
      this.backgroundKey = null;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.backgroundFramebuffer);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        this.backgroundTexture,
        0
      );
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
        throw Error('Background target unavailable');
    }
    if (this.backgroundKey !== key) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.backgroundFramebuffer);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      render();
      this.backgroundKey = key;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.useProgram(this.backgroundProgram);
    gl.uniform1i(gl.getUniformLocation(this.backgroundProgram, 'image'), 4);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(this.backgroundVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.program);
  }
  draw(now) {
    const delta = Math.min(80, now - this.lastDraw);
    this.lastDraw = now;
    if (!this.simPaused) this.visualNow += delta;
    this.updateCamera(now);
    this.updateInertia(delta);
    this.updateLod(now);
    const gl = this.gl,
      rect = this.canvas.getBoundingClientRect(),
      dpr = Math.min(devicePixelRatio || 1, 1.5),
      w = Math.max(1, Math.round(rect.width * dpr)),
      h = Math.max(1, Math.round(rect.height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (this.ready && rect.width) {
      gl.useProgram(this.program);
      const u = this.uniform;
      gl.uniform3fv(u.center, this.center);
      gl.uniform1f(u.scale, this.scale);
      gl.uniformMatrix3fv(u.rotation, false, rotationMatrix(this.rotation));
      gl.uniform1f(u.camera, this.camera);
      gl.uniform1f(u.aspect, w / h);
      gl.uniform1i(u.resolution, 0);
      gl.uniform1f(
        u.coarseFade,
        Math.max(0.01, Math.min(1, Math.pow(this.scale / this.baseScale / 0.5, 3)))
      );
      gl.uniform1f(u.now, this.visualNow / 1000);
      gl.uniform1f(u.waveDuration, this.waveDuration);
      gl.uniform1i(u.focusGroup, this.settings.focusGroup);
      gl.uniform1i(u.circuit, this.settings.mode === 'circuit' ? 1 : 0);
      gl.uniform1i(u.picking, 0);
      gl.uniform1i(u.selected, this.selected);
      const draw = (geometry, points, opacity, size, layer, resolution = 0) => {
        if (!geometry) return;
        gl.uniform1i(u.resolution, resolution);
        gl.uniform1i(u.points, points ? 1 : 0);
        gl.uniform1i(u.layer, layer);
        gl.uniform1f(u.opacity, opacity);
        gl.uniform1f(u.pointSize, size);
        gl.bindVertexArray(geometry.vao);
        gl.drawArrays(points ? gl.POINTS : gl.LINES, 0, geometry.count);
      };
      const circuit = this.settings.mode === 'circuit';
      const key = [
        w,
        h,
        this.sceneRevision,
        this.lodVersion,
        this.selected,
        this.settings.mode,
        this.settings.focusGroup,
        this.settings.anatomyOpacity,
        this.center.join(','),
        this.scale,
        this.camera,
        this.rotation.join(',')
      ].join('|');
      this.background(w, h, key, () => {
        if (!circuit)
          draw(
            this.anatomy,
            false,
            this.settings.anatomyOpacity * (this.settings.mode === 'anatomy' ? 1.5 : 1),
            1,
            0,
            1
          );
        if (!circuit) {
          draw(this.autoDetail, false, 0.045, 1, 1, 2);
          draw(this.autoContacts, true, 0.12, 1.6, 1, 2);
        }
        if (circuit) {
          draw(this.neighbors, false, 0.2, 1, 1);
          draw(this.contacts, true, 0.35, 2.4, 1);
        } else if (this.scale / this.baseScale < 0.35) draw(this.contacts, true, 0.2, 2, 1);
        draw(this.skeleton, false, 0.38, 1, 4);
      });
      if (this.settings.mode !== 'anatomy') {
        if (!circuit) {
          gl.uniform1i(u.points, 0);
          gl.uniform1i(u.layer, 6);
          gl.uniform1f(u.opacity, 0.45);
          gl.uniform1i(u.resolution, 1);
          this.drawFlow();
          draw(this.autoDetail, false, 0.75, 1, 6, 2);
          draw(this.autoContacts, true, 0.95, 4, 6, 2);
        }
        draw(this.skeleton, false, 1, 1, 6);
        if (!circuit && this.scale / this.baseScale < 0.35) draw(this.contactWaves, true, 1, 4, 6);
        if (circuit) {
          draw(this.neighbors, false, 0.65, 1, 6);
          draw(this.contactWaves, true, 1, 4.5, 6);
        }
      }
    }
    this.frameCount++;
    if (now - this.lastFps > 1000) {
      this.fps = Math.round((this.frameCount * 1000) / (now - this.lastFps));
      this.frameCount = 0;
      this.lastFps = now;
    }
    requestAnimationFrame((t) => this.draw(t));
  }
}
