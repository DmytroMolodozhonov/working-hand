import { Vector3 } from 'three';
import { AIR_VORTEX, AirVortex, climbRate } from '../src/game/AirVortex.js';
import { elementK } from '../src/game/HeroElement.js';

const up = new Vector3(0, 1, 0);
const name = 'AirVortex';
const landingSpeed = 2.35;

export class OpushkaAirVortex {
    constructor(spells) {
        this.spells = spells;
        this.api = spells.api;
        this.phase = null;
        this.look = new AirVortex({
            fx: { glow: { spawn: (x,y,z,vx,vy,vz,color,size,life) =>
                spells.glow.spawn(new Vector3(x,y,z),new Vector3(vx,vy,vz),color,size,life,{drag:.3,grow:-.08}) } },
        });
    }

    get active() { return this.phase === 'hold'; }
    get busy() { return !!this.phase; }

    cast() {
        const { spells, api } = this, player = api.player();
        if (this.busy) return;
        if (spells.flySpell?.flight.busy || player.flying || player.locked || api.rig()?.limp) {
            api.hud('Сейчас воздух вас не поднимет');
            return;
        }
        const cost = spells.noHarm ? 0 : AIR_VORTEX.COST * elementK(api.element?.(),name);
        if (spells.mana < cost) { api.hud('Не хватает маны'); return; }
        spells.mana -= cost;
        player.airVortex = true;
        player.grounded = false;
        this.phase = 'hold';
        this.time = 0;
        this.vy = Math.max(0,player.vy||0);
        spells._succeeded(name);
        spells.sound('gust',player.pos,.66,0xdcefff);
        api.airGust?.(player.pos,up,.32,true,2.8);
        api.hud('Смотрите вверх, чтобы подняться, и вниз, чтобы опуститься. «Стоп» — приземлиться');
    }

    stop(reason='stop') {
        if (!this.busy || !this.active && reason !== 'hurt') return false;
        const player = this.api.player();
        player.airVortex = false;
        if (reason === 'hurt') {
            this.phase = null;
            return true;
        }
        this.phase = 'land';
        this.vy = Math.min(0,player.vy);
        if (reason === 'mana') this.api.hud('Мана кончилась. Воздух опускает вас');
        return true;
    }

    step(dt, player, floor, head) {
        if (!this.busy || dt <= 0) return false;
        const { spells, api } = this;
        if (spells.me.dead || spells.me.stun > 0 || spells.me.frozen > 0 || api.rig()?.limp) {
            this.phase = null;
            player.airVortex = false;
            return false;
        }
        if (this.active && !spells.noHarm) {
            spells.mana = Math.max(0,spells.mana - AIR_VORTEX.DRAIN * elementK(api.element?.(),name) * dt);
            if (spells.mana <= 0) this.stop('mana');
        }
        this.time += dt;
        const p = player.pos, altitude = p.y - floor;
        const requested = this.active ? climbRate(Math.sin(player.pitch),altitude) : -landingSpeed;
        this.vy += (requested - this.vy) * (1 - Math.exp(-dt * AIR_VORTEX.EASE));
        let speed = this.vy;
        if (this.active && requested === 0) speed += Math.sin(this.time * 2.1) * AIR_VORTEX.BOB;
        if (this.active && altitude < AIR_VORTEX.HOVER_MIN) {
            speed = Math.max(speed, 3 * (AIR_VORTEX.HOVER_MIN - altitude));
        }
        let next = p.y + speed * dt;
        if (this.active) {
            if(next>p.y)next=Math.min(Math.max(p.y,floor + AIR_VORTEX.CEILING),next);
            if (altitude >= AIR_VORTEX.HOVER_MIN) next = Math.max(floor + AIR_VORTEX.HOVER_MIN,next);
        }
        if (next > p.y && spells._worldHit(new Vector3(p.x,p.y+head-.08,p.z),
            new Vector3(p.x,next+head,p.z),.04)) {
            next = p.y;
            this.vy = speed = 0;
        }
        player.vy = speed;
        player.grounded = false;
        player.swimming = false;
        player.jumpPrep = 0;
        player.fallTop = player.fallEntry = null;
        const finished = !this.active && next <= floor + .035;
        if (finished) {
            this.phase = null;
            player.grounded = true;
            player.vy = 0;
        }
        p.y = finished ? floor : next;
        if (this.active) this.swirl(p,dt);
        return true;
    }

    swirl(p,dt) {
        this.look._swirl(dt,p.clone().addScaledVector(up,2),p.y);
    }

    remoteEffects(dt) {
        for (const peer of this.api.remotes().values()) {
            if (peer.P.airVortex && !peer.dead && !(peer.st & 64)) this.swirl(peer.P.pos,dt);
        }
    }
}
