import { Vector3 } from 'three';
import { animateSnowman, FIRE_K, ICE, iceDamage } from '../src/game/IceQueen.js';
import { friendSnowmanModel, puddleModel } from '../src/game/IceModels.js';
import { disposeModel } from '../src/game/ItemTypes.js';
import { SPELL_COST } from '../src/game/SpellCosts.js';
import { BLOCK } from '../src/world/Terrain.js';

const F = ICE.FRIEND;
const up = new Vector3(0, 1, 0);
const vector = value => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);

export class OpushkaSnowman {
    constructor(spells) {
        this.spells = spells;
        this.api = spells.api;
        this.actors = new Map();
        this.puddles = [];
        this.cooldown = new Map();
        this.clock = 0;
        this.syncAt = 0;
        this.spark = (p, c, size, v, life) => spells.glow.spawn(p, v, c, size, life);
    }

    find(o, d, by) {
        const end = o.clone().addScaledVector(d, F.RANGE);
        const hit = this.spells._worldHit(o, end, 0, true);
        if (hit?.kind !== 'ground' && hit?.cell?.material !== BLOCK.SNOW) return null;
        if (hit.n.y < .44 || this.spells._shieldHit(o, hit.p, by, true)) return null;
        const p = hit.p.clone();
        p.y = this.api.liftFloor(p.x, p.z, p.y + .35);
        if (!Number.isFinite(p.y) || Math.abs(p.y - hit.p.y) > .55 ||
            (hit.cell?.material ?? this.api.wallWorld.material(p.x, p.y, p.z)) !== BLOCK.SNOW) return null;
        if (this.spells._worldHit(p.clone().addScaledVector(up, .3), p.clone().addScaledVector(up, F.H), .28)) return null;
        for (const other of this.actors.values()) if (other.model.position.distanceToSquared(p) < 1.5 ** 2) return null;
        return p;
    }

    cast() {
        const { api, spells } = this;
        if (this.pending || (this.cooldown.get(spells._myId()) ?? 0) > this.clock) return;
        const hand = api.wandHand();
        const side = [hand, hand === 'R' ? 'L' : 'R'].find(s => api.armRaised(s) !== false);
        const aim = side && spells.waterGrip(side);
        if (!aim) { api.hud('Поднимите руку и укажите на снег'); return; }
        const { p: o, d } = aim;
        const p = this.find(o, d, spells._myId());
        if (!p) { api.hud('Укажите на снег в пределах 16 м'); return; }
        if (this.actors.size >= F.MAX) { api.hud('Снеговиков вокруг уже много'); return; }
        const cost = spells.noHarm ? 0 : SPELL_COST.Snowman;
        if (spells.mana < cost) { api.hud('Для Snowman нужно 30 маны'); return; }
        const net = api.net(), id = ++spells._seq;
        spells.mana -= cost;
        if (!net?.isClient) { this.create(spells._myId(), id, p, o); return; }
        this.pending = { id, cost, until: this.clock + 5 };
        net.send({ t: 'opsnowman', mode: 'ask', id, o: o.toArray(), d: d.toArray() });
    }

    create(by, id, p, o) {
        const message = { t: 'opsnowman', from: 'H', mode: 'make', key: 'snowman:' + crypto.randomUUID(), by, id,
            p: p.toArray(), o: o.toArray(), yaw: Math.atan2(p.x - o.x, p.z - o.z), hp: F.HP };
        this.cooldown.set(by, this.clock + 1.5);
        this.spawn(message);
        this.api.net()?.send(message);
        if (by === this.spells._myId()) this.spells._succeeded('Snowman');
    }

    spawn(m) {
        if (this.actors.size >= F.MAX || this.actors.has(m.key) || !vector(m.p)) return;
        const model = friendSnowmanModel();
        model.position.fromArray(m.p);
        model.rotation.y = m.yaw;
        const actor = { key: m.key, model, hp: m.hp, max: F.HP, buildT: Number.isFinite(m.buildT) ? Math.min(F.BUILD, Math.max(0, m.buildT)) : 0,
            anchor: model.position.clone(), vel: new Vector3(), idle: 1, moving: false, melting: false };
        this.actors.set(actor.key, actor);
        this.api.scene.add(model);
        animateSnowman(actor, model.userData, this.clock, 0, this.spark);
        if (vector(m.o)) {
            const o = new Vector3(...m.o);
            for (let k = 0; k < 18; k++) this.spark(o.clone().lerp(model.position, Math.random()),
                k % 2 ? 0xffffff : 0xcfeeff, .08, new Vector3(0, .3, 0), .6);
            this.spells.sound('snowman', model.position, .84, null, { ref: 9 });
        }
    }

    remove(actor, melted, publish = true, point = actor.model.position) {
        this.actors.delete(actor.key);
        actor.model.removeFromParent();
        disposeModel(actor.model);
        if (melted) {
            const model = puddleModel();
            model.position.copy(point).addScaledVector(up, .015);
            model.scale.set(.3, 1, .3);
            this.api.scene.add(model);
            this.puddles.push({ model, age: 0 });
            if (this.puddles.length > F.MAX) {
                const oldest = this.puddles.shift().model;
                oldest.removeFromParent();
                disposeModel(oldest);
            }
        } else {
            for (let k = 0; k < 26; k++) this.spells.glow.spawn(point.clone().addScaledVector(up, .42 + Math.random()),
                new Vector3((Math.random() - .5) * 8, 1 + Math.random() * 3, (Math.random() - .5) * 8),
                0xe7f4ff, .095, .55 + Math.random() * .55, { grav: 10 });
            this.spells.sound('hit', point, .55);
        }
        if (publish) this.api.net()?.send({ t: 'opsnowman', from: 'H', mode: 'end', key: actor.key, p: point.toArray(), melted });
    }

    hit(actor, name, amount, push) {
        if (this.api.net()?.isClient || !this.actors.has(actor.key)) return;
        const damage = iceDamage('friend', name === 'LightningStrike' ? 'Lightning' : name, amount);
        if (push) actor.vel.add(push);
        actor.hp -= damage;
        if (actor.hp <= 0) this.remove(actor, !!FIRE_K[name] || actor.melting);
    }

    burst(p, radius, name, damage) {
        for (const t of this.targets()) {
            if (t.c.distanceToSquared(p) <= (radius + t.r) ** 2 && !this.spells._worldHit(p, t.c, 0)) {
                const push = t.c.clone().sub(p).normalize().multiplyScalar(6).addScaledVector(up, 2);
                this.hit(t.snowman, name, damage, push);
            }
        }
    }

    push(check) {
        let affected = false;
        for (const t of this.targets()) {
            const force = check(t.c);
            if (force) { this.hit(t.snowman, 'Wind', 0, force); affected = true; }
        }
        return affected;
    }

    targets() {
        return [...this.actors.values()].map(snowman => {
            const base = snowman.model.position, s = snowman.model.scale.x;
            return { kind: 'snowman', id: snowman.key, snowman, base,
                c: base.clone().addScaledVector(up, F.H * .52 * s), h: F.H * s, r: F.R * s };
        });
    }

    step(actor, dt) {
        if (actor.buildT < F.BUILD) return;
        const { spells, api } = this, p = actor.model.position;
        const look = p.clone().addScaledVector(up, .5);
        let heat, distance = F.FLEE;
        for (const fire of spells.groundFire) {
            const gap = fire.position.distanceTo(p);
            if (gap < distance && !spells._worldHit(look, fire.position.clone().addScaledVector(up,.28), 0)) {
                heat = fire.position;
                distance = gap;
            }
        }
        actor.melting = !!heat && distance < F.MELT;
        if (actor.melting) {
            actor.hp -= dt * F.MELT_DPS * (1.4 - distance / F.MELT);
            if (actor.hp <= 0) { this.remove(actor, true); return; }
        } else if (!heat && api.wallWorld.material(p.x, p.y, p.z) === BLOCK.SNOW) {
            actor.hp = Math.min(F.HP, actor.hp + dt * .15);
        }
        let walk = new Vector3();
        if (heat) {
            const away = p.clone().sub(heat).setY(0);
            if (away.lengthSq() < .01) away.set(1, 0, 0);
            walk = away.normalize().multiplyScalar(F.SPEED * F.FLEE_K);
        } else if ((actor.idle -= dt) <= 0) {
            if (!actor.roam) {
                const angle = Math.random() * Math.PI * 2, r = 2 + Math.random() * (F.ROAM - 2);
                actor.roam = actor.anchor.clone().add(new Vector3(Math.cos(angle) * r, 0, Math.sin(angle) * r));
                actor.roamT = 12;
            }
            walk.copy(actor.roam).sub(p).setY(0);
            if (walk.lengthSq() < .64 || (actor.roamT -= dt) <= 0) {
                actor.roam = null;
                actor.idle = 1.5 + Math.random() * 3.5;
                walk.set(0, 0, 0);
            } else walk.normalize().multiplyScalar(F.SPEED);
        }
        const next = p.clone().addScaledVector(actor.vel, dt).addScaledVector(walk, dt);
        const floor = api.liftFloor(next.x, next.z, p.y + .52);
        const airborne = p.y > floor + .04 || actor.vel.y > .02;
        next.y = airborne ? Math.max(next.y, floor) : floor;
        actor.moving = false;
        if (next.y - p.y < .75 && (airborne || p.y - next.y < 1.1) &&
            (floor >= .04 || !api.waterAt(next.x, next.z)) &&
            !spells._worldHit(look, next.clone().addScaledVector(up, .5), .22)) {
            p.copy(next);
            actor.moving = walk.lengthSq() > .01;
            if (actor.moving) {
                const yaw = Math.atan2(-walk.x, -walk.z);
                const turn = yaw - actor.model.rotation.y;
                actor.model.rotation.y += Math.max(-F.TURN * dt, Math.min(F.TURN * dt, Math.atan2(Math.sin(turn), Math.cos(turn))));
            }
        } else if (!heat) actor.roamT = 0;
        if (airborne && p.y > floor + .015) actor.vel.y -= 10 * dt;
        else actor.vel.y = 0;
        const drag = Math.exp(-dt * (airborne ? 1.8 : 5.5));
        actor.vel.x *= drag;
        actor.vel.z *= drag;
    }

    update(dt) {
        const net = this.api.net();
        this.clock += dt;
        if (this.pending && (this.clock >= this.pending.until || !net?.isClient)) this.refund();
        for (const [by, until] of this.cooldown) if (until <= this.clock) this.cooldown.delete(by);
        for (const actor of this.actors.values()) {
            if (!net?.isClient) this.step(actor, dt);
            else if (actor.to) actor.model.position.lerp(actor.to, 1 - Math.exp(-dt * 12));
            if (this.actors.has(actor.key)) animateSnowman(actor, actor.model.userData, this.clock * 6, dt, this.spark);
        }
        if (net?.isHost && this.actors.size && this.clock >= this.syncAt) {
            this.syncAt = this.clock + .23;
            net.send({ t: 'opsnowman', from: 'H', mode: 'pose', poses: [...this.actors.values()].map(a =>
                [a.key, a.model.position.toArray(), a.model.rotation.y, a.hp, a.moving, a.melting]) });
        }
        this.puddles = this.puddles.filter(p => {
            p.age += dt;
            const size = Math.max(.01, Math.min(.3 + p.age, 1.6 * (19 - p.age) / 17));
            p.model.scale.set(size, 1, size);
            if (p.age < 19) return true;
            p.model.removeFromParent();
            disposeModel(p.model);
            return false;
        });
    }

    refund() {
        this.spells.mana = Math.min(this.spells.maxMana, this.spells.mana + this.pending.cost);
        this.pending = null;
    }

    message(m, net) {
        if (net.isHost) {
            const peer = this.api.remotes().get(m.from);
            if (m.mode !== 'ask' || !Number.isSafeInteger(m.id) || !peer?.target || peer.dead ||
                !vector(m.o) || !vector(m.d)) return;
            const o = new Vector3(...m.o), d = new Vector3(...m.d);
            if (o.distanceToSquared(peer.P.pos) <= 16 && Math.abs(d.lengthSq() - 1) < .04 &&
                this.actors.size < F.MAX && (this.cooldown.get(m.from) ?? 0) <= this.clock) {
                const p = this.find(o, d, m.from);
                if (p) { this.create(m.from, m.id, p, o); return; }
            }
            net.sendTo(m.from, { t: 'opsnowman', from: 'H', mode: 'reject', id: m.id });
            return;
        }
        if (!net.isClient || m.from !== 'H') return;
        if (m.mode === 'reject' && this.pending?.id === m.id) this.refund();
        if (m.mode === 'make') {
            this.spawn(m);
            if (m.by === this.spells._myId() && this.pending?.id === m.id) {
                this.pending = null;
                this.cooldown.set(m.by, this.clock + 1.5);
                this.spells._succeeded('Snowman');
            }
        }
        if (m.mode === 'end' && vector(m.p)) {
            const actor = this.actors.get(m.key);
            if (actor) this.remove(actor, m.melted, false, new Vector3(...m.p));
        }
        if (m.mode === 'pose' && Array.isArray(m.poses)) for (const [key, p, yaw, hp, moving, melting] of m.poses) {
            const a = this.actors.get(key);
            if (!a || !vector(p)) continue;
            a.to ||= new Vector3();
            a.to.fromArray(p);
            a.model.rotation.y = yaw;
            Object.assign(a, { hp, moving, melting });
        }
    }

    sync(id, net) {
        for (const m of this.snapshot()) net.sendTo(id, { t: 'opsnowman', from: 'H', mode: 'make', ...m });
    }

    snapshot() {
        return [...this.actors.values()].map(a =>
            ({ key: a.key, p: a.model.position.toArray(), yaw: a.model.rotation.y, hp: a.hp, buildT: a.buildT }));
    }

    restore(entries) {
        if (!Array.isArray(entries)) return;
        for (const m of entries.slice(0, F.MAX)) {
            if (typeof m?.key === 'string' && Number.isFinite(m.hp) && m.hp > 0 && m.hp <= F.HP &&
                Number.isFinite(m.yaw)) this.spawn(m);
        }
    }
}
