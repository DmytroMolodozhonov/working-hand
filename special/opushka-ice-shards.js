import { ConeGeometry, DynamicDrawUsage, InstancedMesh, Matrix4, MeshPhongMaterial, Quaternion, Vector3 } from 'three';
import { HERO_SHARDS, clapped, shardCount } from '../src/game/HeroShards.js';
import { SHARDS } from '../src/game/ElementalRules.js';
import { SPELL_COST } from '../src/game/SpellCosts.js';
import { DUEL_RANGE, duelRange, emptyRange } from '../src/game/DuelRange.js';
import { elementK } from '../src/game/HeroElement.js';

const name='IceShards', up=new Vector3(0,1,0), tau=Math.PI*2;
const vector=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
const unit=v=>vector(v)&&Math.abs(v.reduce((n,x)=>n+x*x,0)-1)<.04;
const bounded=n=>Math.max(0,Math.min(DUEL_RANGE.MAX*.52,n));
const pack=p=>p.toArray().map(n=>Math.round(n*1000)/1000);

export class OpushkaIceShards {
    constructor(spells) {
        this.spells=spells;
        this.api=spells.api;
        this.runs=new Map();
        this.views=new Map();
        this.claps=[];
        this.clock=0;
        this.projectile=new ConeGeometry(.078,.48,5);
        const crystal=new ConeGeometry(.125,.78,5);
        const mat=new MeshPhongMaterial({color:0xd6efff,emissive:0x357ca6,shininess:105,flatShading:true,transparent:true,opacity:.88});
        this.mesh=new InstancedMesh(crystal,mat,SHARDS.MAX_LIVE);
        this.mesh.count=0;
        this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
        this.mesh.frustumCulled=false;
        this.api.scene.add(this.mesh);
        this.pose=new Matrix4();
        this.rotation=new Quaternion();
        this.scale=new Vector3();
    }

    get mine() { return this.runs.get(this.spells._myId())||this.active; }

    count(vortex) {
        if(vortex?.phase!=='gather'||vortex.volume<HERO_SHARDS.MIN_VOLUME)return 0;
        return shardCount(vortex.volume);
    }

    water(by) {
        const S=this.spells;
        return this.api.net()?.isClient?S.waterVortex.views.get(by+':'+S.waterVortex.mine?.id):S.waterVortex.runs.get(by);
    }

    cast(quiet=false) {
        const {spells:S,api}=this,by=S._myId(),net=api.net();
        if(this.mine||this.pending||S.me.dead||S.me.stun>0||S.me.frozen>0)return false;
        const hint=text=>{if(!quiet)api.hud(text);return false;};
        if(api.element()!=='water')return hint('Shards доступен магу воды');
        const n=this.count(this.water(by));
        if(!n)return hint(S.waterVortex.mine?'Покрутите рукой, чтобы набрать больше воды':'Сначала вызовите Water Vortex');
        const aim=S.waterVortex.grip();
        if(!aim)return hint('Поднимите руку');
        const k=elementK(api.element(),name),cost=S.noHarm?0:SPELL_COST[name]*k;
        if(S.mana<cost)return hint('Для Shards нужно '+cost+' маны');
        const id=++S._seq,reach=duelRange(S.mana,{creative:S.noHarm})*.52;
        S.mana-=cost;
        if(net?.isClient){
            this.pending={id,cost,k,until:this.clock+4};
            this.send({mode:'make',id,p:pack(aim.p),d:aim.d.toArray(),reach});
        }else this.start(by,id,n,aim.p,aim.d,reach,k);
        return true;
    }

    start(by,id,n,p,d,reach,k=1) {
        const S=this.spells;
        S.waterVortex.consume(by);
        this.runs.set(by,{id,by,n,p,d,reach,k,at:this.clock,heard:this.clock,steady:0,ready:true});
        if(by===S._myId())this.made(n);
        else this.reply(by,{mode:'made',id,n});
        this.effect(by,true);
        this.report();
    }

    made(n) {
        this.spells._succeeded(name);
        this.api.hud(n+' ледяных осколков. Удерживайте направление на цели или скажите «Атак»');
    }

    detectClap() {
        const {api,spells:S}=this;
        if(this.mine||this.pending||api.element()!=='water'||!S.waterVortex.mine||!api.armsLive()||
           api.wandHeld()||Object.values(api.inventory()?.held||{}).some(Boolean)){
            this.claps.length=0;
            return;
        }
        const a=S.waterGrip('L'),b=S.waterGrip('R');
        if(!a||!b){this.claps.length=0;return;}
        this.claps.push({t:this.clock,d:a.p.distanceTo(b.p)});
        while(this.claps.length>40||this.claps[0].t<this.clock-1)this.claps.shift();
        if(this.clock>=(this.nextClap??0)&&clapped(this.claps)){
            if(this.cast(true)){this.nextClap=this.clock+HERO_SHARDS.CLAP.COOL;this.claps.length=0;}
        }
    }

    command(mode) {
        const run=this.mine;
        if(!run)return false;
        const net=this.api.net(),g=mode==='attack'?this.spells.waterVortex.grip():null;
        if(mode==='attack'&&!g){this.api.hud('Поднимите руку, чтобы выпустить осколки');return true;}
        if(net?.isClient){
            this.send({mode,id:run.id,p:g&&pack(g.p),d:g?.d.toArray()});
            if(mode==='stop')this.active=null;
        }else if(mode==='attack'){
            Object.assign(run,{p:g.p,d:g.d});
            this.fire(run);
        }else this.finish(run);
        return true;
    }

    fire(run) {
        if(run.fireAt!=null)return;
        run.fireAt=this.clock;
        run.fired=0;
    }

    finish(run,broken=true) {
        this.runs.delete(run.by);
        if(run.by!==this.spells._myId())this.reply(run.by,{mode:'ended',id:run.id});
        if(broken){
            this.effect(run.by,false);
            this.api.net()?.send({t:'opiceshard',from:'H',mode:'scatter',by:run.by});
        }
        this.report();
    }

    target(o,d,run) {
        const S=this.spells;
        let fit=null,best=Infinity;
        for(const t of S._targets()){
            const id=t.kind==='me'?S._myId():t.id??'pig:'+t.i;
            if(id===run.by)continue;
            const delta=t.c.clone().sub(o),range=delta.length(),angle=d.angleTo(delta);
            if(range>.1&&range<=run.reach&&angle<.10+Math.atan2(t.r,range)&&range+angle*15<best&&
               !S._worldHit(o,t.c,.02,true)){
                fit=t.c;
                best=range+angle*15;
            }
        }
        return fit;
    }

    shoot(run) {
        const S=this.spells,g=run.p.clone(),target=this.target(g,run.d,run);
        const d=target?target.clone().sub(g).normalize():run.d.clone();
        const id=run.by+':ice:'+run.id+':'+run.fired;
        const reach=emptyRange(run.reach/.52,!!target)*.52;
        S._spawn('ShardDuel',g,d,run.by,id,false,reach);
        this.api.net()?.send({t:'opiceshard',from:'H',mode:'dart',id,by:run.by,p:pack(g),d:d.toArray(),reach});
    }

    step(run,dt) {
        const body=this.spells._bodyOf(run.by),remote=this.api.remotes().get(run.by);
        if(!body||remote?.dead||this.clock-run.heard>1.20||this.clock-run.at>HERO_SHARDS.LIFE&&run.fireAt==null){
            this.finish(run);return;
        }
        if(run.fireAt==null){
            const angle=run.last?.angleTo(run.d)??Infinity;
            run.last=run.d.clone();
            run.steady=run.ready&&angle<HERO_SHARDS.AIM_TOL&&this.target(run.p,run.d,run)?run.steady+dt:0;
            if(run.steady>=HERO_SHARDS.AIM_HOLD)this.fire(run);
        }
        if(run.fireAt!=null){
            while(run.fired<run.n&&this.clock>=run.fireAt+run.fired*HERO_SHARDS.STAGGER){
                this.shoot(run);
                run.fired++;
            }
            if(run.fired===run.n)this.finish(run,false);
        }
    }

    update(dt) {
        this.clock+=dt;
        const {spells:S,api}=this,net=api.net();
        if(this.pending&&(!net?.isClient||this.clock>this.pending.until))this.refund();
        this.detectClap();
        const run=this.mine;
        if(run){
            const g=S.waterVortex.grip(),drain=S.noHarm?0:dt*HERO_SHARDS.DRAIN*run.k;
            S.mana=Math.max(0,S.mana-drain);
            if(S.me.dead||S.me.stun>0||S.me.frozen>0||S.mana===0&&!S.noHarm)this.command('stop');
            else if(!net?.isClient){
                run.heard=this.clock;
                run.ready=!!g;
                if(g)Object.assign(run,{p:g.p,d:g.d});
            }else if(this.clock>=(this.nextAim??0)){
                this.nextAim=this.clock+(g ? .055 : .20);
                if(g)this.send({mode:'aim',id:run.id,p:pack(g.p),d:g.d.toArray()});
                else this.send({mode:'idle',id:run.id});
            }
        }
        if(!net?.isClient){
            for(const entry of this.runs.values())this.step(entry,dt);
            if(this.runs.size&&this.clock>=(this.nextView??0))this.report();
        }else for(const row of this.views.values())row.age+=dt;
        this.draw(net?.isClient);
        return !!run;
    }

    draw(remote) {
        let n=0;
        const rows=remote?this.views:this.runs;
        for(const s of rows.values()){
            if(n>=SHARDS.MAX_LIVE||s.firing||s.fireAt!=null)continue;
            const body=this.spells._bodyOf(s.by);
            if(!body||body.distanceToSquared(this.api.camera.position)>80**2)continue;
            const age=remote?s.age:this.clock-s.at;
            const k=Math.min(1,age/.6),growth=Math.max(.03,k*k*(3-2*k));
            for(let i=0;i<s.n&&n<SHARDS.MAX_LIVE;i++){
                const a=age*2.6+i*(tau/s.n),r=SHARDS.ORBIT_R*(.9+.30*((i*7)%3)/2);
                const p=body.clone().add(new Vector3(Math.cos(a)*r,.55+.60*(i%4)/3+.25*Math.sin(age*2+i*1.7),Math.sin(a)*r));
                const d=new Vector3(-Math.sin(a),.30,Math.cos(a)).normalize();
                this.rotation.setFromUnitVectors(up,d);
                this.mesh.setMatrixAt(n++,this.pose.compose(p,this.rotation,this.scale.setScalar(growth)));
            }
        }
        this.mesh.count=n;
        this.mesh.instanceMatrix.needsUpdate=!!n;
    }

    effect(by,make) {
        const S=this.spells,body=S._bodyOf(by);
        if(!body)return;
        const p=body.clone().addScaledVector(up,1);
        for(let i=0;i<22;i++){
            const a=i*tau/22;
            S.glow.spawn(p.clone().add(new Vector3(Math.cos(a)*1.2,Math.sin(i)*.4,Math.sin(a)*1.2)),
                new Vector3(Math.cos(a),make?1.5:-1.4,Math.sin(a)),0xbcecff,.07,.58,{grav:3});
        }
        if(make){S.flash(p,0xbde9ff,1.4,.24);S.sound('ice',p,.63);}
    }

    send(data) { this.api.net()?.send({t:'opiceshard',...data}); }
    reply(by,data) { this.api.net()?.sendTo(by,{t:'opiceshard',from:'H',...data}); }

    state() {
        return {t:'opiceshard',mode:'view',from:'H',rows:[...this.runs.values()].map(s=>
            [s.by,s.n,s.fireAt!=null,this.clock-s.at])};
    }

    report() {
        const net=this.api.net();
        if(!net?.isHost)return;
        this.nextView=this.clock+.15;
        net.send(this.state());
    }

    sync(id,net) { if(this.runs.size)net.sendTo(id,this.state()); }

    message(m,net) {
        const {spells:S,api}=this;
        if(net.isHost){
            const peer=api.remotes().get(m.from),run=this.runs.get(m.from);
            if(!peer?.target||peer.dead||!Number.isSafeInteger(m.id))return;
            if(m.mode==='stop'&&run?.id===m.id){this.finish(run);return;}
            if(m.mode==='idle'&&run?.id===m.id){run.heard=this.clock;run.ready=false;return;}
            if(!vector(m.p)||!unit(m.d))return;
            const p=new Vector3(...m.p),d=new Vector3(...m.d);
            if(p.distanceToSquared(peer.P.pos)>16)return;
            if(m.mode==='make'&&!run){
                const count=this.count(S.waterVortex.runs.get(m.from));
                if(peer.element==='water'&&count&&this.runs.size<8&&Number.isFinite(m.reach))this.start(m.from,m.id,count,p,d,bounded(m.reach));
                else this.reply(m.from,{mode:'reject',id:m.id});
            }else if(run?.id===m.id&&(m.mode==='aim'||m.mode==='attack')){
                Object.assign(run,{p,d,heard:this.clock,ready:true});
                if(m.mode==='attack')this.fire(run);
            }
            return;
        }
        if(!net.isClient||m.from!=='H')return;
        if(m.mode==='made'&&this.pending?.id===m.id){
            this.active={id:m.id,k:this.pending.k};
            this.pending=null;
            this.made(m.n);
        }
        if(m.mode==='reject'&&this.pending?.id===m.id)this.refund();
        if(m.mode==='ended'&&this.active?.id===m.id)this.active=null;
        if(m.mode==='scatter'&&typeof m.by==='string')this.effect(m.by,false);
        if(m.mode==='dart'&&typeof m.by==='string'&&typeof m.id==='string'&&vector(m.p)&&unit(m.d)&&Number.isFinite(m.reach)){
            S._spawn('ShardDuel',new Vector3(...m.p),new Vector3(...m.d),m.by,m.id,false,bounded(m.reach));
        }
        if(m.mode==='view'&&Array.isArray(m.rows)){
            const prev=this.views;
            this.views=new Map();
            for(const row of m.rows.slice(0,8)){
                if(!Array.isArray(row))continue;
                const [by,n,firing,age]=row;
                if(typeof by!=='string'||!Number.isSafeInteger(n)||n<4||n>16||!Number.isFinite(age))continue;
                this.views.set(by,{by,n,firing,age});
                if(!prev.has(by))this.effect(by,true);
            }
        }
    }

    refund() {
        const S=this.spells;
        S.mana=Math.min(S.maxMana,S.mana+this.pending.cost);
        this.pending=null;
    }

    disconnect() {
        if(this.pending)this.refund();
        this.active=null;
        this.views.clear();
    }
}
