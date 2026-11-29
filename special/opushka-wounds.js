import { Vector3 } from 'three';
import { pickBody } from '../src/game/Duel.js';
import { CARE, CARE_LINES, canRescue, isDefenceless, pickPlain, pickWizard } from '../src/game/WoundCareRules.js';
import { SLASH } from '../src/game/SlashRules.js';

const reach = CARE.SEE * .65;
const up = new Vector3(0, 1, 0);
const array3 = value => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
const personForCare = person => ({ person, wizard: person.mage, rank: person.rank, role: person.profile?.role,
    dead: person.dead, noWand: !person.rig?.fingers?.[person.rig.activeHand]?.wand?.visible,
    mana: person.mana, stunT: person.rig?.limp ? 1 : 0, vy: Math.abs(person.vy || 0) > .1 ? person.vy : 0, care: !!person.rescueTarget,
    foe: person.alert > 0 ? person.caster : null });

export class OpushkaWounds {
    constructor(spells) {
        this.spells = spells;
        this.api = spells.api;
        this.bleeding = new Map();
    }

    wound(subject, point, by, seconds = SLASH.BLEED_TIME, rate = SLASH.BLEED_RATE) {
        const { spells, api } = this;
        const local = subject === spells.me;
        if (subject.dead || local && spells.noHarm) return;
        const body = local ? api.player() : subject;
        const offset = point.clone().sub(body.pos).applyAxisAngle(up, -(body.faceYaw || 0));
        const active = this.bleeding.get(subject);
        if (active?.helper) active.helper.rescueTarget = null;
        this.bleeding.set(subject, {
            offset, by, time: Math.max(seconds, active?.time || 0), rate: Math.max(rate, active?.rate || 0),
            damage: active?.damage || 0, drip: 0, care: null, scan: 0,
        });
        if (!local && subject.rig) subject.holdWound = offset;
        if (local) api.hud('Идёт кровь. Поднесите пальцы к ране и скажите «Rescue»');
    }

    pose() {
        const wound = this.bleeding.get(this.spells.me);
        return wound ? [...wound.offset.toArray().map(value => Math.round(value * 100) / 100), wound.rate] : undefined;
    }

    location(wound, body) {
        return wound.offset.clone().applyAxisAngle(up, body.faceYaw || 0).add(body.pos);
    }

    stop(subject) {
        const wound = this.bleeding.get(subject);
        if (!wound) return false;
        if (wound.helper) wound.helper.rescueTarget = null;
        this.bleeding.delete(subject);
        subject.holdWound = null;
        if (subject === this.spells.me) this.api.hud('Кровотечение остановлено');
        return true;
    }

    spark(point) {
        const S = this.spells;
        for (let i = 0; i < 24; i++) {
            const velocity = new Vector3(Math.random() - .5, Math.random() * 1.6, Math.random() - .5);
            S.glow.spawn(point, velocity, i % 3 ? 0x9fffb0 : 0xf4ffe7, .05, .7, { grav: -.6, drag: 3 });
        }
        S.flash(point, 0x9fffb0, .55, .23);
        S.sound('shield', point, .42);
    }

    cast() {
        const { spells, api } = this, net = api.net(), me = spells._myId();
        const grips = ['L', 'R'].map(side => spells.waterGrip(side)).filter(Boolean);
        const own = this.bleeding.get(spells.me);
        const point = own && this.location(own, api.player());
        const self = () => {
            this.stop(spells.me);
            spells._succeeded('Rescue');
            this.spark(point);
            net?.send({ t: 'oprescue', mode: net.isClient ? 'self' : 'healed', by: me, who: me, p: point.toArray() });
        };
        if (point && api.armsLive() && grips.some(hand => hand.p.distanceToSquared(point) < .75 ** 2)) {
            self();
            return;
        }
        for (const hand of grips) {
            const target = this.target(hand.p, hand.d, me);
            if (!target) continue;
            if (net?.isClient) {
                net.send({ t: 'oprescue', mode: 'treat', who: target.id, o: hand.p.toArray(), d: hand.d.toArray() });
            } else this.heal(target, me);
            return;
        }
        if (point && !api.armsLive()) { self(); return; }
        api.hud('Поднесите пальцы к своей ране или укажите на раненого и скажите «Rescue»');
    }

    target(origin, direction, by) {
        const { spells, api } = this, bodies = [];
        for (const target of spells._targets()) {
            const id = target.kind === 'me' ? spells._myId() : target.kind === 'pig' ? 'pig:' + target.i : target.id;
            if (id === by) continue;
            const subject = target.npc || target.pg || (target.kind === 'me' ? spells.me : null);
            const bleeding = subject ? this.bleeding.has(subject) : api.remotes().get(id)?.wound;
            if (!bleeding) continue;
            const a = target.h ? target.base.clone().add(new Vector3(0, target.r, 0)) : target.c;
            const b = target.h ? target.base.clone().add(new Vector3(0, target.h - target.r, 0)) : target.c;
            bodies.push({ id, subject, r: target.r, a, b, point: target.c });
        }
        const hit = pickBody(origin, direction, bodies, reach);
        if (!hit || spells._worldHit(origin, hit.body.point, 0)) return null;
        return hit.body;
    }

    heal(target, by) {
        if (target.subject && !this.stop(target.subject)) return;
        this.spark(target.point);
        if (by === this.spells._myId()) {
            this.spells._succeeded('Rescue');
            this.api.hud('Кровотечение остановлено');
        }
        this.api.net()?.send({ t: 'oprescue', mode: 'healed', by, who: target.id, p: target.point.toArray() });
    }

    message(m, net) {
        const me = this.spells._myId();
        if (net.isHost) {
            const peer = this.api.remotes().get(m.from);
            if (!peer?.target || peer.dead) return;
            if (m.mode === 'self' && array3(m.p)) {
                const point = new Vector3(...m.p);
                if (peer.P.pos.distanceToSquared(point) > 3 ** 2) return;
                this.spark(point);
                net.broadcast({ t: 'oprescue', from: 'H', mode: 'healed', by: m.from, who: m.from, p: m.p }, m.from);
            } else if (m.mode === 'treat' && array3(m.o) && array3(m.d)) {
                const from = new Vector3(...m.o), direction = new Vector3(...m.d);
                if (peer.P.pos.distanceToSquared(from) > 4 ** 2 || Math.abs(direction.lengthSq() - 1) > .05) return;
                const target = this.target(from, direction, m.from);
                if (target && target.id === m.who) this.heal(target, m.from);
            }
            return;
        }
        if (!net.isClient || m.from !== 'H' || m.mode !== 'healed' || !array3(m.p)) return;
        if (m.who === me) this.stop(this.spells.me);
        if (m.by === me) {
            this.spells._succeeded('Rescue');
            this.api.hud('Кровотечение остановлено');
        }
        this.spark(new Vector3(...m.p));
    }

    update(dt) {
        const { api, spells } = this;
        for (const [subject, wound] of this.bleeding) {
            if (subject.dead) { this.stop(subject); continue; }
            const local = subject === spells.me, body = local ? api.player() : subject;
            const point = this.location(wound, body);
            const pressure = wound.helper && !wound.helper.mage && wound.helper.pos.distanceToSquared(body.pos) < 1.45 ** 2;
            wound.damage += wound.rate * Math.min(dt, wound.time) * (pressure ? CARE.PRESS_FACTOR : 1);
            wound.time -= dt;
            if (wound.damage >= 1) {
                const hp = Math.floor(wound.damage);
                wound.damage -= hp;
                if (local) spells._damage(hp, wound.by);
                else if (subject.rig) api.village()?.hit(subject, hp, new Vector3(), wound.by);
                else {
                    subject.hp = (subject.hp ?? 20) - hp;
                    if (subject.hp <= 0) { subject.dead = true; subject.deadAt = performance.now(); subject.ko = 1e9; }
                }
            }
            if (wound.time <= 0 || subject.dead) { this.stop(subject); continue; }
            if (!local && subject.rig) this.residentCare(subject, wound, dt, point);
            if ((wound.drip -= dt) <= 0) {
                wound.drip = .14;
                this.drip(point);
            }
        }
        for (const peer of api.remotes().values()) {
            if (!peer.wound || peer.dead || performance.now() - peer.last > 3000) continue;
            if ((peer.wound.drip -= dt) <= 0) {
                peer.wound.drip = .18;
                this.drip(this.location(peer.wound, peer.P));
            }
        }
    }

    residentCare(person, wound, dt, point) {
        const victim = personForCare(person);
        victim.bleed = wound.rate;
        let helper = wound.helper;
        if (canRescue(victim)) helper = person;
        else if (isDefenceless(victim) && (wound.scan -= dt) <= 0) {
            wound.scan = CARE.SCAN;
            const near = [];
            for (const other of this.api.village()?.people || []) {
                const distance = other.pos.distanceTo(person.pos);
                if (other === person || other.dead || distance > CARE.SEE * .65 || other.alert > 0 || other.rescueTarget && other.rescueTarget !== person) continue;
                if (this.spells._worldHit(other.pos.clone().addScaledVector(up, 1.25), point, 0)) continue;
                const actor = personForCare(other);
                actor.care = false;
                near.push({ v: actor, d: distance });
            }
            helper = (pickWizard(victim, near) || pickPlain(victim, near))?.person;
        }
        if (helper?.dead || helper?.rig?.limp || helper !== person && helper?.alert > 0) helper = null;
        if (helper !== wound.helper) {
            if (wound.helper) wound.helper.rescueTarget = null;
            wound.helper = helper;
            wound.care = null;
            if (helper && helper !== person) helper.rescueTarget = person;
        }
        if (!helper || helper !== person && helper.pos.distanceToSquared(person.pos) > (CARE.NEAR * .65) ** 2) return;
        if (!helper.mage) {
            if (!wound.called) {
                wound.called = true;
                this.api.village()?.say(helper, CARE_LINES.call[0], false, 'wound');
            }
            return;
        }
        if (!canRescue(personForCare(helper))) { wound.care = null; return; }
        if (!wound.care) wound.care = { time: 0, said: false };
        const care = wound.care;
        care.time += dt;
        helper.rescueWindup = .15;
        if (!care.said && care.time >= CARE.SAY_AT) {
            care.said = true;
            this.api.village()?.say(helper, 'Rescue!', false, 'wound');
        }
        if (care.time >= CARE.RESCUE_T && this.stop(person)) {
            helper.mana -= CARE.COST;
            this.spark(point);
        }
    }

    drip(point) {
        const offset = new Vector3((Math.random() - .5) * .08, .015, (Math.random() - .5) * .075);
        this.spells.smoke.spawn(point.clone().add(offset), new Vector3(offset.x, -.62, offset.z),
            0xa80019, .028, .75, { grav: 9.8, alpha: 1, grow: -.14 });
    }
}
