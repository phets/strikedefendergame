/**
 * The game's glTF loader reads meshopt-compressed files (a video game; src/render/look/ktx2.ts): a model packed with
 * EXT_meshopt_compression (destruction-prototypes A's collapses at half the size) loads with its geometry and animation.
 *
 * @module
 */
import { expect, test } from 'vitest';
import { NodeIO, Document } from '@gltf-transform/core';
import { EXTMeshoptCompression } from '@gltf-transform/extensions';
import { meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

test('a meshopt-compressed model and its animation load', async () => {
  // A triangle with a key or two, compressed as the pack would.
  const doc = new Document(), buf = doc.createBuffer();
  const pos = doc.createAccessor().setType('VEC3').setArray(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0])).setBuffer(buf);
  const mesh = doc.createMesh().addPrimitive(doc.createPrimitive().setAttribute('POSITION', pos));
  const node = doc.createNode('chunk_00').setMesh(mesh);
  doc.createScene().addChild(node);
  const times = doc.createAccessor().setType('SCALAR').setArray(new Float32Array([0, 1])).setBuffer(buf), moves = doc.createAccessor().setType('VEC3').setArray(new Float32Array([0, 0, 0, 2, 0, 0])).setBuffer(buf);
  const sampler = doc.createAnimationSampler().setInput(times).setOutput(moves);
  doc.createAnimation('collapse').addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath('translation').setSampler(sampler));
  await MeshoptEncoder.ready;
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'high' }));
  const io = new NodeIO().registerExtensions([EXTMeshoptCompression]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
  const bytes = await io.writeBinary(doc);
  expect(doc.getRoot().listExtensionsUsed().some(e => e.extensionName === 'EXT_meshopt_compression')).toBe(true);
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, '');
  expect(gltf.scene.getObjectByName('chunk_00')).toBeTruthy();
  expect(gltf.animations[0]!.name).toBe('collapse');
});
