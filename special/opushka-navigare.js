import { BUILD_SPELLS } from '../src/game/Builder.js';

export const NAVIGARE='Navigare';
export const NAVIGARE_COST=BUILD_SPELLS[NAVIGARE].cost;

export function steering(api,yaw) {
    const tracked=api.pose()?.headRotation?.yaw;
    if(Number.isFinite(tracked))return Math.max(-1.6,Math.min(1.6,tracked));
    const difference=api.player().yaw-yaw;
    return Math.atan2(Math.sin(difference),Math.cos(difference));
}

export function navigationStarted(spells,model,craft) {
    spells.noteInvisibleAction(spells._myId());
    spells._succeeded(NAVIGARE);
    spells.flash(model.position,0x8de9eb,1.65,.48);
    spells.sound('splash',model.position,.54);
    spells.api.hud(craft+' движется · смотрите в сторону поворота · «Стоп» для остановки');
}
