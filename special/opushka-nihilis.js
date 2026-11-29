import { AdditiveBlending, Vector3 } from 'three';
import { Nihilis } from '../src/game/Nihilis.js';
import { NIHIL, blackWound, inCone, woundHp } from '../src/game/NihilisRules.js';

const vector=value=>Array.isArray(value)&&value.length===3&&value.every(Number.isFinite);

export class OpushkaNihilis extends Nihilis {
    constructor(spells) {
        super({
            fx:{
                spark:(p,color,size,v,life)=>spells.glow.spawn(p,v,color,size*.38,life,{grav:0,drag:2}),
                lightFlash:(p,color,size,life)=>spells.flash(p,color,size*.45,life),
                straightBeam:(a,b,w,color)=>this.thread(a,b,w,color),
                debris:{spawn:(x,y,z,vx,vy,vz,color,size,life)=>spells.smoke.spawn(
                    new Vector3(x,y,z),new Vector3(vx,vy,vz),color,size,life,{grav:9.8,drag:1,alpha:.85,grow:-.3})},
            },
            sound:{playSpellFxAt:(name,o,volume)=>spells.sound(name,o,volume)},
        });
        this.spells=spells;
        this.api=spells.api;
        this.threads=[];
    }

    cast() {
        const {spells,api}=this,now=performance.now(),hand=api.wandHand?.()||'R';
        if(now-this._at<NIHIL.COOLDOWN*1000)return false;
        if(api.armsLive()&&!api.armRaised?.(hand)){
            api.hud('Поднимите палочку и направьте её на источник чёрной магии');
            return false;
        }
        const {o,d}=spells.aim(false);
        if(!spells.noHarm&&spells.mana<NIHIL.COST){api.hud('Не хватает маны');return false;}
        this._at=now;
        if(!spells.noHarm)spells.mana-=NIHIL.COST;
        const by=spells._myId();
        this.fire(o,d,by);
        api.net()?.send({t:'opnihilis',by,o:o.toArray(),d:d.toArray()});
        spells._succeeded('Nihilis');
        return true;
    }

    fire(o,d,by) {
        const {api,spells}=this,net=api.net();
        this._light(o,d);
        spells.noteInvisibleAction(by);
        const contains=(p,r)=>inCone(o,d,p,r)>=0&&!spells._worldHit(o,p,0);
        const me=api.player().pos.clone().add(new Vector3(0,.92,0));
        const local=spells._myId();
        if(by!==local&&spells.dark.level>0&&contains(me,.34)&&!this.covered(o,me,by,local,spells.dark.level))this.hurtPlayer(by);
        if(net?.isClient)return;
        for(const npc of api.village?.()?.people||[]){
            if(npc.dead||npc.id===by)continue;
            const p=npc.pos.clone().add(new Vector3(0,.9,0));
            const reached=(npc.raisedByDarkness||npc.darkLevel>0)&&contains(p,.35)&&!this.covered(o,p,by,npc.id,npc.darkLevel);
            if(npc.raisedByDarkness&&reached){
                this._crumble(p,1.2);
                api.village().hit(npc,NIHIL.BIG,d,by);
                npc.burst=true;
                npc.rig.holder.visible=false;
                continue;
            }
            const level=npc.darkLevel||0;
            if(level>=NIHIL.FEAR_LEVEL&&p.distanceToSquared(o)<NIHIL.SCARE_R**2)npc.diePanic={origin:o.clone(),time:5};
            if(level>0&&reached)this.hurtResident(npc,d,by);
        }
    }

    covered(origin,point,by,target,level) {
        return !!this.spells._shieldHit(origin,point,by,true,false,
            shield=>!(level>0&&shield.by===target&&shield.sphere&&!shield.gods));
    }

    hurtPlayer(by) {
        const {spells,api}=this,level=spells.dark.level;
        if(spells.me.dead||by===spells._myId()||level<=0)return;
        const regularDome=spells.shields.find(sh=>sh.by===spells._myId()&&!sh.dead&&sh.sphere&&!sh.gods);
        if(regularDome)spells.shatterShield(regularDome);
        spells._damage(woundHp(blackWound(level),spells.me.maxHp||20),by,'Nihilis');
        this._crumble(api.player().pos.clone().add(new Vector3(0,1,0)),.5);
    }

    hurtResident(npc,d,by) {
        const level=npc.darkLevel||0;
        if(level<=0||npc.dead)return;
        for(const sh of this.spells.shields)if(sh.by===npc.id&&sh.sphere&&!sh.gods)sh.dead=true;
        this.api.village().hit(npc,woundHp(blackWound(level),npc.maxHp||npc.hp),d,by);
        this._crumble(npc.pos.clone().add(new Vector3(0,1,0)),.5);
    }

    thread(a,b,width,color) {
        const beam=this.spells._makeBeam(color);
        Object.assign(beam.material,{transparent:true,opacity:.5,depthWrite:false,blending:AdditiveBlending});
        this.spells._setBeam(beam,a,b,width);
        this.threads.push({beam,t:0});
    }

    update(dt) {
        this.threads=this.threads.filter(thread=>{
            if((thread.t+=dt)<.28){thread.beam.material.opacity=.5*(1-thread.t/.28);return true;}
            thread.beam.removeFromParent();
            thread.beam.material.dispose();
            return false;
        });
    }

    message(m,net) {
        if(!vector(m.o)||!vector(m.d))return;
        const by=net.isHost?m.from:m.by;
        if(typeof by!=='string'||by===this.spells._myId()||net.isClient&&m.from!=='H')return;
        const o=new Vector3(...m.o),d=new Vector3(...m.d);
        if(Math.abs(d.lengthSq()-1)>.03)return;
        if(net.isHost){
            const peer=this.api.remotes().get(by);
            if(!peer?.target||peer.dead||peer.P.pos.distanceToSquared(o)>4**2)return;
        }
        this.fire(o,d,by);
        if(net.isHost)net.send({t:'opnihilis',by,o:m.o,d:m.d});
    }
}
