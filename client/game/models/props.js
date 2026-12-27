// Blender로 지은 마을 소품(v3.50): tools/propforge/props.py가 만든 client/assets/props/props.glb를 읽는다.
// 글TF의 맨 위 노드 하나가 소품 하나이고, 그 아래 노드 이름 끝(…_planks)이 게임 재질 이름이다.
// 꼭짓점 색에는 Blender에서 구운 그늘(AO)이 들어 있다. 질감은 게임 재질이 물체 공간 상자 투영으로 입힌다.
// 못 읽으면(파일 없음·Node 테스트) prop()이 null을 돌려주고, 모형 함수는 예전 절차 모형을 쓴다.

import * as THREE from 'three';
import { prep, xf } from './build.js';
import { addScan, addCrates } from './realkit.js';

const PROPS = new Map(); // 소품 이름 → { 재질: BufferGeometry }
let loading = null;

export const propsReady = () => PROPS.size > 0;

// 소품 하나를 재질별 조각으로(매번 복제본). t: xf 변환({x,y,z,rx,ry,rz,s,…})
export function prop(name, t = null) {
  const p = PROPS.get(name);
  if (!p) return null;
  const out = {};
  for (const [mat, g] of Object.entries(p)) out[mat] = t ? xf(g.clone(), t) : g.clone();
  return out;
}

// 소품별 재질 바꿈(v3.53): 우물 지붕은 붉은 기와 대신 나무 너와
const REMAP = { well: { shingle: 'shingleWood' } };

// 모형 kit의 add로 소품을 붙인다. 없으면 false
export function addProp(add, name, t) {
  // 실사(2026-12-27): 스캔이 있는 소품은 스캔으로
  if (name === 'crate' ? addCrates(add, t) : (name === 'barrel' || name === 'bench') && addScan(add, name, t)) return true;
  const p = prop(name, t);
  if (!p) return false;
  const rm = REMAP[name] || {};
  for (const [mat, g] of Object.entries(p)) add(rm[mat] || mat, g);
  return true;
}

const COMP = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const NUM = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const NORM = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };

export function parseGLB(buf) {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('glb 아님');
  const jsonLen = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jsonLen)));
  const binOff = 20 + jsonLen + 8;
  const acc = (i) => {
    const a = json.accessors[i];
    const bv = json.bufferViews[a.bufferView];
    const C = COMP[a.componentType];
    const n = NUM[a.type];
    const off = binOff + (bv.byteOffset || 0) + (a.byteOffset || 0);
    const stride = bv.byteStride || 0;
    let arr;
    if (stride && stride !== n * C.BYTES_PER_ELEMENT) {
      arr = new C(a.count * n);
      const src = new C(buf, binOff + (bv.byteOffset || 0), (bv.byteLength / C.BYTES_PER_ELEMENT) | 0);
      const st = stride / C.BYTES_PER_ELEMENT;
      const base = (a.byteOffset || 0) / C.BYTES_PER_ELEMENT;
      for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) arr[k * n + c] = src[base + k * st + c];
    } else arr = new C(buf.slice(off, off + a.count * n * C.BYTES_PER_ELEMENT));
    if (a.normalized && NORM[a.componentType]) {
      const f = new Float32Array(arr.length);
      for (let k = 0; k < arr.length; k++) f[k] = arr[k] / NORM[a.componentType];
      return { arr: f, n };
    }
    return { arr, n };
  };
  const out = new Map();
  const nodeMatrix = (nd) => {
    const m = new THREE.Matrix4();
    if (nd.matrix) return m.fromArray(nd.matrix);
    return m.compose(
      new THREE.Vector3(...(nd.translation || [0, 0, 0])),
      new THREE.Quaternion(...(nd.rotation || [0, 0, 0, 1])),
      new THREE.Vector3(...(nd.scale || [1, 1, 1])),
    );
  };
  const roots = json.scenes[json.scene || 0].nodes;
  for (const ri of roots) {
    const root = json.nodes[ri];
    const parts = {};
    const walk = (ni, parentM, top) => {
      const nd = json.nodes[ni];
      const M = top ? new THREE.Matrix4() : parentM.clone().multiply(nodeMatrix(nd));
      if (nd.mesh != null) {
        const mat = (nd.name || '').split('_').pop().replace(/\.\d+$/, '');
        for (const pr of json.meshes[nd.mesh].primitives) {
          const g = new THREE.BufferGeometry();
          const pos = acc(pr.attributes.POSITION);
          g.setAttribute('position', new THREE.BufferAttribute(pos.arr, 3));
          if (pr.attributes.NORMAL != null) g.setAttribute('normal', new THREE.BufferAttribute(acc(pr.attributes.NORMAL).arr, 3));
          if (pr.attributes.COLOR_0 != null) {
            const c = acc(pr.attributes.COLOR_0);
            const rgb = new Float32Array(pos.arr.length);
            for (let k = 0, m = pos.arr.length / 3; k < m; k++) for (let j = 0; j < 3; j++) rgb[k * 3 + j] = c.arr[k * c.n + j];
            g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
          }
          if (pr.indices != null) g.setIndex(new THREE.BufferAttribute(acc(pr.indices).arr, 1));
          g.applyMatrix4(M);
          (parts[mat] ||= []).push(prep(g));
        }
      }
      for (const c of nd.children || []) walk(c, M, false);
    };
    walk(ri, null, true);
    const merged = {};
    for (const [mat, list] of Object.entries(parts)) merged[mat] = list.length === 1 ? list[0] : mergeList(list);
    out.set(root.name, merged);
  }
  return out;
}

function mergeList(list) {
  let n = 0;
  for (const g of list) n += g.attributes.position.count;
  const g = new THREE.BufferGeometry();
  for (const [k, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]]) {
    const arr = new Float32Array(n * size);
    let o = 0;
    for (const s of list) {
      arr.set(s.attributes[k].array, o);
      o += s.attributes[k].array.length;
    }
    g.setAttribute(k, new THREE.BufferAttribute(arr, size));
  }
  return g;
}

// 시작할 때 한 번 읽는다. 실패하면 조용히 예전 모형(콘솔에만 알림)
export function loadProps(url = new URL('../../assets/props/props.glb', import.meta.url).href) {
  if (loading) return loading;
  loading = fetch(url)
    .then((r) => {
      if (!r.ok) throw new Error(`props ${r.status}`);
      return r.arrayBuffer();
    })
    .then((buf) => {
      for (const [k, v] of parseGLB(buf)) PROPS.set(k, v);
      return PROPS.size;
    })
    .catch((e) => {
      console.warn('소품 묶음을 못 읽음(예전 모형을 쓴다)', e);
      return 0;
    });
  return loading;
}

// 테스트용: Node에서 파일 버퍼로 채운다
export function setPropsFromBuffer(buf) {
  PROPS.clear();
  for (const [k, v] of parseGLB(buf)) PROPS.set(k, v);
  return PROPS.size;
}
export function clearProps() {
  PROPS.clear();
  loading = null;
}
