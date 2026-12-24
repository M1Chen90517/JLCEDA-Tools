#!/usr/bin/env node
// Read the active PCB's BOM without saving the design or exporting files.
const {execFileSync} = require('node:child_process')
const {inspectBOM} = require('./bom')

const readBOM = [
  "const file = await eda.pcb_ManufactureData.getBomFile('Check', 'csv')",
  "if (!file) throw Error('无法读取 BOM，请确认当前标签为 PCB')",
  "return await file.text()"
].join('\n')

function invoke(args) {
  const output = execFileSync('lceda-pro', args, {
    encoding: 'utf8', timeout: 45000, windowsHide: true,
    maxBuffer: 16 * 1024 * 1024, stdio: ['ignore','pipe','pipe']
  })
  const response = JSON.parse(output)
  if (!response.ok) throw Error('EDA 调用失败，请检查会话和当前 PCB 标签')
  return response.value
}

function run(id, call = invoke) {
  const sessions = call(['session','list']).filter(s => ['ready','alive'].includes(s.status))
  if (!id) return sessions.length
    ? sessions.map(s => 'node pcb.js ' + s.sessionId).join('\n')
    : '没有就绪会话。请先在嘉立创 EDA 专业版打开 PCB。'
  if (!sessions.some(s => String(s.sessionId) === id)) throw Error('会话未就绪，请运行 node pcb.js 查看列表')
  const csv = call(['invoke','--session',id,'--code',readBOM])
  if (typeof csv !== 'string' || !csv.trim()) throw Error('未获取到 CSV')
  const report = inspectBOM(csv)
  return JSON.stringify(report, null, 2)
}

if (require.main === module) {
  try { console.log(run(process.argv[2])) }
  catch (err) {
    console.error(err.code === 'ENOENT' ? '找不到 lceda-pro，请检查 PATH' :
      err.cmd ? '客户端调用失败，请检查连接和 PCB 标签' : err.message)
    process.exitCode = 1
  }
}
module.exports = {run,readBOM}
