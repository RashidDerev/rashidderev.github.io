export const BRIDGE={halfWidth:3.35,halfLength:8,waterY:-1.14,walkX:2.90,walkZ:7.35,hasRails:true,surfaceHeight};
export function constrainToArena(position,velocity,arena,edge=0) {
  const x=arena.walkX+edge,z=arena.walkZ+edge;
  const minZ=(arena.walkMinZ??-arena.walkZ)-edge;
  if(position.x< -x||position.x>x){position.x=Math.max(-x,Math.min(x,position.x));if(velocity)velocity.x=0;}
  if(position.z<minZ||position.z>z){position.z=Math.max(minZ,Math.min(z,position.z));if(velocity)velocity.z=0;}
  arena.constrain?.(position,velocity);
}
export function constrainToBridge(position,velocity=null,edge=0) {
  constrainToArena(position,velocity,BRIDGE,edge);
}
export function surfaceHeight(x,z) {return Math.abs(x)<=BRIDGE.halfWidth&&Math.abs(z)<=BRIDGE.halfLength?0:BRIDGE.waterY;}
