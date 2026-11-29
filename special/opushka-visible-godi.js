import { Vector3 } from 'three';
import { SEE, VisibleGodi } from '../src/game/VisibleGodi.js';
import { SteamBodies } from '../src/fx/SteamFx.js';
import { SeeThroughFx } from '../src/fx/SeeThroughFx.js';
import { SPELL_COST } from '../src/game/SpellCosts.js';

const sideIn = side => side === 'left' ? 'L' : 'R';
const sideOut = side => side === 'L' ? 'left' : 'right';
const coordinates = point => Array.isArray(point) && point.length === 3 && point.every(Number.isFinite);

export class OpushkaVisibleGodi extends VisibleGodi {
    constructor(spells) {
        const api = spells.api;
        const game = {
            renderer: api.renderer, scene: api.scene, camera: api.camera,
            quality: { current: { get pixelRatio() { return api.qualityScale?.() ?? 1; } } },
            hud: { setVoice: message => api.hud(message) },
            get localId() { return spells._myId(); },
            get magicHand() { return sideOut(api.wandHand?.()); },
            wandSide: () => !spells.me.wandOut && api.wandHeld?.() !== false ? sideOut(api.wandHand?.()) : null,
            wandMagic: { tip: (point, dir) => {
                const aim = spells.aim(false);
                dir.copy(aim.d);
                return point.copy(aim.o);
            } },
            character: {
                isArmRaised: side => api.armsLive() ? api.armRaised?.(sideIn(side)) : sideOut(api.wandHand?.()) === side,
                getHandWorldPosition: (side, out) => {
                    const grip = spells.waterGrip(sideIn(side));
                    return out.copy(grip?.p || spells.aim(false).o);
                },
                getHandDirection: (side, out) => {
                    const grip = spells.waterGrip(sideIn(side));
                    return out.copy(grip?.d || spells.aim(false).d);
                },
            },
            swim: { get underwater() {
                const point = api.camera.position;
                return point.y < -.12 && !!api.waterAt(point.x, point.z);
            } },
            combat: {
                get dead() { return spells.me.dead; },
                check: name => !spells.noHarm && spells.mana < SPELL_COST[name] ? 'Не хватает маны' : null,
                pay: name => { if (!spells.noHarm) spells.mana -= SPELL_COST[name]; },
                drain: cost => {
                    if (spells.noHarm) return true;
                    if (spells.mana < cost) return false;
                    spells.mana -= cost;
                    return true;
                },
            },
            mana: { success: name => spells._succeeded(name) },
            sync: {
                steamPuff: (p, s) => this.send({ k: 'p', p: [
                    Math.round(p.x * 100) / 100, Math.round(p.y * 100) / 100, Math.round(p.z * 100) / 100,
                ], s }),
                steamOff: q => this.send({ k: 'o', q }),
            },
            renderSee: camera => api.renderSee(camera),
        };
        super(game);
        this.spells = spells;
        this.api = api;
        game.steam = new SteamBodies(game);
        game.seeFx = new SeeThroughFx(game);
    }

    _sample(x, y, z) {
        return this.api.seeMaterial(x, y, z);
    }

    cast() {
        if (this.api.armsLive() && this.game.wandSide() &&
            !this.game.character.isArmRaised(this.game.wandSide())) {
            this.api.hud('Поднимите палочку, чтобы выпустить пар');
            return null;
        }
        if (!this.on) this.game.seeFx.coverage = 0;
        const cast = super.cast(true);
        if (cast) this.spells.noteInvisibleAction(this.spells._myId());
        return cast;
    }

    update(dt) {
        if (this.on && (this.spells.me.stun > 0 || this.spells.me.frozen > 0 || this.game.swim.underwater)) this.stop('interrupted');
        super.update(dt);
        this.game.steam.update(dt);
    }

    render() {
        const fx = this.game.seeFx;
        if (this.viewing || fx.open > .001 || fx.rt) fx.render();
    }

    send(message) {
        const by = this.spells._myId();
        this.api.net()?.send({ t: 'opvisiblegodi', by, ...message });
    }

    receive(m, net) {
        const steam = this.game.steam;
        if (m.k === 'snapshot') {
            if (!net.isClient || m.from !== 'H' || typeof m.by !== 'string' || m.by === this.spells._myId() ||
                !Array.isArray(m.puffs) || m.puffs.length > SEE.OWNER_MAX) return;
            const now = performance.now() / 1000;
            for (const puff of m.puffs) {
                if (!Array.isArray(puff) || puff.length !== 5 || !puff.every(Number.isFinite) || puff[4] < 0 || puff[4] >= SEE.PUFF_LIFE) continue;
                const [x, y, z, seed, age] = puff;
                steam.addPuff(m.by, x, y, z, seed, now - age);
            }
            return;
        }
        if (m.k !== 'o' && (m.k !== 'p' || !coordinates(m.p) || !Number.isSafeInteger(m.s))) return;
        if (net.isHost) {
            const peer = this.api.remotes().get(m.from);
            if (!peer?.target || m.k === 'p' && (peer.dead ||
                peer.P.pos.distanceToSquared(new Vector3(...m.p)) > (SEE.JET_MAX + 4) ** 2)) return;
            this.onNet(m.from, m);
            net.broadcast({ ...m, from: 'H', by: m.from }, m.from);
        } else if (net.isClient && m.from === 'H' && typeof m.by === 'string') this.onNet(m.by, m);
    }

    sync(player, net) {
        const steam = this.game.steam, now = performance.now() / 1000, live = [];
        for (const owner of steam.bodies.keys()) {
            steam.gather(live, now, owner);
            const puffs = live.filter(puff => puff.k > .99).map(puff => [puff.x, puff.y, puff.z, puff.seed, now - puff.t0]);
            if (puffs.length) net.sendTo(player, { t: 'opvisiblegodi', from: 'H', k: 'snapshot',
                by: owner === 'local' ? this.spells._myId() : owner, puffs });
        }
    }
}
