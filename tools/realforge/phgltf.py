# Poly Haven glTF(CC0) 읽기. 자료는 REAL_SRC/<이름>/<이름>.gltf 에 받아 둔다(fetch.py).
import json,numpy as np,os
SRC=os.environ.get("REAL_SRC","/tmp/lab/a")
C={5126:np.float32,5125:np.uint32,5123:np.uint16,5121:np.uint8};N={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}
def load(name):
    d=f'{SRC}/{name}/';j=json.load(open(d+name+'.gltf'));B=[np.memmap(d+b['uri'],np.uint8,'r') for b in j['buffers']]
    def acc(i):
        a=j['accessors'][i];v=j['bufferViews'][a['bufferView']];o=v.get('byteOffset',0)+a.get('byteOffset',0);n=N[a['type']];t=C[a['componentType']]
        return np.frombuffer(B[v['buffer']][o:o+a['count']*n*np.dtype(t).itemsize],t).reshape(-1,n) if n>1 else np.frombuffer(B[v['buffer']][o:o+a['count']*np.dtype(t).itemsize],t)
    out=[]
    for nd in j['nodes']:
        if 'mesh' not in nd: continue
        for p in j['meshes'][nd['mesh']]['primitives']:
            m=j['materials'][p['material']];A=p['attributes'];g=lambda k:acc(A[k])
            tx=lambda t:j['images'][j['textures'][t['index']]['source']]['uri'] if t else None
            s=np.array(nd.get('scale',[1,1,1]),np.float32)
            out.append(dict(mesh=j['meshes'][nd['mesh']]['name'],mat=m['name'],pos=g('POSITION')*s,nor=g('NORMAL'),uv=g('TEXCOORD_0') if 'TEXCOORD_0' in A else np.zeros((len(g('POSITION')),2),np.float32),idx=acc(p['indices']).astype(np.int64),map=tx(m['pbrMetallicRoughness'].get('baseColorTexture')),nmap=tx(m.get('normalTexture')),rot=nd.get('rotation'),tr=nd.get('translation')))
    return out
