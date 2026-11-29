import { Vector3 } from 'three';
import { Slash } from '../src/game/Slash.js';
import { SLASH, bladeSweeps, packDir, rollDamage, rollAxes, sheetHit, swingFromRoll, swingOf, unpackDir } from '../src/game/SlashRules.js';
import { OpushkaSever, covered, cutAt, validCut } from './opushka-sever.js';

const name = 'Sectura';
const vector = value => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);

export class OpushkaSectura {
    constructor(spells) {
        this.spells = spells;
        this.api = spells.api;
        this.clock = 0;
        this.peerCast = new Map();
        this.sever = new OpushkaSever(this.api);
        this.effect = new Slash({
            scene: this.api.scene,
            fx: { spark: (p, colour, size, v, life) => spells.glow.spawn(p,v,colour,size,life,{ drag: 2, grav: .1 }) },
        });
    }

    canArm() {
        const { spells, api } = this;
        const side = api.wandHand();
        return !spells.me.dead && !spells.me.stun && !spells.me.wandOut && !spells.imperius?.busy &&
            !api.player().swimming && api.wandHeld() && api.armRaised(side) !== false &&
            !api.rig()?.cuts?.['arm' + side];
    }

    cast() {
        const { spells, api } = this;
        if (!this.canArm()) { api.hud('Поднимите палочку и скажите «Sectura»'); return; }
        if (!spells.noHarm && spells.mana < SLASH.COST) { api.hud('Для «Sectura» нужно 50 маны'); return; }
        this.armed = { until: this.clock + SLASH.ARM_WINDOW, after: this.clock + SLASH.GRACE, side: api.wandHand(), spark: 0 };
        spells.sound('fxSectura', spells.aim(false).o, .9);
        api.hud('Палочка заточена. Взмахните ею в сторону');
    }

    tip() {
        const { api, spells } = this;
        const { o, d } = spells.aim(false);
        const palm = api.rig()?.fingers?.[this.armed.side]?.hb?.palm;
        return { o, d, p: palm?.getWorldPosition(new Vector3()).sub(api.player().pos) };
    }

    key() {
        if (!this.armed || this.api.armsLive()) return;
        const { o, d } = this.tip();
        const side = new Vector3(), top = new Vector3();
        rollAxes(d, side, top);
        this.swing(o,d,side.multiplyScalar(SLASH.SWING_SPEED*1.15));
    }

    update(dt) {
        const { spells, api } = this;
        this.clock += dt;
        this.effect._fly(dt);
        this.sever.update(dt);
        if (this.pending && (!api.net()?.isClient || this.pending.expires <= this.clock)) this.refund();
        if (!this.armed) return;
        if (!this.canArm() || this.clock >= this.armed.until || this.armed.side !== api.wandHand()) {
            this.armed = null;
            return;
        }
        const { o, d, p } = this.tip(), a = this.armed;
        if (this.clock >= a.spark) {
            a.spark = this.clock + .05;
            spells.glow.spawn(o,new Vector3(0,.4,0),0xff3050,.05,.32,{ grav: .12 });
        }
        if (!api.armsLive() || !p) return;
        const previous = a.previous;
        a.previous = p;
        if (previous) this.swing(o,d,p.sub(previous).multiplyScalar(1/Math.max(dt, .012)));
    }

    swing(o, d, velocity) {
        const { spells, api } = this;
        if (!this.armed || this.pending || this.clock < this.armed.after || !this.canArm()) return false;
        const arc = swingOf(d,velocity);
        if (!arc) return false;
        const cost = spells.noHarm ? 0 : SLASH.COST;
        if (spells.mana < cost) { api.hud('Для «Sectura» нужно 50 маны'); return false; }
        spells.mana -= cost;
        this.armed = null;
        const net = api.net(), id = ++spells._seq, data = { id, o: o.toArray(), d: packDir(d,arc.roll01).toArray() };
        if (net?.isClient) {
            this.pending = { id, cost, expires: this.clock + 4 };
            net.send({ t:'opsectura', mode:'ask', ...data });
        } else this.castBlade(data,spells._myId());
        return true;
    }

    castBlade(data, by) {
        const net = this.api.net();
        this.fire(data,by);
        if (net?.isHost) net.send({ t:'opsectura', mode:'blade', by, ...data });
    }

    fire(data, by) {
        const { spells, api } = this;
        const o = new Vector3(...data.o);
        const { f, roll01 } = unpackDir(new Vector3(...data.d));
        const s = swingFromRoll(f, roll01), mine = by === spells._myId();
        const stop = spells._worldHit(o,o.clone().addScaledVector(f,SLASH.RANGE),0,true);
        const range = stop ? o.distanceTo(stop.p) : SLASH.RANGE;
        const sweeps = bladeSweeps(o,f,s,range);
        this.effect._launch(o,f,s,range,false);
        spells.sound('fxSecturaSwing',o,.86);
        spells.noteInvisibleAction(by);
        if (mine) {
            spells.recordDarkCast(name);
            spells._succeeded(name);
        }
        const hits = [];
        for (const target of spells._targets()) {
            const id = target.kind === 'me' ? spells._myId() : target.id;
            if (id === by || target.kind === 'friend' || api.net()?.isClient && target.kind !== 'me') continue;
            let distance = sheetHit(o,f,s,range,target.c,target.r);
            if (distance < 0 && target.base) for (let i=1; i<=4 && distance<0; i++) {
                distance=sheetHit(o,f,s,range,target.base.clone().add(new Vector3(0,target.h*i/5,0)),target.r);
            }
            if (distance < 0 || spells._worldHit(o,target.c,0,true) || spells._shieldHit(o,target.c,by,true)) continue;
            hits.push({ target, id, distance });
        }
        for (const { target, id, distance } of hits.sort((a,b)=>a.distance-b.distance).slice(0,8)) {
            const rig = target.kind === 'me' ? api.rig() : target.npc?.rig;
            const armor = target.kind === 'me' ? api.inventory()?.equipped :
                Object.fromEntries((target.npc?.armor || []).map(item=>[item.piece,item]));
            const cut = cutAt(rig, target.pg, sweeps, f, distance);
            this.hurt(target, id, by, f, rig, cut, armor);
        }
    }

    hurt(target, id, by, f, rig, cut, armor) {
        const { spells, api } = this, net = api.net();
        const local = target.kind === 'me', actor = local ? spells.me : target.npc || target.pg;
        const steel = cut && covered(cut,armor);
        const severed = cut && !steel && !(local && (spells.me.frozen || spells.noHarm)) &&
            this.applyCut(rig, target.pg, cut, f, target.npc, local);
        const point = cut ? new Vector3(...cut.point) : target.c;
        const damage = severed ? cut.limb === 'head' ? actor.hp + 1 : 0 :
            rollDamage() * (steel ? .65 : 1);
        if (local && damage) spells._damage(damage,by,name);
        else if (target.npc) api.village().hit(actor,damage,f,by,{ stun:severed ? .9 : 0, hostile:true });
        else if (target.pg && damage) {
            actor.hp = (actor.hp ?? 20) - damage;
            if (actor.hp <= 0) { actor.dead = true; actor.ko = 1e9; actor.deadAt = performance.now(); }
        }
        if (damage || severed) {
            const rate = severed ? cut.limb.startsWith('arm') ? .85 : 1.5 : SLASH.BLEED_RATE;
            spells.wounds.wound(actor,point,by,SLASH.BLEED_TIME,rate);
            spells.flash(point,0xbd213c,.32,.16);
        }
        if (severed && net) net.send({ t:'opsectura', mode:'cut', who:local ? spells._myId() : id, i:target.i,
            cut, f:f.toArray() });
    }

    applyCut(rig, pig, cut, direction, npc = null, local = false) {
        if (!this.sever.separate(rig,pig,cut,direction)) return false;
        if (cut.limb.startsWith('arm')) {
            const side = cut.limb.at(-1);
            if (rig?.activeHand === side) {
                if (local) this.spells._loseWand(direction);
                else if (npc) this.api.village()?.disarm(npc);
            }
        }
        return true;
    }

    refund() {
        this.spells.mana = Math.min(this.spells.maxMana, this.spells.mana + this.pending.cost);
        this.pending = null;
    }

    message(m,net) {
        const { api, spells } = this;
        if (net.isHost && m.mode === 'ask') {
            const remote = api.remotes().get(m.from);
            if (!remote?.target || remote.dead || !Number.isSafeInteger(m.id) || !vector(m.o) || !vector(m.d)) return;
            const o = new Vector3(...m.o), length = new Vector3(...m.d).length();
            if (length<1 || length>2 || remote.P.pos.distanceToSquared(o)>16 || this.clock-(this.peerCast.get(m.from) ?? -1)<.45) return;
            this.peerCast.set(m.from,this.clock);
            this.castBlade({ id:m.id, o:m.o, d:m.d },m.from);
            return;
        }
        if (net.isClient && m.from === 'H' && m.mode === 'blade' && vector(m.o) && vector(m.d)) {
            if (m.by === spells._myId()) {
                if (this.pending?.id !== m.id) return;
                this.pending = null;
            }
            this.fire(m,m.by);
            return;
        }
        if (m.mode !== 'cut' || !m.cut || !vector(m.cut.point) || !vector(m.f)) return;
        if (net.isHost && m.who !== m.from || net.isClient && m.from !== 'H') return;
        const rig = api.remotes().get(m.who)?.rig;
        const pig = net.isClient && Number.isSafeInteger(m.i) ? api.pigs[m.i] : null;
        const v = new Vector3(...m.f);
        if ((!rig && !pig) || !validCut(m.cut,pig) || m.cut.point.some(x=>Math.abs(x)>1000) || Math.abs(v.lengthSq()-1)>.05) return;
        if (this.applyCut(rig,pig,m.cut,v) && net.isHost) {
            net.broadcast({ t:'opsectura', from:'H', mode:'cut', who:m.from, cut:m.cut, f:m.f },m.from);
        }
    }
}
