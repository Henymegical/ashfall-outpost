import { randomSource } from './world.js';
import { project } from './projection.js';

// Dust hangs above the ground. Solid objects all stay on the same camera plane.
export function driftingDust(scene, underground) {
  const random=randomSource(underground?618:392);
  const camera=scene.cameras.main;
  const layers=[.74,1.14].map((factor,index)=>{
    const ink=scene.add.graphics().setScrollFactor(0).setDepth(index?19000:-1.8);
    const motes=Array.from({length:index?30:42},()=>[random(),random(),random()]);
    return {factor,ink,motes};
  });
  return time=>{
    const w=camera.width/camera.zoom+30,h=camera.height/camera.zoom+30;
    for(const {factor,ink,motes} of layers){
      ink.clear();
      for(const [u,v,s] of motes){
        const wrap=(n,size)=>((n%size)+size)%size;
        const x=wrap(u*w+time*(.004+s*.006)-camera.scrollX*factor,w)+(camera.width-w)/2;
        const y=wrap(v*h-time*.002-camera.scrollY*factor+3*Math.sin(time*.001+s*10),h)+(camera.height-h)/2;
        ink.fillStyle(underground?0x9bdad1:0xefbd9c,.12+s*.28).fillRect(x,y,1+s*2,1.6);
      }
    }
  };
}

export function trailBeacon(scene,x,y) {
  const p=project(x,y);
  const g=scene.add.graphics({x:p.x,y:p.y}).setDepth(10000+p.y);
  g.fillStyle(0x191923,.65).fillEllipse(3,0,20,7);
  g.fillStyle(0x342d39).fillRect(-3,-23,6,23);
  g.fillStyle(0x917d80).fillRect(-2,-20,2,19);
  g.fillStyle(0x79d3be,.15).fillCircle(0,-23,12);
  g.fillStyle(0x72acaa).fillRect(-4,-26,8,7);
  g.fillStyle(0xd0f5d6).fillRect(-2,-25,4,3);
}

export function surveyCamp(scene) {
  const ground=scene.add.graphics().setDepth(-2.8);
  const random=randomSource(819);
  // Overlapping ash banks follow the boot trail between camp and the escarpment.
  for(let i=0;i<165;i++){
    const t=random();
    const p=project(1110-320*t+(random()-.5)*68,1000-204*t+(random()-.5)*44);
    ground.fillStyle(i%4?0x66505b:0x9b7574,.20).fillEllipse(p.x,p.y,16+random()*27,4+random()*7);
  }
  for(let i=0;i<38;i++){
    const t=random(),side=i%2?1:-1;
    const p=project(1100-320*t-side*42,990-200*t+side*(45+random()*34));
    for(let n=0;n<4;n++){
      const x=p.x+n*3,y=p.y+Math.sin(n)*3,h=4+random()*10;
      ground.lineStyle(2,0x6a6770).lineBetween(x,y,x-2,y-h);
      ground.fillStyle(i%3?0x899e92:0xbf8888).fillEllipse(x-2,y-h,5,3);
    }
  }
  const p=project(1090,985);
  const g=scene.add.graphics({x:p.x,y:p.y}).setDepth(10000+p.y);
  g.fillStyle(0xe4a063,.10).fillEllipse(0,0,85,36);
  g.fillStyle(0x28232c).fillEllipse(0,0,25,11);
  for(let i=0;i<3;i++){
    g.lineStyle(3,0x77646a).lineBetween((i-1)*11,0,(i-1)*3,-31);
  }
  g.fillStyle(0x3e3542).fillRect(-6,-29,12,16);
  g.fillStyle(0xffbf79).fillRect(-4,-26,8,10);
  g.fillStyle(0xffe6af).fillRect(-2,-24,3,7);
}
