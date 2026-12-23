type PreviousEffectEdit = {properties:string[];request:string}
/** Normalize dictated effect fields only when an effect context is explicit or remembered. */
export function normalizeEffectSpeech(request:string,last?:PreviousEffectEdit,defaultKind:'drop'|'inner'='drop'):string|null {
  const explicit=/\b(?:shadows?|effects?)\b/i.test(request)
  const previous=Boolean(last?.properties.some(id=>id.startsWith('shadow_')||id==='drop_shadow'||id==='inner_shadow'))
  const short=/^\s*(?:please\s+)?(?:(?:set|change|adjust|increase|decrease|reduce|raise|lower|make)\s+)?(?:(?:the|its)\s+)?(?:x|y|ex|why|horizontal|vertical|offset|blur|spread|opacity|strength|colou?r|distance)\b/i.test(request)
  if(!explicit&&(!previous||!short||/\b(?:shape|frame|layer|object|element|position|coordinate)s?\b/i.test(request)))return null
  const inner=/\binner\b/i.test(request)||(!/\bdrop[ -]?shadow\b/i.test(request)&&((previous&&/\binner\b/i.test(last?.request||''))||defaultKind==='inner'))
  const kind=inner?'inner shadow':'drop shadow'
  let text=request.replace(/\bdrop[ -]?shadows?\b/gi,'drop shadow').replace(/\beffects?\b/gi,kind)
  if(!/\bshadow\b/i.test(text))text=kind+' '+text
  text=text.replace(/\bex(?=\s+(?:offset|to|is|by|minus|negative|[=:\d-]))/gi,'x').replace(/\bwhy(?=\s+(?:offset|to|is|by|minus|negative|[=:\d-]))/gi,'y')
  const ones:Record<string,number>={zero:0,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19}
  const tens:Record<string,number>={twenty:20,thirty:30,forty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90}
  text=text.replace(/\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[ -]+(one|two|three|four|five|six|seven|eight|nine))?\b/gi,(_m,t,o)=>String(tens[t.toLowerCase()]+(o?ones[o.toLowerCase()]:0)))
  text=text.replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen)\b/gi,m=>String(ones[m.toLowerCase()]))
  text=text.replace(/\b(?:minus|negative)\s+(\d+(?:\.\d+)?)/gi,'-$1').replace(/\bper\s+cent\b/gi,'percent')
  return text
}
