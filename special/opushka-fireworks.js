import { MathUtils, Vector3 } from 'three';
import { GlowPool } from '../src/fx/Particles.js';
import { FireworksFx } from '../src/fx/FireworksFx.js';
import { CHEERS, FIREWORKS, newRun, stepRun } from '../src/game/Fireworks.js';
import { pointsUp } from '../src/game/WandAim.js';

export class OpushkaFireworks {
    constructor(spells) {
        this.spells=spells;
        this.api=spells.api;
        this.run=null;
        this.cheerTime=0;
        this.viewDirection=new Vector3();
        this.sparks=new GlowPool(this.api.scene,{capacity:3500});
        this.fx=new FireworksFx({
            camera:this.api.camera,renderer:this.api.renderer,
            zombieSpawn:{night:()=>1-MathUtils.smoothstep(this.api.U.uSunDirW.value.y,-.15,.3)},
            fx:{fireworks:this.sparks,lightFlash:(p,color,intensity,time)=>spells.flash(p,color,intensity,time)},
            sound:{playSpellFxAt:(key,p,volume,rate,ref)=>spells.sound(key,p,volume,null,{rate,ref})},
            fireworks:{onBurst:(x,y,z)=>this.cheer(x,z)},
        });
    }

    start(origin,direction) {
        if(this.underwater()){this.api.hud('🎆 Под водой салют не зажечь');return false;}
        if(this.api.armRaised?.()===false||!pointsUp(direction)){
            this.api.hud('🎆 Поднимите палочку вверх и скажите «Fireworks»');return false;
        }
        if(this.roof(origin)){this.api.hud('🎆 Для салюта нужно открытое небо');return false;}
        this.run=newRun();
        this.salvo(origin,direction);
        return true;
    }

    roof(origin) {
        return this.spells._worldHit(origin,origin.clone().add(new Vector3(0,120,0)),0);
    }

    underwater() {
        const {x,y,z}=this.api.player().pos;
        return y<-1.35&&!!this.api.waterAt(x,z);
    }

    salvo(origin,direction) {
        const seed=Math.floor(Math.random()*2**32);
        const id=this.spells._myId();
        this.spells.noteInvisibleAction(id);
        this.fx.launchSalvo(origin,direction,seed,id);
        this.api.net()?.send({t:'opfireworks',o:origin.toArray(),d:direction.toArray(),s:seed},true);
    }

    receive(message) {
        if(![message.o,message.d].every(v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite))||
            !Number.isInteger(message.s)||message.s<0||message.s>=2**32)return;
        const origin=new Vector3(...message.o),direction=new Vector3(...message.d);
        if(Math.abs(direction.lengthSq()-1)>.02||direction.y<FIREWORKS.UP_Y-.001)return;
        this.spells.noteInvisibleAction(message.from);
        this.fx.launchSalvo(origin,direction,message.s,message.from);
    }

    update(dt) {
        this.cheerTime=Math.max(0,this.cheerTime-dt);
        if(this.run){
            const me=this.spells.me;
            if(me.dead||me.stun>0||me.frozen>0||this.api.rig()?.limp||this.underwater()||
                !this.spells.noHarm&&(me.wandOut||this.api.wandHeld?.()===false))this.run=null;
            else{
                const aim=this.api.armsLive()?this.spells.aim(false):null;
                const direction=aim?.d||this.api.camera.getWorldDirection(this.viewDirection);
                if(stepRun(this.run,dt,direction.y>=FIREWORKS.UP_Y&&this.api.armRaised?.()!==false)){
                    const {o,d}=aim||this.spells.aim(false);
                    if(!this.roof(o))this.salvo(o,d);
                }
                if(this.run.done)this.run=null;
            }
        }
        if(!this.sparks.active&&!this.fx.c.n&&!this.fx.shells.some(s=>s.on)&&!this.fx.sounds.some(s=>s.on))return;
        this.fx.update(dt);
        this.sparks.update(dt);
    }

    cheer(x,z) {
        if(this.cheerTime>0||this.api.net()?.isClient)return;
        const village=this.api.village?.();
        const nearby=village?.people.filter(p=>!p.dead&&!p.sleep&&!p.alert&&!p.down&&!p.rig.limp&&
            Math.hypot(p.pos.x-x,p.pos.z-z)<=FIREWORKS.CHEER_R);
        if(!nearby?.length)return;
        village.say(nearby[Math.floor(Math.random()*nearby.length)],CHEERS[Math.floor(Math.random()*CHEERS.length)],false,'fireworks');
        this.cheerTime=FIREWORKS.CHEER_EVERY;
    }
}
