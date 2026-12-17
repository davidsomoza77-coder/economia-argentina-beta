const assert=require("node:assert/strict");
global.window=global;require("../core.js");
const E=global.ECO;
function close(a,b,tol=1e-8){assert(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=tol*Math.max(1,Math.abs(a),Math.abs(b)),JSON.stringify({a,b,tol}));}
let n=0;
for(const a of [.2,.35,.6])for(const s of [.12,.25,.4])for(const g of [0,.02]){
 const p={a,s,g,n:.015,d:.05,k0:.7,A:1.1},r=E.solow(p,600);
 const den=(1+p.n)*(1+p.g), delta=den-1+p.d;
 close((p.s*r.ys+(1-p.d)*r.ks)/den,r.ks);
 close(p.a*p.A*r.kg**(p.a-1),delta);
 close(r.cg,p.A*r.kg**p.a-delta*r.kg);
 r.path.forEach((z,i)=>{close(z.y,p.A*z.k**a);close(z.c,(1-s)*z.y);if(i)close(z.k,(s*r.path[i-1].y+(1-p.d)*r.path[i-1].k)/den);});
 close(r.path.at(-1).k,r.ks,1e-6);n++;
}
for(const shock of ["inf","dem","target"])for(const al of [.2,.6,1])for(const be of [.5,1.5]){
 const p={al,be,a:.8,piT:4,shock,size:1},r=E.cs3(p,30);
 for(let i=1;i<r.path.length;i++){const z=r.path[i],prev=r.path[i-1];close(z.pi,prev.pi+al*z.y);close(z.y,-al*be*(z.pi-r.piStar));close(prev.r,r.rsNew-z.y/p.a);}
 n++;
}
for(const th of [1,2,4])for(const al of [.25,.4]){
 const p={al,de:.05,rho:.03,th,n:.01,g:.02,A:1,k0:1,G:0},r=E.ramsey(p);
 close(r.fp(r.ks),p.de+p.rho+p.th*p.g);close(r.f(r.ks)-(p.n+p.g+p.de)*r.ks,r.cs);
 assert(r.cs>0);n++;
}
console.log("MODELOS ESTRUCTURALES: "+n+" casos de identidades, equilibrio y dinámica");

let nd=0;
for(const ri of [0,.5,.8])for(const fpi of [1.5,2])for(const shock of ["dem","cos","mon"]){
 const q={be:.99,sig:1.2,kap:.15,fpi,fx:.25,ri,rr:.6,ru:.5,rv:.4},H=16;
 const r=E.dsgeIrf(q,shock,.1,H),long=E.dsgeIrf(q,shock,.1,H+1);
 assert(r.ok&&long.ok);
 let state=[0,shock==="dem"?.1:0,shock==="cos"?.1:0,shock==="mon"?.1:0];
 for(let t=0;t<=H;t++){
  const z=r.path[t],next=long.path[t+1],pi=z.pi/4,i=z.i/4;
  close(z.x,next.x-(i-next.pi/4-state[1])/q.sig,1e-7);
  close(pi,q.be*next.pi/4+q.kap*z.x+state[2],1e-7);
  close(i,q.ri*state[0]+(1-q.ri)*(q.fpi*pi+q.fx*z.x)+state[3],1e-7);
  close(z.r,z.i-next.pi,1e-7);
  state=[i,state[1]*q.rr,state[2]*q.ru,state[3]*q.rv];
 }nd++;
}
console.log("DSGE: "+nd+" casos, ecuaciones de equilibrio y tasa real esperada");
