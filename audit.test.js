const {designAudit,auditLabels}=require('./audit')
const assert=require('node:assert/strict')
function part(ref,net='A',footprint='0603') {
  return {props:{Designator:ref,Footprint:footprint},pinInfoMap:{1:{net}}}
}
const sch={components:{a:part('R1'),b:part('R2')}}
const clean=designAudit(sch,sch,[],[],[],[])
assert.deepEqual(clean.details,[])
assert.equal(clean.stats.length,18)
assert.equal(auditLabels.length,18)
const faulty={components:{a:part('R1','X','0402'),b:part('C1')}}
faulty.components.a.pinInfoMap[2]={net:'B'}
const result=designAudit(sch,faulty,[{name:'ERC'}],
  [{list:[{list:[{errorType:'Netlist Error'}]}]}],
  [['R1',1,0,0],['C1',1,0,0],['C2',2,0,0]],
  [['X',1,0,0,5,0,6],['X',1,5,0,5,5,8],['Y',1,1,1,1,1,6],['Z',3,1,1,1,1,6]])
assert.deepEqual(result.stats,[2,1,0,0,0,0,1,1,1,1,1,1,1,1,3,1,1,1])
const more=designAudit({components:{a:part('R1','',''),b:part('R2'),c:part('R2')}},sch,[],[],[],[])
assert.deepEqual(more.stats.slice(2,6),[1,1,1,1])
assert.throws(()=>designAudit(sch,sch,false,[],[],[]),/DRC/)
assert.throws(()=>designAudit({components:{}},sch,[],[],[],[]),/为空/)
assert.throws(()=>designAudit(sch,{},[],[],[],[]),/格式/)
console.log('Design audit regression checks passed')
