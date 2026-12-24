const assert = require('node:assert/strict')
const {run, readBOM} = require('./pcb')
const sessions = [{status:'ready',sessionId:7},{status:'closed',sessionId:9}]
const csv = 'Designator,Quantity,Footprint\nR1,1,0603\nR1,1,0603'
const call = args => args[0] === 'session' ? sessions : csv
assert.equal(run(undefined,call),'node pcb.js 7')
assert.throws(()=>run('9',call),/未就绪/)
assert.throws(()=>run('8',call),/未就绪/)
assert.equal(JSON.parse(run('7',call)).issues.length,1)
assert.throws(()=>run('7',args=>args[0]==='session'?sessions:''),/CSV/)
const AsyncFunction = Object.getPrototypeOf(async function(){}).constructor
const read = new AsyncFunction('eda',readBOM)
async function test() {
  const api = {getBomFile: async (name,type) => {
    assert.equal(type,'csv')
    return new Blob([csv])
  }}
  assert.equal(await read({pcb_ManufactureData:api}),csv)
  api.getBomFile = async () => undefined
  await assert.rejects(read({pcb_ManufactureData:api}),/无法读取/)
  console.log('PCB adapter checks passed')
}
test().catch(error=>{console.error(error);process.exitCode=1})
