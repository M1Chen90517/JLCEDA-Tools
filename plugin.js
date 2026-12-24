async function readBoard() {
  const file = await eda.pcb_ManufactureData.getBomFile('Check','csv')
  if (!file) throw Error('请先打开 PCB 标签')
  return inspectBOM(await file.text())
}

function counts(report) {
  const keys = ['列数不符','缺少位号','请核对或展开','重复','数量应为','数量与','缺少封装']
  return [report.records,report.unique,...keys.map(k=>report.issues.filter(s=>s.includes(k)).length)]
}

async function analyze(ai) {
  const report = await readBoard()
  const result = { report }
  if (ai) {
    try {
      const response = await eda.sys_ClientUrl.request('http://127.0.0.1:48731/review','POST',
        'M1-BOM/1 '+JSON.stringify(counts(report)),{headers:{'X-M1-Review':'1'}})
      if (response.status !== 200) throw Error('AI unavailable')
      result.advice = (await response.text()).slice(0,1600)
      if (!result.advice.trim()) throw Error('empty')
    } catch {
      result.error = 'AI 未连接。请检查本地服务、Codex 登录和扩展外部交互权限。'
    }
  }
  return result
}

async function display(ai) {
  let message
  try {
    const {report,advice,error} = await analyze(ai)
    message = [report.records+' 条记录，'+report.unique+' 个位号，'+report.issues.length+' 项提示',
      ...report.issues.slice(0,15),report.issues.length>15?'仅显示前 15 项':'',
      advice ? 'AI 建议（需人工复核）\n'+advice : error].filter(Boolean).join('\n')
  } catch { message = '无法检查，请确认已打开 PCB，且 BOM 模板包含位号、数量和封装。' }
  return eda.sys_Dialog.showInformationMessage(message.replace(/[<>]/g,c=>c==='<'?'＜':'＞'),'M1 BOM','关闭')
}
return {design:()=>displayDesign(false),designAI:()=>displayDesign(true),collectDesign,activate(){},check:()=>display(false),review:()=>display(true),
  inspect:()=>analyze(false),testReview:()=>analyze(true)}
