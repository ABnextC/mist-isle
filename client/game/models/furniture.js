// 집 가구 모형(v3.24): items.json의 furnish.model 이름 → 모형. 원점은 바닥(벽걸이는 벽면), 앞은 +z.
// 새 가구 = 여기에 모양 하나 + 물건 데이터의 furnish 한 줄. 모르는 이름은 나무 상자로 그린다.
import * as THREE from 'three';
import { P } from './build.js';
import { addScan, addCrates } from './realkit.js';
import { realRocks } from './rockkit.js';
import { emberBed, bed, table, chair, shelf, chest, rug } from './interior.js';

const box = (w, h, d, t = {}, c = 0xffffff) => P(new THREE.BoxGeometry(w, h, d), c, t);
const cyl = (rt, rb, h, seg, t = {}, c = 0xffffff) => P(new THREE.CylinderGeometry(rt, rb, h, seg), c, t);
const V = (x, y, z) => new THREE.Vector3(x, y, z);

const MODELS = {
  crate: (a) => {
    if (addCrates(a, { s: 0.7 })) return;
    a('planks', box(0.7, 0.7, 0.7, { y: 0.35 }));
    for (const s of [-1, 1]) a('planksDark', box(0.08, 0.72, 0.72, { x: s * 0.3, y: 0.35 }));
  },
  stool: (a) => addScan(a, 'stool') || chair(a, 0, 0, 0, 0),
  table: (a) => {
    if (addScan(a, 'table', { sx: 0.9, sy: 1.35, sz: 1.3 })) return;
    table(a, 0, 0, 0, 1.6, 0.9, 0);
  },
  bed: (a) => bed(a, 0, 0, 0, 0),
  rug: (a) => rug(a, 0, 0, 0, 2.2, 1.5),
  shelf: (a) => shelf(a, 0, 0, 0.2, 0, 1.4),
  chest: (a) => addScan(a, 'chest') || chest(a, 0, 0, 0, 0),
  lamp: (a, fx) => {
    a('iron', cyl(0.12, 0.16, 0.06, 8, { y: 0.03 }));
    a('iron', cyl(0.025, 0.025, 1.3, 6, { y: 0.7 }));
    // 실사: 받침대 위에 나무 등을 올리고 그 속의 초에 불을 켠다(v3.91)
    if (addScan(a, 'lantern', { y: 1.33, s: 1.15 })) {
      fx.candles.push(V(0, 1.524, -0.01)); // 등 속에 든 초의 심지
    } else a('coal', cyl(0.11, 0.09, 0.2, 8, { y: 1.42 }));
    fx.lights.push({ p: V(0, 1.45, 0), kind: 'torch' });
  },
  brazier: (a, fx) => {
    a('stone', cyl(0.5, 0.35, 0.5, 8, { y: 0.25 }));
    if (realRocks()) emberBed(a, 0, 0.49, 0, 0.8, 0.8, true);
    else a('coal', cyl(0.42, 0.42, 0.06, 8, { y: 0.52 }));
    fx.fires.push({ p: V(0, 0.6, 0), s: 0.55, low: true, fine: true });
    fx.hearths.push({ p: V(0, 0.55, 0), s: 0.75 });
    fx.lights.push({ p: V(0, 0.9, 0), kind: 'torch' });
  },
  stone: (a) => {
    a('stone', cyl(0.3, 0.38, 0.9, 7, { y: 0.45 }));
    a('coal', cyl(0.12, 0.12, 0.04, 6, { y: 0.92 }));
  },
  screen: (a) => {
    for (const i of [-1, 0, 1]) a('planksDark', box(0.62, 1.7, 0.05, { x: i * 0.6, y: 0.88, z: i === 0 ? 0 : 0.18, ry: i * 0.5 }));
  },
  scroll: (a) => {
    a('plaster', box(0.55, 0.9, 0.03, { y: 1.6, z: 0.03 }, 0xe8dcc0));
    for (const y of [1.17, 2.03]) a('planksDark', cyl(0.035, 0.035, 0.62, 6, { y: 1.6 + (y - 1.6), z: 0.04, rz: Math.PI / 2 }));
  },
  plant: (a) => {
    a('stone', cyl(0.28, 0.2, 0.4, 8, { y: 0.2 }));
    for (let i = 0; i < 5; i++) a('barkDark', cyl(0.02, 0.03, 0.7, 4, { x: Math.sin(i * 1.3) * 0.15, y: 0.7, z: Math.cos(i * 1.3) * 0.15, rz: Math.sin(i) * 0.3, rx: Math.cos(i) * 0.3 }));
  },
  chime: (a) => {
    a('planksDark', box(0.5, 0.06, 0.1, { y: 2.1, z: 0.05 }));
    for (let i = 0; i < 4; i++) a('iron', cyl(0.018, 0.018, 0.5 + i * 0.06, 5, { x: -0.18 + i * 0.12, y: 1.8 - i * 0.03, z: 0.07 }));
  },
  stand: (a) => {
    a('planksDark', box(0.06, 1.6, 0.06, { y: 0.8 }));
    a('planksDark', box(0.7, 0.06, 0.06, { y: 1.45 }));
    a('iron', box(0.5, 0.7, 0.2, { y: 1.05 }));
    a('planksDark', box(0.5, 0.06, 0.4, { y: 0.03 }));
  },
  tank: (a) => {
    a('planksDark', box(1.0, 0.7, 0.5, { y: 0.35 }));
    a('glass', box(0.9, 0.5, 0.4, { y: 0.95 }));
    a('planksDark', box(1.0, 0.05, 0.5, { y: 1.22 }));
  },
  trophy: (a) => {
    a('planksDark', box(0.55, 0.55, 0.06, { y: 1.7, z: 0.03 }));
    a('clothRed', box(0.4, 0.4, 0.04, { y: 1.7, z: 0.07 }));
    a('iron', cyl(0.07, 0.07, 0.06, 6, { y: 1.7, z: 0.11, rx: Math.PI / 2 }));
  },
  keepsake: (a) => {
    a('planksDark', cyl(0.3, 0.34, 0.8, 8, { y: 0.4 }));
    a('woodBox', box(0.22, 0.22, 0.22, { y: 0.91, ry: 0.5 }));
    a('clothRed', box(0.1, 0.1, 0.1, { y: 1.07, ry: 0.5 }));
  },
};

export function furnitureModel(name) {
  const parts = {};
  const fx = { fires: [], smokes: [], lights: [], glows: [], candles: [], hearths: [] };
  const add = (m, g) => ((parts[m] ||= []).push(g), g);
  (MODELS[name] || MODELS.crate)(add, fx);
  return { parts, fx };
}
