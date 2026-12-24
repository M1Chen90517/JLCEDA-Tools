'use strict'
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const {execFile} = require('node:child_process')
const {promisify} = require('node:util')
const execute = promisify(execFile)
const port = 48731
const labels = ['物料行','位号','列数错误','缺位号','待展开','重复','非法数量','数量不符','缺封装']

const {auditLabels}=require('./audit')
async function ask(stats,design=false) {
  const request = design
    ? '根据给出的统计，用中文分别给原理图、电气连接、PCB布局各一句具体复核建议，合计150字以内。原生DRC优先，网表不同步是PCB DRC子项。不要把启发式提示认定为故障，不推测元件或声称通过。不要调用工具。'
    : '请仅用中文给出简短的 PCB 物料复核建议，最多三条，不用工具。仅依据统计，不能推断电路正确。'
  const folder = fs.mkdtempSync(path.join(os.tmpdir(),'m1-review-'))
  const npmCLI = path.join(process.env.APPDATA || '', 'npm/node_modules/@openai/codex/bin/codex.js')
  const useNode = process.platform === 'win32' && fs.existsSync(npmCLI)
  const args = ['exec','--ephemeral','--ignore-user-config','--skip-git-repo-check',
    '--sandbox','read-only',request+
    (design ? auditLabels : labels).map((key,i)=>key+'='+stats[i]).join('，')]
  try {
    const task = execute(useNode ? process.execPath : 'codex',
      useNode ? [npmCLI,...args] : args,
      {cwd:folder,windowsHide:true,timeout:90000,maxBuffer:1024*1024})
    task.child.stdin.end()
    const {stdout} = await task
    if (!stdout.trim()) throw Error('empty response')
    return stdout.trim()
  } finally { try { fs.rmdirSync(folder) } catch {} }
}

function serve(model = ask) {
  let busy = false, next = 0
  return http.createServer(async (req,res)=>{
    res.setHeader('Content-Type','text/plain; charset=utf-8')
    res.setHeader('Cache-Control','no-store')
    function fail(status){res.writeHead(status);res.end('Unavailable')}
    if (req.method !== 'POST' || req.url !== '/review' ||
        req.headers.host !== '127.0.0.1:'+port ||
        req.headers['x-m1-review'] !== '1') return fail(403)
    let body = ''
    for await (const data of req) {
      body += data.toString()
      if (body.length > 160) return fail(413)
    }
    const design = body.startsWith('M1-PCB/1 ')
    if (!/^M1-(BOM|PCB)\/1 \[(0|[1-9]\d{0,6})(,(0|[1-9]\d{0,6}))*\]$/.test(body)) return fail(400)
    const stats = JSON.parse(body.slice(9))
    if (stats.length !== (design ? auditLabels : labels).length) return fail(400)
    if (busy || Date.now() < next) return fail(429)
    busy = true
    next = Date.now()+10000
    try { res.end(await model(stats,design)) }
    catch { console.error('Codex 调用失败，请检查网络、CLI 版本和登录。');fail(502) }
    finally { busy = false }
  })
}
if (require.main === module) {
  serve().listen(port,'127.0.0.1',()=>console.log('M1 BOM 已启动，退出请按 Ctrl+C'))
}
module.exports = {serve,ask}
