import { Color, DoubleSide, Mesh, ShaderMaterial, SphereGeometry, Vector3 } from 'three';
import { SPELL_COST } from '../src/game/SpellCosts.js';
import { AIR_MAX } from '../src/game/Swimming.js';

const AIR_BUBBLE={AirBubble:30,AirBubbleMaxima:90};
const HEAD=1.58;
const _up=new Vector3(0,1,0);

export class OpushkaAirBubble {
    constructor(spells) {
        this.spells=spells;
        this.api=spells.api;
        this.air=AIR_MAX;
        this.empty=0;
        this.bubbles=new Map();
        this.geometry=new SphereGeometry(1,28,18);
        this.material=new ShaderMaterial({
            transparent:true,depthWrite:false,side:DoubleSide,
            uniforms:{alpha:{value:0},color:{value:new Color(0xc0f2ff)},time:{value:0}},
            vertexShader:`varying vec3 surfaceNormal;
                varying vec3 towardEye;
                void main(){
                    vec4 view=modelViewMatrix*vec4(position,1.0);
                    surfaceNormal=normalize(normalMatrix*normal);
                    towardEye=-view.xyz;
                    gl_Position=projectionMatrix*view;
                }`,
            fragmentShader:`varying vec3 surfaceNormal;
                varying vec3 towardEye;
                uniform float alpha,time;
                uniform vec3 color;
                void main(){
                    vec3 n=normalize(surfaceNormal);
                    float edge=pow(1.0-abs(dot(n,normalize(towardEye))),2.7);
                    float glint=pow(max(0.0,dot(n,vec3(-0.47,0.73,0.49))),20.0);
                    float film=0.93+0.07*sin(time*2.0+n.y*8.0+n.x*4.0);
                    gl_FragColor=vec4(mix(color,vec3(0.97,1.0,1.0),glint),alpha*(0.07+edge*0.7+glint*0.23)*film);
                }`,
        });
    }

    cast(name) {
        const S=this.spells,P=this.api.player(),net=this.api.net(),me=S._myId();
        if(this.pending)return;
        if(P.pos.y>.05||!this.api.waterAt(P.pos.x,P.pos.z)){
            this.api.hud('Air Bubble работает только в воде');return;
        }
        if(this.api.armsLive()){
            const left=S.waterGrip('L')?.relative,right=S.waterGrip('R')?.relative;
            const head=P.crouch?1.25:HEAD;
            if(name==='AirBubbleMaxima'){
                const shoulder=P.crouch?1.02:1.3;
                const sideways=hand=>Math.abs(hand.y-shoulder)<.26&&Math.abs(hand.z)<.35;
                if(!left||!right||left.x*right.x>=0||Math.abs(left.x-right.x)<1.15||!sideways(left)||!sideways(right)){
                    this.api.hud('Разведите руки в стороны, как буква T');return;
                }
            }else if(!left||!right||Math.hypot(left.x,left.y-head,left.z)>.69||
                Math.hypot(right.x,right.y-head,right.z)>.69){
                this.api.hud('Поднесите обе руки к голове');return;
            }
        }
        const cost=S.noHarm?0:SPELL_COST[name];
        if(S.mana<cost){this.api.hud('Не хватает маны');return;}
        S.mana-=cost;
        if(net?.isClient){
            const id=++S._seq;
            this.pending={id,cost};
            net.send({t:'opair',mode:'ask',id,name});
            return;
        }
        this.start(me,name,AIR_BUBBLE[name]);
        net?.send({t:'opair',mode:'bubble',who:me,name,left:AIR_BUBBLE[name]});
        S._succeeded(name);
    }

    message(m,net) {
        const S=this.spells,life=Object.hasOwn(AIR_BUBBLE,m.name)?AIR_BUBBLE[m.name]:0;
        if(net.isHost&&m.mode==='ask'&&m.from&&life&&Number.isSafeInteger(m.id)){
            const existing=this.bubbles.get(m.from);
            if(existing?.id===m.id){
                net.sendTo(m.from,{t:'opair',mode:'bubble',from:'H',who:m.from,name:existing.name,left:existing.left,id:m.id});
                return;
            }
            const at=S._bodyOf(m.from);
            if(!at||at.y>.28||!this.api.waterAt(at.x,at.z)){
                net.sendTo(m.from,{t:'opair',mode:'reject',from:'H',id:m.id});return;
            }
            this.start(m.from,m.name,life,m.id);
            net.send({t:'opair',mode:'bubble',who:m.from,name:m.name,left:life,id:m.id});
            return;
        }
        if(!net.isClient||m.from!=='H')return;
        if(m.mode==='reject'&&this.pending&&this.pending.id===m.id){this.refund();return;}
        if(m.mode==='pop'&&typeof m.who==='string'){this.pop(m.who);return;}
        if(m.mode!=='bubble'||!life||!Number.isFinite(m.left)||m.left<=0||m.left>life||typeof m.who!=='string')return;
        if(m.id!==undefined&&this.bubbles.get(m.who)?.id===m.id)return;
        this.start(m.who,m.name,m.left,m.id);
        if(m.who===S._myId()&&this.pending?.id===m.id){
            this.pending=null;
            S._succeeded(m.name);
        }
    }

    refund() {
        const S=this.spells;
        S.mana=Math.min(S.maxMana,S.mana+this.pending.cost);
        this.pending=null;
        this.api.hud('Не удалось удержать воздушный пузырь');
    }

    start(who,name,left,id) {
        this.pop(who);
        const S=this.spells,mesh=new Mesh(this.geometry,this.material.clone());
        const at=S._bodyOf(who);
        if(at)mesh.position.copy(at).addScaledVector(_up,HEAD);
        mesh.scale.setScalar(.02);
        mesh.visible=!!at;
        mesh.renderOrder=8;
        this.api.scene.add(mesh);
        this.bubbles.set(who,{mesh,name,left,id,age:0});
        if(who===S._myId()){
            this.air=AIR_MAX;
            this.api.hud('Воздушный пузырь · '+Math.ceil(left)+' с');
        }
        if(at)S.sound('splash',mesh.position,.43);
    }

    pop(who) {
        const bubble=this.bubbles.get(who);
        if(!bubble)return;
        bubble.mesh.removeFromParent();
        bubble.mesh.material.dispose();
        this.bubbles.delete(who);
    }

    sync(id,net) {
        for(const [who,bubble] of this.bubbles)if(who!==id)
            net.sendTo(id,{t:'opair',mode:'bubble',from:'H',who,name:bubble.name,left:bubble.left,id:bubble.id});
    }

    update(dt) {
        const S=this.spells,P=this.api.player(),me=S._myId(),net=this.api.net();
        if(this.pending&&!net?.isClient)this.refund();
        for(const [who,bubble] of this.bubbles){
            const body=S._bodyOf(who);
            const dead=who===me?S.me.dead:this.api.remotes().get(who)?.dead;
            if((bubble.left-=dt)<=0||dead){
                this.pop(who);
                if(who===me&&net?.isHost)net.send({t:'opair',mode:'pop',who});
                continue;
            }
            bubble.mesh.visible=!!body;
            if(!body)continue;
            const crouch=who===me?P.crouch:this.api.remotes().get(who)?.P.crouch;
            const max=bubble.name==='AirBubbleMaxima';
            const height=max ? .91 : crouch ? 1.18 : HEAD;
            bubble.mesh.position.copy(body).addScaledVector(_up,height);
            const age=bubble.age+=dt;
            bubble.mesh.scale.setScalar((max?1.35:.60)*Math.min(1,age*4)*(1+.021*Math.sin(age*3)));
            const values=bubble.mesh.material.uniforms;
            values.time.value=age;
            values.alpha.value=bubble.left<5?Math.max(.12,bubble.left/5)*(.58+.42*Math.sin(age*12)):1;
        }
        const bubble=this.bubbles.get(me), eyes=P.pos.y+(P.crouch?1.22:1.64);
        const submerged=!S.me.dead&&eyes<-.055&&!!this.api.waterAt(P.pos.x,P.pos.z);
        if(submerged&&!bubble){
            this.air=Math.max(0,this.air-dt);
            if(this.air<=0&&(this.empty+=dt)>=1){
                this.empty-=1;
                if(!S.noHarm){
                    this.api.hud('Нет воздуха. Всплывайте');
                    S._damage(1,null);
                }
            }
        }else{
            this.empty=0;
            this.air=Math.min(AIR_MAX,this.air+dt*(bubble?8:5));
        }
        this.api.breathHud?.(submerged||this.air<AIR_MAX-.05,bubble?.left||0,this.air);
    }
}
