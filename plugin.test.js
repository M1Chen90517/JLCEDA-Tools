const assert = require('node:assert/strict')
const {serve} = require('./bridge')
const vm = require('node:vm')
const fs = require('node:fs')
const csv = '位号,数量,封装\nSECRET1,2,\nSECRET1,1,R'
let payload
const api = {pcb_ManufactureData:{getBomFile:async()=>new Blob([csv])},
  sys_ClientUrl:{request:async (url,method,body,options)=>{
    payload = body
    return new Response('建议核对重复位号')
  }}}
const core = fs.readFileSync('bom.js','utf8').split('if (typeof module')[0]
const plugin = vm.runInNewContext('(function(){'+core+fs.readFileSync('audit.js','utf8')+fs.readFileSync('plugin.js','utf8')+'})()', {eda:api})
async function test() {
  assert.equal((await plugin.inspect()).report.issues.length,3)
  assert.equal(payload,undefined)
  assert.match((await plugin.testReview()).advice,/核对/)
  assert.equal(payload,'M1-BOM/1 [2,1,0,0,0,1,0,1,1]')
  api.sys_ClientUrl.request=async()=>{throw Error('offline')}
  assert.ok((await plugin.testReview()).error)
  const server = serve(async data=>JSON.stringify(data))
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  try {
    const http = require('node:http')
    const send = (body,headers={})=>new Promise((resolve,reject)=>{
      const req = http.request({host:'127.0.0.1',port:server.address().port,path:'/review',
        method:'POST',headers:{host:'127.0.0.1:48731',...headers}},res=>{
        res.resume()
        resolve(res.statusCode)
      })
      req.on('error',reject)
      req.end(body)
    })
    const header = {'X-M1-Review':'1'}
    assert.equal(await send(payload),403)
    assert.equal(await send('SECRET1',header),400)
    assert.equal(await send(payload.replace('BOM','PCB'),header),400)
    assert.equal(await send(payload.replace('[2','[02'),header),400)
    assert.equal(await send(payload,header),200)
    assert.equal(await send(payload,header),429)
  } finally {server.close()}
  console.log('Plugin and bridge checks passed')
}
test().catch(e=>{console.error(e);process.exitCode=1})
