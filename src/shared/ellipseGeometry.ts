import type { DesignNode } from './types'

export function hasEllipseArc(node: Pick<DesignNode,'arcSweep'|'arcInnerRadius'>): boolean {
  return (node.arcSweep ?? 360) < 359.99 || (node.arcInnerRadius ?? 0) > 0
}

/** Once an arc is initialized, keep its inspector controls available at 100% sweep too. */
export function ellipseArcInitialized(node: Pick<DesignNode,'arcStart'|'arcSweep'|'arcInnerRadius'>): boolean {
  return hasEllipseArc(node) || node.arcStart !== undefined || node.arcSweep !== undefined || node.arcInnerRadius !== undefined
}

export function ellipseOutline(node: DesignNode, width: number, height: number): {d:string;evenOdd:boolean} {
    const sweep = Math.max(0.1, Math.min(360, node.arcSweep ?? 360))
    const start = (node.arcStart || 0) * Math.PI / 180
    const end = start + sweep * Math.PI / 180
    const point = (angle: number, ratio = 1) => ({ x: width / 2 + Math.cos(angle) * width / 2 * ratio, y: height / 2 + Math.sin(angle) * height / 2 * ratio })
    const a = point(start), b = point(end), inner = Math.max(0, Math.min(.99, node.arcInnerRadius || 0))
    const ia = point(start, inner), ib = point(end, inner)
    const fullEnd = point(start + Math.PI)
    const outer = sweep >= 359.99 ? 'M'+a.x+' '+a.y+' A'+width/2+' '+height/2+' 0 1 1 '+fullEnd.x+' '+fullEnd.y+' A'+width/2+' '+height/2+' 0 1 1 '+a.x+' '+a.y : 'M'+a.x+' '+a.y+' A'+width/2+' '+height/2+' 0 '+(sweep > 180 ? 1 : 0)+' 1 '+b.x+' '+b.y
    const innerPath = inner ? (sweep >= 359.99 ? ' M'+ia.x+' '+ia.y+' A'+width/2*inner+' '+height/2*inner+' 0 1 0 '+point(start+Math.PI, inner).x+' '+point(start+Math.PI, inner).y+' A'+width/2*inner+' '+height/2*inner+' 0 1 0 '+ia.x+' '+ia.y : ' L'+ib.x+' '+ib.y+' A'+width/2*inner+' '+height/2*inner+' 0 '+(sweep > 180 ? 1 : 0)+' 0 '+ia.x+' '+ia.y) : sweep >= 359.99 ? '' : ' L'+width/2+' '+height/2
    return { d: outer + innerPath + ' Z', evenOdd: true }
}
