// 캐릭터 묶음(JSON+BIN) 읽기: 파이썬 생성기(tools/charforge)가 만든 메시·뼈·질감 목록을 three 형상으로 바꾼다.
import * as THREE from 'three';

const ARR = { f32: Float32Array, u8: Uint8Array, u8n: Uint8Array, u16: Uint16Array, u32: Uint32Array, i16n: Int16Array, u16n: Uint16Array, i8n: Int8Array };

export async function loadPack(url) {
  const [meta, bin] = await Promise.all([
    fetch(url + '.json').then((r) => r.json()),
    fetch(url + '.bin').then((r) => r.arrayBuffer()),
  ]);
  const view = (a) => new ARR[a.type](bin, a.offset, a.count * a.size);
  const meshes = {};
  for (const m of meta.meshes) {
    const g = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(m.attributes)) {
      const norm = a.type.endsWith('n');
      g.setAttribute(k, new THREE.BufferAttribute(view(a), a.size, norm));
    }
    g.setIndex(new THREE.BufferAttribute(view(m.index), 1));
    const dense = Object.keys(m.morphs || {});
    const sparse = Object.keys(m.morphsSp || {});
    const names = [...dense, ...sparse];
    if (names.length) {
      const nv = m.attributes.position.count;
      // 성긴 모프(v3.31)는 움직이는 꼭짓점만 담겨 있어 전체 길이로 펼친다
      const expand = (sp) => {
        const out = new Float32Array(nv * 3);
        const idx = view(sp.idx);
        const d = view(sp.d);
        for (let i = 0; i < idx.length; i++) {
          const o = idx[i] * 3;
          out[o] = (d[i * 3] / 32767) * sp.scale;
          out[o + 1] = (d[i * 3 + 1] / 32767) * sp.scale;
          out[o + 2] = (d[i * 3 + 2] / 32767) * sp.scale;
        }
        return out;
      };
      g.morphAttributes.position = [
        ...dense.map((k) => new THREE.BufferAttribute(view(m.morphs[k]), 3)),
        ...sparse.map((k) => new THREE.BufferAttribute(expand(m.morphsSp[k]), 3)),
      ];
      g.morphTargetsRelative = true;
    }
    g.computeBoundingSphere();
    meshes[m.name] = { geometry: g, material: m.material, bone: m.bone, morphs: names, info: m };
  }
  return { meta, meshes };
}
