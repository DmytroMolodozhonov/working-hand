import { Quaternion, Vector3 } from 'three';
import { BlockSwarmFx, swarmColor } from '../src/fx/GroundVortexFx.js';
import {
    cloudCenter, cloudSlot, domeBreak, domeCovers, domeOffset, farOffset, flyStep, GV,
    hitBlocks, isUpAttack, lagHead, ringOffset, salvoVelocity, SwarmIntent, sweepsShield,
    trailAt, trailPush, tumbleOf, turnBlocks,
} from '../src/game/GroundVortexRules.js';
import { elementK } from '../src/game/HeroElement.js';
import { sharpJerk } from '../src/game/Jerk.js';
import { SwingMeter } from '../src/game/WaterVortex.js';

const up = new Vector3(0, 1, 0);
const q = new Quaternion();
const facing = new Quaternion();
const pos = new Vector3();
const axis = new Vector3();
const vector = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
const unit = v => vector(v) && Math.abs(v.reduce((sum, value) => sum + value * value, 0) - 1) < .045;

export class OpushkaGroundVortex {
    constructor(spells) {
        this.spells = spells;
        this.api = spells.api;
        this.runs = new Map();
        this.flying = [];
        this.releaseQueue = [];
        this.replicas = new Map();
        this.hits = new Map();
        this.fx = new BlockSwarmFx(this.api.scene,true);
        this.clock = 0;
        this.sent = 0;
        this.serial = 0;
    }

    get mine() { return this.runs.get(this.spells._myId()) || this.local; }

    grip() {
        const { api, spells } = this;
        const hand = api.wandHand();
        const held = api.wandHeld();
        if (!held && !spells.noHarm && api.element() !== 'earth') return null;
        const side = (held ? [hand] : [hand, hand === 'R' ? 'L' : 'R']).find(s => api.armRaised(s) !== false);
        return side ? spells.waterGrip(side) : null;
    }

    spot(o, d, by, body) {
        const end = o.clone().addScaledVector(d, GV.REACH);
        const hit = this.spells._worldHit(o, end, 0, true);
        if (!hit || !['ground', 'wallrise', 'house', 'tree', 'rock'].includes(hit.kind) ||
            Math.hypot(hit.p.x - body.x, hit.p.z - body.z) < GV.NEAR ||
            this.spells._shieldHit(o, hit.p, by, true)) return null;
        return hit;
    }

    cast() {
        if (this.mine || this.pending) return;
        const { spells: S, api } = this, by = S._myId(), net = api.net(), grip = this.grip();
        if (!grip || [...S.clashes.values()].some(c => c.a.by === by || c.b.by === by)) { api.hud('Поднимите палочку и укажите на землю'); return; }
        const body = api.player().pos;
        const hit = this.spot(grip.p, grip.d, by, body);
        if (!hit || !api.vortexCanTake(hit, body)) { api.hud('Укажите на землю или стену в пределах 16 м'); return; }
        const k = elementK(api.element(), GV.NAME);
        const cost = S.noHarm ? 0 : GV.COST * k;
        if (S.mana < cost) { api.hud('Для Ground Vortex нужно ' + cost + ' маны'); return; }
        S.mana -= cost;
        const id = ++S._seq;
        if (net?.isClient) {
            this.pending = { id, cost, k, until: this.clock + 5 };
            net.send({ t: 'opgroundvortex', mode: 'ask', id, p: grip.p.toArray(), d: grip.d.toArray() });
        } else this.start(by, id, grip.p, grip.d, hit, k);
        api.hud('Ведите палочку над землёй · «Shield» · «Атак» · «Стоп»');
    }

    start(by, id, p, d, spot, k = 1) {
        const run = {
            by, id, p, d, spot, k, blocks: [], head: spot.p.clone(),
            meter: new SwingMeter(), intent: new SwarmIntent(), hist: [], jerk: [],
            at: this.clock, seen: this.clock, pointing: this.clock, take: 1, phase: 'cloud',
            spin: 0, yaw: Math.atan2(d.x, d.z), volley: 0, empty: 0,
        };
        this.runs.set(by, run);
        if(by !== this.spells._myId()) this.api.net()?.sendTo(by, { t:'opgroundvortex', from:'H', mode:'started', id });
        this.gather(run, 1);
    }

    gather(run, count) {
        const body = this.spells._bodyOf(run.by);
        if (!body || !run.spot) return;
        const n = Math.min(count, GV.MAX_BLOCKS - run.blocks.length, GV.TAKE_PER_FRAME);
        if (n <= 0) return;
        for (const src of this.api.vortexTake(run.spot, body, n, run.by)) {
            const b = this.makeBlock(++this.serial, src.t, src.p, src.p);
            run.blocks.push(b);
            run.take -= 1;
        }
        if (run.blocks.length && !run.awarded) {
            run.awarded = true;
            if (run.by === this.spells._myId()) this.spells._succeeded(GV.NAME);
            else this.api.net()?.sendTo(run.by, { t: 'opgroundvortex', from: 'H', mode: 'first', id: run.id });
        }
    }

    makeBlock(id, t, position, src) {
        return {
            id, t, p: position.clone(), cx: src.x, cy: src.y, cz: src.z, born: this.clock, tumble: tumbleOf(id),
            side: swarmColor(t, id, false).toArray(), top: swarmColor(t, id, true).toArray(),
        };
    }

    command(mode) {
        const by = this.spells._myId(), net = this.api.net();
        if (!this.mine) return false;
        if (net?.isClient) {
            net.send({ t: 'opgroundvortex', mode, id: this.local.id });
            if (mode === 'stop') this.local = null;
        } else this.order(this.runs.get(by), mode);
        return true;
    }

    order(run, mode) {
        if (mode === 'stop') { this.finish(run); return; }
        if (mode === 'shield') {
            if (run.phase === 'shield') run.phase = 'cloud';
            else if (run.blocks.length >= GV.SHIELD_MIN) { run.phase = 'shield'; run.volley = 0; }
            else if (run.by === this.spells._myId()) this.api.hud('Для заслона нужно ' + GV.SHIELD_MIN + ' глыб');
            else this.api.net()?.sendTo(run.by, { t: 'opgroundvortex', from: 'H', mode: 'hint', id: run.id });
        }
        if (mode === 'attack' && run.blocks.length) {
            run.phase = 'cloud';
            if (isUpAttack(run.d)) this.launch(run, run.blocks.length, true);
            else run.volley = Number.EPSILON;
        }
    }

    finish(run) {
        for (const b of run.blocks) this.flying.push({ ...b, by: run.by, age: 0, v: new Vector3(), attack: false });
        run.blocks.length = 0;
        this.runs.delete(run.by);
        if(run.by !== this.spells._myId()) this.api.net()?.sendTo(run.by, { t:'opgroundvortex', from:'H', mode:'ended', id:run.id });
    }

    launch(run, count, radial = false) {
        const body = this.spells._bodyOf(run.by);
        for (let i = 0; i < count && run.blocks.length; i++) {
            const b = run.blocks.shift();
            let velocity;
            if (radial) {
                const a = i / count * Math.PI * 2;
                const radialDir = new Vector3(Math.cos(a), 0, Math.sin(a));
                if (b.p.distanceToSquared(body) < 1.7 ** 2) b.p.copy(body).addScaledVector(radialDir, 1.75).addScaledVector(up, 1.2);
                velocity = radialDir.multiplyScalar(GV.BURST_SPEED).setY(2 + ((b.id * 31) % 13) / 3.25);
            } else {
                const v = salvoVelocity(run.d, b.id, i);
                velocity = new Vector3(v.x, v.y, v.z);
            }
            this.flying.push({ ...b, by: run.by, age: 0, v: velocity, attack: true });
        }
    }

    advance(run, dt) {
        const { spells: S, api } = this, body = S._bodyOf(run.by);
        if (!body || this.clock - run.seen > 1.25 || this.clock - run.at > GV.MAX_LIFE ||
            run.by !== S._myId() && api.remotes().get(run.by)?.dead) { this.finish(run); return; }
        const next = this.spot(run.p, run.d, run.by, body);
        if (next) { run.spot = next; run.pointing = this.clock; }
        const hand = run.p.clone().sub(body);
        const turns = run.meter.push(this.clock, hand);
        const { rate, speed } = run.meter;
        if (this.clock - run.pointing < 1.35 && run.phase !== 'shield' && !run.volley && run.blocks.length < GV.MAX_BLOCKS) {
            run.take = Math.min(10, run.take + GV.BASE * dt + turns * turnBlocks(speed));
            if (run.take >= 1) this.gather(run, Math.floor(run.take));
        }
        if (run.blocks.length) run.empty = 0;
        else if ((run.empty += dt) > GV.IDLE_END) { this.finish(run); return; }
        run.jerk.push({ t: this.clock, x: hand.x, y: hand.y, z: hand.z });
        if (run.jerk[0].t < this.clock - .5) run.jerk.shift();
        if (run.intent.step(this.clock, dt, rate, speed, run.d, run.jerk, sharpJerk, run.phase !== 'shield') && run.blocks.length) {
            this.launch(run, GV.SALVO);
        }
        if (run.phase !== 'shield') run.phase = run.intent.ring ? 'ring' : run.intent.train ? 'train' : 'cloud';
        run.spin += dt * Math.max(GV.SPIN_MIN, rate * Math.PI * 2);
        if (Math.hypot(run.d.x, run.d.z) > .15) {
            const difference = Math.atan2(run.d.x, run.d.z) - run.yaw;
            run.yaw += Math.atan2(Math.sin(difference), Math.cos(difference)) * (1 - Math.exp(-dt * GV.DOME_LAG));
        }
        const head = run.p.clone().addScaledVector(run.d, GV.TRAIN_REACH);
        const wall = S._worldHit(run.p, head, .05, true);
        if (wall) head.copy(wall.p).addScaledVector(up, 1.2);
        const floor = api.liftFloor(head.x, head.z, head.y + .55);
        lagHead(run.head, cloudCenter(head, body, run.blocks.length, Math.min(head.y + 2, floor)), dt);
        trailPush(run.hist, this.clock, run.head.x, run.head.y, run.head.z);
        for (let i = 0; i < run.blocks.length; i++) {
            const b = run.blocks[i];
            let dst;
            if (run.phase === 'shield') {
                const o = domeOffset(i, run.yaw) || farOffset(i, run.spin, this.clock);
                dst = pos.set(body.x + o.x, body.y + 1.02 + o.y, body.z + o.z);
            } else if (run.phase === 'ring') {
                const o = ringOffset(i, run.spin, this.clock);
                dst = pos.set(body.x + o.x, body.y + 1.95 + o.y, body.z + o.z);
            } else if (run.phase === 'train') {
                const o = trailAt(run.hist, this.clock, i * GV.TRAIN_STEP) || run.head;
                dst = pos.set(o.x + Math.cos(i * 1.8) * .7, o.y + Math.sin(i * 1.8) * .6, o.z);
            } else {
                const o = cloudSlot(i);
                dst = pos.set(run.head.x + o.x, run.head.y + o.y + .1 * Math.sin(this.clock * 2.3 + i), run.head.z + o.z);
            }
            b.p.lerp(dst, 1 - Math.exp(-dt * (run.phase === 'shield' ? 7.5 : 5)));
            b.sharp = run.phase === 'shield' ? Math.min(1, (b.sharp || 0) + dt * 3) : Math.max(0, (b.sharp || 0) - dt * 4);
            b.shieldYaw = run.yaw;
        }
        if (run.volley) {
            run.volley += GV.VOLLEY * dt;
            if (run.volley >= 1) {
                const count = Math.min(12, Math.floor(run.volley));
                run.volley -= count;
                this.launch(run, count);
            }
            if (!run.blocks.length) run.volley = 0;
            else run.volley = Math.max(Number.EPSILON, run.volley);
        }
    }

    fly(dt) {
        const { spells: S, api } = this;
        if (!this.flying.length) return;
        const bodies = S._targets().concat(S.snowman?.targets() || []);
        for (const b of this.flying) {
            const a = b.p.clone();
            flyStep(b.p, b.v, dt);
            b.age += dt;
            const wall = S._worldHit(a, b.p, .20, true);
            let hit = wall?.t ?? 1;
            const shield = b.attack && S._shieldHit(a, b.p, b.by, true);
            if (shield && shield.t < hit) {
                this.releaseQueue.push({ t:b.t, p:a.lerp(b.p, shield.t), broken:true });
                b.done = true;
                continue;
            }
            let victim;
            if (b.attack) {
                const reach = a.distanceTo(b.p) + .32;
                for (const target of bodies) {
                    const id = target.id ?? (target.kind === 'me' ? S._myId() : 'pig:' + target.i);
                    if (id === b.by || Math.abs(a.x - target.c.x) > reach + target.r ||
                        Math.abs(a.z - target.c.z) > reach + target.r) continue;
                    const alpha = S.bodySegment(a, b.p, target, .32);
                    if (alpha !== null && alpha < hit) { hit = alpha; victim = target; }
                }
            }
            if (victim) {
                const point = a.lerp(b.p, hit);
                this.impact(b, victim);
                this.releaseQueue.push({ t:b.t, p:point, broken:true });
                b.done = true;
            } else if (wall || b.age >= GV.FLIGHT_LIFE + 2) {
                const p = wall?.p || b.p;
                const settle = wall?.kind !== 'water' && !b.broken;
                this.releaseQueue.push({ t:b.t, p:p.clone(), broken:!settle });
                b.done = true;
            }
        }
        this.flying = this.flying.filter(b => !b.done);
        if (this.releaseQueue.length) api.vortexSettle(this.releaseQueue.splice(0));
    }

    impact(b, target) {
        const { spells: S, api } = this, net = api.net();
        const who = target.id ?? (target.kind === 'me' ? S._myId() : 'pig:' + target.i);
        const stamp = b.by + ':' + who;
        if (this.clock < (this.hits.get(stamp) ?? 0)) return;
        this.hits.set(stamp, this.clock + GV.HIT_EVERY);
        const heading = b.v.clone().setY(0).normalize();
        const push = heading.clone().multiplyScalar(GV.PUSH).setY(1.2);
        if (target.kind === 'me') S.hurtMe('SwordStrike', heading, b.by, { hp:GV.PLAYER_DMG, push:GV.PUSH, up:1.2 });
        if (target.kind === 'friend') net?.sendTo(target.id, { t:'opgroundvortex', from:'H', mode:'hit', by:b.by, d:heading.toArray() });
        if (target.kind === 'resident') api.village().hit(target.npc, GV.BLOCK_DMG, heading, b.by, { push:GV.PUSH, up:1.2, hostile:true });
        if (target.kind === 'pig') {
            target.pg.hp = (target.pg.hp ?? 20) - GV.BLOCK_DMG;
            target.pg.vel.copy(push);
            target.pg.ko = Math.max(target.pg.ko || 0, 1.1);
            target.pg.state = 'ko';
            if (target.pg.hp <= 0) { target.pg.dead = true; target.pg.ko = 1e9; target.pg.deadAt = performance.now(); }
        }
        if (target.snowman) S.snowman.hit(target.snowman, 'GroundVortex', GV.BLOCK_DMG, push);
    }

    shieldHit(a, b, by, radius) {
        let best;
        const runs = this.api.net()?.isClient ? this.replicas : this.runs;
        for (const run of runs.values()) {
            if (run.by === by || run.phase !== 'shield' || run.blocks.length < GV.SHIELD_MIN) continue;
            const body = this.spells._bodyOf(run.by);
            if (!body) continue;
            const bearing = Math.atan2(a.z - body.z, a.x - body.x);
            if (!domeCovers(run.blocks.length, () => true, run.yaw, bearing)) continue;
            const dir = b.clone().sub(a);
            if (a.clone().sub(body).dot(dir) >= 0) continue;
            for (const block of run.blocks) {
                const frac = this.spells.sphereSegment(a, b, block.p, .86 + radius);
                if (frac !== null && (!best || frac < best.t)) best = { t:frac, run, bearing };
            }
        }
        return best;
    }

    block(hit, name, p) {
        if (sweepsShield(name)) {
            if (!this.api.net()?.isClient) this.finish(hit.run);
            return false;
        }
        if (!this.api.net()?.isClient) {
            const { run, bearing } = hit;
            const ids = domeBreak(run.blocks.length, () => true, run.yaw, bearing, hitBlocks(name)).sort((a,b) => b-a);
            for (const i of ids) {
                const block = run.blocks.splice(i,1)[0];
                this.releaseQueue.push({ t:block.t, p:block.p.clone(), broken:true });
            }
            if (run.blocks.length < GV.SHIELD_MIN) run.phase = 'cloud';
        }
        this.spells.clods.burst(p, 12, .9);
        return true;
    }

    update(dt) {
        const { spells: S, api } = this, by = S._myId(), net = api.net();
        this.clock += dt;
        if (this.pending && (!net?.isClient || this.pending.until <= this.clock)) this.refund();
        const old = this.mine;
        for (const [key, until] of this.hits) if (until <= this.clock) this.hits.delete(key);
        if (old) {
            const aim = this.grip();
            const cost = S.noHarm ? 0 : GV.DRAIN * old.k * dt;
            if (!aim || S.me.dead || S.me.stun > 0 || S.me.frozen > 0 || api.rig()?.limp || S.mana <= cost && !S.noHarm) {
                this.command('stop');
            } else {
                S.mana = Math.max(0, S.mana - cost);
                if (!net?.isClient) {
                    old.p.copy(aim.p); old.d.copy(aim.d); old.seen = this.clock;
                } else if (this.clock >= old.next) {
                    old.next = this.clock + .075;
                    net.send({ t:'opgroundvortex', mode:'aim', id:old.id, p:aim.p.toArray(), d:aim.d.toArray() });
                }
            }
        }
        if (!net?.isClient) {
            for (const run of this.runs.values()) this.advance(run,dt);
            this.fly(dt);
            const active = this.runs.size || this.flying.length;
            if (net?.isHost && (active || this.hadReport) && this.clock >= this.sent) {
                this.sent = this.clock + .16;
                this.hadReport = active;
                net.send({ t:'opgroundvortex', from:'H', mode:'view', ...this.view() });
            }
        } else {
            for (const run of this.replicas.values()) for (const b of run.blocks) b.p.lerp(b.to, 1 - Math.exp(-dt * 17));
            for (const b of this.remoteFlights || []) b.p.lerp(b.to, 1 - Math.exp(-dt * 17));
        }
        this.render(net?.isClient);
        return !!old;
    }

    render(remote) {
        this.fx.begin(true);
        const camera = this.api.camera.position;
        const draw = b => {
            if (b.p.distanceToSquared(camera) > 130 ** 2) return;
            const { ax, ay, az, w, s } = b.tumble;
            q.setFromAxisAngle(axis.set(ax, ay, az), this.clock * w + b.id * .52);
            if (b.sharp) {
                b.blade = true;
                q.slerp(facing.setFromAxisAngle(up, (b.shieldYaw || 0) + Math.PI), b.sharp);
            } else b.blade = false;
            this.fx.add(b, b.p, q, s);
        };
        for (const run of (remote ? this.replicas : this.runs).values()) run.blocks.forEach(draw);
        (remote ? this.remoteFlights || [] : this.flying).forEach(draw);
        this.fx.end();
    }

    view() {
        const packed = b => [b.id, b.t, Math.round(b.p.x * 32), Math.round(b.p.y * 32), Math.round(b.p.z * 32)];
        return {
            runs:[...this.runs.values()].filter(run => run.blocks.length).map(run =>
                [run.by, run.phase === 'shield', Math.round(run.yaw * 500), ...run.blocks.map(packed)]),
            flights:this.flying.slice(0,640).map(packed),
        };
    }

    see(m) {
        if (!Array.isArray(m.runs) || !Array.isArray(m.flights)) return;
        const previous = new Map();
        for (const run of this.replicas.values()) for (const b of run.blocks) previous.set(b.id,b);
        for (const b of this.remoteFlights || []) previous.set(b.id,b);
        const decode = ([id,t,x,y,z], shield, yaw) => {
            const target = new Vector3(x / 32,y / 32,z / 32);
            const b = previous.get(id) || this.makeBlock(id,t,target,target);
            b.to = target;
            b.sharp = shield ? 1 : 0;
            b.shieldYaw = yaw;
            return b;
        };
        this.replicas.clear();
        const valid = row => Array.isArray(row) && row.length === 5 && row.every(Number.isFinite);
        for (const observed of m.runs.slice(0,8)) {
            if (!Array.isArray(observed) || typeof observed[0] !== 'string') continue;
            const [by, shield, yaw100, ...raw] = observed;
            if (!Number.isFinite(yaw100)) continue;
            const yaw = yaw100 / 500, blocks = raw.slice(0,GV.MAX_BLOCKS).filter(valid).map(data => decode(data,shield,yaw));
            this.replicas.set(by,{ by, yaw, phase:shield ? 'shield' : 'cloud', blocks });
        }
        this.remoteFlights = m.flights.slice(0,640).filter(valid).map(data => decode(data,false,0));
    }

    refund() {
        const S = this.spells;
        S.mana = Math.min(S.maxMana,S.mana + this.pending.cost);
        this.pending = null;
    }

    message(m,net) {
        const { spells: S, api } = this;
        if (net.isHost) {
            const peer = api.remotes().get(m.from), run = this.runs.get(m.from);
            if (!peer?.target || peer.dead || !Number.isSafeInteger(m.id)) return;
            if (['stop','shield','attack'].includes(m.mode)) {
                if (run?.id === m.id) this.order(run,m.mode);
                return;
            }
            if (!vector(m.p) || !unit(m.d)) return;
            const p = new Vector3(...m.p), d = new Vector3(...m.d), body = peer.P.pos;
            if (p.distanceToSquared(body) > 16) return;
            if (m.mode === 'aim' && run?.id === m.id) { run.p.copy(p); run.d.copy(d); run.seen = this.clock; }
            if (m.mode === 'ask' && !run) {
                const spot = this.spot(p,d,m.from,body);
                if (spot && api.vortexCanTake(spot,body) && this.runs.size < 8) this.start(m.from,m.id,p,d,spot);
                else net.sendTo(m.from,{ t:'opgroundvortex', from:'H', mode:'reject', id:m.id });
            }
            return;
        }
        if (!net.isClient || m.from !== 'H') return;
        if (m.mode === 'view') this.see(m);
        if (m.mode === 'mine') api.materialMined(m.cells);
        if (m.mode === 'tree' && vector(m.p) && Number.isSafeInteger(m.i)) api.vortexTree(m.i,m.p);
        if (m.mode === 'reject' && this.pending?.id === m.id) this.refund();
        if (m.mode === 'started' && this.pending?.id === m.id) {
            this.local = { id:m.id, k:this.pending.k, next:0 };
            this.pending = null;
        }
        if (m.mode === 'first' && this.local?.id === m.id) S._succeeded(GV.NAME);
        if (m.mode === 'ended' && this.local?.id === m.id) this.local = null;
        if (m.mode === 'hint' && this.local?.id === m.id) api.hud('Для заслона нужно ' + GV.SHIELD_MIN + ' глыб');
        if (m.mode === 'hit' && unit(m.d)) S.hurtMe('SwordStrike',new Vector3(...m.d),m.by,{ hp:GV.PLAYER_DMG, push:GV.PUSH, up:1.2 });
    }

    sync(id,net) {
        if (this.flying.length || this.runs.size) net.sendTo(id,{ t:'opgroundvortex', from:'H', mode:'view', ...this.view() });
    }

    disconnect() {
        if (this.pending) this.refund();
        this.local = null;
        this.replicas.clear();
        this.remoteFlights = [];
    }

    snapshot() {
        return [...this.runs.values()].flatMap(run => run.blocks).concat(this.flying).slice(0,640)
            .map(b => [b.t, ...b.p.toArray()]);
    }

    restore(saved) {
        if (!Array.isArray(saved)) return;
        this.api.vortexSettle(saved.slice(0,640).filter(b => Array.isArray(b) && b.length === 4 && b.every(Number.isFinite))
            .map(([t,x,y,z]) => ({ t, p:new Vector3(x,y,z) })));
    }
}
