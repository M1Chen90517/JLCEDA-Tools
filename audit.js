// All design identifiers stay in the editor. Only the numeric vector leaves it.
const auditLabels = ['原理图器件','原理图DRC','位号异常','缺封装','空网络引脚','单引脚网络',
  'PCB缺件','PCB多件','引脚缺失或多出','引脚网络名不同','封装ID不同','PCB原生DRC',
  '其中网表不同步','同层同原点','命名铜线段','零长度线','直角转折','同网同层多线宽组']

function violations(items) {
  if (!Array.isArray(items)) throw Error('未取得 DRC 明细，不能判断通过')
  return items.flatMap(item=>Array.isArray(item?.list) && item.list.length ? violations(item.list) : [item])
}

function designAudit(sch,pcb,schDrc,pcbDrc,parts,lines) {
  const stats = auditLabels.map(()=>0), examples = new Map()
  function flag(index,detail) {
    stats[index]++
    if (!examples.has(index)) examples.set(index,String(detail).slice(0,54))
  }
  function indexNetlist(netlist,source) {
    if (!netlist?.components || Array.isArray(netlist.components)) throw Error('网表格式不兼容')
    const map = new Map()
    for (const component of Object.values(netlist.components)) {
      const p = component.props
      if (p['Convert to PCB']==='no') continue
      if (source==='SCH') stats[0]++
      const ref = String(p.Designator || '').trim()
      if (!ref || ref.includes('?') || map.has(ref)) {
        flag(2,source+' '+(ref || '空位号'))
        continue
      }
      if (source==='SCH' && !p.Footprint) flag(3,ref)
      if (!component.pinInfoMap) throw Error('缺少引脚映射 '+ref)
      const pins = new Map()
      for (const [key,pin] of Object.entries(component.pinInfoMap)) {
        const number = String(pin.number || key)
        if (pins.has(number)) throw Error('同号多引脚需人工确认 '+ref)
        pins.set(number,String(pin.net || '').trim())
      }
      map.set(ref,{pins,footprint:p.Footprint})
    }
    return map
  }
  const a=indexNetlist(sch,'SCH'), b=indexNetlist(pcb,'PCB')
  if (!a.size || !b.size) throw Error('网表为空或没有可比较的器件')
  const nets=new Map()
  for (const [ref,c] of a) {
    const other=b.get(ref)
    if (!other) flag(6,ref)
    else if (other.footprint!==c.footprint) flag(10,ref)
    for (const [num,net] of c.pins) {
      const id=ref+'.'+num
      if (!net) flag(4,id)
      else nets.set(net,(nets.get(net)||0)+1)
      if (!other) continue
      if (!other.pins.has(num)) flag(8,id)
      else if (other.pins.get(num)!==net) flag(9,id+' '+net+' → '+other.pins.get(num))
    }
    if (other) for (const num of other.pins.keys()) if (!c.pins.has(num)) flag(8,ref+'.'+num)
  }
  for (const [net,n] of nets) if (n===1) flag(5,net)
  for (const ref of b.keys()) if (!a.has(ref)) flag(7,ref)
  for (const d of violations(schDrc)) flag(1,d?.ruleName||d?.name||d)
  for (const d of violations(pcbDrc)) {
    flag(11,d?.ruleName||d?.errorType||d)
    if (d?.errorType==='Netlist Error') flag(12,'请在导入变更中核对')
  }
  const centers=new Map(), widths=new Map(), ends=new Map()
  for (const [ref,layer,x,y] of parts) {
    const key=JSON.stringify([layer,x,y])
    if (centers.has(key)) flag(13,centers.get(key)+' / '+ref)
    else centers.set(key,ref)
  }
  for (const [net,layer,x,y,u,v,w] of lines) {
    if (!net || !(layer===1 || layer===2 || (layer>=15 && layer<=44))) continue
    stats[14]++
    const group=JSON.stringify([net,layer])
    if (!widths.has(group)) widths.set(group,new Set())
    widths.get(group).add(w)
    if (x===u && y===v) {flag(15,net);continue}
    for (const [px,py,dx,dy] of [[x,y,u-x,v-y],[u,v,x-u,y-v]]) {
      const key=JSON.stringify([group,px,py])
      if (!ends.has(key)) ends.set(key,[])
      ends.get(key).push([dx,dy,net])
    }
  }
  for (const vectors of ends.values()) {
    if (vectors.length!==2) continue
    const [[x,y,net],[u,v]]=vectors
    if (Math.abs(x*u+y*v)<1e-8*Math.hypot(x,y)*Math.hypot(u,v)) flag(16,net)
  }
  for (const [key,set] of widths) if (set.size>1) flag(17,JSON.parse(key)[0])
  const details = [...examples].sort(([a],[b])=>a-b).map(([i,s])=>auditLabels[i]+' '+stats[i]+' · '+s)
  return {stats,details}
}

async function collectDesign() {
  const ui=eda.dmt_EditorControl
  const current=()=>eda.dmt_SelectControl.getCurrentDocumentInfo()
  const start=await current()
  const pcb=(await eda.dmt_Pcb.getAllPcbsInfo()).find(p=>p.uuid===start?.uuid)
  if (!pcb) throw Error('请切换至 PCB 标签')
  const candidates=(await eda.dmt_Schematic.getAllSchematicsInfo()).filter(s=>
    s.parentProjectUuid===pcb.parentProjectUuid && s.parentBoardName===pcb.parentBoardName)
  if (candidates.length!==1 || !candidates[0].page?.length) throw Error('未找到唯一同板原理图')
  const page=candidates[0].page[0]
  const board=JSON.parse(await eda.pcb_Net.getNetlist())
  const parts=(await eda.pcb_PrimitiveComponent.getAll()).map(c=>[
    c.getState_Designator(),c.getState_Layer(),c.getState_X(),c.getState_Y()])
  const lines=(await eda.pcb_PrimitiveLine.getAll()).map(l=>[l.getState_Net(),l.getState_Layer(),
    l.getState_StartX(),l.getState_StartY(),l.getState_EndX(),l.getState_EndY(),l.getState_LineWidth()])
  const rules=await eda.pcb_Drc.check(true,false,true)
  if ((await current())?.uuid!==pcb.uuid) throw Error('检查期间请勿切换标签')
  try {
    const tab=await ui.openDocument(page.uuid)
    if (!tab || !await ui.waitForDocumentReady(tab,20000) || (await current())?.uuid!==page.uuid)
      throw Error('原理图未就绪')
    const sch=JSON.parse(await eda.sch_Netlist.getNetlist())
    const checks=await eda.sch_Drc.check(true,false,true)
    if ((await current())?.uuid!==page.uuid || (sch.projectId && board.projectId && sch.projectId!==board.projectId))
      throw Error('工程或标签已变化，请重试')
    return designAudit(sch,board,checks,rules,parts,lines)
  } finally {
    if ((await current())?.uuid===page.uuid) await ui.activateDocument(start.tabId)
  }
}

async function displayDesign(ai) {
  let text
  try {
    const {stats,details}=await collectDesign()
    text=['器件 '+stats[0]+' · 直线段 '+stats[14]+' · 原理图 DRC '+stats[1]+' · PCB DRC '+stats[11],
      ...details,'仅列每类首例。单引脚、直角及变宽为复核提示。'].join('\n')
    if (ai) {
      try {
        const r=await eda.sys_ClientUrl.request('http://127.0.0.1:48731/review','POST',
          'M1-PCB/1 '+JSON.stringify(stats),{headers:{'X-M1-Review':'1'}})
        const answer=await r.text()
        if (r.status!==200 || !answer.trim()) throw Error()
        text+='\nAI 建议（需人工核实）\n'+answer.slice(0,900)
      } catch { text+='\nAI 不可用，请检查服务、权限或稍后重试。' }
    }
  } catch(e) {text='审查未完成：'+String(e.message||e).slice(0,160)}
  return eda.sys_Dialog.showInformationMessage(text.replace(/[<>]/g,c=>c==='<'?'＜':'＞'),'M1 设计审查','关闭')
}

if (typeof module !== 'undefined') module.exports={auditLabels,designAudit}
