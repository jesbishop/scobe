import type { ShaderKind, ShaderPaint } from './paint'

/** Serializable shader fill carried through repository Build patches. */
export type RepositoryShaderSpec = {
  shader: ShaderKind
  colors: string[]
  colorBack?: string
  colorFront?: string
  colorMid?: string
  colorInner?: string
  colorGlow?: string
  colorGap?: string
  colorFill?: string
  colorStroke?: string
  opacity: number
  speed?: number
  params: Record<string, number>
  options?: Record<string, string>
  /** Optional shape/image data URL for heatmap / liquid-metal / gem-smoke. */
  image?: string
}

export function serializeRepositoryShader(paint: ShaderPaint): RepositoryShaderSpec {
  return {
    shader: paint.shader,
    colors: [...(paint.colors || [])],
    colorBack: paint.colorBack,
    colorFront: paint.colorFront,
    colorMid: paint.colorMid,
    colorInner: paint.colorInner,
    colorGlow: paint.colorGlow,
    colorGap: paint.colorGap,
    colorFill: paint.colorFill,
    colorStroke: paint.colorStroke,
    opacity: paint.opacity ?? 1,
    speed: paint.speed,
    params: { ...(paint.params || {}) },
    options: paint.options ? { ...paint.options } : undefined,
    image: paint.image
  }
}

export function repositoryShadersEqual(a?: RepositoryShaderSpec | null, b?: RepositoryShaderSpec | null) {
  if (!a && !b) return true
  if (!a || !b) return false
  return JSON.stringify(a) === JSON.stringify(b)
}

export function visibleShaderPaint(fills?: Array<{ type: string; visible?: boolean }> | null): ShaderPaint | undefined {
  if (!fills?.length) return undefined
  const paint = fills.find((item) => item.type === 'shader' && item.visible !== false)
  return paint as ShaderPaint | undefined
}
