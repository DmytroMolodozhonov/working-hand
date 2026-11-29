import { AdditiveBlending, BufferGeometry, Line, LineBasicMaterial, Vector3 } from 'three';
import { SPELL_COST } from '../src/game/SpellCosts.js';
import { DAMAGE } from '../src/game/Damage.js';

const GATHER=.6,HOLD=8,AIM=.6,RANGE=50;
const valid=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);

export class OpushkaLightning {
    constructor(spells) {
        this.spells=spells;
        this.api=spells.api;
        this.charges=new Map();
        this.lines=[];
        this.results=new Map();
    }

    cast() {
        const S=this.spells,net=this.api.net(),me=S._myId(),P=this.api.player();
        if(this.pending||this.charges.has(me))return;
        if(!S.weather?.thunder){this.api.hud('Lightning Strike работает только во время грозы');return;}
        if(!this.api.skyOpen(P.pos.clone().add(new Vector3(0,1.5,0)))){
            this.api.hud('Для молнии нужно открытое небо');return;
        }
        if(this.api.armsLive()){
            const left=S.waterGrip('L')?.relative,right=S.waterGrip('R')?.relative;
            if(!left||!right||left.y<1.52||right.y<1.52){
                this.api.hud('Поднимите обе руки над головой');return;
            }
        }
        const cost=S.noHarm?0:SPELL_COST.LightningStrike;
        if(S.mana<cost){this.api.hud('Не хватает маны');return;}
        S.mana-=cost;
        const id=++S._seq;
        if(net?.isClient){
            this.pending={id,cost};
            net.send({t:'oplightning',mode:'ask',id});return;
        }
        this.start(me,id);
        net?.send({t:'oplightning',mode:'charge',by:me,id});
    }

    start(by,id) {
        if(this.charges.get(by)?.id===id)return;
        this.charges.set(by,{by,id,phase:'gather',age:0,steady:0,avg:new Vector3(),spark:0});
        if(by===this.spells._myId())this.api.hud('Притягиваете молнию из грозовых туч');
    }

    message(m,net) {
        const S=this.spells;
        if(net.isHost&&m.from&&Number.isSafeInteger(m.id)){
            if(m.mode==='ask'){
                const pos=S._bodyOf(m.from),old=this.charges.get(m.from);
                if(old?.id===m.id)return;
                if(!pos||old||!S.weather?.thunder||!this.api.skyOpen(pos.clone().add(new Vector3(0,1.5,0)))){
                    net.sendTo(m.from,{t:'oplightning',mode:'reject',from:'H',id:m.id});return;
                }
                this.start(m.from,m.id);
                net.send({t:'oplightning',mode:'charge',by:m.from,id:m.id});return;
            }
            const charge=this.charges.get(m.from);
            if(m.mode==='fire'&&charge?.id===m.id&&valid(m.hand)&&valid(m.dir)){
                const from=new Vector3(...m.hand),d=new Vector3(...m.dir),body=S._bodyOf(m.from);
                if(!body||body.distanceToSquared(from)>3.4**2||Math.abs(d.y)>.46||Math.abs(d.length()-1)>.04)return;
                if(charge.phase==='gather')charge.shot={from,d:d.normalize()};
                else if(charge.phase==='hold')this.strike(charge,from,d.normalize(),net);
            }
            return;
        }
        if(!net.isClient||m.from!=='H')return;
        if(m.mode==='reject'&&this.pending&&this.pending.id===m.id){this.refund();return;}
        if(m.mode==='charge'&&typeof m.by==='string'&&Number.isSafeInteger(m.id)){
            this.start(m.by,m.id);
            if(m.by===S._myId()&&this.pending?.id===m.id)this.pending=null;
            return;
        }
        if(m.mode==='result'&&typeof m.by==='string'&&Number.isSafeInteger(m.id)&&valid(m.point)&&valid(m.origin)){
            const key=m.by+':'+m.id;
            if(this.results.has(key))return;
            this.results.set(key,performance.now());
            this.charges.delete(m.by);
            this.drawBolt(new Vector3(...m.origin),new Vector3(...m.point),m.self?3.2:1.4);
            if(m.by===S._myId()){
                if(m.self)this.api.hud('Вы держали молнию слишком долго');
                else S._succeeded('LightningStrike');
            }
            return;
        }
        if(m.mode==='hit'&&m.who===S._myId()&&Number.isSafeInteger(m.id)&&valid(m.dir)){
            const key='hit:'+m.by+':'+m.id;
            if(this.results.has(key))return;
            this.results.set(key,performance.now());
            if(m.self)S._damage(DAMAGE.LightningStrike,null,'LightningStrike');
            else S.hurtMe('LightningStrike',new Vector3(...m.dir),m.by);
        }
    }

    refund() {
        const S=this.spells;
        S.mana=Math.min(S.maxMana,S.mana+this.pending.cost);
        this.pending=null;
        this.api.hud('Не удалось притянуть молнию');
    }

    grip() {
        const S=this.spells,side=this.api.wandHand?.()||'R';
        return [side,side==='R'?'L':'R'].map(hand=>S.waterGrip(hand))
            .find(hand=>hand&&Math.abs(hand.d.y)<.39);
    }

    update(dt) {
        const S=this.spells,net=this.api.net(),me=S._myId();
        if(this.pending&&!net?.isClient)this.refund();
        const now=performance.now();
        for(const [key,time] of this.results)if(now-time>20000)this.results.delete(key);
        this.lines=this.lines.filter(arc=>{
            if((arc.left-=dt)>0){arc.mesh.material.opacity=Math.min(.92,arc.left*2.5);return true;}
            arc.mesh.removeFromParent();arc.mesh.geometry.dispose();arc.mesh.material.dispose();
            return false;
        });
        for(const [id,charge] of this.charges){
            const body=S._bodyOf(id);
            if((charge.age+=dt)>HOLD+14||!body||id===me&&S.me.dead){this.charges.delete(id);continue;}
            const mine=id===me,near=body.distanceToSquared(this.api.player().pos)<120**2;
            const hand=body.clone().add(new Vector3(0,charge.phase==='gather'?2.03:1.26,0));
            if(charge.phase==='gather'){
                if(charge.age<GATHER)continue;
                charge.phase='hold';charge.age=0;
                if(near)this.drawBolt(hand.clone().add(new Vector3(8,59,-5)),hand,3.4);
                if(mine)this.api.hud('Молния в руках. Направьте руку на цель');
                if(charge.shot&&!net?.isClient)this.strike(charge,charge.shot.from,charge.shot.d,net);
                continue;
            }
            if(near&&(charge.spark-=dt)<=0){
                charge.spark=.08;
                for(let i=0;i<3;i++)S.glow.spawn(hand,new Vector3(Math.random()-.5,Math.random(),Math.random()-.5),0xaecfff,.074,.24);
            }
            if(charge.phase==='sent')continue;
            if(!net?.isClient&&charge.age>=HOLD){
                this.strike(charge,body.clone().add(new Vector3(8,57,-5)),null,net);
                continue;
            }
            if(mine)this.aim(charge,dt,net);
        }
    }

    aim(charge,dt,net) {
        const grip=this.grip();
        if(!grip){
            charge.steady=0;charge.last=null;charge.avg.set(0,0,0);return;
        }
        if(charge.last&&dt>0&&charge.last.angleTo(grip.d)/dt>.6){
            charge.steady=0;charge.avg.set(0,0,0);
        }else{
            charge.steady+=dt;charge.avg.addScaledVector(grip.d,dt);
        }
        (charge.last??=new Vector3()).copy(grip.d);
        if(charge.steady<AIM)return;
        const dir=charge.avg.normalize();
        if(net?.isClient){
            charge.phase='sent';
            net.send({t:'oplightning',mode:'fire',id:charge.id,hand:grip.p.toArray(),dir:dir.toArray()});
        }else this.strike(charge,grip.p,dir,net);
    }

    strike(charge,from,dir,net) {
        const S=this.spells,me=S._myId(),by=charge.by,self=!dir;
        const targets=S._targets();
        if(S.snowman?.actors.size)targets.push(...S.snowman.targets());
        const point=self?S._bodyOf(by).clone().add(new Vector3(0,1.02,0)):this.pickPoint(from,dir,by,targets);
        const cover=this.api.skyOpen(point);
        if(!cover)point.y=this.api.stormCeiling(point)??point.y;
        this.charges.delete(by);
        this.drawBolt(from,point,self?3.2:1.4);
        net?.send({t:'oplightning',mode:'result',by,id:charge.id,origin:from.toArray(),point:point.toArray(),self});
        if(by===me){
            if(self)this.api.hud('Вы держали молнию слишком долго');
            else S._succeeded('LightningStrike');
        }
        if(!cover&&!self)return;
        for(const target of targets){
            const who=target.id??(target.kind==='me'?me:null);
            if(self?who!==by:who===by||target.c.distanceToSquared(point)>3.2**2||!this.api.skyOpen(target.c)||
                S.shields.some(sh=>sh.by===who&&sh.sphere&&!sh.dead)||S._shieldHit(from,target.c,by))continue;
            const shove=target.c.clone().sub(point).setY(0);
            if(shove.lengthSq()<.01)shove.set(dir?.x??0,0,dir?.z??1);
            shove.normalize();
            if(target.kind==='me'){
                if(self)S._damage(DAMAGE.LightningStrike,null,'LightningStrike');
                else S.hurtMe('LightningStrike',shove,by);
            }
            if(target.kind==='friend')net?.sendTo(who,{t:'oplightning',mode:'hit',from:'H',who,by,id:charge.id,self,dir:shove.toArray()});
            if(target.kind==='resident')this.api.village().hit(target.npc,DAMAGE.LightningStrike,shove,by,{push:8,up:3,stun:2});
            if(target.snowman)S.snowman.hit(target.snowman,'LightningStrike',DAMAGE.LightningStrike,shove.multiplyScalar(8).setY(3));
            if(target.kind==='pig')S._pigHit(target.i,'LightningStrike',shove,1);
        }
    }

    pickPoint(from,dir,by,targets) {
        const S=this.spells;
        let best=null,score=Infinity;
        for(const target of targets){
            if((target.id??(target.kind==='me'?S._myId():null))===by)continue;
            const to=target.c.clone().sub(from),distance=to.length();
            if(distance<1.2||distance>RANGE)continue;
            const angle=dir.angleTo(to),rank=angle+distance*.004;
            if(angle>.38||rank>=score||S._worldHit(from,target.c,0))continue;
            score=rank;best=target.c.clone();
        }
        if(best)return best;
        const end=from.clone().addScaledVector(dir,RANGE);
        return S._worldHit(from,end,0)?.p||end;
    }

    drawBolt(from,to,amplitude,quiet=false) {
        const S=this.spells,along=to.clone().sub(from),axis=new Vector3(1,0,0);
        if(Math.abs(along.clone().normalize().dot(axis))>.9)axis.set(0,0,1);
        const side=along.clone().cross(axis).normalize(),up=along.clone().cross(side).normalize();
        for(let j=0;j<3;j++){
            const points=[from.clone()];
            for(let i=1;i<18;i++)points.push(from.clone().addScaledVector(along,i/18)
                .addScaledVector(side,(Math.random()-.5)*amplitude)
                .addScaledVector(up,(Math.random()-.5)*amplitude));
            points.push(to.clone());
            const mesh=new Line(new BufferGeometry().setFromPoints(points),
                new LineBasicMaterial({color:j?0x91c5ff:0xe7f3ff,transparent:true,opacity:.98,
                    depthWrite:false,blending:AdditiveBlending}));
            this.api.scene.add(mesh);
            this.lines.push({mesh,left:.39+.055*j});
        }
        if(!quiet){S.flash(to,0xdde8ff,8,.42);S.sound('boomMax',to,.82);}
    }
}
