import { MeshBasicMaterial, Vector3 } from 'three';
import { SpellManager } from '../src/fx/SpellManager.js';
import { prepareSword, swingSword } from './opushka-swords.js';
import { IMPERIUS, blockSay, canTake, imperiusBlock, kindOf, linkAt, passTime, upkeep } from '../src/game/Imperius.js';

const name = 'Imperius';
const up = new Vector3(0, 1, 0);
const vector = value => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);

export class OpushkaImperius {
    constructor(spells) {
        this.spells = spells;
        this.api = spells.api;
        this.links = new Map();
        this.clock = 0;
        this.dark = 0;
        this.eyeMaterial = new MeshBasicMaterial({ color: 0xf2f9ff });
        this.fx = {
            scene: this.api.scene, spells: [],
            _fx: (kind, point, amount) => spells.sound(kind, point, amount),
            fx: { glow: { spawn: (x, y, z, vx, vy, vz, color, size, life) =>
                spells.glow.spawn(new Vector3(x, y, z), new Vector3(vx, vy, vz), color, size, life) } },
        };
    }

    get mine() { return this.links.get(this.spells._myId()); }
    get busy() { return !!(this.pending || this.mine || this.returning); }

    entity(link) {
        return link.i == null ? this.api.village?.()?.people.find(npc => npc.id === link.npc) : this.api.pigs[link.i];
    }

    target(o, d, by, exclude = null) {
        let nearest = null, score = Infinity;
        for (const target of this.spells._targets()) {
            if ((target.kind === 'me' && by === this.spells._myId()) || target.id === by || (exclude && target.pg === exclude)) continue;
            const delta = target.c.clone().sub(o), distance = delta.length(), angle = d.angleTo(delta);
            const rank = angle * 3 + distance / IMPERIUS.CAST_R;
            if (distance > IMPERIUS.CAST_R || angle > IMPERIUS.AIM_ANG || rank >= score ||
                this.spells._worldHit(o, target.c, 0) || this.spells._shieldHit(o, target.c, by)) continue;
            nearest = target;
            score = rank;
        }
        return nearest;
    }

    permission(target) {
        if (!target) return { ok: false, say: 'Посмотрите на существо, чтобы применить «Империус»' };
        if (target.npc?.raisedByDarkness) return canTake('skeleton', false);
        const kind = target.pg ? kindOf('a', { type: 'pig' }) :
            target.npc ? kindOf('v', { role: target.npc.profile.role, wizard: target.npc.mage }) : 'player';
        const rule = canTake(kind, false);
        if (rule.ok && (target.npc || target.pg).imperius) return { ok: false, say: 'Существо уже под чужим контролем' };
        return rule;
    }

    cast() {
        const { spells, api } = this, net = api.net(), by = spells._myId();
        const block = imperiusBlock(name, { enabled: !spells.noHarm, max: spells.maxMana, mana: spells.mana });
        if (block) { api.hud(blockSay(name, block)); return; }
        const o = api.player().pos.clone().addScaledVector(up, 1.57);
        const d = api.camera.getWorldDirection(new Vector3());
        const target = this.target(o, d, by), rule = this.permission(target);
        if (!rule.ok) { api.hud(rule.say); return; }
        const cost = spells.noHarm ? 0 : IMPERIUS.COST, id = ++spells._seq;
        spells.mana -= cost;
        if (net?.isClient) {
            this.pending = { id, cost, at: this.clock + 4 };
            net.send({ t: 'opimperius', mode: 'ask', id, o: o.toArray(), d: d.toArray() });
        } else this.launch(target, o, by, id);
    }

    launch(target, o, by, id) {
        const p = target.c.clone().addScaledVector(up, target.pg ? .18 : .54);
        const data = { by, id, i: target.i, npc: target.npc?.id, o: o.toArray(), p: p.toArray() };
        this.attach(data, true);
        this.api.net()?.send({ t: 'opimperius', mode: 'take', ...data });
    }

    attach(data, effect) {
        const { spells, api } = this, origin = new Vector3(...data.o), point = new Vector3(...data.p);
        const link = { ...data, at: this.clock + (effect ? passTime(origin.distanceTo(point)) : 0), origin, point,
            input: new Vector3(), last: this.clock, yaw: 0, strikeAt: 0, sent: 0, started: !effect };
        const entity = this.entity(link);
        if (!entity || entity.dead) return;
        if (data.i != null) spells.brainrot?.unbind(data.i, !api.net()?.isClient);
        entity.imperius = data.by;
        this.links.set(data.by, link);
        this.showEyes(data.by, true);
        if (effect) {
            SpellManager.prototype.castImperius.call(this.fx, origin, point.clone().sub(origin));
            spells.noteInvisibleAction(data.by);
        }
        if (data.by !== spells._myId()) return;
        this.pending = null;
        link.eye = api.camera.position.clone();
        link.heroYaw = api.player().faceYaw;
        link.own = true;
        link.lastView = link.eye.clone();
        api.wingsLand?.();
        api.player().flying = false;
        api.player().vel.set(0, 0, 0);
        spells.releaseLift?.();
        spells.massLevitation?.release();
        spells.airVortex?.stop('hurt');
        spells.waterball?.drop();
        for (const shield of spells.shields) if (!shield.sphere && shield.by === data.by) shield.dead = true;
        spells.flySpell?.flight.reset();
        spells.recordDarkCast(name);
        spells._succeeded(name);
    }

    gesture(pose) {
        const link = this.mine;
        if (!link || !pose || pose.isRunning || this.clock - (link.sampleAt ?? -1) < .025) return false;
        const elapsed = this.clock - (link.sampleAt ?? this.clock);
        link.sampleAt = this.clock;
        const previous = link.wrists;
        link.wrists = ['left', 'right'].map(side => {
            const wrist = pose[side + 'Wrist'], shoulder = pose[side + 'Shoulder'];
            return wrist && shoulder && Number.isFinite(wrist.z) && Number.isFinite(shoulder.z) ?
                wrist.z - shoulder.z : null;
        });
        return elapsed > 0 && elapsed < .2 && link.wrists.some((depth, i) =>
            depth != null && previous?.[i] != null && depth < -.13 && previous[i] - depth > elapsed * 1.05);
    }

    showEyes(by, active, own = by === this.spells._myId()) {
        const rig = own ? this.api.rig() : this.api.remotes().get(by)?.rig;
        for (const eye of rig?.eyes || []) {
            if (active && eye.material !== this.eyeMaterial) {
                eye.userData.awakeMaterial = eye.material;
                eye.material = this.eyeMaterial;
            } else if (!active && eye.userData.awakeMaterial) {
                eye.material = eye.userData.awakeMaterial;
                delete eye.userData.awakeMaterial;
            }
        }
    }

    stepPig(pig, dt) {
        const link = this.links.get(pig.imperius);
        if (!link) return null;
        this.move(pig, link, dt, true);
        return pig.state === 'ground' ? 0 : .17;
    }

    stepResident(person, dt) {
        const link = this.links.get(person.imperius);
        if (!link) return;
        this.move(person, link, dt);
        const sword = person.sword;
        if (sword) {
            const target = link.swordTarget;
            const enemy = target && !target.npc?.dead && !target.pg?.dead ? target.base || target.pg?.pos : null;
            const distance = enemy ? person.pos.distanceTo(enemy) : Infinity;
            prepareSword(person, enemy, distance, dt);
            if (!sword.move) link.swordTarget = null;
        }
    }

    residentImpact(person) {
        const link = this.links.get(person.imperius), target = link?.swordTarget;
        const enemy = target?.base || target?.pg?.pos;
        if (!enemy) return;
        swingSword(person, enemy, (...args) => this.spells._worldHit(...args), (_, id, direction, hp, push, wound) => {
            this.land(target, direction, hp, push, wound, person.id);
        });
    }

    changeInput(velocity, yaw, crouch, jump, strike) {
        const link = this.mine;
        if (!link?.started) return;
        link.input.copy(velocity);
        link.yaw = yaw;
        link.crouch = crouch;
        link.jump ||= jump;
        link.strike ||= strike;
        if (this.api.net()?.isClient && this.clock >= link.sent) {
            this.api.net().send({ t: 'opimperius', mode: 'input', id: link.id, v: velocity.toArray(), yaw,
                crouch: !!crouch, jump: !!link.jump, strike: !!link.strike });
            link.jump = link.strike = false;
            link.sent = this.clock + .08;
        }
    }

    move(entity, link, dt, pig = false) {
        if (!link.started || entity.levitated || entity.rig?.limp || entity.ko > 0) return;
        const { api, spells } = this, p = entity.pos;
        const rise = pig ? .21 : .28, height = pig ? .48 : .87, head = pig ? .74 : link.crouch ? 1.2 : 1.72, radius = pig ? .25 : .23;
        const velocity = link.by !== spells._myId() && this.clock - link.last > .5 ? new Vector3() : link.input;
        const next = p.clone().addScaledVector(velocity, dt);
        const floor = api.liftFloor(next.x, next.z, p.y + rise);
        const current = api.liftFloor(p.x, p.z, p.y + rise);
        const grounded = p.y <= current + .04;
        const clear = Math.abs(next.x) < 618 && Math.abs(next.z) < 618 &&
            (!api.waterAt(next.x, next.z) || floor > -.6) && floor - p.y < .58 && api.possessedCanStand?.(next.x, Math.max(p.y, floor), next.z, head) !== false &&
            !spells._worldHit(p.clone().addScaledVector(up, height), next.clone().addScaledVector(up, height), radius);
        const vy = pig ? entity.vel : entity, field = pig ? 'y' : 'vy';
        if (link.jump && grounded) vy[field] = pig ? 3.1 : 4.3;
        link.jump = false;
        vy[field] = (vy[field] || 0) - dt * 13;
        if (vy[field] > 0 && spells._worldHit(p.clone().addScaledVector(up, head),
            p.clone().addScaledVector(up, head + vy[field] * dt), 0)) vy[field] = 0;
        if (clear) { p.x = next.x; p.z = next.z; }
        const bottom = clear ? floor : current;
        p.y = Math.max(bottom, p.y + vy[field] * dt);
        if (p.y <= bottom + .005) vy[field] = 0;
        entity.vel.x = clear ? velocity.x : 0;
        entity.vel.z = clear ? velocity.z : 0;
        const yaw = link.yaw + Math.PI;
        if (pig) {
            entity.yaw = yaw;
            entity.state = p.y > bottom + .1 ? 'land' : 'ground';
            entity.walk = Math.min(1, Math.hypot(entity.vel.x, entity.vel.z));
            entity.pitch *= Math.exp(-dt * 5);
        } else {
            entity.faceYaw = yaw;
            entity.grounded = p.y <= bottom + .01;
            entity.crouch = link.crouch;
        }
        if (link.strike && this.clock >= link.strikeAt) {
            this.strike(entity, link, height);
            link.strikeAt = this.clock + .65;
        }
        link.strike = false;
    }

    strike(entity, link, height) {
        const { spells, api } = this;
        const o = entity.pos.clone().addScaledVector(up, height);
        const d = new Vector3(-Math.sin(link.yaw), 0, -Math.cos(link.yaw));
        const reach = entity.sword ? 2.05 : 1.3;
        const target = this.target(o, d, entity.id || link.by, entity);
        if (!target || target.c.distanceTo(o) > reach || target.pg === entity) return;
        if (entity.sword) { link.swordTarget = target; return; }
        this.land(target, d, 3, 2, null, entity.id || 'pig:' + link.i);
    }

    land(target, direction, hp, push, wound, by) {
        const { spells, api } = this, hit = { hp, push, up: push * .3 };
        if (target.pg) {
            target.pg.hp = (target.pg.hp ?? 20) - hp;
            if (target.pg.hp <= 0) { target.pg.dead = true; target.pg.ko = 1e9; target.pg.deadAt = performance.now(); }
        } else if (target.npc) {
            const previous = target.npc.hp;
            api.village()?.hit(target.npc, hp, direction, by, hit);
            if (wound && target.npc.hp < previous) spells.wounds.wound(target.npc, wound, by);
        } else if (target.kind === 'me') {
            const previous = spells.me.hp;
            spells.hurtMe('SwordStrike', direction, by, hit);
            if (wound && spells.me.hp < previous) spells.wounds.wound(spells.me, wound, by);
        } else api.net()?.send({ t: 'opimperius', mode: 'hit', who: target.id, d: direction.toArray(), by });
        spells.sound('hit', target.c, .55);
    }

    view(camera) {
        const link = this.mine, entity = link && this.entity(link);
        if (entity) {
            const eye = entity.pos.clone().addScaledVector(up, link.i == null ? (entity.crouch ? 1.22 : 1.62) : .75 * (entity.sc || 1));
            eye.addScaledVector(camera.getWorldDirection(new Vector3()).setY(0).normalize(), link.i == null ? .17 : .43);
            const ratio = link.started ? 1 : Math.max(0, 1 - (link.at - this.clock) / passTime(link.origin.distanceTo(link.point)));
            camera.position.copy(link.eye).lerp(eye, ratio);
            camera.position.y += Math.sin(Math.PI * ratio) * Math.min(4, link.origin.distanceTo(link.point) * .18);
            link.lastView.copy(camera.position);
        } else if (this.returning) {
            const { from, at, period } = this.returning, ratio = Math.max(0, 1 - (at - this.clock) / period);
            camera.position.lerp(from, 1 - ratio);
        }
    }

    update(dt) {
        const { spells, api } = this, net = api.net(), by = spells._myId();
        this.clock += dt;
        if (this.pending && (!net?.isClient || this.clock > this.pending.at)) this.refund();
        if (this.returning && this.clock >= this.returning.at) this.returning = null;
        for (const fx of this.fx.spells) { fx.life -= dt; fx.onUpdate(fx, dt); if (fx.life <= 0) fx.onEnd?.(); }
        this.fx.spells = this.fx.spells.filter(fx => fx.life > 0);
        for (const link of this.links.values()) {
            const entity = this.entity(link), body = spells._bodyOf(link.by);
            const own = link.by === by;
            this.showEyes(link.by, true);
            if (!own && net?.isClient) continue;
            if (!entity || entity.dead || !body || (own ? spells.me.dead : api.remotes().get(link.by)?.dead)) {
                this.release(link.by);
                continue;
            }
            link.started = this.clock >= link.at;
            const state = linkAt(name, body.distanceTo(entity.pos));
            if (own) {
                this.dark = state.dark;
                if (link.started && !spells.noHarm) spells.mana = Math.max(0, spells.mana - upkeep(name, dt));
                if (link.started && !spells.noHarm && spells.mana <= 0) { this.release(by); continue; }
            }
            if (state.torn) this.release(link.by, 'range');
        }
        if (!this.mine) this.dark = Math.max(0, this.dark - dt * 3);
    }

    release(by = this.spells._myId(), reason, publish = true) {
        const link = this.links.get(by), net = this.api.net();
        if (by === this.spells._myId() && this.pending) this.refund(false);
        if (!link) return;
        const entity = this.entity(link);
        if (entity?.imperius === by) delete entity.imperius;
        this.links.delete(by);
        this.showEyes(by, false, !!link.own);
        if (link.lastView && reason !== 'hurt' && !this.spells.me.dead) {
            const period = passTime(link.lastView.distanceTo(this.api.player().pos));
            this.returning = { from: link.lastView, at: this.clock + period, period };
        }
        if (by === this.spells._myId() && reason === 'range') {
            this.spells.me.stun = Math.max(IMPERIUS.WEAK_T, this.spells.me.stun);
            this.api.hud('Связь с существом оборвалась');
        } else if (by === this.spells._myId() && reason === 'hurt') {
            this.spells.me.stun = Math.max(IMPERIUS.HURT_STUN, this.spells.me.stun);
            this.api.hud('Удар по вашему телу прервал «Империус»');
        }
        if (publish && net) net.send({ t: 'opimperius', mode: 'free', by, id: link.id, reason });
    }

    disconnect() {
        this.refund();
        for (const by of this.links.keys()) this.release(by, undefined, false);
    }

    refund(hint = true) {
        if (!this.pending) return;
        this.spells.mana = Math.min(this.spells.maxMana, this.spells.mana + this.pending.cost);
        this.pending = null;
        if (hint) this.api.hud('«Империус» не сработал. Мана возвращена');
    }

    receive(m, net) {
        const { from, mode, id } = m;
        if (net.isHost) {
            const remote = this.api.remotes().get(from), link = this.links.get(from);
            if (mode === 'free' && link?.id === id) this.release(from);
            if (!remote?.target || remote.dead) return;
            if (mode === 'input' && link?.id === id && vector(m.v) && Number.isFinite(m.yaw)) {
                link.input.set(m.v[0], 0, m.v[2]).clampLength(0, 4.6);
                link.yaw = m.yaw % (Math.PI * 2);
                link.last = this.clock;
                link.crouch = m.crouch === true;
                link.jump ||= m.jump === true;
                link.strike ||= m.strike === true;
            }
            if (mode !== 'ask' || !Number.isSafeInteger(id) || !vector(m.o) || !vector(m.d)) return;
            const o = new Vector3(...m.o), d = new Vector3(...m.d);
            if (link || remote.P.pos.distanceToSquared(o) > 16 || Math.abs(d.lengthSq() - 1) > .04) return;
            const target = this.target(o, d, from);
            if (target?.pg && this.permission(target).ok) this.launch(target, o, from, id);
            else net.sendTo(from, { t: 'opimperius', from: 'H', mode: 'reject', id });
            return;
        }
        if (!net.isClient || from !== 'H') return;
        const own = m.by === this.spells._myId();
        if (mode === 'reject' && this.pending?.id === id) this.refund();
        if (mode === 'take' && !this.links.has(m.by) && vector(m.o) && vector(m.p) && Number.isInteger(m.i)) {
            if (own && this.pending?.id !== id) net.send({ t: 'opimperius', mode: 'free', id });
            else this.attach(m, !m.sync);
        }
        if (mode === 'free' && this.links.get(m.by)?.id === id) this.release(m.by, m.reason, false);
        if (mode === 'hit' && m.who === this.spells._myId() && vector(m.d)) {
            this.spells.hurtMe('SwordStrike', new Vector3(...m.d), m.by, { hp: 3, push: 2, up: .6 });
        }
    }

    sync(id, net) {
        for (const { i, by, id: cast, o, p } of this.links.values()) if (i != null) {
            net.sendTo(id, { t: 'opimperius', from: 'H', mode: 'take', sync: true, by, id: cast, i, o, p });
        }
    }
}
