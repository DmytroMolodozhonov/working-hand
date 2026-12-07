/**
 * opushka-net.js — multiplayer in the world «Опушка» (the author 23.11: «дай возможность также в мультиплеере играть в этом режиме, при
 * создании карты в мультиплеере можно будет выбрать именно мир „Опушка“»).
 *
 * The same network as the game (Network.js: PeerJS, a star — the host and his guests; the server list «SRV1…» of the menu, a game by code).
 * The menu sends here: `?mp=host&name=…&srv=…` (a server in the list), `?mp=code&name=…` (a game by code), `?mp=join&code=…&name=…`.
 *
 * What goes over the net:
 *   'p'    — each player's pose ~15 times a second: place, turn, look, jump/crouch, both arms from his camera (the same directions the
 *            ArmSolver gave his own wizard) and the fingers of the free hand. Each friend is a whole wizard here (the same body, his own
 *            bones, cape and wand), moved by that pose — the arms exactly as his camera saw them, else the walking swing.
 *   'pigs' — the flying pigs: the host's pigs are the pigs (each guest's pig only follows the host's: one herd for all); the host's pigs
 *            are frightened by any player, not only by the host (the author's rule: the host is a player like the others).
 *   'tod'  — the time of day: the host's.
 * The world itself is the same for all without sending it: «Опушка» is made from fixed seeds.
 *
 * «А если»: a friend leaves / the line breaks — his wizard goes away (no ghost left standing); the host leaves — the guests are told and the
 * world stays (each can go back to the menu); a pose late or lost — the wizard goes on smoothly toward the last one, a long silence (3 s) —
 * he stands where he was; two friends with one name — the network numbers them («Игрок 2»); a guest's pig never decides anything itself.
 */
import { Network } from '../src/net/Network.js';
import { clampDark } from '../src/game/DarkMagic.js';
import { INSP } from '../src/game/Inspirius.js';
import { attachBeltWand } from './opushka-inventory.js';
import { limpPose } from './opushka-ragdoll.js';

const SEND_DT = 1 / 15;      // a pose: 15 times a second (each ~0.3 KB)
const PIGS_DT = 0.2;         // the pigs: 5 times a second
const PIG_STATES = ['ground', 'fly', 'land', 'takeoff', 'ko'];
const r3 = (v) => Math.round(v * 1000) / 1000;
const r2 = (v) => Math.round(v * 100) / 100;

export class OpushkaNet {
    /**
     * @param {object} api the page's world: { THREE, scene, player(), arms (ZnsArms), rig() (my wizard), buildAvatar(), animateAvatar(rig, dt, speed, P),
     *   pigs, groundH(x, z), setTod(k), tod(), hud(text) }
     */
    constructor(api) {
        this.api = api;
        const q = new URLSearchParams(location.search);
        this.mode = q.get('mp') || '';           // '' — alone
        this.q = q;
        this.net = null;
        this.remotes = new Map();                // id → {name, rig|null, building, P, target, last, tag}
        this._sendT = 0; this._pigT = 0;
        this._others = [];
        this.status = '';
    }

    get on() { return !!this.net?.active; }

    /** Players other than me (for the pigs' fright): their places. */
    others() { return this._others; }

    async start() {
        if (!this.mode) return;
        const q = this.q, name = (q.get('name') || 'Игрок').slice(0, 16), server = q.get('server') || '';
        const net = this.net = new Network();
        net.on('message', (m) => this._message(m));
        net.on('peer-leave', ({ id }) => this._drop(id));
        net.on('players', (list) => { const ids = new Set((list || []).map((p) => p.id)); for (const id of [...this.remotes.keys()]) if (!ids.has(id)) this._drop(id); });
        net.on('peer-join', ({ id, name: who }) => {
            this._say(`🧙 Вошёл: ${who}`);
            // (a newcomer: this world is «Опушка» — a guest still in the game's menu goes there; the time of day, now)
            net.sendTo(id, { t: 'welcome', config: { mode: 'opushka' } });
            net.sendTo(id, { t: 'tod', k: this.api.tod() });
            this.api.loot?.()?.sync(id);
            this.api.sandSync?.(id);
            this.api.woodSync?.(id);
            this.api.drawdownSync?.(id);
            this.api.ruinSync?.(id);
            this.spells?.cauldrons?.sync(id);
            this.spells?.breakthrough?.sync(id,net);
            this.spells?.airBubble?.sync(id,net);
            this.spells?.weather?.sync(id,net);
            this.spells?.helios?.sync(id,net);
            this.spells?.axis?.sync(id,net);
            this.spells?.pilbidrio?.sync(id,net);
            this.spells?.inspirius?.sync(id,net);
            this.spells?.visibleGodi?.sync(id,net);
            this.spells?.brainrot?.sync(id,net);
            this.spells?.imperius?.sync(id,net);
            this.spells?.alive?.sync(id,net);
            this.spells?.snowman?.sync(id,net);
            this.spells?.groundVortex?.sync(id,net);
            this.spells?.waterVortex?.sync(id,net);
            this.spells?.waterVortex?.bubbles.sync(id,net);
            this.spells?.iceShards?.sync(id,net);
            this.spells?.fireVortex?.sync(id,net);
            this.spells?.fireSerpent?.sync(id,net);
            this.spells?.tornado?.sync(id,net);
            this.spells?.waterPart?.sync(id,net);
            this.spells?.waterStorm?.sync(id,net);
            this.spells?.bridge?.sync(id,net);
            this.spells?.house?.sync(id,net);
            this.spells?.beds?.sync(id,net);
            this.spells?.doors?.sync(id,net);
            this.spells?.iceCastle?.sync(id,net);
            this.spells?.magicCastle?.sync(id,net);
            this.spells?.boards?.sync(id,net);
            this.spells?.boats?.sync(id,net);
            this.spells?.ships?.sync(id,net);
            this.spells?.wards?.sync(id,net);
            this.spells?.massLevitation?.sync(id,net);
        });
        net.on('disconnected', ({ reason }) => { this.spells?.axis?.reject(); this.spells?.powerReturn?.reject(); this.spells?.imperius?.disconnect(); this.spells?.massLevitation?.disconnect(); this.spells?.groundVortex?.disconnect(); this.spells?.waterVortex?.disconnect(); this.spells?.iceShards?.disconnect(); this.spells?.fireVortex?.disconnect(); this.spells?.fireSerpent?.disconnect(); this.spells?.waterPart?.disconnect(); this.spells?.waterStorm?.disconnect(); this.spells?.boats?.disconnect(); this._say('⚠️ ' + (reason || 'Связь потеряна') + ' — мир остаётся, можно вернуться в меню'); for (const id of [...this.remotes.keys()]) this._drop(id); });
        net.on('status', (t) => this._say('⚠️ ' + t));
        addEventListener('beforeunload', () => { try { net.sayGoodbye(); net.leave(); } catch (e) { /* ignore */ } });
        try {
            if (this.mode === 'join') {
                this._say('⏳ Подключаемся…');
                await net.join(String(q.get('code') || '').toUpperCase(), name, server);
                // (a guest starts a few steps from the host: not inside him)
                const P = this.api.player(), a = Math.random() * Math.PI * 2;
                P.pos.x += Math.cos(a) * 3; P.pos.z += Math.sin(a) * 3; P.pos.y = this.api.groundH(P.pos.x, P.pos.z);
                this._say('🟢 Вы в мире «Опушка» вместе с друзьями');
            } else {
                const code = await net.host(name, server, null, { slots: this.mode === 'host' });
                net.info = { name: (q.get('srv') || `Сервер ${name}`).slice(0, 24), mode: 'opushka', playing: true };
                this._say(this.mode === 'host' ? `🟢 Сервер «${net.info.name}» в списке у всех · код ${code}` : `🔑 Код вашей игры: ${code} — друг входит: «Мультиплеер» → «Войти по коду»`);
                this.code = code;
            }
        } catch (e) {
            this._say('❌ ' + (e?.message || e));
        }
    }

    /** The host changed the time of day: everybody's sky follows. */
    todChanged(k) { if (this.net?.isHost) this.net.send({ t: 'tod', k }); }

    _say(text) { this.status = text; this.api.hud(text); }

    /** Once a frame: send my pose (and the host — the pigs), move the friends' wizards. */
    update(dt) {
        const net = this.net;
        if (!net?.active) return;
        this._sendT -= dt;
        if (this._sendT <= 0) { this._sendT = SEND_DT; net.send(this._pose(), true); }
        if (net.isHost) {
            this._pigT -= dt;
            if (this._pigT <= 0) { this._pigT = PIGS_DT; net.send(this._pigs()); }
        }
        this._others.length = 0;
        const now = performance.now();
        for (const [id,R] of this.remotes) {
            if (!R.target) continue;
            const hidden=!!(R.st&256)||!!(R.st&64)&&!R.dead;
            R.tag.visible=!hidden;
            if(!hidden)this._others.push(R.P.pos);
            if (!R.rig) continue;
            R.rig.holder.visible=!hidden;
            const T = R.target, P = R.P, k = 1 - Math.exp(-dt * 12), stale = now - R.last > 3000;
            if(stale){R.followLight=null;R.waterBall=null;}
            if (!stale) { // (toward his newest place, carried on by his speed for the time it took to come)
                const lead = Math.min(0.15, (now - R.last) / 1000);
                P.pos.x += (T.x + T.vx * lead - P.pos.x) * k; P.pos.z += (T.z + T.vz * lead - P.pos.z) * k; P.pos.y += (T.y - P.pos.y) * k;
            }
            P.faceYaw += wrapA(T.fy - P.faceYaw) * k; P.yaw += wrapA(T.yaw - P.yaw) * k; P.pitch += (T.pitch - P.pitch) * k;
            P.vel.set(stale ? 0 : T.vx, 0, stale ? 0 : T.vz);
            const was = P.grounded;
            P.vy = T.vy; P.grounded = T.g; P.crouch = T.c; P.airStyle = T.leap ? 'leap' : 'tuck'; P.view = T.third ? 'third' : 'first'; P.landT = T.landT;
            P.flying=!stale&&T.flying;
            P.airVortex=!stale&&T.airVortex;
            P.surfboard=stale?null:this.spells?.boards?.rider(id);
            P.boatSeat=!stale&&this.spells?.boats?.seatFor(id);
            P.magicTilt=((stale?0:T.magicTilt)-(P.magicTilt||0))*k+(P.magicTilt||0);
            if (!was && P.grounded) P.justLanded = Math.min(-2, T.vyWas || -4);
            const speed = Math.hypot(P.vel.x, P.vel.z);
            if ((R.st & 9) && T.limp) this.api.remoteFall?.(R.rig,P.pos,T.limp,k);
            else this.api.stand?.(R.rig);
            this.api.animateAvatar(R.rig, dt, speed, P);
            P.justLanded = 0;
            const hand = R.rig.fingers?.[R.rig.activeHand];
            if (hand?.wand) {
                hand.wand.visible = !(R.st & 132);
                hand.gripSaved ||= hand.grip;
                hand.grip = R.st & 20 ? null : hand.gripSaved;
                const stowed = !!(R.st & 16);
                if (stowed !== !!hand.stowed) {
                    hand.stowed = stowed;
                    hand.heldAt ||= { position: hand.wand.position.clone(), quaternion: hand.wand.quaternion.clone() };
                    if (stowed) {
                        attachBeltWand(hand.wand, R.rig.B.hips, R.rig.activeHand);
                    } else {
                        hand.hb.palm.add(hand.wand);
                        hand.wand.position.copy(hand.heldAt.position);
                        hand.wand.quaternion.copy(hand.heldAt.quaternion);
                    }
                }
            }
            this.spells?.friendIce(R, !hidden&&!!(R.st & 2));
            R.tag.position.set(P.pos.x, P.pos.y + 2.12, P.pos.z);
        }
    }

    /** My pose for the others. */
    _pose() {
        const P = this.api.player(), rig = this.api.rig(), Z = rig?.arms || this.api.arms; // (a raised arm to cast without the camera too)
        const arm = (K) => {
            const D = Z.dirs[K];
            if (!D.ok || this.spells?.imperius?.mine) return 0;
            const v = (x) => [r3(x.x), r3(x.y), r3(x.z)];
            // (the wand hand: its steadied aim and palm instead of the raw hand — the friend's wand points where it points here)
            const wa = K === rig?.activeHand && D.aim;
            return [...v(D.u), ...v(D.f), ...(D.hand || wa ? [...v(wa ? D.aim : D.h), ...v(wa ? (D.np || D.n) : D.n)] : [])];
        };
        const free = rig?.fingers?.[rig?.activeHand === 'L' ? 'R' : 'L'];
        const curl = free?.cur ? Array.from(free.cur, r2) : 0;
        const fl = (P.grounded ? 1 : 0) | (P.crouch ? 2 : 0) | (P.airStyle === 'leap' ? 4 : 0) | (P.view === 'third' ? 8 : 0) | (P.flying ? 16 : 0) | (P.airVortex ? 32 : 0);
        const look = this.api.look?.();
        const appearance = look ? [look.skin, look.hairColor, look.topColor, look.hair, look.face] : undefined;
        const dark=this.spells?.dark;
        return { t: 'p', appearance, s: [r2(P.pos.x), r2(P.pos.y), r2(P.pos.z), r3(P.faceYaw), r3(P.yaw), r3(P.pitch), r2(P.vel.x), r2(P.vel.z), r2(P.vy), fl, r2(P.landT || 0), this.spells?.stateBits() || 0], a: [arm('L'), arm('R')], c: curl, limp:limpPose(rig,P.pos), lf:this.spells?.followPose(), wb:this.spells?.waterball?.pose(), ft:P.magicTilt ? r2(P.magicTilt) : undefined,
            dark:dark?.level?[dark.level,dark.skin]:undefined,
            element:this.spells?.api.element?.()||undefined,
            inspiriusLoot:this.spells?.maxMana>=INSP.SCROLL_MANA||undefined,wound:this.spells?.wounds?.pose() };
    }

    _pigs() {
        const a = [];
        for (const pg of this.api.pigs) {
            const cuts=pg.legs.reduce((mask, leg, index)=>mask|(pg.cuts?.[index]?8<<index:0),0);
            a.push(r2(pg.pos.x), r2(pg.pos.y), r2(pg.pos.z), r3(pg.yaw), Math.max(0, PIG_STATES.indexOf(pg.state)), r2(pg.glide || 0), (pg.dead ? 1 : 0) | (pg.frozen > 0 ? 2 : 0) | (pg.burst?4:0) | cuts);
        }
        return { t: 'pigs', a };
    }

    _message(m) {
        const net = this.net;
        if (m.t === 'p' && m.from && m.from !== net.localId) { this._pose_in(m.from, m); return; }
        if (m.t === 'pigs' && net.isClient) {
            const pigs = this.api.pigs, a = m.a || [];
            for (let i = 0; i < pigs.length && i * 7 + 6 < a.length; i++) {
                const j = i * 7;
                pigs[i].net = { x: a[j], y: a[j + 1], z: a[j + 2], yaw: a[j + 3], st: PIG_STATES[a[j + 4]] || 'ground', gl: a[j + 5], f: a[j + 6] | 0 };
            }
            return;
        }
        if (m.t === 'tod' && net.isClient && m.k) { this.api.setTod(m.k); return; }
        // the spells: a friend's charge flies here too; a pig a guest's charge reached — the host decides; who fell to whom
        if (m.t?.startsWith('oploot-')) {
            const request=['oploot-ask','oploot-gem','oploot-take'].includes(m.t);
            if (net.isHost ? request : m.from==='H'&&!request) this.api.loot?.()?.message(m);
            return;
        }
        if(m.t?.startsWith('opwood-')){
            if(net.isHost||m.from==='H')this.api.woodMessage?.(m);
            return;
        }
        if (m.t?.startsWith('opsand-')) {
            if (net.isHost || m.from === 'H') this.api.sandMessage?.(m);
            return;
        }
        if (m.t === 'cast' && m.from !== net.localId) { this.spells?.netCast(m); return; }
        if(m.t==='opcauldron'){this.spells?.cauldrons?.message(m,net);return;}
        if(m.t==='opquake'){this.spells?.quake?.message(m,net);return;}
        if(m.t==='opstitch'){this.spells?.stitching?.message(m,net);return;}
        if(m.t==='opwallrise'){this.spells?.breakthrough?.message(m,net);return;}
        if(m.t==='opair'){this.spells?.airBubble?.message(m,net);return;}
        if(m.t==='opwave'){this.spells?.waves?.message(m,net);return;}
        if(m.t==='opstorm'){this.spells?.weather?.message(m,net);return;}
        if(m.t==='oplightning'){this.spells?.lightning?.message(m,net);return;}
        if(m.t==='opthunder'){this.spells?.thunderwave?.message(m,net);return;}
        if(m.t==='opgodshield'){this.spells?.godsShield?.message(m,net);return;}
        if(m.t==='opaxis'){this.spells?.axis?.message(m,net);return;}
        if(m.t==='ophelios'){this.spells?.helios?.message(m,net);return;}
        if(m.t==='opsunray'){this.spells?.sunRay?.message(m,net);return;}
        if(m.t==='optotal'){this.spells?.totalRuin?.message(m,net);return;}
        if(m.t==='oprubble'&&net.isClient&&m.from==='H'){this.api.receiveRubble?.(m.entries);return;}
        if(m.t==='opcircle'){this.spells?.circle?.message(m,net);return;}
        if(net.isClient&&m.from==='H'&&m.t==='opovergrown'&&m.who===net.localId&&
            (m.name==='Overgrown'||m.name==='OvergrownMaxima')&&Array.isArray(m.v)&&m.v.length===3&&
            m.v.every(v=>Number.isFinite(v)&&Math.abs(v)<=35)){
            this.spells?.overgrownImpact(m.name,{kind:'me'},new this.api.THREE.Vector3(...m.v),m.by);
            return;
        }
        if(m.t==='opcampfire'&&m.from&&m.from!==net.localId){
            const p=this.remotes.get(m.from)?.P.pos;
            if(p&&[m.o,m.d].every(a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite))){
                const o=new this.api.THREE.Vector3(...m.o),d=new this.api.THREE.Vector3(...m.d);
                if(o.distanceToSquared(p)<4**2&&Math.abs(d.lengthSq()-1)<.025)this.spells?._campfire(o,d);
            }
            return;
        }
        if(net.isHost&&m.t==='opflask-ask'&&m.from){this.spells?.flasks?.requested(m,m.from);return;}
        if(net.isClient&&m.t==='opflask-grant'&&m.from==='H'){this.spells?.flasks?.grant(m);return;}
        if(m.t==='opflask-show'&&m.from&&m.from!==net.localId){
            this.spells?.flasks?.receive(m,m.from==='H'?m.by:m.from);
            return;
        }
        if(net.isHost&&m.t==='opdrawdown-request'&&m.from){this.spells?.drawdown?.requested(m,m.from);return;}
        if(net.isClient&&m.from==='H'&&m.t==='opdrawdown'){this.spells?.drawdown?.receive(m);return;}
        if(net.isClient&&m.from==='H'&&m.t==='opdrawdown-snapshot'){this.spells?.api.applySubsidence(m.edits,null,0,undefined,true);return;}
        if(m.t==='opfireworks'&&m.from&&m.from!==net.localId){
            const position=this.remotes.get(m.from)?.P.pos;
            if(position&&Array.isArray(m.o)&&m.o.length===3&&m.o.every(Number.isFinite)&&
                Math.hypot(m.o[0]-position.x,m.o[1]-position.y,m.o[2]-position.z)<8)this.spells?.fireworks?.receive(m);
            return;
        }
        if(m.t==='oplock'&&m.from&&m.from!==net.localId){
            const remote=this.remotes.get(m.from);
            if(!remote?.target||!['Alohomora','AlohomoraMaxima','Lock'].includes(m.n)||
                ![m.o,m.d].every(a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite)))return;
            const o=new this.api.THREE.Vector3(...m.o),d=new this.api.THREE.Vector3(...m.d);
            if(o.distanceToSquared(remote.P.pos)<4**2&&Math.abs(d.lengthSq()-1)<.02)this.spells?.openLock(m.n,o,d,m.from,false);
            return;
        }
        if(m.t==='opvacuum-stop'&&m.from){this.spells?.douseSprays.delete(m.from);return;}
        if(m.t==='opcaligo-stop'&&m.from){this.spells?.darkFog?.stopBy(m.from);return;}
        if(m.t==='opcaligo'&&m.from&&m.from!==net.localId){
            const remote=this.remotes.get(m.from);
            if(!remote?.target||![m.p,m.back].every(a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite)))return;
            const point=new this.api.THREE.Vector3(...m.p),back=new this.api.THREE.Vector3(...m.back);
            if(back.lengthSq()<82**2&&point.clone().add(back).distanceToSquared(remote.P.pos)<9**2){
                this.spells?.darkFog?.fire(point,back,m.from);
            }
            return;
        }
        if(m.t==='opwater-drop'&&m.from&&m.from!==net.localId){
            const remote=this.remotes.get(m.from);
            if(!remote?.target||![m.p,m.v].every(a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite))||!(m.r>=.05&&m.r<=1.6))return;
            const pos=new this.api.THREE.Vector3(...m.p),vel=new this.api.THREE.Vector3(...m.v);
            if(pos.distanceToSquared(remote.P.pos)<8**2&&vel.lengthSq()<=14**2){
                remote.waterBall=null;
                this.spells?.waterball?.addDrop(pos,vel,m.r,!!m.ice,m.from);
            }
            return;
        }
        if(m.t==='opwater-form'&&m.from&&m.from!==net.localId){
            const forms=this.spells?.waterball?.forms,remote=this.remotes.get(m.from);
            if(!forms||!remote?.target)return;
            if(m.end==='ice'||m.end==='water')forms.finish(m.from,m.end==='ice');
            else if(Array.isArray(m.p)&&m.p.length===4&&m.p.every(Number.isFinite)&&m.p[3]>=.26&&m.p[3]<=.67){
                const point=new this.api.THREE.Vector3(...m.p);
                if(point.distanceToSquared(remote.P.pos)<7**2)forms.addPoints(m.from,[{p:point,r:m.p[3]}]);
            }
            return;
        }
        if(m.t==='opdraw'&&m.from&&m.from!==net.localId){
            const remote=this.remotes.get(m.from);
            this.spells?.drawing?.receive(m.from,m.color,m.points,remote?.target?remote.P.pos:null);
            return;
        }
        if(m.t==='opflourish'&&m.from&&m.from!==net.localId){
            const remote=this.remotes.get(m.from);
            if(!remote?.target||!Array.isArray(m.p)||m.p.length!==3||!m.p.every(Number.isFinite))return;
            const point=new this.api.THREE.Vector3(...m.p);
            if(point.distanceToSquared(remote.P.pos)<23**2&&this.spells?.api.flourishFloor?.(point.x,point.z,point.y)!=null){
                this.spells.flourish?.start(point);
            }
            return;
        }
        if(net.isHost&&m.t==='opclash-maxima'&&typeof m.id==='string'){
            this.spells?.duelMaxima(m.id,m.from);
            return;
        }
        if(net.isHost&&m.t==='opwhirl-ask'&&m.from&&typeof m.id==='string'){this.spells?.whirl?.take(m.id,m.from);return;}
        if(net.isHost&&m.t==='opwhirl-finish'&&m.from){this.spells?.whirl?.resolve(m.from,m);return;}
        if(net.isClient&&m.from==='H'&&m.t==='opwhirl'){this.spells?.whirl?.receive(m);return;}
        if (net.isClient && m.from === 'H' && m.t === 'opclash') { this.spells?.netClash(m); return; }
        if(m.t==='opnihilis'){this.spells?.nihilis?.message(m,net);return;}
        if(m.t==='opinspirius'){this.spells?.inspirius?.receive(m,net);return;}
        if(m.t==='oprescue'){this.spells?.wounds?.message(m,net);return;}
        if(m.t==='opvisiblegodi'){this.spells?.visibleGodi?.receive(m,net);return;}
        if(m.t==='opmasslift'){this.spells?.massLevitation?.receive(m,net);return;}
        if(m.t==='opfirevortex'){this.spells?.fireVortex?.receive(m,net);return;}
        if(m.t==='opserpent'){this.spells?.fireSerpent?.receive(m,net);return;}
        if(m.t==='optornado'){this.spells?.tornado?.receive(m,net);return;}
        if(m.t==='opwaterpart'){this.spells?.waterPart?.receive(m,net);return;}
        if(m.t==='opwaterstorm'){this.spells?.waterStormSystem().receive(m,net);return;}
        if(m.t==='opship'){this.spells?.ships?.receive(m,net);return;}
        if(m.t==='opboat'){this.spells?.boats?.receive(m,net);return;}
        if(m.t==='opboard'){this.spells?.boards?.receive(m,net);return;}
        if(m.t==='opmagiccastle'){this.spells?.magicCastle?.receive(m,net);return;}
        if(m.t==='opicecastle'){this.spells?.iceCastle?.receive(m,net);return;}
        if(m.t==='opicebridge'){this.spells?.iceBridge?.receive(m,net);return;}
        if(m.t==='opfloor'){this.spells?.builder?.receive(m,net);return;}
        if(m.t==='opbridge'){this.spells?.bridge?.receive(m,net);return;}
        if(m.t==='opdoor'){this.spells?.doors?.receive(m,net);return;}
        if(m.t==='opbed'){this.spells?.beds?.receive(m,net);return;}
        if(m.t==='ophouse'){this.spells?.house?.receive(m,net);return;}
        if(m.t==='opward'){this.spells?.wards?.receive(m,net);return;}
        if(m.t==='opiceshard'){this.spells?.iceShards?.message(m,net);return;}
        if(m.t==='opvortexbubble'){this.spells?.waterVortex?.bubbles.message(m,net);return;}
        if(m.t==='opwatervortex'){this.spells?.waterVortex?.message(m,net);return;}
        if(m.t==='opgroundvortex'){this.spells?.groundVortex?.message(m,net);return;}
        if(m.t==='opsnowman'){this.spells?.snowman?.message(m,net);return;}
        if(m.t==='opalive'){this.spells?.alive?.message(m,net);return;}
        if(m.t==='opsectura'){this.spells?.sectura?.message(m,net);return;}
        if(m.t==='opimperius'){this.spells?.imperius?.receive(m,net);return;}
        if(m.t==='opbrainrot'){this.spells?.brainrot?.receive(m,net);return;}
        if(m.t==='opbrainrot-hit'&&net.isClient&&m.from==='H'&&m.who===net.localId&&Array.isArray(m.d)&&m.d.length===3&&m.d.every(Number.isFinite)){
            this.spells?.hurtMe('SwordStrike',new this.api.THREE.Vector3(...m.d),m.by,{hp:3,push:2,up:.6});
            return;
        }
        if(m.t==='oppower'){this.spells?.powerReturn?.message(m,net);return;}
        if(m.t==='opdie'){this.spells?.die?.message(m,net);return;}
        if(m.t==='oppilbidrio'){this.spells?.pilbidrio?.message(m,net);return;}
        if(m.t==='opelectrum'){this.spells?.electrum?.message(m,net);return;}
        if(m.t==='opshield-shatter'&&m.from&&typeof m.id==='string'){
            const shield=this.spells?.shields.find(s=>!s.gods&&s.by===m.from&&s.castId===m.id);
            if(shield)shield.dead=true;
            return;
        }
        if (net.isClient && m.from === 'H' && m.t === 'opimpact' && m.who === net.localId && Array.isArray(m.dir) && m.dir.every(Number.isFinite)) {
            const direction=new this.api.THREE.Vector3(...m.dir);
            if(['Kidarius','Pilbidrio','Die'].includes(m.spell)&&m.shield){
                const shield=this.spells?.shields.find(s=>!s.dead&&s.by===net.localId&&(m.shield===true?s.gods:!s.gods&&s.castId===m.shield));
                if(m.spell==='Kidarius')this.spells?.kidariusHit(direction,m.by,shield);
                else if(m.spell==='Die')this.spells?.die?.shieldHit(shield,direction,m.by);
                else this.spells?.pilbidrio?.shieldHit(shield,direction,m.by);
            }else this.spells?.hurtMe(m.spell,direction,m.by);
            return;
        }
        if (m.t === 'died' && m.from !== net.localId) {
            if(net.isHost)this.spells?.fireVortex?.playerDeath(m.from,m.by,m.death,m.cause);
            const who = this.net.players.get(m.from)?.name || 'Игрок', by = m.by === net.localId ? 'вы' : m.by ? this.net.players.get(m.by)?.name : null;
            this._say(by ? `☠️ ${who} пал${by === 'вы' ? ' от вашего заклинания' : ' — ' + by}` : `☠️ ${who} пал`);
        }
    }

    _pose_in(id, m) {
        let R = this.remotes.get(id);
        if (!R) {
            const name = this.net.players.get(id)?.name || 'Игрок';
            const THREE = this.api.THREE;
            R = { name, rig: null, P: { pos: new THREE.Vector3(), vel: new THREE.Vector3(), faceYaw: 0, yaw: 0, pitch: 0, vy: 0, grounded: true, crouch: false, airStyle: 'tuck', view: 'first', landT: 0, justLanded: 0, jumpPrep: 0 },
                target: null, last: 0, tag: nameTag(THREE, name), arms: remoteArms() };
            this.api.scene.add(R.tag);
            this.remotes.set(id, R);
            const appearance = Array.isArray(m.appearance) ? m.appearance : [];
            const [skin, hairColor, topColor, hair, face] = appearance;
            this._build(id, R, (m.s?.[11] & 32) ? 'L' : 'R', { skin, hairColor, topColor, hair, face });
        }
        const s = m.s;
        if (!Array.isArray(s) || s.length < 11 || !s.slice(0, 9).every(Number.isFinite)) return;
        const T = R.target || (R.target = {});
        if (!R.last) R.P.pos.set(s[0], s[1], s[2]);
        T.vyWas = T.vy;
        T.x = s[0]; T.y = s[1]; T.z = s[2]; T.fy = s[3]; T.yaw = s[4]; T.pitch = s[5]; T.vx = s[6]; T.vz = s[7]; T.vy = s[8];
        const wasDead = R.dead;
        R.st = s[11] | 0; R.dead = !!(R.st & 8);
        if (wasDead && !R.dead) this.spells?.sectura?.sever.restore(R.rig);
        R.inspiriusLoot=m.inspiriusLoot===true&&!R.dead;
        const wound=m.wound;
        if(!R.dead&&Array.isArray(wound)&&wound.length===4&&wound.every(Number.isFinite)&&wound[3]>0&&wound[3]<=3&&Math.hypot(...wound.slice(0,3))<=2.5){
            R.wound??={offset:new this.api.THREE.Vector3(),drip:0};
            R.wound.offset.fromArray(wound);
        }else R.wound=null;
        const dark=Array.isArray(m.dark)&&m.dark.length===2&&m.dark.every(Number.isFinite)&&!R.dead?m.dark:null;
        if(dark){
            R.dark??={level:0,skin:0};
            R.dark.level=clampDark(dark[0]);
            R.dark.skin=Math.min(R.dark.level,clampDark(dark[1]));
        }else R.dark=null;
        R.element=['water','earth','fire','air'].includes(m.element)?m.element:null;
        const wb=m.wb;
        if(!R.dead&&Array.isArray(wb)&&wb.length===4&&wb.every(Number.isFinite)&&wb[3]>=.05&&wb[3]<=1.6&&Math.hypot(wb[0]-s[0],wb[1]-s[1],wb[2]-s[2])<8){
            R.waterBall??={pos:new this.api.THREE.Vector3(),radius:0};
            R.waterBall.pos.fromArray(wb);
            R.waterBall.radius=wb[3];
        }else R.waterBall=null;
        const lf=m.lf;
        if(!R.dead&&Array.isArray(lf)&&lf.length===3&&lf.every(Number.isFinite)&&Math.hypot(lf[0]-s[0],lf[1]-s[1],lf[2]-s[2])<35){
            R.followLight??=new this.api.THREE.Vector3();
            R.followLight.fromArray(lf);
        }else R.followLight=null;
        T.limp=(R.st&9)&&Array.isArray(m.limp)&&m.limp.length===33&&m.limp.every(v=>Number.isFinite(v)&&Math.abs(v)<3)?m.limp:null;
        T.g = !!(s[9] & 1); T.c = !!(s[9] & 2); T.leap = !!(s[9] & 4); T.third = !!(s[9] & 8); T.landT = s[10] || 0;
        T.flying=!!(s[9]&16);
        T.airVortex=!!(s[9]&32);
        T.magicTilt=Number.isFinite(m.ft)?Math.max(0,Math.min(1.6,m.ft)):0;
        R.last = performance.now();
        // his arms (the directions his own camera gave) and the fingers of his free hand
        const A = R.arms.dirs;
        ['L', 'R'].forEach((K, i) => {
            const v = m.a?.[i], D = A[K];
            if (!Array.isArray(v) || v.length < 6 || !v.every(Number.isFinite)) { D.ok = false; return; }
            put(D.u, v, 0); put(D.f, v, 3); D.ok = true;
            D.hand = v.length >= 12; if (D.hand) { put(D.h, v, 6); put(D.n, v, 9); }
            if (K === ((R.st & 32) ? 'L' : 'R')) { if (D.hand) { D.aim = D.aim || new this.api.THREE.Vector3(); D.aim.set(D.h.x, D.h.y, D.h.z); D.np = D.n; } else D.aim = null; }
        });
        const free = A[(R.st & 32) ? 'R' : 'L'], c = m.c;
        if (Array.isArray(c) && c.length === 15 && c.every(Number.isFinite)) { free.curl ||= new Float32Array(15); free.curl.set(c); }
        else free.curl = null;
    }

    /** His wizard: the same body as mine (made once, copied — a moment), his own bones. */
    async _build(id, R, hand, look) {
        try {
            const rig = await this.api.buildAvatar(hand, look);
            if (this.remotes.get(id) !== R) { rig.holder.removeFromParent(); return; } // (he left while it was being made)
            rig.arms = R.arms;
            R.rig = rig;
        } catch (e) { console.warn('[Опушка] avatar', e); }
    }

    _drop(id) {
        const R = this.remotes.get(id);
        if (!R) return;
        this.spells?.imperius?.release(id, undefined, this.net?.isHost);
        this.spells?.sectura?.peerCast.delete(id);
        this.spells?.fireSerpent?.removePeer(id);
        this.spells?.tornado?.latest.delete(id);
        this.spells?.waterPart?.removePeer(id);
        this.spells?.waterStorm?.removePeer(id);
        this.spells?.bridge?.latest.delete(id);
        this.remotes.delete(id);
        this.spells?.invisibleClues.delete(id);
        this.spells?.visibleGodi?.game.steam.clear(id);
        R.tag.removeFromParent(); R.tag.material.map?.dispose(); R.tag.material.dispose(); R.ice?.removeFromParent();
        if (R.rig) {
            R.rig.holder.removeFromParent();
            R.rig.holder.traverse((o) => { if (o.geometry && !o.geometry.userData?.shared) o.geometry.dispose(); });
        }
        this._say(`🚪 Вышел: ${R.name}`);
    }
}

function remoteArms() {
    const mk = () => ({ u: { x: 0, y: -1, z: 0 }, f: { x: 0, y: -1, z: 0 }, h: { x: 0, y: -1, z: 0 }, n: { x: 1, y: 0, z: 0 }, ok: false, hand: false, curl: null });
    return { dirs: { L: mk(), R: mk() }, solve() { /* (his own camera solved them on his computer) */ } };
}
function put(o, v, i) { const l = Math.hypot(v[i], v[i + 1], v[i + 2]) || 1; o.x = v[i] / l; o.y = v[i + 1] / l; o.z = v[i + 2] / l; }
function wrapA(a) { return a - Math.round(a / (Math.PI * 2)) * Math.PI * 2; }

/** A name over a friend's head: soft parchment letters with a dark edge, always readable, not lit by the scene. */
function nameTag(THREE, name) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 128;
    const x = c.getContext('2d');
    x.font = '600 56px Georgia, "Times New Roman", serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    const w = Math.min(500, x.measureText(name).width + 60);
    x.fillStyle = 'rgba(12,14,10,0.55)'; x.beginPath(); x.roundRect?.(256 - w / 2, 22, w, 84, 42); x.fill();
    x.lineWidth = 8; x.strokeStyle = 'rgba(0,0,0,0.6)'; x.strokeText(name, 256, 66);
    x.fillStyle = '#efe6cf'; x.fillText(name, 256, 66);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }));
    s.scale.set(0.9, 0.225, 1); s.renderOrder = 10;
    return s;
}
