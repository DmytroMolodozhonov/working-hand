import { Vector3 } from 'three';
import { FireSerpent } from '../src/game/FireSerpent.js';
import { SERPENT, serpentHit, serpentResponse } from '../src/game/FireSerpentRules.js';
import { HELLFIRE } from '../src/game/Hellfire.js';
import { SPELL_COST } from '../src/game/SpellCosts.js';
import { elementK } from '../src/game/HeroElement.js';

const name=SERPENT.NAME, attacks=new Set(Object.keys(SERPENT.ATTACKS));

// Reuse the serpent's mesh, crawl, attacks and timing with Opushka's terrain and character controllers.
export class OpushkaFireSerpent extends FireSerpent {
    constructor(spells) {
        const S=spells, api=S.api;
        const group={get position(){return api.player().pos;}};
        const game={
            get scene(){return api.scene;},
            get renderer(){return api.renderer;},
            get camera(){return api.camera;},
            get localId(){return S._myId();},
            get isDeadLocal(){return !!S.me.dead;},
            get authority(){return !api.net()?.isClient;},
            dark:S.dark,
            character:{group,
                set verticalVelocity(v){api.player().vy=v;},
                set onGround(v){api.player().grounded=v;},
            },
            collision:{groundY:(x,z)=>api.groundH(x,z)},
            hud:{setVoice:line=>api.hud(line.replace(/<\/?b>/g,''))},
            fx:{get shake(){return S.shake;},set shake(value){S.shake=value;},
                lightFlash:(point,color,power,time)=>S.flash(point,color,power,time)},
            sound:{playInferno:()=>S.sound('fire',api.player().pos,.46),playRumble:point=>S.sound('boom',point,.68)},
            combat:{get enabled(){return !S.noHarm;},get fatigue(){return S.mana;},get dead(){return !!S.me.dead;},
                pay:()=>{if(!S.noHarm)S.mana-=SPELL_COST[name]*elementK(api.element(),name);},
                damage:(hp,by)=>S._damage(hp,by,name),
            },
            get remotes(){return api.remotes();},
            hellfire:{
                get state(){return S.fireVortex.serpentSource();},
                _wet:(p,r)=>p.y-r*.5<0&&api.waterAt(p.x,p.z)?p.y<0?3:1.2:0,
                _burn:(by,f)=>game.serpent.burn(by,f),
            },
            duel:{
                pickSide:()=>({t:game.serpent.aimTarget()}),
                _myRay:(_side,o,d)=>{const aim=S.aim(false);o.copy(aim.o);d.copy(aim.d);},
            },
            builder:{_hitCell:(o,d,range)=>{
                const hit=S._worldHit(o,o.clone().addScaledVector(d,range),0);
                return hit&&{point:hit.p};
            }},
            flight:{land:()=>{api.wingsLand?.();S.flySpell?.flight.land('grab');}},
            knockback:{add:v=>{
                const p=api.player();p.vel.add(new Vector3(v.x,0,v.z));
                if(v.y>0){p.vy=Math.max(p.vy,v.y);p.grounded=false;}
            }},
            burning:{ignite:(kind,id,by,_duration,_hell,twice)=>game.serpent.ignite(kind,id,by,twice)},
            sync:{fireSerpent:(s,b)=>game.serpent.sendPose(s,b),
                fireSerpentBite:(id,by,attack)=>game.serpent.sendBite(id,by,attack)},
        };
        super(game);
        game.serpent=this;
        this.spells=S;
        this.api=api;
        this.lastBite=new Map();
        this.poses=new Map();
        this.caught=new Map();
    }

    ref(target) {
        if(target.kind==='me')return {kind:'p',id:this.me};
        if(target.kind==='friend')return {kind:'p',id:target.id};
        if(target.npc)return {kind:'v',id:target.id};
        if(target.pg)return {kind:'a',id:target.i};
        if(target.undead)return {kind:'u',id:target.id};
        if(target.snowman)return {kind:'n',id:target.id};
        return null;
    }

    targetsInWorld() {
        const S=this.spells;
        return S._targets().concat(S.alive.targets(),S.snowman.targets());
    }

    find(kind,id) {
        return this.targetsInWorld().find(target=>{
            const ref=this.ref(target);
            return ref?.kind===kind&&ref.id===id;
        });
    }

    aimTarget() {
        const S=this.spells,{o,d}=S.aim(false),end=o.clone().addScaledVector(d,120);
        const wall=S._worldHit(o,end,0);
        let best=wall?o.distanceTo(wall.p):120,target=null;
        for(const body of this.targetsInWorld()){
            if(body.kind==='me')continue;
            const offset=body.c.clone().sub(o),distance=offset.dot(d);
            if(distance<0||distance>=best||offset.addScaledVector(d,-distance).lengthSq()>Math.max(.85,body.r)**2)continue;
            best=distance;
            target=this.ref(body);
        }
        return target;
    }

    _targetPoint(ref,out) {
        if(!ref||ref.id===this.me)return null;
        const target=this.find(ref.k,ref.id);
        return target?out.copy(target.c):null;
    }

    masterHurt(by) {
        const s=this.mine;
        if(!s||s.fade||s.dead||!by||by===this.me||s.mode==='strike'&&s.target)return;
        const target=this.find('p',by)||this.find('v',by);
        if(!target||target.c.distanceToSquared(this.api.player().pos)>SERPENT.GUARD_R**2)return;
        const ref=this.ref(target);
        s.target={k:ref.kind,id:ref.id};s.mode='strike';s.modeT=0;s.guard=true;s.lunge=0;
    }

    burn(by,fire) {
        if(!this.game.authority)return false;
        const S=this.spells,spell=S.fireVortex;
        fire.opushka??={center:fire.c,by,spell:HELLFIRE.NAME,mix:0,pushAt:0,worked:true,skipOwner:true};
        const field=fire.opushka;
        field.radius=fire.R;
        field.body=fire.c;
        spell.burn(field,false);
        return false;
    }

    ignite(kind,id,by,twice) {
        const S=this.spells,target=this.find(kind,id);
        if(!target)return;
        const current=S.burning.get(target.id??target.i??'me');
        if(current?.by===by&&current.damageScale===(twice?2:1))return;
        if(S.igniteBody(target,by)){
            const fire=S.burning.get(target.id??target.i??'me');
            fire.damageScale=twice?2:1;
        }
    }

    catchResident(s,ref,attack) {
        const npc=this.find(ref.k,ref.id)?.npc;
        if(npc&&!this.caught.has(npc))this.caught.set(npc,{s,ref,att:attack,t:0,dir:s.curl||1});
    }

    _heldStep() {} // Opushka advances the authoritative NPC bodies below, including guest casts.
    _heldRelease() {}

    applyBite(by,ref,at,attack='bite') {
        if(ref.k==='p')return super.applyBite(by,ref,at,attack);
        if(!this.game.authority)return;
        const S=this.spells, target=this.find(ref.k,ref.id),s=by===this.me?this.mine:this.remote.get(by);
        if(!s||!target||target.npc?.profile?.fireImmune||target.pg?.fireImmune)return;
        const grab=attack==='toss'||attack==='swallow';
        const damage=grab?SERPENT.GRAB_BITE:SERPENT.BITE;
        const dir=s.face.clone().setY(0).normalize();
        if(target.npc){
            this.api.village().hit(target.npc,damage,dir,by,{push:grab?0:7,up:2,hostile:true});
            if(grab&&!target.npc.dead)this.catchResident(s,ref,attack);
        }else if(target.pg){
            const p=target.pg;p.hp=(p.hp??20)-damage;
            if(p.hp<=0){p.dead=true;p.ko=1e9;p.state='ko';p.deadAt=performance.now();}
            else{p.vel.addScaledVector(dir,8);p.ko=Math.max(p.ko??0,.8);p.state='ko';}
        }else if(target.undead)S.alive.hit(target.undead,HELLFIRE.NAME,damage);
        else if(target.snowman)S.snowman.hit(target.snowman,'Inferno',damage,dir);
        this.ignite(ref.k,ref.id,by,attack==='through'||attack==='swallow');
    }

    update(dt) {
        if(!this.mine&&!this.remote.size&&!this.heldMe&&!this.caught.size&&!this.pool?.mesh.visible)return;
        super.update(dt);
        for(const [npc,hold] of this.caught){
            const {s,att,dir}=hold,end=SERPENT.LIFT_S+(att==='toss'?.25:SERPENT.GUT_S);
            hold.t+=dt;
            if(npc.dead||s.fade||hold.t>=end){
                this.caught.delete(npc);
                if(!npc.dead&&hold.t>=end){
                    const side=new Vector3(Math.cos(s.heading)*dir,0,-Math.sin(s.heading)*dir);
                    this.api.village().hit(npc,0,side,s.by,{push:att==='toss'?SERPENT.TOSS_V:2,up:att==='toss'?SERPENT.TOSS_UP:1});
                }
                continue;
            }
            this._victimPos(s,hold,hold.t,npc.pos);
            npc.pos.y-=.9;npc.vel.set(0,0,0);npc.vy=0;npc.hurt=Math.max(npc.hurt,.2);
        }
    }

    _wizards(dt) {
        this._wizT=(this._wizT??0)-dt;
        if(this._wizT>0)return;
        this._wizT=.5;
        for(const s of this.targets())for(const npc of this.api.village()?.people??[]){
            if(npc.dead||!npc.mage||npc.held||npc.rig.limp)continue;
            const dist=Math.hypot(npc.pos.x-s.head.x,npc.pos.z-s.head.z);
            const response=serpentResponse({rank:npc.rank,mana:npc.mana,dist,hpK:npc.hp/(npc.maxHp??100)});
            if(response==='flee')npc.diePanic={origin:s.head.clone(),time:1.2};
            if(response==='fight'&&npc.castDelay<=0&&npc.mana>=SPELL_COST.Ice&&
                this.spells.castResident(npc,s.head.clone().add(new Vector3(0,-1.13,0)),'Ice')){
                npc.mana-=SPELL_COST.Ice;
                npc.raise=.8;npc.castDelay=1.7;
            }
        }
    }

    trace(a,b,bolt,intersect) {
        if(!this.mine&&!this.remote.size||serpentHit(bolt.name,!!bolt.S.gods).why==='passes')return null;
        let best=null;
        for(const s of this.targets()){
            if(s.by===bolt.by)continue;
            for(let i=SERPENT.SEGS-1;i>=s.i0;i-=2){
                const head=i===SERPENT.SEGS-1;
                const t=intersect(a,b,head?s.head:s.p[i],(head?SERPENT.HEAD_FIRE_R:s.r[i])+bolt.S.size);
                if(t!==null&&(!best||t<best.t))best={t,s};
            }
        }
        return best;
    }

    sendPose(pose,bite) {
        const net=this.api.net();
        if(!net)return;
        if(pose&&this.mine?.fade&&pose[9]===0)pose[9]=.01;
        const message={t:'opserpent',by:this.me,pose,bite};
        if(net.isHost){
            if(pose)this.poses.set(this.me,message);
            else this.poses.delete(this.me);
        }
        net.send(message);
    }

    sendBite(id,by,attack) {
        const net=this.api.net();
        if(net?.isHost)net.sendTo(id,{t:'opserpent',from:'H',by,attack});
        else if(net?.isClient)this._send(true,['p',id,attack]);
    }

    sync(id,net) {
        for(const m of this.poses.values())if(m.pose)net.sendTo(id,{t:'opserpent',from:'H',by:m.by,pose:m.pose});
    }

    receive(m,net) {
        if(net.isClient){
            if(m.from!=='H'||typeof m.by!=='string'||m.by===this.me)return;
            if(attacks.has(m.attack)){this.onBite(m.by,m.attack);return;}
            this.onNet({by:m.by,s:m.pose});
            return;
        }
        const by=m.from, prior=this.poses.get(by),run=this.spells.fireVortex.runs.get(by);
        if(typeof by!=='string'||!this.api.remotes().get(by)?.target)return;
        const pose=m.pose;
        if(pose===null){
            if(prior){this.poses.delete(by);this.onNet({by});net.send({t:'opserpent',from:'H',by,pose:null},true);}
            return;
        }
        if(!Array.isArray(pose)||pose.length!==12||!pose.every(Number.isFinite)||pose[8]<-400||pose[8]>SERPENT.HP)return;
        if((!prior&&run?.spell!==HELLFIRE.NAME)||(!run&&!pose[9]))return;
        if(!prior&&new Vector3(...pose.slice(0,3)).distanceToSquared(run.center)>18**2)return;
        if(prior&&prior.pose?.slice(0,3).some((x,i)=>x!==pose[i]))return;
        if(Math.abs(pose[10])>850||Math.abs(pose[11])>850)return;
        const packet={t:'opserpent',from:'H',by,pose};
        this.poses.set(by,packet);
        this.onNet({by,s:pose});
        net.send(packet);
        if(!Array.isArray(m.bite)||m.bite.length!==3)return;
        const [kind,id,attack]=m.bite,target=this.find(kind,id),s=this.remote.get(by);
        if(!target||!s||id===by||s.fade||!attacks.has(attack)||(this.lastBite.get(by)??-1)>this._t||
            s.headT.distanceToSquared(target.c)>(SERPENT.BITE_R+10)**2)return;
        this.lastBite.set(by,this._t+1);
        this.applyBite(by,{k:kind,id},target.c,attack);
    }

    disconnect() {
        this.clear();
        this.lastBite.clear();this.poses.clear();this.caught.clear();
    }

    removePeer(by) {
        this.poses.delete(by);this.lastBite.delete(by);
        this.onNet({by});
    }
}
