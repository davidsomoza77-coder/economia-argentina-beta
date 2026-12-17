const assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs");
const c={Intl,Date,Map,Set,Number,AbortSignal,console,fetch:async()=>({ok:true,json:async()=>[{fecha:"2026-12-15",valor:950},{fecha:"2026-12-16",valor:942}]})};c.window=c;c.ECO={};c.ECO_NAT={embi:{obs:[["2026-12-14",971]]}};vm.createContext(c);vm.runInContext(fs.readFileSync("riesgo_diario.js","utf8"),c);
const E=c.ECO,f=E.riesgoDiarioUltimo;
assert.equal(f([["2026-12-14",971],["2026-12-16",942],["2026-12-15",950]],"2026-12-17").valor,942);
assert.equal(f([["2026-12-16",942],["2026-12-16",941]],"2026-12-17"),null);
assert.equal(f([["2026-12-16",942],["2026-12-18",1],["2026-02-30",4]],"2026-12-17").fecha,"2026-12-16");
assert.equal(f([["2026-12-16","942"],["2026-12-14",-1]],"2026-12-17"),null);
assert.equal(E.riesgoDiarioEstado().fecha,"2026-12-14");
(async()=>{assert.equal((await E.riesgoDiarioConsultar()).valor,942);console.log("6 controles de riesgo país diario aprobados");})().catch(e=>{console.error(e);process.exitCode=1});
