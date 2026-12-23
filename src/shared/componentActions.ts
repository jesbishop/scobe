import type { DesignNode } from './types'
import { resolveWorldRect } from './layoutEngine'

export function defineComponents(nodes: DesignNode[], ids: string[], systemId?: string): DesignNode[] {
  const selected = new Set(ids)
  const tag = systemId && systemId !== 'local' ? systemId : undefined
  return nodes.map((node) =>
    selected.has(node.id) && !node.componentDefinition && !node.componentInstance
      ? { ...node, componentDefinition: { id: crypto.randomUUID(), properties: [] }, ...(tag ? { systemId: tag } : {}) }
      : node
  )
}
export function codeLayerBesideSelection(text:string, roots:DesignNode[], nodes:DesignNode[], pageId:string, tailwind:boolean):DesignNode {
 const boxes=roots.map(node=>resolveWorldRect(node,nodes)),lines=text.split('\n')
 return {id:crypto.randomUUID(),type:'text',name:tailwind?'React · Tailwind':'React · CSS',pageId,x:Math.max(...boxes.map(box=>box.x+box.width))+32,y:Math.min(...boxes.map(box=>box.y)),width:Math.max(8,Math.ceil(Math.max(...lines.map(line=>line.length))*7.3)),height:Math.max(18,lines.length*18),text,fontFamily:'monospace',fontSize:12,fontWeight:400,lineHeight:18,fill:'#1A1A1A',textResize:'auto-width'}
}
