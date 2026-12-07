import { Vector3 } from 'three';
import { ShipModel } from '../src/entities/ShipModel.js';
import { ShipPose, ShipCollider } from '../src/game/ShipCollision.js';
import { buildLayout } from '../src/game/ShipLayout.js';
import { SHIP_CLASSES, HELM_LOCK, shipName } from '../src/game/ShipTypes.js';
import { newShipState, stepShip, waveResponse } from '../src/game/ShipPhysics.js';
import { SPELL_COST } from '../src/game/SpellCosts.js';
import { createRng } from '../src/core/math.js';

const SCALE=.63, RANGE=110*SCALE;
const packet=(mode,data)=>({t:'opship',mode,...data});
const validVec=(p,n=3)=>Array.isArray(p)&&p.length===n&&p.every(Number.isFinite);
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x));
const cursed=s=>s.cls.magic&&!s.owner;

export class OpushkaShips {
    constructor(spells) {
        this.spells=spells;
        this.api=spells.api;
        this.list=new Map();
        this.clock=0;
        this.requests=new Map();
        this.bodies=new WeakMap();
    }

    setup(seed,records) {
        if(Array.isArray(records)&&records.length){
            for(const rec of records.slice(0,12))this.spawn(rec);
            return;
        }
        const random=createRng((seed^0x683e9d)>>>0);
        for(const [i,side] of [-1,1].entries()){
            let cls=i===0?'pinnace':'fluyt';
            const yaw=side*Math.PI*.5,target=side*(158+random()*107);
            let p=this.harbor(target,SHIP_CLASSES[cls]);
            if(!p&&cls!=='pinnace'){cls='pinnace';p=this.harbor(target,SHIP_CLASSES[cls]);}
            if(p)this.spawn({id:'sea-'+i,cls,p,r:[0,yaw,0],s:[],wheel:0});
        }
    }

    harbor(x,cls) {
        const extent=this.api.boardLimit(),L=cls.L*SCALE*.51,B=cls.B*SCALE*.51;
        const side=Math.sign(x),x0=Math.round(Math.abs(x));
        const offsets=[0,-18,18,-36,36,-54,54,-72,72,-90,90,-108,108,-126,126,-144,144,-162,162,-180,180,-198,198];
        const hull=[[-L,0],[L,0],[0,-B],[0,B],[-L*.58,-B*.88],[L*.58,B*.88],[0,0]];
        for(let z=-extent+7;z<-334;z+=4)for(const offset of offsets){
            const at=side*(x0+offset);
            if(at*side<55||Math.abs(at)+L>extent-4)continue;
            if([...this.list.values()].some(row=>Math.hypot(row.pose.x*SCALE-at,row.pose.z*SCALE-z)<92))continue;
            if(!hull.every(([a,b])=>this.api.rawWaterAt(at+a,z+b)===3&&
                this.api.groundH(at+a,z+b)<-cls.draft*SCALE-.18))continue;
            return [at,0,z];
        }
        return null;
    }

    spawn(rec) {
        const cls=SHIP_CLASSES[rec?.cls];
        if(!cls||typeof rec.id!=='string'||!validVec(rec.p)||!validVec(rec.r)||!Array.isArray(rec.s)||
            Math.max(Math.abs(rec.p[0]),Math.abs(rec.p[2]))>this.api.boardLimit()+8)return null;
        const old=this.list.get(rec.id);
        if(old)return old;
        const layout=buildLayout(rec.cls),pose=new ShipPose(),collider=new ShipCollider(layout);
        const st=newShipState(rec.p[0]/SCALE,rec.p[2]/SCALE,rec.r[1]);
        st.heave=rec.p[1]/SCALE;st.pitch=rec.r[0];st.roll=rec.r[2];st.wheel=clamp(rec.wheel||0,-HELM_LOCK,HELM_LOCK);
        st.u=clamp(Number(rec.u)||0,-25,25);st.v=clamp(Number(rec.v)||0,-12,12);
        const ship={id:rec.id,clsId:rec.cls,cls,layout,pose,collider,st,owner:rec.owner??null,model:null,
            sails:layout.sails.map((row,i)=>({...row,target:rec.s[i]?.[0]?1:0,open:clamp(rec.s[i]?.[1]||0,0,1),
                burnt:clamp(rec.s[i]?.[2]||0,0,1),fill:0,gust:0})),goal:null,dirty:false};
        this.list.set(ship.id,ship);
        this.place(ship);
        return ship;
    }

    place(ship) {
        const {st,pose,collider,model}=ship;
        pose.set(st.x,st.heave,st.z,st.yaw,st.roll,st.pitch);
        collider.setPose(pose);
        if(model){
            model.setPose(pose);
            model.group.position.multiplyScalar(SCALE);
            model.group.scale.setScalar(SCALE);
            if(model.ready&&model.wheel)model.setWheel(st.wheel);
        }
    }

    position(s,out=new Vector3()) {
        return out.set(s.pose.x*SCALE,s.pose.y*SCALE,s.pose.z*SCALE);
    }

    onDeck(ship,x,z,y) {
        if(!ship.collider.hasXZ(x/SCALE,z/SCALE))return null;
        const floor=ship.collider.floorAt(x/SCALE,z/SCALE,y/SCALE);
        return floor==null?null:floor*SCALE;
    }

    floor(x,z,reach,base) {
        for(const ship of this.list.values()){
            const y=this.onDeck(ship,x,z,reach);
            if(y!=null)base=Math.max(base,y);
        }
        return base;
    }

    collide(p,head) {
        let pos=this.bodies.get(p);
        if(!pos){pos={x:0,z:0};this.bodies.set(p,pos);}
        for(const ship of this.list.values()){
            if(!ship.collider.hasXZ(p.x/SCALE,p.z/SCALE,1))continue;
            pos.x=p.x/SCALE;pos.z=p.z/SCALE;
            if(ship.collider.pushCylinder(pos,.23/SCALE,p.y/SCALE,head/SCALE)){
                p.x=pos.x*SCALE;p.z=pos.z*SCALE;
            }
        }
    }

    deckAnchor(p) {
        for(const s of this.list.values()){
            const top=this.onDeck(s,p.x,p.z,p.y+.28);
            if(top==null||Math.abs(p.y-top)>.25)continue;
            const local=s.pose.toLocal(p.x/SCALE,p.y/SCALE,p.z/SCALE,new Vector3());
            return {ship:s,local,previous:p.clone()};
        }
        return null;
    }

    carry(P) {
        const anchor=P.shipDeck;
        if(!anchor||P.swimming||P.flying||!P.grounded||P.pos.distanceToSquared(anchor.previous)>1)return;
        const {ship,local}=anchor;
        ship.pose.toWorld(local.x,local.y,local.z,P.pos).multiplyScalar(SCALE);
    }

    dry(p) {
        for(const ship of this.list.values()){
            if(ship.collider.hasXZ(p.x/SCALE,p.z/SCALE)&&ship.collider.dryAt(p.x/SCALE,p.y/SCALE,p.z/SCALE))return true;
        }
        return false;
    }

    ray(o,d,reach=RANGE,only=null) {
        let best=null;
        for(const ship of this.list.values()){
            if(only&&ship.id!==only||!ship.sails.length)continue;
            const dist=Math.hypot(ship.pose.x*SCALE-o.x,ship.pose.z*SCALE-o.z);
            if(dist>reach+ship.layout.L*SCALE*.7)continue;
            for(const sail of ship.sails){
                if(sail.burnt>=1)continue;
                const c=sail.center,point=ship.pose.toWorld(c.x,c.y,c.z,new Vector3()).multiplyScalar(SCALE);
                const v=point.clone().sub(o),along=v.dot(d);
                if(along<=.05||along>reach)continue;
                const size=(Math.max(sail.w,sail.h)*.55+1.8)*SCALE;
                const side=v.addScaledVector(d,-along).length();
                if(side>size)continue;
                const rank=side/size+along/reach*.3;
                if(best&&rank>=best.rank)continue;
                if(this.spells._worldHit(o,point,.03))continue;
                best={ship,sail,point,rank};
            }
        }
        return best;
    }

    cast(name) {
        const {spells:S,api}=this;
        if(this.pending)return;
        const aim=S.builder.aim();
        if(!aim){api.hud('Поднимите руку к парусам');return;}
        const hit=this.ray(aim.o,aim.d);
        if(!hit){api.hud('Укажите палочкой или рукой на паруса корабля');return;}
        if(cursed(hit.ship)){
            S.flash(hit.point,0x80d849,2.2,.4);
            api.hud('Чёрные паруса слушаются своего капитана');
            return;
        }
        const open=name==='Unfurl'?1:0;
        if(!hit.ship.sails.some(s=>s.target!==open&&s.burnt<1)){
            api.hud(open?'Паруса уже раскрыты':'Паруса уже свёрнуты');return;
        }
        const cost=S.noHarm?0:SPELL_COST[name],net=api.net(),token=++S._seq;
        if(S.mana<cost){api.hud('Не хватает маны');return;}
        S.mana-=cost;
        const data={id:hit.ship.id,o:aim.o.toArray(),d:aim.d.toArray(),open,token};
        if(net?.isClient){
            this.pending={token,cost,net};
            net.send(packet('ask',data));
        }else{
            this.command(hit,open,aim.o,token,S._myId());
            this.success(open);
        }
    }

    command(hit,open,o,token,by) {
        const {ship,point}=hit;
        for(const sail of ship.sails)if(sail.burnt<1)sail.target=open;
        if(!open)this.endBlow(ship);
        const event={id:ship.id,open,token,by,o:o.toArray(),p:point.toArray()};
        this.sparks(o,point);
        this.api.net()?.send(packet('sails',event));
    }

    sparks(o,point) {
        const S=this.spells;
        for(let i=0;i<14;i++){
            const at=o.clone().lerp(point,(i+1)/14);
            S.glow.spawn(at,new Vector3(0,.55,0),0xe8f4ff,.075,.6);
        }
        S.sound('gust',point,.61);
    }

    success(open) {
        const S=this.spells;
        S.noteInvisibleAction(S._myId());
        S._succeeded('Unfurl');
        this.api.hud(open?'Паруса разворачиваются · направьте на них Вайнд':'Паруса сворачиваются');
    }

    reject() {
        if(!this.pending)return;
        const S=this.spells;
        S.mana=Math.min(S.maxMana,S.mana+this.pending.cost);
        this.pending=null;
    }

    wind(o,d,power,id) {
        const S=this.spells,net=this.api.net(),me=S._myId();
        const hit=this.ray(o,d,(power>1?90:55)*SCALE);
        if(!hit||cursed(hit.ship))return false;
        const {ship}=hit;
        if(!ship.sails.some(s=>s.open>.48&&s.burnt<1)){
            if(id===me)this.api.hud('Сначала разверните паруса через «Анфёрл»');
            return false;
        }
        if(id===me){
            this.blow={id:ship.id,at:0};
            this.api.hud('Ветер наполняет паруса · 1 мана в секунду · «Стоп»');
        }
        if(!net?.isClient){
            const fresh=!ship.blow||ship.blow.power<power;
            ship.blow={by:id,power,last:this.clock};
            if(fresh&&power>1)ship.st.u+=1.3;
        }
        return true;
    }

    endBlow(ship) {
        if(!ship.blow)return;
        ship.blow=null;
        ship.st.tau=2.6;
    }

    stop() {
        const me=this.spells._myId(),net=this.api.net();
        if(this.blow){
            net?.send(packet('wind-stop',{id:this.blow.id}));
            this.blow=null;
        }
        for(const s of this.list.values())if(s.blow?.by===me)this.endBlow(s);
    }

    powerWind(dt,net) {
        const b=this.blow,S=this.spells;
        if(!b)return;
        const ship=this.list.get(b.id),cost=S.noHarm?0:dt;
        if(!ship||!ship.sails.some(s=>s.target&&s.burnt<1)||S.mana<cost||S.me.dead){this.stop();return;}
        S.mana-=cost;
        if(net?.isClient&&this.clock>=b.at){
            b.at=this.clock+.3;
            net.send(packet('wind-hold',{id:ship.id}));
        }
    }

    data(ship) {
        const st=ship.st;
        return {id:ship.id,cls:ship.clsId,p:this.position(ship).toArray(),r:[st.pitch,st.yaw,st.roll],
            wheel:st.wheel,u:st.u,v:st.v,owner:ship.owner,s:ship.sails.map(s=>[s.target,s.open,s.burnt]),
            blow:!!ship.blow};
    }

    snapshot() {return [...this.list.values()].map(s=>this.data(s));}

    sync(id,net) {
        for(const ship of this.list.values())net.sendTo(id,packet('initial',{from:'H',data:this.data(ship)}));
    }

    receive(m,net) {
        if(net.isHost){
            const from=m.from,ship=this.list.get(m.id),p=this.spells.boards.remote(from);
            if(!ship||!p)return;
            if(m.mode==='ask'){
                if(!Number.isSafeInteger(m.token)||m.token<=0||m.token<=(this.requests.get(from)||0)||
                    !validVec(m.o)||!validVec(m.d)||(m.open!==1&&m.open!==0))return;
                this.requests.set(from,m.token);
                const o=new Vector3(...m.o),d=new Vector3(...m.d);
                const hit=o.distanceToSquared(p)<10&&Math.abs(d.lengthSq()-1)<.08?this.ray(o,d.normalize()):null;
                if(!hit||hit.ship!==ship||cursed(ship)||!ship.sails.some(s=>s.target!==m.open&&s.burnt<1)){
                    net.sendTo(from,packet('deny',{from:'H',token:m.token}));
                }else this.command(hit,m.open,o,m.token,from);
            }else if(m.mode==='wind-hold'&&ship.blow?.by===from){
                ship.blow.last=this.clock;
            }else if(m.mode==='wind-stop'&&ship.blow?.by===from){
                this.endBlow(ship);
            }else if(m.mode==='helm'&&Number.isFinite(m.angle)&&this.helmNear(ship,p)){
                ship.st.wheel=clamp(m.angle,-HELM_LOCK,HELM_LOCK);
            }
            return;
        }
        if(!net.isClient||m.from!=='H')return;
        if(m.mode==='deny'){
            if(this.pending?.token===m.token)this.reject();
        }else if(m.mode==='sails'){
            const ship=this.list.get(m.id);
            if(!ship||(m.open!==0&&m.open!==1)||!validVec(m.o)||!validVec(m.p))return;
            for(const sail of ship.sails)if(sail.burnt<1)sail.target=m.open;
            this.sparks(new Vector3(...m.o),new Vector3(...m.p));
            if(m.by===net.localId&&this.pending?.token===m.token){this.pending=null;this.success(m.open);}
        }else if(m.mode==='initial'||m.mode==='pose'){
            const s=this.spawn(m.data),data=m.data;
            if(!s||!validVec(data.p)||!validVec(data.r)||!Number.isFinite(data.wheel)||!Array.isArray(data.s))return;
            s.goal=data;
            s.netBlow=data.blow;
            for(let i=0;i<s.sails.length;i++){
                if(!validVec(data.s[i]))continue;
                const [target,open,burnt]=data.s[i],sl=s.sails[i];
                sl.target=target?1:0;sl.burnt=clamp(burnt,0,1);
                if(m.mode==='initial')sl.open=clamp(open,0,1);
            }
        }
    }

    helmNear(s,p) {
        const local=s.pose.toLocal(p.x/SCALE,p.y/SCALE,p.z/SCALE,new Vector3());
        const wheel=s.layout.helm;
        return !!wheel&&Math.hypot(local.x-wheel.x,local.y+1.25-wheel.y,local.z-wheel.z)<3.4;
    }

    touch(hand,p) {
        for(const s of this.list.values()){
            if(!s.model?.wheel||!this.helmNear(s,this.api.player().pos))continue;
            const wheel=s.model.wheel.getWorldPosition(new Vector3());
            if(p.distanceToSquared(wheel)>1.12**2)continue;
            const point=s.model.group.worldToLocal(p.clone());
            const center=s.model.group.worldToLocal(wheel);
            this.helm={hand,s,center,t:0,angle:Math.atan2(point.y-center.y,point.x-center.x)};
            return true;
        }
        return false;
    }

    helmStep(net) {
        const H=this.helm;
        if(!H)return;
        const inv=this.api.inventory(),rig=this.api.rig(),palm=rig?.fingers?.[H.hand]?.hb.palm;
        if(!palm||!inv.grip[H.hand]||!this.helmNear(H.s,this.api.player().pos)){this.helm=null;return;}
        const p=H.s.model.group.worldToLocal(palm.getWorldPosition(new Vector3())).sub(H.center);
        if(Math.abs(p.z)>1.65||Math.hypot(p.x,p.y)>1.8){this.helm=null;return;}
        const alpha=Math.atan2(p.y,p.x),delta=clamp(wrap(alpha-H.angle),-.3,.3);
        H.angle=alpha;
        H.s.st.wheel=clamp(H.s.st.wheel+delta,-HELM_LOCK,HELM_LOCK);
        if(net?.isClient&&this.clock>=H.t){
            H.t=this.clock+.09;net.send(packet('helm',{id:H.s.id,angle:H.s.st.wheel}));
        }
    }

    interpolate(s,dt) {
        const data=s.goal;
        if(!data)return;
        const st=s.st,k=1-Math.exp(-dt*11);
        st.x+=(data.p[0]/SCALE-st.x)*k;st.heave+=(data.p[1]/SCALE-st.heave)*k;
        st.z+=(data.p[2]/SCALE-st.z)*k;st.pitch+=(data.r[0]-st.pitch)*k;
        st.yaw+=wrap(data.r[1]-st.yaw)*k;st.roll+=(data.r[2]-st.roll)*k;
        if(this.helm?.s!==s)st.wheel+=(data.wheel-st.wheel)*k;
        st.u=data.u;st.v=data.v;
    }

    simulate(s,dt) {
        const {st,cls,layout}=s,api=this.api,net=api.net(),me=this.spells._myId();
        if(s.blow){
            const {by,power,last}=s.blow;
            if(by===me?!this.blow||this.blow.id!==s.id:this.clock-last>(net?.isHost?2.7:2))
                this.endBlow(s);
            else{
                const gain=power>1?42:21,k=1-Math.exp(-dt*1.1);
                st.tau=Infinity;
                st.spellWind.x+=(gain*-Math.sin(st.yaw)-st.spellWind.x)*k;
                st.spellWind.z+=(gain*-Math.cos(st.yaw)-st.spellWind.z)*k;
            }
        }
        const openFrac=s.sails.reduce((sum,row)=>sum+row.area*row.open*(1-row.burnt),0)/layout.sailArea;
        const height=(x,y,z)=>api.solid(x*SCALE,y*SCALE,z*SCALE)>.01;
        const x=st.x,z=st.z,limit=api.boardLimit()/SCALE;
        st.y0=st.heave;
        stepShip(st,cls,{openFrac,wind:{x:.15,z:.1},solidAt:height},dt);
        if(Math.abs(st.x)>limit-7||Math.abs(st.z)>limit-7||!api.rawWaterAt(st.x*SCALE,st.z*SCALE)){
            st.x=x;st.z=z;st.u*=Math.exp(-dt*6);st.v*=Math.exp(-dt*6);
        }
        waveResponse(st,cls,(lx,lz)=>{
            const c=Math.cos(st.yaw),s=Math.sin(st.yaw);
            const px=(st.x+lx*c+lz*s)*SCALE,pz=(st.z-lx*s+lz*c)*SCALE;
            const w=this.spells.boards.water(px,pz,api.boardTime());
            return w.kind==='land'?0:(w.h+w.surface)/SCALE;
        },dt);
    }

    decoration(s,dt,dist,buildHere) {
        if(!s.model&&dist<235){
            s.model=new ShipModel(s.layout,{name:shipName(s.id),look:s.cls.magic?'black':null,lazy:true});
            this.api.scene.add(s.model.group);
            this.place(s);
        }
        const M=s.model;
        if(!M)return false;
        let worked=false;
        if(!M.ready&&buildHere){M.buildSome(2.1);worked=true;}
        if(!M.ready)return worked;
        M.setDetail(dist);
        M.group.visible=dist<560;
        if(dist>285||this.clock<(s.decorAt||0))return worked;
        s.decorAt=this.clock+(dist>96?.13:.045);
        M.updateFlags({x:0,z:s.blow||s.netBlow?-6:-.37},this.clock);
        const k=s.blow||s.netBlow ? .85 : clamp(Math.abs(s.st.u)*.15,0,.65);
        for(const sl of s.sails){
            sl.fill+=(k-sl.fill)*Math.min(1,dt*11);
            M.sails.get(sl.id)?.setState(sl.open,sl.fill,1,sl.burnt,this.clock);
        }
        return worked;
    }

    update(dt) {
        this.clock+=dt;
        const {api}=this,net=api.net(),position=api.player().pos;
        if(this.pending&&(net!==this.pending.net||!net.hostConn?.open))this.reject();
        this.helmStep(net);
        this.powerWind(dt,net);
        let budget=true;
        const guests=net?.isHost?[...api.remotes().values()].flatMap(r=>r.target&&!r.dead?[r.target]:[]):[];
        const send=net?.isHost&&this.clock>=(this.broadcastAt||0);
        if(send)this.broadcastAt=this.clock+.17;
        for(const s of this.list.values()){
            for(const sl of s.sails)sl.open+=clamp(sl.target-sl.open,-dt/3,dt/3);
            const x=s.st.x*SCALE,z=s.st.z*SCALE,dist=Math.hypot(position.x-x,position.z-z);
            const active=!!s.blow||dist<230||guests.some(p=>Math.hypot(p.x-x,p.z-z)<230);
            if(net?.isClient)this.interpolate(s,dt);
            else if(active)this.simulate(s,dt);
            this.place(s);
            if(this.decoration(s,dt,dist,budget))budget=false;
            if(send&&active)net.send(packet('pose',{data:this.data(s)}));
        }
        if(net?.isHost)for(const [id] of this.requests)if(!api.remotes().has(id))this.requests.delete(id);
    }
}
