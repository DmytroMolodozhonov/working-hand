import { Scene, Vector3 } from 'three';
import { segmentToSegment } from '../src/game/SegmentContact.js';
import { INSP, Inspirius, inspiriusBlock, inspiriusDamage, inspiriusFront, inspiriusThrow } from '../src/game/Inspirius.js';
import { SoundManager } from '../src/audio/SoundManager.js';

const vector = value => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
const unit = value => vector(value) && Math.abs(value.reduce((sum, component) => sum + component ** 2, 0) - 1) < .04;
const packed = value => value.toArray().map(component => Math.round(component * 1000) / 1000);

export class OpushkaInspirius extends Inspirius {
    constructor(spells) {
        const api = spells.api, point = new Vector3(), velocity = new Vector3();
        super({
            scene: api.scene, camera: api.camera, renderer: api.renderer,
            character: { group: { get position() { return api.player().pos; } } },
            world: { terrain: { data: { topLayer: (x, z) => api.groundH(x, z) + .5 } } },
            fx: {
                get shake() { return spells.shake; },
                set shake(value) { spells.shake = value; },
                lightFlash: (at, color, intensity, time) => spells.flash(at, color, intensity * .22, time),
                glow: { spawn: (x, y, z, vx, vy, vz, color, size, life) => spells.glow.spawn(
                    point.set(x, y, z), velocity.set(vx, vy, vz), color, size * .42, life, { grav: 0, drag: 1 }) },
                smoke: { spawn: (x, y, z, vx, vy, vz, color, size, life) => spells.smoke.spawn(
                    point.set(x, y, z), velocity.set(vx, vy, vz), color, size, life, { alpha: .40, grow: .48 }) },
                debris: { spawn: (x, y, z, vx, vy, vz, color, size, life) => spells.clods.throwClod(
                    point.set(x, y, z), velocity.set(vx, vy, vz), color, size, life) },
            },
            sound: {
                prepareInspirius: () => this.prepareAudio(),
                playInspiriusCast: at => spells.sound(spells.snd?.inspCast ? 'inspCast' : 'fxElectrum', at, .95),
                playInspiriusZap: at => spells.sound(spells.snd?.inspZap ? 'inspZap' : 'fxElectrum', at, .42),
                playInspiriusBlast: at => spells.sound(spells.snd?.inspBlast ? 'inspBlast' : 'boomMax', at, 1.25, null, { ref: 55 }),
            },
        });
        this.spells = spells;
        this.api = api;
        this.completed = new Map();
    }

    samples() {
        const { scene, fx } = this.game;
        this.game.scene = new Scene();
        this.game.fx = null;
        this._buildOrb({ p: new Vector3() });
        this._buildBlast({ p: new Vector3() });
        const groups = this.game.scene.children.slice();
        Object.assign(this.game, { scene, fx });
        this._warmed = true;
        return groups;
    }

    prepareAudio() {
        const context = this.api.audio();
        if (!context) return false;
        const { spells } = this;
        if (!spells.snd) return false;
        const synthesizer = SoundManager.prototype;
        if (!spells.snd.inspCast) spells.snd.inspCast = synthesizer._synthElectric.call({ context }, 1.4, true);
        else if (!spells.snd.inspZap) spells.snd.inspZap = synthesizer._synthElectric.call({ context }, .3, false);
        else {
            this.blastSound ??= synthesizer._synthMegaBlastGen.call({ context }, 6);
            const step = this.blastSound.next();
            if (step.done) {
                spells.snd.inspBlast = step.value;
                this.blastSound = null;
                return true;
            }
        }
        return false;
    }

    aim() {
        const { api, spells } = this;
        const wand = !spells.me.wandOut && api.wandHeld?.() !== false;
        if (wand || !api.armsLive()) return spells.aim(false);
        const hand = ['R', 'L'].find(side => api.armRaised?.(side));
        const grip = hand && spells.waterGrip(hand);
        return grip && { o: grip.p, d: grip.d };
    }

    cast() {
        const { spells, api } = this;
        if (this.busy || this.pending) return;
        const why = inspiriusBlock({
            enabled: !spells.noHarm, creative: spells.noHarm,
            max: spells.maxMana, mana: spells.mana, wand: !spells.me.wandOut && api.wandHeld?.() !== false,
        });
        if (why) {
            api.hud({ wand: 'Возьмите палочку в руку', max: 'Inspirius требует 500 ячеек маны', mana: 'Не хватает маны' }[why]);
            return;
        }
        const aim = this.aim();
        if (!aim) { api.hud('Поднимите руку и направьте шар'); return; }
        const by = spells._myId(), id = ++spells._seq;
        const cost = spells.noHarm ? 0 : INSP.COST;
        spells.mana -= cost;
        const net = api.net(), data = { id, by, o: packed(aim.o), d: packed(aim.d) };
        if (net?.isClient) {
            this.pending = { id, cost, at: performance.now() };
            net.send({ t: 'opinspirius', mode: 'ask', ...data });
        } else this.start(data, net);
    }

    start(data, net) {
        const { id, by, o, d } = data;
        if (this.orbs.some(orb => orb.by === by)) return;
        const local = by === this.spells._myId();
        const orb = this._launch(new Vector3(...o), new Vector3(...d), by, local);
        orb.id = id;
        orb.send = 0;
        orb.wanted = orb.d.clone();
        if (local) {
            this.pending = null;
            this.api.hud('Inspirius · ведите электрический шар палочкой');
        }
        this.spells.noteInvisibleAction(by);
        if (net?.isHost) net.send({ t: 'opinspirius', mode: 'start', id, by, o, d });
    }

    receive(message, net) {
        const { from, by, id, mode, o, d, p } = message;
        if (!Number.isSafeInteger(id)) return;
        if (net.isHost && from) {
            const peer = this.api.remotes().get(from);
            if (mode === 'ask') {
                if (!peer?.target || peer.dead || !unit(d) || !vector(o) ||
                    peer.P.pos.distanceToSquared(new Vector3(...o)) > 4 ** 2 ||
                    this.orbs.some(orb => orb.by === from)) {
                    net.sendTo(from, { t: 'opinspirius', from: 'H', mode: 'reject', id });
                    return;
                }
                this.start({ id, by: from, o, d }, net);
            }
            if (mode === 'aim' && peer?.target && !peer.dead && unit(d)) {
                const orb = this.orbs.find(active => active.id === id && active.by === from);
                if (orb) orb.wanted.fromArray(d).normalize();
            }
            return;
        }
        if (!net.isClient || from !== 'H') return;
        if (mode === 'reject' && this.pending?.id === id) this.refund();
        if (mode === 'start' && typeof by === 'string' && vector(o) && unit(d)) this.start(message, net);
        const orb = this.orbs.find(active => active.id === id && active.by === by);
        if (mode === 'state' && orb && vector(p) && unit(d)) {
            orb.net ??= { p: new Vector3(), d: new Vector3() };
            orb.net.p.fromArray(p);
            orb.net.d.fromArray(d).normalize();
            orb.net.t = 0;
        } else if (mode === 'boom' && typeof by === 'string' && vector(p)) {
            const key = by + ':' + id;
            if (this.completed.has(key)) return;
            this.completed.set(key, performance.now());
            if (orb) this._dropOrb(orb);
            this.explode(new Vector3(...p), by);
        }
    }

    sync(player, net) {
        for (const { by, id, p, d } of this.orbs) {
            net.sendTo(player, { t: 'opinspirius', from: 'H', mode: 'start', by, id, o: packed(p), d: packed(d) });
        }
    }

    refund() {
        const { spells } = this;
        spells.mana = Math.min(spells.maxMana, spells.mana + this.pending.cost);
        this.pending = null;
        this.api.hud('Шар не появился. Мана возвращена');
    }

    update(dt) {
        const net = this.api.net(), now = performance.now();
        if (this.pending && (!net?.isClient || now - this.pending.at > 10000)) this.refund();
        for (const [key, at] of this.completed) if (now - at > 15000) this.completed.delete(key);
        super.update(dt);
    }

    _fly(orb, dt) {
        const { spells, api } = this, net = api.net(), prev = orb.p.clone();
        orb.t += dt;
        orb.send -= dt;
        if (orb.mine && !spells.me.dead && (spells.noHarm || !spells.me.wandOut && api.wandHeld?.() !== false)) {
            const aim = this.aim();
            if (aim) {
                orb.wanted.copy(aim.d);
                if (net?.isClient && orb.send <= 0) {
                    net.send({ t: 'opinspirius', mode: 'aim', id: orb.id, d: packed(aim.d) });
                    orb.send = .10;
                }
            }
        }
        if (net?.isClient) {
            if (orb.net) {
                orb.net.t = Math.min(.25, orb.net.t + dt);
                orb.p.lerp(orb.net.p.clone().addScaledVector(orb.net.d, INSP.SPEED * orb.net.t), Math.min(1, dt * 10));
                orb.d.copy(orb.net.d);
            } else orb.p.addScaledVector(orb.d, INSP.SPEED * dt);
            if (orb.t > INSP.LIFE + 4) this._dropOrb(orb);
        } else {
            const angle = orb.d.angleTo(orb.wanted);
            if (angle > .001) orb.d.lerp(orb.wanted, Math.min(1, INSP.STEER * dt / angle)).normalize();
            orb.p.addScaledVector(orb.d, INSP.SPEED * dt);
            const hit = this._touch(prev, orb.p, orb);
            if (hit || orb.t >= INSP.LIFE) {
                const at = new Vector3(...packed(hit || orb.p));
                this._dropOrb(orb);
                net?.send({ t: 'opinspirius', mode: 'boom', id: orb.id, by: orb.by, p: packed(at) });
                this.explode(at, orb.by);
                return;
            }
            if (net?.isHost && orb.send <= 0) {
                orb.send = .10;
                net.send({ t: 'opinspirius', mode: 'state', id: orb.id, by: orb.by, p: packed(orb.p), d: packed(orb.d) });
            }
        }
        this._orbLook(orb, dt, prev);
    }

    _touch(from, to, orb) {
        const { spells } = this;
        let t = spells._worldHit(from, to, INSP.ORB_R, true)?.t ?? 2;
        const distance = from.distanceTo(to);
        if (distance < 1e-6) return null;
        const contact = {};
        for (const body of spells._targets()) {
            if ((body.kind === 'me' ? spells._myId() : body.id) === orb.by) continue;
            const a = body.h ? body.base.clone().add(new Vector3(0, body.r, 0)) : body.c;
            const b = body.h ? body.base.clone().add(new Vector3(0, body.h - body.r, 0)) : body.c;
            segmentToSegment(from, to, a, b, contact);
            const radius = body.r + INSP.ORB_R;
            if (contact.dist < radius) t = Math.min(t, Math.max(0, contact.s - Math.sqrt(radius ** 2 - contact.dist ** 2) / distance));
        }
        return t <= 1 ? from.clone().lerp(to, t) : null;
    }

    explode(p, by) {
        const { api, spells } = this;
        api.inspiriusTerrain(p, by);
        spells.breakthrough.blast(p, INSP.CRATER_R);
        api.loot?.()?.blast(p, INSP.CRATER_R, by);
        if (p.y <= .55 && api.waterAt(p.x, p.z)) spells.waterBurst(p, 9, 1.5);
        for (let i = 0; i < 18; i++) {
            const angle = i / 18 * Math.PI * 2, radius = INSP.CRATER_R + 2 + (i % 4) * 5;
            const x = p.x + Math.cos(angle) * radius, z = p.z + Math.sin(angle) * radius;
            const y = api.groundH(x, z);
            if (Math.abs(y - p.y) < INSP.CRATER_DEPTH && !api.waterAt(x, z)) {
                spells.igniteSpot(new Vector3(x, y + .03, z), 8, false, by);
            }
        }
        const blast = { p, by, t: 0, front: 0, band: 0, nextHarm: 0, hit: new Set() };
        this._buildBlast(blast);
        this.blasts.push(blast);
        this.game.sound.playInspiriusBlast(p);
        if (by === spells._myId()) spells._succeeded(INSP.NAME);
    }

    _blast(blast, dt) {
        const { api, spells } = this, p = blast.p;
        blast.t += dt;
        blast.front = inspiriusFront(blast.t);
        const edge = Math.min(INSP.RUIN_R, blast.band + INSP.BAND);
        if (blast.band < INSP.RUIN_R && blast.front >= edge) {
            api.village?.()?.ruinRing(p, blast.band, edge, INSP.RUIN_R, blast.by, false, true, true);
            if (edge > INSP.CRATER_R) spells.breakthrough.blast(p, edge);
            blast.band = edge;
        }
        if ((blast.nextHarm -= dt) <= 0 && blast.t < INSP.SHOCK_T + .35) {
            blast.nextHarm = .05;
            const authority = !api.net()?.isClient;
            for (const body of spells._targets()) {
                if (body.kind === 'friend' || body.kind !== 'me' && !authority) continue;
                const target = body.npc || body.pg || spells.me;
                const distance = body.c.distanceTo(p);
                if (blast.hit.has(target) || distance > blast.front) continue;
                blast.hit.add(target);
                this.hurt(blast, body, distance);
            }
            api.blowItems?.((point, item) => {
                const distance = point.distanceTo(p);
                if (distance > blast.front || blast.hit.has(item)) return null;
                if (item) blast.hit.add(item);
                const force = inspiriusThrow(distance);
                return point.clone().sub(p).setY(0).normalize().multiplyScalar(force.speed * .6).setY(force.toss);
            });
        }
        this._blastLook(blast, dt);
        if (blast.t > 6) this._endBlast(blast);
    }

    hurt(blast, body, distance) {
        const { spells, api } = this;
        const { speed: push, toss: up } = inspiriusThrow(distance);
        const direction = body.c.clone().sub(blast.p).setY(0).normalize();
        if (!direction.lengthSq()) direction.z = 1;
        const by = blast.by, owner = body.kind === 'me' ? spells._myId() : body.id;
        const shield = spells.shields.find(active => active.by === owner && !active.dead && !active.gods);
        const hp = Math.round(inspiriusDamage(distance) * (shield ? shield.sphere ? .25 : .5 : 1));
        if (body.kind === 'me') {
            const attacker = by === owner ? null : by;
            if (api.player().flying) spells._damage(hp, attacker, INSP.NAME);
            else spells.hurtMe(INSP.NAME, direction, attacker, { hp, push, up, stun: 5 });
        } else if (body.kind === 'resident') {
            api.village().hit(body.npc, hp, direction, by, { push, up, stun: 5 });
        } else if (body.kind === 'pig') {
            const pig = body.pg;
            pig.vel.addScaledVector(direction, push).setY(up);
            pig.hp = (pig.hp ?? 20) - hp;
            pig.ko = 5;
            pig.state = 'ko';
            if (pig.hp <= 0) { pig.dead = true; pig.deadAt = performance.now(); pig.ko = 1e9; }
        }
    }
}
