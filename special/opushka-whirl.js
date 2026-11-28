import { AdditiveBlending, Color, Vector3 } from 'three';
import { SegmentPool } from '../src/fx/Particles.js';
import { WHIRL, aimedAt, attackNow, bewilderFor, newWhirl, stepWhirl, whirlRefusal } from '../src/game/WhirlRules.js';

const vector=value=>Array.isArray(value)&&value.length===3&&value.every(Number.isFinite);

export class OpushkaWhirl {
    constructor(spells,catalog) {
        this.spells=spells;
        this.api=spells.api;
        this.catalog=catalog;
        this.active=new Map();
        this.pending=null;
    }

    get mine(){return this.active.get(this.spells._myId());}

    cast() {
        if(this.mine||this.pending)return;
        const S=this.spells,by=S._myId();
        const match=[...S.clashes].find(([,c])=>c.a.by===by||c.b.by===by);
        if(!match){this.api.hud('🌀 «Спиралис» действует в лучевой дуэли');return;}
        const [id,c]=match;
        const refusal=whirlRefusal(c.a.spell,c.b.spell,S.maxMana);
        if(refusal){this.api.hud(refusal);return;}
        if(!S.noHarm&&S.mana<WHIRL.COST){this.api.hud('Не хватает маны');return;}
        const net=this.api.net(),paid=S.noHarm?0:WHIRL.COST;
        if(!net?.isClient&&!this.take(id,by))return;
        S.mana-=paid;
        if(net?.isClient){
            this.pending={id,paid};
            net.send({t:'opwhirl-ask',id});
        }
    }

    take(id,by) {
        const net=this.api.net(),S=this.spells,c=S.clashes.get(id);
        if(net?.isClient)return false;
        if(!c||!by||this.active.has(by)||(c.a.by!==by&&c.b.by!==by)||whirlRefusal(c.a.spell,c.b.spell,Infinity)){
            if(by)net?.sendTo(by,{t:'opwhirl',from:'H',mode:'refused',id});
            return false;
        }
        const [a,b]=c.a.by===by?[c.a,c.b]:[c.b,c.a];
        const npc=this.api.village?.()?.people.find(n=>n.id===b.by&&n.mage&&!n.dead);
        if(npc)npc.castDelay=Math.max(npc.castDelay,bewilderFor(npc.profile.role==='vizier'?3:2,npc.town.rand));
        const update={t:'opwhirl',mode:'start',id,a,b,at:c.point.toArray()};
        this.receive(update);
        net?.send(update);
        return true;
    }

    receive(m) {
        const S=this.spells,me=S._myId();
        if(m.mode==='refused'){
            if(this.pending?.id===m.id)this.refund();
            return;
        }
        if(m.mode==='start'){
            if(!m.a?.by||!m.b?.by||!vector(m.at)||this.active.has(m.a.by)||
                this.catalog[m.a.spell]?.kind!=='bolt'||this.catalog[m.b.spell]?.kind!=='bolt')return;
            if(m.a.by===me&&this.pending?.id===m.id)this.pending=null;
            const c=S.clashes.get(m.id);
            if(c)S.clashes.delete(m.id);
            const swapped=c&&c.a.by!==m.a.by;
            const colors=[this.catalog[m.a.spell].color,this.catalog[m.b.spell].color];
            const beams=c?(swapped?[c.mb,c.ma]:[c.ma,c.mb]):colors.map(color=>S._makeBeam(color));
            this.active.set(m.a.by,{id:m.id,a:m.a,b:m.b,beams,colors,point:new Vector3(...m.at),rule:newWhirl(),
                elapsed:0,samples:[],sampleTime:0,last:null,ribbon:null,
                mix:new Color(colors[0]).lerp(new Color(colors[1]),.5)});
            if(m.a.by===me)this.api.hud('🌀 Оба луча в вашей палочке. Ведите её по кругу, затем наведите на соперника');
            else if(m.b.by===me)this.api.hud('🌀 Соперник перехватил оба луча');
            return;
        }
        if(m.mode==='end'){
            const state=this.active.get(m.by);
            if(state?.id!==m.id)return;
            this.clear(state);
            if(m.result==='release'&&vector(m.o)&&vector(m.d)&&typeof m.bolt==='string'){
                const point=new Vector3(...m.o),dir=new Vector3(...m.d);
                S._spawn(state.a.spell,point,dir,m.by,m.bolt,m.by===me,undefined,state.b.spell);
                if(m.by===me){S._succeeded('Spiralis');this.api.hud('🌀 Оба заклинания летят в соперника');}
            }else if(m.result==='backfire'&&m.by===me){
                const dir=new Vector3(...state.b.dir);
                S.hurtMe(state.b.spell,dir,state.b.by,null,true);
                S.hurtMe(state.a.spell,dir,me,null,true);
                this.api.hud('🌀 Вихрь сорвался. Оба заклинания ударили вас');
            }
        }
    }

    refund() {
        this.spells.mana=Math.min(this.spells.maxMana,this.spells.mana+this.pending.paid);
        this.pending=null;
        this.api.hud('🌀 Лучевая дуэль уже закончилась');
    }

    finish(state,result,aim=null) {
        if(state.finishing)return;
        state.finishing=true;
        const payload={id:state.id,result,o:aim?.o.toArray(),d:aim?.d.toArray()};
        const net=this.api.net();
        if(net?.isClient)net.send({t:'opwhirl-finish',...payload});
        else this.resolve(state.a.by,payload);
    }

    resolve(by,{id,result,o,d}) {
        const net=this.api.net(),S=this.spells,state=this.active.get(by);
        if(net?.isClient||state?.id!==id||!['release','backfire','cancel'].includes(result))return;
        const data={t:'opwhirl',mode:'end',id,by,result};
        if(result==='release'){
            const caster=S._bodyOf(by),target=this.target(state);
            if(!caster||!target)data.result='cancel';
            else if(state.elapsed<WHIRL.MIN_SWING-.16||!vector(o)||!vector(d))data.result='backfire';
            else{
                const origin=new Vector3(...o),dir=new Vector3(...d);
                if(origin.distanceToSquared(caster)>4**2||Math.abs(dir.lengthSq()-1)>.025||!aimedAt(origin,dir,target))
                    data.result='backfire';
                else Object.assign(data,{o,d,bolt:'whirl:'+by+':'+(++S._seq)});
            }
        }
        this.receive(data);
        net?.send(data);
    }

    target(state){
        return this.spells._bodyOf(state.b.by)?.clone().add(new Vector3(0,1.22,0));
    }

    attack(){
        const state=this.mine;
        if(!state||state.finishing)return;
        const aim=this.spells.aim(false),target=this.target(state);
        const aimed=!!target&&aimedAt(aim.o,aim.d,target);
        if(attackNow(state.rule,aimed))this.finish(state,'release',aim);
        else this.api.hud(aimed?'🌀 Сначала раскрутите вихрь':'🌀 Наведите палочку на соперника');
    }

    stop(){
        if(this.mine)this.finish(this.mine,'backfire');
    }

    update(dt){
        if(this.pending&&!this.api.net()?.isClient)this.refund();
        const S=this.spells,me=S._myId();
        for(const state of this.active.values()){
            state.elapsed+=dt;
            const local=state.a.by===me;
            const aim=local?S.aim(false):null;
            const hand=local?aim.o:S._beamHand(state.a)?.point;
            if(hand)this.draw(state,hand,dt);
            if(!local||state.finishing){
                if(state.elapsed>WHIRL.MAX_T+3)this.clear(state);
                continue;
            }
            if(S.me.dead){this.finish(state,'cancel');continue;}
            if(S.me.wandOut||this.api.wandHeld?.()===false){this.finish(state,'backfire');continue;}
            const target=this.target(state);
            if(!target){this.finish(state,'cancel');continue;}
            const aimed=aimedAt(aim.o,aim.d,target);
            const speed=state.last?aim.o.distanceTo(state.last)/Math.max(dt,.001):0;
            state.last=aim.o.clone();
            if(aimed&&state.rule.swing>=WHIRL.MIN_SWING&&state.elapsed>WHIRL.MORPH_T&&S.whirlIncoming(state.b.by)){
                this.finish(state,'release',aim);
                continue;
            }
            const result=stepWhirl(state.rule,dt,speed,aimed);
            if(result==='release')this.finish(state,'release',aim);
            else if(result)this.finish(state,'backfire');
        }
    }

    draw(state,hand,dt) {
        const k=Math.min(1,state.elapsed/WHIRL.MORPH_T);
        if(k<1){
            const peer=this.spells._beamHand(state.b)?.point||state.point;
            const t=k*k*(3-2*k),meet=state.point.clone().lerp(hand,t);
            this.spells._setBeam(state.beams[0],hand,meet,.045);
            this.spells._setBeam(state.beams[1],peer.clone().lerp(meet,t),meet,.045);
        }else{
            for(const beam of state.beams)beam.visible=false;
        }
        state.sampleTime-=dt;
        if(state.sampleTime>0)return;
        state.sampleTime=WHIRL.TRAIL_DT;
        state.samples.push(hand.clone());
        if(state.samples.length>WHIRL.TRAIL)state.samples.shift();
        const grow=Math.max(0,Math.min(1,(k-.35)/.9));
        if(!grow||state.samples.length<3)return;
        if(!state.ribbon)state.ribbon=state.colors.map(color=>new SegmentPool(this.api.scene,{
            capacity:WHIRL.TRAIL,radius:.06,color,transparent:true,blending:AdditiveBlending,radial:6,
        }));
        const blend=Math.max(0,Math.min(1,(state.elapsed-WHIRL.MORPH_T)/WHIRL.BLEND_T));
        const points=state.samples;
        const from=new Vector3(),to=new Vector3();
        for(const [i,pool] of state.ribbon.entries()){
            pool.clear();
            pool.mat.color.setHex(state.colors[i]).lerp(state.mix,blend);
            const offset=(out,index)=>{
                const phase=state.elapsed*11+index*.55+i*Math.PI,radius=grow*(.1+.65*(index/points.length)**2);
                out.set(Math.cos(phase),Math.sin(phase),.4*Math.sin(phase*.5)).multiplyScalar(radius).add(points[index]);
            };
            offset(from,0);
            for(let j=1;j<points.length;j++){
                offset(to,j);
                pool.add(from,to,.15,.05+.04*j/points.length);
                from.copy(to);
            }
            pool.update(0);
        }
    }

    clear(state){
        this.active.delete(state.a.by);
        for(const beam of state.beams){beam.removeFromParent();beam.material.dispose();}
        for(const pool of state.ribbon||[]){
            pool.mesh.removeFromParent();
            pool.mesh.dispose();
            pool.mesh.geometry.dispose();
            pool.mat.dispose();
        }
    }
}
