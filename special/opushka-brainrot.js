import { AdditiveBlending, DoubleSide, Mesh, MeshBasicMaterial, TorusGeometry, Vector3 } from 'three';
import { SpellManager } from '../src/fx/SpellManager.js';
import { SERVANT, servantPlan } from '../src/game/Servants.js';
import { SPELL_COST } from '../src/game/SpellCosts.js';
import { pickBody } from '../src/game/Duel.js';

const reach = 30;
const groupLimit = 8;
const up = new Vector3(0, 1, 0);
const point = value => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
const direction = value => point(value) && Math.abs(value.reduce((sum, v) => sum + v ** 2, 0) - 1) < .04;

export class OpushkaBrainrot {
    constructor(spells) {
        this.spells = spells;
        this.api = spells.api;
        this.followers = new Map();
        this.orders = new Map();
        this.aggressors = new Map();
        this.incoming = [];
        this.clock = 0;
        this.last = -Infinity;
        this.fx = {
            scene: this.api.scene, spells: [],
            _fx: (kind, origin, volume) => spells.sound(kind, origin, volume),
        };
        this.ringGeo = new TorusGeometry(1, .038, 6, 34);
        this.ringMat = new MeshBasicMaterial({ color: 0xcf74ff, transparent: true,
            opacity: .73, side: DoubleSide, depthWrite: false, blending: AdditiveBlending });
    }

    get mine() {
        const by = this.spells._myId();
        return [...this.followers.values()].some(follower => follower.by === by);
    }

    cast(name) {
        const { spells, api } = this;
        if (this.pending || this.clock - this.last < 1.2) return;
        const origin = api.player().pos.clone().addScaledVector(up, 1.57);
        const look = api.camera.getWorldDirection(new Vector3());
        const by = spells._myId(), group = name === 'BrainrotMaxima';
        const targets = this.targets(origin, look, by, group);
        if (!group && targets[0] && targets[0].kind !== 'pig') { api.hud('«Брейнрот» не действует на людей'); return; }
        if (!targets.length) { api.hud(group ? 'Посмотрите на группу существ и скажите «Брейнрот Максима»' : 'Посмотрите на существо и скажите «Брейнрот»'); return; }
        const cost = spells.noHarm ? 0 : SPELL_COST[name];
        if (spells.mana < cost) { api.hud('Не хватает маны'); return; }
        spells.mana -= cost;
        this.last = this.clock;
        const id = ++spells._seq, net = api.net();
        if (net?.isClient) {
            this.pending = { id, cost, time: this.clock };
            net.send({ t: 'opbrainrot', mode: 'ask', id, group, o: origin.toArray(), d: look.toArray() });
        } else this.launch(targets, origin, by, id, net, group);
    }

    target(origin, look, by) {
        let best = null, bestScore = Infinity;
        for (const body of this.spells._targets()) {
            if (this.id(body) === by || this.followers.get(body.i)?.by === by) continue;
            const delta = body.c.clone().sub(origin), distance = delta.length();
            if (distance > reach || distance < .02) continue;
            const angle = look.angleTo(delta);
            if (angle > .5 && distance > 10) continue;
            const score = (angle < .5 ? angle * 4 : 10 + distance * .2 + angle) + distance * .04;
            if (score >= bestScore || this.spells._worldHit(origin, body.c, 0)) continue;
            best = body;
            bestScore = score;
        }
        return best;
    }

    targets(origin, look, by, group) {
        if (!group) {
            const target = this.target(origin, look, by);
            return target ? [target] : [];
        }
        const picks = [];
        for (const body of this.spells._targets()) {
            if (body.kind !== 'pig' || this.followers.get(body.i)?.by === by) continue;
            const delta = body.c.clone().sub(origin), distance = delta.length();
            if (distance > reach) continue;
            const angle = look.angleTo(delta);
            if (angle > 1.2 || angle > .5 && distance > 10 || this.spells._worldHit(origin, body.c, 0)) continue;
            picks.push({ body, distance });
        }
        return picks.sort((a, b) => a.distance - b.distance).slice(0, groupLimit).map(pick => pick.body);
    }

    launch(targets, origin, by, id, net, group) {
        const from = origin.clone().addScaledVector(up, .65);
        if (group) this.cancel(by);
        for (const target of targets) {
            const data = { id, by, i: target.i, o: from.toArray(), p: target.c.toArray(), group };
            this.show(data);
            this.incoming.push({ ...data, at: this.clock + Math.min(2.5, from.distanceTo(target.c) / 11 + .3) });
            if (net?.isHost) net.send({ t: 'opbrainrot', mode: 'cast', ...data });
        }
    }

    show(data) {
        const origin = new Vector3(...data.o);
        SpellManager.prototype.castBrainrot.call(this.fx, origin, new Vector3(...data.p).sub(origin), data.group === true);
        if (this.pending?.id === data.id && data.by === this.spells._myId()) this.pending = null;
        this.spells.noteInvisibleAction(data.by);
    }

    bind(i, by, publish = true, group = false) {
        const pig = this.api.pigs[i];
        if (!pig || pig.dead || pig.imperius || this.followers.get(i)?.by === by) return false;
        if (!group) this.free(by, publish);
        this.unbind(i, false);
        const ring = new Mesh(this.ringGeo, this.ringMat);
        ring.rotation.x = -Math.PI / 2;
        this.api.scene.add(ring);
        this.followers.set(i, { by, ring, until: this.clock + SERVANT.TIME / 1000, strikeAt: 0, group });
        this.spells.flash(pig.pos.clone().addScaledVector(up, .65), 0xd06cff, 1.35, .24);
        if (publish) this.api.net()?.send({ t: 'opbrainrot', mode: 'bind', by, i, group });
        if (by === this.spells._myId()) {
            this.spells._succeeded(group ? 'BrainrotMaxima' : 'Brainrot');
            const count = [...this.followers.values()].filter(follower => follower.by === by).length;
            this.api.hud(group ? 'Подчинено существ: ' + count : 'Существо следует за вами. «Атак» — указать цель');
        }
        return true;
    }

    unbind(i, publish = true) {
        const follower = this.followers.get(i);
        if (!follower) return;
        follower.ring.removeFromParent();
        const pig = this.api.pigs[i];
        if (pig && !pig.dead) { pig.target.copy(pig.pos); pig.stateT = 2; pig.walkT = 1; }
        this.followers.delete(i);
        if (publish) this.api.net()?.send({ t: 'opbrainrot', mode: 'free', i });
    }

    free(by, publish = true) {
        for (const [i, follower] of this.followers) if (follower.by === by) this.unbind(i, publish);
        this.orders.delete(by);
    }

    attack() {
        const { spells, api } = this, by = spells._myId(), net = api.net();
        if (!this.mine) return false;
        const { o, d } = spells.aim(false), target = this.attackTarget(o, d, by);
        if (!target) { api.hud('Укажите на цель и скажите «Атак»'); return true; }
        if (net?.isClient) net.send({ t: 'opbrainrot', mode: 'order', o: o.toArray(), d: d.toArray() });
        else this.order(by, target.id);
        api.hud('Слуги идут в бой');
        return true;
    }

    attackTarget(origin, aim, by) {
        const bodies = [];
        for (const target of this.spells._targets()) {
            const id = this.id(target);
            if (id === by || target.kind === 'pig' && this.followers.get(target.i)?.by === by) continue;
            const a = target.h ? target.base.clone().addScaledVector(up, target.r) : target.c;
            const b = target.h ? target.base.clone().addScaledVector(up, target.h - target.r) : target.c;
            bodies.push({ id, a, b, r: target.r, center: target.c });
        }
        const candidate = pickBody(origin, aim, bodies, SERVANT.ORDER);
        return candidate && !this.spells._worldHit(origin, candidate.body.center, 0) ? candidate.body : null;
    }

    id(target) {
        return target.kind === 'pig' ? 'pig:' + target.i : target.kind === 'me' ? this.spells._myId() : target.id;
    }

    order(by, id) {
        this.orders.set(by, { id, until: this.clock + SERVANT.ORDER_TIME / 1000 });
    }

    defend(by, from) {
        if (!from || by === from || ![...this.followers.values()].some(follower => follower.by === by)) return;
        this.aggressors.set(by, { id: from, until: this.clock + 12 });
    }

    receive(m, net) {
        const { mode, by, id, from, i } = m;
        if (net.isHost) {
            const peer = this.api.remotes().get(from);
            if (!peer?.target || peer.dead && mode !== 'release') return;
            if (mode === 'release') { this.cancel(from); return; }
            if (!point(m.o) || !direction(m.d)) return;
            const origin = new Vector3(...m.o), look = new Vector3(...m.d);
            if (peer.P.pos.distanceToSquared(origin) > 4 ** 2) return;
            if (mode === 'ask' && Number.isSafeInteger(id)) {
                const group = m.group === true;
                const targets = this.targets(origin, look, from, group);
                if (!targets.length || targets[0].kind !== 'pig' || this.incoming.some(cast => cast.by === from)) {
                    net.sendTo(from, { t: 'opbrainrot', from: 'H', mode: 'reject', id });
                } else this.launch(targets, origin, from, id, net, group);
            } else if (mode === 'order' && [...this.followers.values()].some(follower => follower.by === from)) {
                const target = this.attackTarget(origin, look, from);
                if (target) this.order(from, target.id);
            }
            return;
        }
        if (!net.isClient || from !== 'H') return;
        if (mode === 'cast' && point(m.o) && point(m.p)) this.show(m);
        if (mode === 'reject' && this.pending?.id === id) this.refund();
        if (mode === 'bind' && typeof by === 'string' && Number.isSafeInteger(i)) this.bind(i, by, false, m.group === true);
        if (mode === 'free' && Number.isSafeInteger(i)) this.unbind(i, false);
    }

    sync(peer, net) {
        for (const [i, follower] of this.followers) {
            net.sendTo(peer, { t: 'opbrainrot', from: 'H', mode: 'bind', i, by: follower.by, group: follower.group });
        }
    }

    refund() {
        const { spells } = this;
        spells.mana = Math.min(spells.maxMana, spells.mana + this.pending.cost);
        this.pending = null;
        this.api.hud('Подчинение не сработало. Мана возвращена');
    }

    update(dt) {
        const { spells, api } = this, net = api.net(), by = spells._myId();
        this.clock += dt;
        if (this.pending && (!net?.isClient || this.clock - this.pending.time > 5)) this.refund();
        for (const animation of this.fx.spells) { animation.life -= dt; animation.onUpdate(animation, dt); }
        this.fx.spells = this.fx.spells.filter(animation => {
            if (animation.life > 0) return true;
            animation.onEnd?.();
            return false;
        });
        if (!net?.isClient) {
            this.incoming = this.incoming.filter(cast => {
                if (cast.at > this.clock) return true;
                if (this.body(cast.by)) this.bind(cast.i, cast.by, true, cast.group);
                return false;
            });
        }
        if (this.mine && !spells.noHarm) {
            spells.mana = Math.max(0, spells.mana - dt);
            if (spells.mana <= 0 || spells.me.dead) this.release();
        }
        for (const [i, follower] of this.followers) {
            const pig = api.pigs[i];
            if (!net?.isClient && (!this.body(follower.by) || pig.dead || this.clock >= follower.until)) {
                this.unbind(i);
                continue;
            }
            follower.ring.visible = !pig.dead;
            follower.ring.position.copy(pig.pos).addScaledVector(up, 1.25 * pig.sc);
            follower.ring.scale.setScalar((.56 + .05 * Math.sin(this.clock * 7)) * pig.sc);
        }
        for (const state of [this.orders, this.aggressors]) for (const [id, value] of state) if (value.until <= this.clock) state.delete(id);
    }

    release() {
        const net = this.api.net(), by = this.spells._myId();
        if (net?.isClient && (this.mine || this.pending || this.clock - this.last < 2.5)) {
            net.send({ t: 'opbrainrot', mode: 'release' });
        }
        this.pending = null;
        this.cancel(by, !net?.isClient);
    }

    cancel(by, publish = true) {
        this.incoming = this.incoming.filter(cast => cast.by !== by);
        this.free(by, publish);
    }

    body(id) {
        if (id === this.spells._myId() && this.spells.me.dead || this.api.remotes().get(id)?.dead) return null;
        return this.spells._bodyOf(id);
    }

    stepPig(pig, i, floor, dt) {
        const follower = this.followers.get(i);
        if (!follower) return null;
        const { spells, api } = this, by = follower.by, master = this.body(by);
        if (!master) return null;
        const order = this.orders.get(by), threat = this.aggressors.get(by);
        const key = order?.id || threat?.id;
        let enemy = key && spells._targets().find(target => this.id(target) === key);
        if (enemy && enemy.c.distanceToSquared(pig.pos) > (order ? SERVANT.ORDER : SERVANT.SEEK) ** 2) enemy = null;
        const body = enemy?.base || enemy?.pg?.pos || enemy?.c;
        const plan = servantPlan(pig.pos, master, body, 1.24);
        const high = body?.y ?? master.y;
        const desiredY = Math.max(floor, high + (body ? .06 : 0));
        const desired = new Vector3(plan.x - pig.pos.x, desiredY - pig.pos.y, plan.z - pig.pos.z);
        const flying = pig.pos.y > floor + .16 || desiredY > floor + .6;
        desired.clampLength(0, flying ? 5.2 : plan.mode === 'chase' ? 3.2 : 1.8);
        pig.vel.lerp(desired, 1 - Math.exp(-dt * 5));
        const start = pig.pos.clone().addScaledVector(up, .46);
        const clear = next => (flying || api.groundH(next.x, next.z) <= floor + .6) &&
            !spells._worldHit(start, next.clone().addScaledVector(up, .46), .20);
        let next = pig.pos.clone().addScaledVector(pig.vel, dt);
        if (!clear(next)) {
            const sideways = pig.vel.clone().applyAxisAngle(up, (i % 2 ? 1 : -1) * .83).addScaledVector(up, .6);
            next = pig.pos.clone().addScaledVector(sideways, dt);
            if (clear(next)) pig.vel.copy(sideways);
            else { next = null; pig.vel.multiplyScalar(.2); }
        }
        if (next) pig.pos.copy(next);
        pig.pos.y = Math.max(pig.pos.y, api.groundH(pig.pos.x, pig.pos.z));
        pig.state = flying ? 'fly' : 'ground';
        pig.walk = flying ? 0 : Math.min(1, Math.hypot(pig.vel.x, pig.vel.z));
        if (pig.vel.lengthSq() > .1) {
            const angle = Math.atan2(pig.vel.x, pig.vel.z) - pig.yaw;
            pig.yaw += Math.atan2(Math.sin(angle), Math.cos(angle)) * (1 - Math.exp(-dt * 6));
        }
        pig.glide = flying ? .12 : 0;
        pig.pitch = flying ? -pig.vel.y * .08 : 0;
        if (enemy && plan.mode === 'strike' && Math.abs(enemy.c.y - pig.pos.y) < 1.45 &&
            this.clock >= follower.strikeAt && !spells._worldHit(pig.pos.clone().addScaledVector(up, .52), enemy.c, 0)) {
            follower.strikeAt = this.clock + 1.1;
            this.strike(pig, enemy, by);
        }
        return flying ? .8 : 0;
    }

    strike(pig, enemy, by) {
        const { spells, api } = this;
        const direction = enemy.c.clone().sub(pig.pos).setY(0).normalize();
        if (enemy.kind === 'pig') {
            enemy.pg.hp = (enemy.pg.hp ?? 20) - 3;
            enemy.pg.vel.addScaledVector(direction, 2);
            if (enemy.pg.hp <= 0) { enemy.pg.dead = true; enemy.pg.ko = 1e9; enemy.pg.deadAt = performance.now(); }
        } else if (enemy.kind === 'resident') {
            api.village()?.hit(enemy.npc, 3, direction, by, { push: 2 });
        } else if (enemy.kind === 'me') spells.hurtMe('SwordStrike', direction, by, { hp: 3, push: 2, up: .6 });
        else api.net()?.send({ t: 'opbrainrot-hit', who: enemy.id, by, d: direction.toArray() });
        spells.sound('hit', enemy.c, .55);
    }
}
