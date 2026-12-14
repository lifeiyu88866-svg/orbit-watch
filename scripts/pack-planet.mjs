// Called from planet-surfaces.py. Keep positions directly usable by EarthView without node transforms.
import fs from 'node:fs';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';

const [name, folder] = process.argv.slice(2);
if (!['earth', 'moon'].includes(name)) throw new Error('Unknown planet');
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const gltf = {
  asset: { version: '2.0', generator: 'Orbit Watch / planet-surfaces.py',
    copyright: name === 'moon' ? 'Topography: NASA/GSFC, LRO LOLA' : 'Topography: NOAA/NGDC ETOPO5' },
  extensionsUsed: ['EXT_meshopt_compression'], extensionsRequired: ['EXT_meshopt_compression'],
  scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name, mesh: 0 }],
  meshes: [{ name, primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2, COLOR_0: 3 }, indices: 4, material: 0 }] }],
  materials: [{ name: name + '-surface', pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.94 } }],
  accessors: [], bufferViews: [], buffers: [{ byteLength: 0 }, { byteLength: 0, extensions: { EXT_meshopt_compression: { fallback: true } } }],
};
const chunks = [];
function add(key, type, componentType, stride, bits = 0) {
  const data = fs.readFileSync(folder + '/' + key);
  const count = data.length / stride;
  const mode = key === 'idx' ? 'TRIANGLES' : 'ATTRIBUTES';
  const filter = bits ? 'EXPONENTIAL' : 'NONE';
  const payload = bits
    ? MeshoptEncoder.encodeFilterExp(new Float32Array(data.buffer, data.byteOffset, data.length / 4), count, stride, bits, 'SharedVector')
    : data;
  const packed = MeshoptEncoder.encodeGltfBuffer(payload, count, stride, mode, 0);
  const source = { buffer: 0, byteOffset: gltf.buffers[0].byteLength, byteLength: packed.length, count, byteStride: stride, mode, filter };
  const view = { buffer: 1, byteOffset: gltf.buffers[1].byteLength, byteLength: data.length,
    target: mode === 'TRIANGLES' ? 34963 : 34962, extensions: { EXT_meshopt_compression: source } };
  const accessor = { bufferView: gltf.bufferViews.length, componentType, count, type };
  if (key === 'uv' || key === 'color') accessor.normalized = true;
  if (key === 'pos') {
    const dst = new Float32Array(count * 3);
    MeshoptDecoder.decodeGltfBuffer(new Uint8Array(dst.buffer), count, stride, packed, mode, filter);
    accessor.min = [Infinity, Infinity, Infinity];
    accessor.max = [-Infinity, -Infinity, -Infinity];
    dst.forEach((v, i) => {
      accessor.min[i%3] = Math.min(accessor.min[i%3], v);
      accessor.max[i%3] = Math.max(accessor.max[i%3], v);
    });
  }
  gltf.accessors.push(accessor); gltf.bufferViews.push(view);
  const pad = (4 - packed.length%4)%4;
  chunks.push(packed, Buffer.alloc(pad));
  gltf.buffers[0].byteLength += packed.length + pad;
  gltf.buffers[1].byteLength += data.length;
}
add('pos', 'VEC3', 5126, 12, 23);
add('normal', 'VEC3', 5126, 12, 15);
add('uv', 'VEC2', 5123, 4);
add('color', 'VEC4', 5121, 4);
add('idx', 'SCALAR', 5125, 4);
const words = (...values) => {
  const bytes = Buffer.alloc(values.length*4);
  values.forEach((v,i) => bytes.writeUInt32LE(v, i*4));
  return bytes;
};
const bin = Buffer.concat(chunks);
const json = Buffer.from(JSON.stringify(gltf));
const padded = Buffer.concat([json, Buffer.alloc((4-json.length%4)%4, 32)]);
const glb = Buffer.concat([words(0x46546c67, 2, padded.length+bin.length+28, padded.length, 0x4e4f534a), padded,
  words(bin.length, 0x004e4942), bin]);
fs.writeFileSync('public/models/' + name + '.glb', glb);
console.log(name, glb.length, gltf.accessors[0], gltf.accessors[4].count/3, 'triangles');
