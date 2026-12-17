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
