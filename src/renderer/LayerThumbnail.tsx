import { memo, useEffect, useRef, useState } from 'react'
import { childIndexOf } from '../shared/layoutEngine'
import type { DesignNode } from '../shared/types'
import { nodeToSvg } from './exportNode'

const cache = new WeakMap<DesignNode, { descendants: DesignNode[]; src: string }>()
const callbacks = new WeakMap<Element, () => void>()
let observer: IntersectionObserver | undefined

function watchThumbnail(element: Element, show: () => void) {
  if (typeof IntersectionObserver === 'undefined') {
    show()
    return () => {}
  }
  observer ??= new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue
      observer?.unobserve(entry.target)
      callbacks.get(entry.target)?.()
      callbacks.delete(entry.target)
    }
  }, { rootMargin: '120px' })
  callbacks.set(element, show)
  observer.observe(element)
  return () => {
    observer?.unobserve(element)
    callbacks.delete(element)
  }
}

function thumbnailSource(node: DesignNode, nodes: DesignNode[], complete = false) {
  const descendants: DesignNode[] = []
  if (node.type === 'frame' || node.type === 'section') {
    const children = childIndexOf(nodes)
    const seen = new Set([node.id])
    const stack = [...(children.get(node.id) || [])].reverse()
    // Sidebar previews must never export an entire imported application.
    while (stack.length && (complete || descendants.length < 200)) {
      const child = stack.pop()!
      if (seen.has(child.id)) continue
      seen.add(child.id)
      descendants.push(child)
      const nested = children.get(child.id) || []
      for (let i = nested.length - 1; i >= 0; i--) stack.push(nested[i])
    }
  }
  const cached = cache.get(node)
  if (cached && cached.descendants.length === descendants.length &&
    descendants.every((child, index) => child === cached.descendants[index])) return cached.src
  const src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(nodeToSvg(node, descendants))
  cache.set(node, { descendants, src })
  return src
}

/** Generate previews only when the user scrolls near them. */
export const LayerThumbnail = memo(function LayerThumbnail({ node, nodes, complete = false }: { node: DesignNode; nodes: DesignNode[]; complete?: boolean }) {
  const target = useRef<HTMLSpanElement>(null)
  const [nearViewport, setNearViewport] = useState(false)
  useEffect(() => {
    if (!target.current || nearViewport) return
    return watchThumbnail(target.current, () => setNearViewport(true))
  }, [nearViewport])
  const [src, setSrc] = useState('')
  useEffect(() => {
    if (!nearViewport) return
    // Export after input and paint, never in React's render path.
    const task = window.requestIdleCallback(() => {
      try { setSrc(thumbnailSource(node, nodes, complete)) } catch { setSrc('') }
    })
    return () => window.cancelIdleCallback(task)
  }, [node, nodes, nearViewport, complete])
  return <span ref={target} className="layer-thumbnail" aria-hidden="true">{src && <img src={src} alt="" draggable={false} loading="lazy" />}</span>
})

