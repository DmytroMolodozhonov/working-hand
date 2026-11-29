import { Vector3 } from 'three';
import { DAMAGE } from '../src/game/Damage.js';
import { thunderPush } from '../src/game/Impact.js';
import { SPELL_COST } from '../src/game/SpellCosts.js';
import { inThunderZone } from '../src/game/ThunderWave.js';

const xyz=value=>Array.isArray(value)&&value.length===3&&value.every(Number.isFinite);

export class OpushkaThunderwave {
    constructor(spells) {
        this.spells=spells;
        this.api=spells.api;
        this.requests=new Map();
        this.received=new Map();
    }

    cast() {
        const S=this.spells,net=this.api.net(),P=this.api.player();
        if(this.pending)return;
        if(!S.weather?.thunder){this.api.hud('Thunderwave работает только во время грозы');return;}
        if(!this.api.skyOpen(P.pos.clone().add(new Vector3(0,1.44,0)))){
            this.api.hud('Для Thunderwave нужно открытое небо');return;
        }
        const side=this.api.wandHand?.()||'R';
        const hand=[side,side==='R'?'L':'R'].filter(s=>this.api.armRaised(s)!==false)
            .map(s=>S.waterGrip(s)).find(Boolean);
        if(!hand){this.api.hud('Поднимите руку и направьте её в сторону удара');return;}
        const cost=S.noHarm?0:SPELL_COST.Thunderwave;
        if(S.mana<cost){this.api.hud('Не хватает маны');return;}
        S.mana-=cost;
        const id=++S._seq;
        if(net?.isClient){
            this.pending={id,cost};
            net.send({t:'opthunder',mode:'ask',id,origin:hand.p.toArray(),dir:hand.d.toArray()});
        }else this.strike(S._myId(),id,hand.p,hand.d,net);
    }

    message(m,net) {
        const S=this.spells;
        if(net.isHost&&m.mode==='ask'&&m.from&&Number.isSafeInteger(m.id)&&xyz(m.origin)&&xyz(m.dir)){
            const old=this.requests.get(m.from);
            if(old?.id===m.id){net.sendTo(m.from,old);return;}
            const origin=new Vector3(...m.origin),dir=new Vector3(...m.dir),body=S._bodyOf(m.from);
            if(!S.weather?.thunder||!body||body.distanceToSquared(origin)>3.4**2||Math.abs(dir.length()-1)>.04||
                !this.api.skyOpen(body.clone().add(new Vector3(0,1.44,0)))){
                const reply={t:'opthunder',mode:'reject',from:'H',id:m.id};
                this.requests.set(m.from,reply);
                net.sendTo(m.from,reply);return;
            }
            this.strike(m.from,m.id,origin,dir.normalize(),net);return;
        }
        if(!net.isClient||m.from!=='H'||!Number.isSafeInteger(m.id))return;
        if(m.mode==='reject'&&this.pending?.id===m.id){this.refund();return;}
        const key=m.mode+':'+m.by+':'+m.id;
        if(this.received.has(key))return;
        this.received.set(key,performance.now());
        if(m.mode==='flash'&&xyz(m.origin)&&xyz(m.dir)&&Array.isArray(m.points)&&m.points.length<=96){
            this.visual(new Vector3(...m.origin),new Vector3(...m.dir),m.points.filter(xyz));
            if(m.by===S._myId()&&this.pending?.id===m.id){this.pending=null;S._succeeded('Thunderwave');}
        }
        if(m.mode==='hit'&&m.who===S._myId()&&xyz(m.dir)&&Number.isFinite(m.push)&&m.push>=0&&m.push<=20)
            S.hurtMe('Thunderwave',new Vector3(...m.dir),m.by,{hp:DAMAGE.Thunderwave,push:m.push,up:1});
    }

    update() {
        if(this.pending&&!this.api.net()?.isClient)this.refund();
        const now=performance.now();
        for(const [key,time] of this.received)if(now-time>16000)this.received.delete(key);
    }

    refund() {
        const S=this.spells;
        S.mana=Math.min(S.maxMana,S.mana+this.pending.cost);
        this.pending=null;
        this.api.hud('Не удалось вызвать громовую волну');
    }

    strike(by,id,origin,dir,net) {
        const S=this.spells,me=S._myId(),points=[];
        const targets=S._targets();
        if(S.snowman?.actors.size)targets.push(...S.snowman.targets());
        for(const target of targets){
            const who=target.id??(target.kind==='me'?me:null),p=target.c;
            if(who===by||!inThunderZone(origin,dir,p.x,p.y,p.z)||S._worldHit(origin,p,0))continue;
            const roof=this.api.stormCeiling(p);
            if(points.length<96)points.push([p.x,roof??p.y,p.z]);
            if(roof!=null||S.shields.some(sh=>sh.by===who&&sh.sphere&&!sh.dead))continue;
            const heading=p.clone().sub(origin).setY(0).normalize(),push=thunderPush(p.distanceTo(origin));
            if(target.kind==='me')S.hurtMe('Thunderwave',heading,by,{hp:DAMAGE.Thunderwave,push,up:1});
            else if(target.kind==='friend')net?.sendTo(who,{t:'opthunder',from:'H',mode:'hit',who,by,id,dir:heading.toArray(),push});
            else if(target.kind==='resident')this.api.village().hit(target.npc,DAMAGE.Thunderwave,heading,by,{push,up:1,stun:1.2});
            else if(target.snowman)S.snowman.hit(target.snowman,'Thunderwave',DAMAGE.Thunderwave,heading.multiplyScalar(push).setY(1));
            else if(target.kind==='pig')S._pigHit(target.i,'Thunderwave',heading,push/20);
        }
        const reply={t:'opthunder',mode:'flash',from:'H',by,id,origin:origin.toArray(),dir:dir.toArray(),points};
        if(net?.isHost&&by!==me)this.requests.set(by,reply);
        net?.send(reply);
        this.visual(origin,dir,points);
        if(by===me)S._succeeded('Thunderwave');
    }

    visual(origin,dir,points) {
        const S=this.spells,up=new Vector3(0,1,0);
        for(let i=0;i<7;i++){
            const heading=dir.clone().applyAxisAngle(up,(i-3)*.28);
            const end=origin.clone().addScaledVector(heading,13+i%3*5);
            S.lightning.drawBolt(origin,S._worldHit(origin,end,0)?.p||end,1.4,true);
        }
        for(const point of points){
            const end=new Vector3(...point);
            S.lightning.drawBolt(end.clone().add(new Vector3(3,26,-2)),end,2.4,true);
        }
        S.flash(origin,0xc9eeff,7,.42);
        S.sound('boomMax',origin,1);
    }
}
