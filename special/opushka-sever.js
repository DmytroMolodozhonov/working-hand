import { BufferGeometry, Float32BufferAttribute, Group, Matrix4, Mesh, Vector3 } from 'three';
import { firstBlock, judgeCut, sweepCut } from '../src/game/Dismember.js';
import { SLASH } from '../src/game/SlashRules.js';

const up = new Vector3(0, 1, 0);
const humanLimbs = {
    head: ['neck', 'head'],
    armL: ['uaL', 'faL', 'hdL'],
    armR: ['uaR', 'faR', 'hdR'],
    legL: ['thL', 'snL', 'ftL'],
    legR: ['thR', 'snR', 'ftR'],
};
const endPoint = { hdL: [0, -.15, 0], hdR: [0, -.15, 0], ftL: [0,-.034,.14], ftR: [0,-.034,.14] };

export function cutAt(rig, pig, sweeps, direction, hitDistance) {
    const lines = [], blockers = [];
    if (rig?.B) {
        const { B } = rig;
        for (const [limb, bones] of Object.entries(humanLimbs)) {
            const previous = rig.cuts?.[limb];
            if (previous?.bone === 'neck') continue;
            for (let i = 0; i < bones.length; i++) {
                const bone = bones[i], start = B[bone], next = B[bones[i + 1]];
                if (!next && !endPoint[bone]) break;
                const a = start.getWorldPosition(new Vector3());
                let b = next ? next.getWorldPosition(new Vector3()) : start.localToWorld(new Vector3(...endPoint[bone]));
                if (previous?.bone === bone) b = a.clone().lerp(b, previous.fraction);
                lines.push({ limb, bone, next: bones[i + 1], segment: i, a: a.toArray(), b: b.toArray(),
                    len: a.distanceTo(b), d0: 0, span: previous?.bone === bone ? previous.fraction : 1, tissue:
                        limb === 'head' ? 'neck' : limb.startsWith('arm') ? ['upperArm','forearm','hand'][i] : i === 0 ? 'thigh' : 'shin' });
                if (previous?.bone === bone) break;
            }
        }
        for (const [bone, c, half] of [
            ['chest', [0,.03,0], [.158,.14,.096]],
            ['spine', [0,.025,0], [.137,.12,.091]],
            ['hips', [0,.015,0], [.167,.080,.100]],
        ]) {
            B[bone].updateWorldMatrix(true, false);
            blockers.push({ inv: new Matrix4().copy(B[bone].matrixWorld).invert(), c, half });
        }
    } else if (pig) {
        pig.legs.forEach((joint, i) => {
            if (pig.cuts?.[i]) return;
            lines.push({ limb: 'pigLeg', bone: i, a: joint.getWorldPosition(new Vector3()).toArray(),
                b: joint.localToWorld(new Vector3(0,-.23,0)).toArray(), len: .23 * pig.sc,
                span: 1, d0: 0, tissue: 'shin' });
        });
    }
    for (const step of sweeps) {
        if (step.t1 < hitDistance - 2) continue;
        if (step.t0 > hitDistance + 2) break;
        const { e0a, e0b, e1a, e1b, dt } = step;
        const hit = sweepCut(e0a, e0b, e1a, e1b, lines);
        if (!hit) continue;
        const block = firstBlock(e0a, e0b, e1a, e1b, hit.s, blockers);
        const judged = judgeCut(hit, block, dt, { cutSpeed: 6.5, sides: 2 }, direction.toArray(), SLASH.VIRT_SPEED, hit.line.tissue);
        if (judged.kind !== 'cut') continue;
        const { limb, bone, next, segment, tissue, len, span } = hit.line;
        return { limb, bone, next, segment, tissue, fraction: Math.min(.98, hit.d / Math.max(.0001,len) * span),
            point: hit.point };
    }
    return null;
}

export function validCut(cut, pig) {
    if (!Array.isArray(cut.point) || cut.point.length !== 3 || !cut.point.every(Number.isFinite) ||
        !Number.isFinite(cut.fraction) || cut.fraction < 0 || cut.fraction > 1) return false;
    if (pig) return cut.limb === 'pigLeg' && Number.isInteger(cut.bone) && cut.bone >= 0 && cut.bone < pig.legs.length;
    const bones = Object.hasOwn(humanLimbs, cut.limb) && humanLimbs[cut.limb];
    return !!bones && Number.isInteger(cut.segment) && cut.segment >= 0 &&
        bones[cut.segment] === cut.bone && bones[cut.segment+1] === cut.next &&
        (!!cut.next || !!endPoint[cut.bone]);
}

export function limbsSpeed(rig) {
    const cuts = rig?.cuts;
    return cuts?.legL && cuts.legR ? .2 : cuts?.legL || cuts?.legR ? .4 : 1;
}

export function covered(cut, armour) {
    if (cut.limb === 'head') return !!armour?.helmet;
    if (cut.limb.startsWith('leg')) return !!armour?.legs;
    return cut.segment < 2 && !!armour?.chest;
}

function splitSkinned(mesh, bones, start, axis, point, group) {
    const g = mesh.geometry, position = g.attributes.position;
    const joints = g.attributes.skinIndex, weights = g.attributes.skinWeight;
    if (!joints || !weights) return;
    const indices = mesh.skeleton.bones.map(bone => bones.indexOf(bone.name));
    if (!indices.includes(0)) return;
    const sides = new Uint8Array(position.count), v = new Vector3(), local = new Vector3();
    const base = point.clone().sub(start).dot(axis);
    const components = ['getX','getY','getZ','getW'];
    for (let i = 0; i < position.count; i++) {
        let moved = 0;
        for (let j = 0; j < 4; j++) {
            const component = components[j];
            const bone = indices[joints[component](i)];
            if (bone > 0 || bone === 0 && v.fromBufferAttribute(position, i).sub(start).dot(axis) >= base) moved += weights[component](i);
        }
        sides[i] = moved > .5;
    }
    const stay = [], gone = [], index = g.index;
    for (let i = 0; i < (index?.count ?? position.count); i += 3) {
        const a=index?.getX(i)??i,b=index?.getX(i+1)??i+1,c=index?.getX(i+2)??i+2;
        (sides[a]+sides[b]+sides[c]>=2 ? gone : stay).push(a,b,c);
    }
    if (!gone.length) return;
    const skin = new BufferGeometry(), vertices = [], unique = [], remap = new Map();
    const faces = gone.map(i => {
        if (!remap.has(i)) { remap.set(i, unique.length); unique.push(i); }
        return remap.get(i);
    });
    mesh.updateWorldMatrix(true, false);
    mesh.skeleton.update();
    for (const i of unique) {
        mesh.getVertexPosition(i, local);
        vertices.push(...local.applyMatrix4(mesh.matrixWorld).sub(group.position).toArray());
    }
    skin.setAttribute('position', new Float32BufferAttribute(vertices, 3));
    for (const name of ['uv','aReg','aLP']) {
        const old = g.attributes[name], copy = [];
        if (!old) continue;
        for (const i of unique) for (let j = 0; j < old.itemSize; j++) copy.push(old.array[i*old.itemSize+j]);
        skin.setAttribute(name, new Float32BufferAttribute(copy, old.itemSize));
    }
    skin.setIndex(faces);
    skin.computeVertexNormals();
    const piece = new Mesh(skin, mesh.material);
    piece.castShadow = piece.receiveShadow = true;
    piece.userData.cutGeometry = true;
    group.add(piece);
    if (!Object.hasOwn(mesh.userData,'originalCutIndex')) mesh.userData.originalCutIndex = g.index;
    g.setIndex(stay);
}

export class OpushkaSever {
    constructor(api) {
        this.api = api;
        this.parts = [];
    }

    separate(rig, pig, cut, direction) {
        if (!validCut(cut,pig)) return false;
        const group = new Group();
        group.position.fromArray(cut.point);
        this.api.scene.add(group);
        group.updateMatrixWorld();
        if (pig) {
            const leg = pig.legs[cut.bone];
            if (!leg || pig.cuts?.[cut.bone]) { group.removeFromParent(); return false; }
            (pig.cuts ||= {})[cut.bone] = true;
            // Its meshes use the same geometry and skin as the live pig.
            for (const mesh of leg.children) this.copyPart(mesh, group);
            leg.visible = false;
        } else {
            if (!rig?.B?.[cut.bone]) { group.removeFromParent(); return false; }
            const { B } = rig;
            const cuts = rig.cuts ||= {};
            const prev = cuts[cut.limb];
            if (prev && (prev.segment < cut.segment || prev.bone === cut.bone && prev.fraction <= cut.fraction)) {
                group.removeFromParent();
                return false;
            }
            cuts[cut.limb] = cut;
            const bones = humanLimbs[cut.limb].slice(cut.segment);
            const start = this.api.boneRest(cut.bone);
            const axis = cut.next ? this.api.boneRest(cut.next).sub(start) : new Vector3(...endPoint[cut.bone]);
            const edge = start.clone().addScaledVector(axis, cut.fraction);
            axis.normalize();
            const actor = [];
            rig.root.traverse(node => { if (node.isSkinnedMesh) actor.push(node); });
            for (const mesh of actor) splitSkinned(mesh, bones, start, axis, edge, group);
            const tip = B[bones[bones.length - 1]];
            // Fingers, hair and facial features are mounted on their terminal bone.
            for (const child of tip.children) if (!child.isBone && (child.visible || cut.limb === 'head' && rig._headSeen === false)) {
                this.copyPart(child, group);
                child.visible = false;
                (rig.hiddenCuts ||= new Set()).add(child);
            }
        }
        if (!group.children.length) {
            group.removeFromParent();
            return true;
        }
        this.parts.push({ group, v: direction.clone().multiplyScalar(3).addScaledVector(up, 1.7),
            spin: new Vector3(2,1,1.7), time: 0 });
        if (this.parts.length > 24) this.remove(this.parts.shift());
        return true;
    }

    restore(rig, pig) {
        if (pig?.cuts) {
            delete pig.cuts;
            for (const leg of pig.legs) leg.visible = true;
        }
        if (!rig?.cuts) return;
        delete rig.cuts;
        rig._headSeen = null;
        for (const node of rig.hiddenCuts || []) node.visible = true;
        rig.hiddenCuts?.clear();
        rig.root.traverse(node => {
            if (!Object.hasOwn(node.userData,'originalCutIndex')) return;
            node.geometry.setIndex(node.userData.originalCutIndex);
            delete node.userData.originalCutIndex;
        });
    }

    copyPart(node, group) {
        node.updateWorldMatrix(true, true);
        const copy = node.clone(true);
        copy.visible = true;
        group.add(copy);
        const matrix = new Matrix4().copy(group.matrixWorld).invert().multiply(node.matrixWorld);
        matrix.decompose(copy.position, copy.quaternion, copy.scale);
    }

    update(dt) {
        for (const part of this.parts) {
            const { group, v } = part, p = group.position;
            part.time += dt;
            const floor = this.api.liftFloor(p.x,p.z,p.y+.25) + .085;
            if (p.y > floor || v.lengthSq() > .025) {
                v.y -= dt*9.8;
                p.addScaledVector(v, dt);
                group.rotateOnAxis(part.spin.clone().normalize(), part.spin.length()*dt);
                if (p.y < floor) {
                    p.y = floor;
                    v.multiplyScalar(.44);
                    v.y = v.y < -.6 ? -v.y*.55 : 0;
                    part.spin.multiplyScalar(.65);
                }
            }
        }
        this.parts = this.parts.filter(part => {
            if (part.time < 24) return true;
            this.remove(part);
            return false;
        });
    }

    remove(part) {
        part.group.removeFromParent();
        part.group.traverse(node => { if (node.userData.cutGeometry) node.geometry.dispose(); });
    }
}
