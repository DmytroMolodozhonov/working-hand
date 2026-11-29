/**
 * GroundVortexFx.js — the blocks of «Ground Vortex» (flying round, in a train, in the shield, thrown) drawn as the world's own blocks.
 *
 * One InstancedMesh per kind of block (a draw call each, a dozen at most): the cube's patterns are the terrain's (VoxelShading:
 * grass blades, stone grain, sand ripples…) worked out from the place the block WAS (`aCell`), so the pattern stays on the block
 * as it tumbles instead of sliding over it; each block has its own colour for the sides and for the top (a grass block keeps its
 * green cap). One shared material (one shader, made on loading — `sample()`); geometries are made once per kind and kept.
 * Nothing is drawn here for a block that is not added this frame: `begin()` … `add()` … `end()` every frame.
 */

import * as THREE from 'three';
import { BLOCK,BASE_COLORS, patternOf } from '../world/Terrain.js';
import { applyVoxelDetail } from '../world/VoxelShading.js';

const CAP = 2048; // bounded capacity for nearby elemental settlements plus players; upload only the used prefix
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();

function uploadPrefix(attribute, count) {
    if (attribute.addUpdateRange) {
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0, count);
    } else {
        attribute.updateRange.offset = 0;
        attribute.updateRange.count = count;
    }
    attribute.needsUpdate = true;
}

/** The block material: the world's voxel shader with the pattern anchored to each block and its own side / top colour. */
export function blockSwarmMaterial() {
    const mat = applyVoxelDetail(new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 8, specular: 0x111111, side: THREE.DoubleSide }));
    const base = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, r) => {
        base(shader, r);
        shader.vertexShader = shader.vertexShader
            .replace('varying vec3 vVoxPos;', 'varying vec3 vVoxPos;\nattribute vec3 aCell;\nattribute vec3 aSide;\nattribute vec3 aTopC;\nattribute float gTop;\nattribute float aSharp;')
            .replace('vVoxPos = (modelMatrix * vec4(transformed, 1.0)).xyz;', 'vVoxPos = transformed + aCell;')
            .replace('vVoxNormal = normalize(mat3(modelMatrix) * normal);', 'vVoxNormal = normal;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat tip=step(position.z,-.49)*aSharp; transformed.xy*=1.-tip; transformed.z-=.45*tip;')
            .replace('#include <color_vertex>', '#include <color_vertex>\n\tvColor.xyz = mix(aSide, aTopC, gTop);');
    };
    mat.customProgramCacheKey = () => 'gvortex-voxel-morph-1';
    return mat;
}

function continuousSwarmMaterial() {
    const material = new THREE.MeshStandardMaterial({roughness:.94,vertexColors:true});
    material.onBeforeCompile = shader => {
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nattribute vec3 aCell; attribute vec3 aSide; attribute vec3 aTopC; attribute float gTop; attribute float aSharp; varying vec3 vStone;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvStone=position+aCell; float tip=smoothstep(.34,.50,-position.z)*aSharp; transformed.xy*=1.0-.82*tip; transformed.z-=.34*tip;')
            .replace('#include <color_vertex>', '#include <color_vertex>\nvColor.xyz=mix(aSide,aTopC,gTop);');
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vStone;')
            .replace('#include <color_fragment>', `#include <color_fragment>
                float vein=sin(vStone.y*15.0+sin(vStone.x*5.0+vStone.z*7.0)*1.8);
                float grain=sin(dot(vStone,vec3(93.7,83.2,121.9)))*sin(vStone.z*127.5-vStone.x*122.9);
                diffuseColor.rgb*=.93+vein*.048+grain*.062;`);
    };
    material.customProgramCacheKey=()=> 'smooth-ground-vortex';
    return material;
}

/** A unit cube for a kind of block: the terrain's pattern id, full daylight, the top face marked. */
function blockGeometry(type, lush, smooth) {
    const g = new THREE.BoxGeometry(1, 1, 1, ...Array(3).fill(smooth ? 3 : 1));
    if (smooth) {
        const points = g.attributes.position, point = new THREE.Vector3();
        for (let i = 0; i < points.count; i++) {
            point.fromBufferAttribute(points,i);
            point.lerp(point.clone().normalize().multiplyScalar(.64),.21);
            points.setXYZ(i,point.x,point.y,point.z);
        }
        g.computeVertexNormals();
    }
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3).fill(1), pat = new Float32Array(n).fill(patternOf(type, lush)), sky = new Float32Array(n).fill(1), top = new Float32Array(n);
    const nor = g.attributes.normal;
    for (let i = 0; i < n; i++) top[i] = nor.getY(i) > 0.5 ? 1 : 0;
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('voxPat', new THREE.BufferAttribute(pat, 1));
    g.setAttribute('voxSky', new THREE.BufferAttribute(sky, 1));
    g.setAttribute('gTop', new THREE.BufferAttribute(top, 1));
    g.userData.shared = true;
    return g;
}

/** The colour a block of this kind has when its own colours are not known (a far friend's vortex): the terrain's base, a little varied by `k`. */
export function swarmColor(type, k, isTop, out = _c) {
    out.setHex(BASE_COLORS[type] ?? 0x888888);
    const r = Math.sin(k * 12.9898 + (isTop ? 4.1 : 0)) * 43758.5453;
    return out.multiplyScalar(0.94 + 0.12 * (r - Math.floor(r)));
}

export class BlockSwarmFx {
    constructor(scene, smooth = false) {
        this.scene = scene;
        this.smooth = smooth;
        this.mat = smooth ? continuousSwarmMaterial() : blockSwarmMaterial();
        this.kinds = new Map(); // block type → {mesh, cell, side, top, n}
        this.lush = false;
        this.touched = [];
    }

    _kind(type, blade = false) {
        const key=type+(blade?':blade':':block');
        let k = this.kinds.get(key);
        if (k) return k;
        const geo = blockGeometry(type, this.lush, this.smooth);
        const cell = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3), 3).setUsage(THREE.DynamicDrawUsage);
        const side = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3), 3).setUsage(THREE.DynamicDrawUsage);
        const top = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3), 3).setUsage(THREE.DynamicDrawUsage);
        const sharp=new THREE.InstancedBufferAttribute(new Float32Array(CAP),1).setUsage(THREE.DynamicDrawUsage);
        geo.setAttribute('aSharp',sharp);
        geo.setAttribute('aCell', cell); geo.setAttribute('aSide', side); geo.setAttribute('aTopC', top);
        const mesh = new THREE.InstancedMesh(geo, this.mat, CAP);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.frustumCulled = false;
        mesh.castShadow = false; mesh.receiveShadow = false;
        mesh.count = 0;
        mesh.visible = false;
        this.scene.add(mesh);
        k = { mesh, cell, side, top, sharp, n: 0 };
        this.kinds.set(key, k);
        return k;
    }

    begin(lush = false) {
        this.lush = !!lush;
        for (const k of this.kinds.values()) k.n = 0;
    }

    /**
     * One block this frame. b: {t (type), cx, cy, cz (the cell it was lifted from: the pattern's anchor), side: [r, g, b], top: [r, g, b]}.
     * pos {x, y, z}, quat {x, y, z, w}, scale (1 = a whole block).
     */
    add(b, pos, quat, scale = 1) {
        const k = this._kind(b.blade ? BLOCK.STONE : b.t, !!b.blade);
        if (k.n >= CAP) return;
        const i = k.n++;
        _m.compose(_p.set(pos.x, pos.y, pos.z), _q.set(quat.x, quat.y, quat.z, quat.w), _s.set(scale, scale, scale));
        k.mesh.setMatrixAt(i, _m);
        k.cell.setXYZ(i, b.cx, b.cy, b.cz);
        k.sharp.setX(i,b.blade?(b.sharp??1):0);
        k.side.setXYZ(i, b.blade ? .52 : b.side[0], b.blade ? .48 : b.side[1], b.blade ? .4 : b.side[2]);
        k.top.setXYZ(i, b.blade ? .52 : b.top[0], b.blade ? .48 : b.top[1], b.blade ? .4 : b.top[2]);
    }

    end() {
        for (const k of this.kinds.values()) {
            k.mesh.count = k.n;
            k.mesh.visible = k.n > 0;
            if (!k.n) continue;
            uploadPrefix(k.mesh.instanceMatrix, k.n * 16);
            for (const attribute of [k.cell, k.side, k.top]) uploadPrefix(attribute, k.n * 3);
            uploadPrefix(k.sharp, k.n);
        }
    }

    /** One block drawn out of sight so that the shader is compiled on the loading screen (Game.prewarm). */
    sample(blade = false) {
        const k = this._kind(1, blade);
        const im = new THREE.InstancedMesh(k.mesh.geometry, this.mat, 1); // (a copy for the prewarm zoo: the real one stays in the scene)
        _m.makeTranslation(0, -1000, 0);
        im.setMatrixAt(0, _m);
        im.frustumCulled = false;
        return im;
    }

    dispose() {
        for (const k of this.kinds.values()) {
            this.scene.remove(k.mesh);
            k.mesh.geometry.dispose();
            k.mesh.dispose?.();
        }
        this.kinds.clear();
        this.mat.dispose();
    }
}
