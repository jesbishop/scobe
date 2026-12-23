export function shadowQuickEdits(request: string, readColor: (text: string) => string | undefined | null): Array<{ id: string; value?: number | string; request?: string }> {
  if (!/\b(?:drop[ -]?)?shadow\b/i.test(request)) return []
  const edits: Array<{ id: string; value?: number | string; request?: string }> = []
  const number = '(-?(?:\\d+(?:\\.\\d+)?|\\.\\d+))'
  const fields: Array<[string, string, number, number]> = [
    ['shadow_offset_x', '(?:x(?:[ -]offset)?|offset[ -]x|horizontal(?:[ -]offset)?)', -400, 400],
    ['shadow_offset_y', '(?:y(?:[ -]offset)?|offset[ -]y|vertical(?:[ -]offset)?|distance)', -400, 400],
    ['shadow_blur', '(?:blur(?:[ -]radius)?|radius)', 0, 400],
    ['shadow_spread', 'spread', -200, 200],
    ['shadow_opacity', '(?:opacity|strength)', 0, 1]
  ]
  // Relative changes use the existing resolver and current value instead.

  for (const [id, label, min, max] of fields) {
    const match = request.match(new RegExp(`\\b${label}\\b\\s*(?:to|of|is|by|=|:)?\\s*${number}\\s*(%)?`, 'i'))
    if (!match) continue
    const before=request.slice(0,match.index)
    const verbs=[...before.matchAll(/\b(increase|decrease|reduce|raise|lower)\b/gi)]
    const relative=verbs.at(-1)?.[1]
    if(relative && !/\bto\s*-?\d/i.test(match[0])) {
      const fields:Record<string,string>={shadow_offset_x:'x',shadow_offset_y:'y',shadow_blur:'blur',shadow_spread:'spread',shadow_opacity:'opacity'}
      edits.push({id,request:relative+' '+(/\binner\b/i.test(request)?'inner shadow':'drop shadow')+' '+fields[id]+' by '+match[1]+(match[2]?'%':'')})
      continue
    }
    let value = Number(match[1])
    if (id === 'shadow_opacity' && (match[2] || value > 1)) value /= 100
    edits.push({ id, value: Math.min(max, Math.max(min, value)) })
  }
  const color = readColor(request)
  if (color) edits.push({ id: 'shadow_color', value: color })
  return edits
}
