/** Parse comma-separated BOM records, including quoted newlines. */
function parseCSV(input) {
  const rows = []
  const separator = input.split(/\r?\n/, 1)[0].includes('\t') ? '\t' : ','
  let row = [], field = '', quoted = false, closed = false
  const data = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n') + '\n'
  for (let i = 0; i < data.length; i++) {
    const c = data[i]
    if (quoted) {
      if (c !== '"') field += c
      else if (data[i + 1] === '"') { field += '"'; i++ }
      else { quoted = false; closed = true }
    } else if (c === separator || c === '\n') {
      row.push(field.trim())
      field = ''
      closed = false
      if (c === '\n') {
        if (row.length > 1 || row[0]) rows.push(row)
        row = []
      }
    } else if (closed) throw Error('引号结束后存在多余字符')
    else if (c === '"' && !field) quoted = true
    else field += c
  }
  if (quoted) throw Error('CSV 引号未闭合')
  return rows
}

function inspectBOM(input) {
  const [header, ...rows] = parseCSV(input)
  if (!rows.length) throw Error('需要表头和至少一条物料记录')
  const column = names => {
    const matches = header.map((h,i) => names.includes(h.toLowerCase()) ? i : -1).filter(i => i >= 0)
    if (matches.length !== 1) throw Error('请保留唯一的列：' + names.join(' / '))
    return matches[0]
  }
  const ref = column(['位号','designator','designators','reference','refdes'])
  const qty = column(['数量','qty','quantity'])
  const pkg = column(['封装','footprint','package'])
  const seen = new Map(), issues = []
  rows.forEach((row, i) => {
    const report = message => issues.push('记录 ' + (i+1) + ' · ' + message)
    if (row.length !== header.length) return report('列数不符，请检查含逗号的位号是否加了双引号')
    const refs = row[ref].toUpperCase().split(/[,，;；\s]+/).filter(Boolean)
    if (!refs.length) report('缺少位号')
    for (const name of refs) {
      if (/[?-]/.test(name)) report('请核对或展开位号 ' + name)
      if (seen.has(name)) report(name + ' 重复，首次见记录 ' + seen.get(name))
      else seen.set(name, i+1)
    }
    if (!/^\d+$/.test(row[qty]) || Number(row[qty]) < 1) report('数量应为正整数')
    else if (Number(row[qty]) !== new Set(refs).size) report('数量与本条去重位号数不符')
    if (!row[pkg]) report('缺少封装')
  })
  return {records:rows.length, unique:seen.size, issues}
}
if (typeof module !== 'undefined') module.exports = {inspectBOM, parseCSV}
