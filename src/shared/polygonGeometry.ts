export function roundedPolygonPath(points: string, radius: number): string {
  const vertices = points.split(' ').map(pair => { const [x,y]=pair.split(',').map(Number); return {x,y} })
  if (!vertices.length) return ''
  if (radius <= 0) return 'M'+vertices.map(p=>p.x+' '+p.y).join(' L')+' Z'
  const corners = vertices.map((p,i) => {
    const previous=vertices[(i+vertices.length-1)%vertices.length], next=vertices[(i+1)%vertices.length]
    const a=Math.hypot(previous.x-p.x,previous.y-p.y), b=Math.hypot(next.x-p.x,next.y-p.y)
    const cosine=Math.max(-1,Math.min(1,((previous.x-p.x)*(next.x-p.x)+(previous.y-p.y)*(next.y-p.y))/Math.max(.001,a*b)))
    const trim=Math.min(a*.49,b*.49,radius/Math.max(.01,Math.tan(Math.acos(cosine)/2)))
    return {p,start:{x:p.x+(previous.x-p.x)*trim/Math.max(.001,a),y:p.y+(previous.y-p.y)*trim/Math.max(.001,a)},end:{x:p.x+(next.x-p.x)*trim/Math.max(.001,b),y:p.y+(next.y-p.y)*trim/Math.max(.001,b)}}
  })
  return 'M'+corners[0].start.x+' '+corners[0].start.y+corners.map(c=>' L'+c.start.x+' '+c.start.y+' Q'+c.p.x+' '+c.p.y+' '+c.end.x+' '+c.end.y).join('')+' Z'
}

export function polygonPoints(width: number, height: number, count: number): string {
  const sides = Math.max(3, Math.min(60, Math.round(count)))
  const points = Array.from({length:sides}, (_,index) => {
    const angle = -Math.PI/2 + index*Math.PI*2/sides
    return { x:Math.cos(angle), y:Math.sin(angle) }
  })
  const minX=Math.min(...points.map(p=>p.x)), maxX=Math.max(...points.map(p=>p.x))
  const minY=Math.min(...points.map(p=>p.y)), maxY=Math.max(...points.map(p=>p.y))
  return points.map(p => ((p.x-minX)/(maxX-minX)*width)+','+((p.y-minY)/(maxY-minY)*height)).join(' ')
}

export function starPoints(width: number, height: number, spikes = 5, ratio = .382): string {
  const cx = width / 2
  const cy = height / 2
  const outer = Math.min(width, height) / 2
  spikes = Math.max(3, Math.min(60, Math.round(spikes)))
  const inner = outer * Math.max(.01, Math.min(.99, ratio))
  const points: string[] = []
  for (let i = 0; i < spikes * 2; i++) {
    const radius = i % 2 === 0 ? outer : inner
    const angle = -Math.PI / 2 + (i * Math.PI) / spikes
    points.push(`${cx + Math.cos(angle) * radius * width / Math.min(width,height)},${cy + Math.sin(angle) * radius * height / Math.min(width,height)}`)
  }
  return points.join(' ')
}

