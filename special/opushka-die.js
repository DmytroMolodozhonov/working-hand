import { Vector3 } from 'three';
import { DANGERS } from '../src/game/Danger.js';
import { isGodGift } from '../src/game/ItemTypes.js';

const vector=value=>Array.isArray(value)&&value.length===3&&value.every(Number.isFinite);

export class OpushkaDie {
    constructor(spells,look) {
        this.spells=spells;
        this.api=spells.api;
        this.look=look;
        this.seen=new Set();
    }

    scare(origin,by) {
        const {api}=this;
        if(api.net()?.isClient)return;
        const radius=DANGERS.die.r;
        for(const npc of api.village?.()?.people||[]){
            if(npc.dead||npc.profile.role==='king'||npc.id===by||npc.pos.distanceToSquared(origin)>radius**2)continue;
            npc.diePanic={origin:origin.clone(),time:6};
        }
        for(const pig of api.pigs){
            if(pig.dead||pig.ko>0||pig.pos.distanceToSquared(origin)>radius**2)continue;
            const away=pig.pos.clone().sub(origin).setY(0).normalize();
            pig.state=pig.state==='ground'?'takeoff':'fly';
            pig.stateT=15;
            pig.target.copy(pig.pos).addScaledVector(away,22);
            pig.target.y=Math.max(pig.pos.y+5,api.groundH(pig.target.x,pig.target.z)+7);
            pig.vel.addScaledVector(away,3).y=Math.max(.5,pig.vel.y);
        }
    }

    fighting() {
        const by=this.spells._myId();
        for(const duel of this.spells.clashes.values()){
            if(duel.a.by===by&&duel.a.spell==='Die'||duel.b.by===by&&duel.b.spell==='Die')return true;
        }
        return false;
    }

    shieldHit(shield,direction,by) {
        if(this.spells.godsShield.hit('Die',direction,1,!!shield)>0)this.hitPlayer(by);
    }

    dust(base,pig=false) {
        this.look.dustLook(base,pig ? .8 : 1.8,pig ? .45 : .65);
    }

    hitPlayer(by) {
        const {spells,api}=this;
        if(spells.me.dead)return;
        const base=api.player().pos.clone();
        this.dust(base);
        if(spells.noHarm)return;
        const gear=api.inventory?.()?.takeDeathGear().filter(isGodGift)||[];
        spells.me.wandOut=null;
        spells._wandLampOff();
        const id=spells._myId()+':dust:'+Date.now().toString(36)+':'+(++spells._seq);
        this.remember(id);
        spells.pilbidrio.dropGear({id,p:base.toArray()},gear);
        spells.me.burst=true;
        spells._damage(spells.me.hp,by);
        api.hud('«Дай» испепелил вас. Прежняя сила потеряна.');
        api.net()?.send({t:'opdie',mode:'player',id,p:base.toArray(),gear});
    }

    hitLiving(target,direction,by,castId) {
        const {api}=this,net=api.net();
        if(net?.isClient)return;
        if(target.kind==='resident'){
            const npc=target.npc;
            if(npc.dead)return;
            api.village().hit(npc,npc.hp,direction,by);
            api.village().annihilateGear(npc);
            npc.burst=true;
            npc.rig.holder.visible=false;
            this.dust(npc.pos);
        }else{
            const pig=api.pigs[target.i];
            if(!pig||pig.dead)return;
            pig.hp=0;
            pig.dead=true;
            pig.burst=true;
            pig.ko=1e9;
            pig.state='ko';
            pig.deadAt=performance.now();
            pig.root.visible=false;
            this.dust(pig.pos,true);
            net?.send({t:'opdie',mode:'pig',id:castId,i:target.i,p:pig.pos.toArray()});
        }
    }

    remember(id) {
        if(typeof id!=='string'||id.length>160||this.seen.has(id))return false;
        this.seen.add(id);
        if(this.seen.size>256)this.seen.delete(this.seen.values().next().value);
        return true;
    }

    message(m,net) {
        if(!vector(m.p)||typeof m.id!=='string')return;
        const p=new Vector3(...m.p);
        if(net.isHost){
            const peer=this.api.remotes().get(m.from);
            if(m.mode!=='player'||!m.id.startsWith(m.from+':dust:')||
                !peer?.target||p.distanceToSquared(peer.P.pos)>4**2)return;
        }else if(!net.isClient||m.from!=='H')return;
        if(!this.remember(m.id))return;
        if(m.mode==='pig'&&Number.isInteger(m.i)){
            const pig=this.api.pigs[m.i];
            if(!pig)return;
            pig.burst=true;
            pig.root.visible=false;
            this.dust(p,true);
        }else if(m.mode==='player'){
            const gear=Array.isArray(m.gear)?m.gear.slice(0,48).filter(isGodGift):[];
            this.dust(p);
            this.spells.pilbidrio.dropGear({id:m.id,p:m.p},gear);
            if(net.isHost)net.send({t:'opdie',mode:'player',id:m.id,p:m.p,gear});
        }
    }
}
