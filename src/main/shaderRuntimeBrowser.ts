/**
 * Browser entry for repository Build: mounts Paper shaders onto page elements.
 * Bundled to an IIFE (window.ScobeShaderRuntime) and loaded by the design runtime.
 */
import {
  ShaderMount,
  getShaderColorFromString,
  defaultObjectSizing,
  ShaderFitOptions,
  meshGradientFragmentShader,
  staticMeshGradientFragmentShader,
  staticRadialGradientFragmentShader,
  grainGradientFragmentShader,
  GrainGradientShapes,
  dotOrbitFragmentShader,
  dotGridFragmentShader,
  DotGridShapes,
  metaballsFragmentShader,
  wavesFragmentShader,
  simplexNoiseFragmentShader,
  perlinNoiseFragmentShader,
  neuroNoiseFragmentShader,
  voronoiFragmentShader,
  warpFragmentShader,
  WarpPatterns,
  swirlFragmentShader,
  spiralFragmentShader,
  godRaysFragmentShader,
  smokeRingFragmentShader,
  ditheringFragmentShader,
  DitheringShapes,
  DitheringTypes,
  colorPanelsFragmentShader,
  pulsingBorderFragmentShader,
  gemSmokeFragmentShader,
  paperTextureFragmentShader,
  heatmapFragmentShader,
  liquidMetalFragmentShader,
  LiquidMetalShapes,
  GemSmokeShapes
} from '@paper-design/shaders'
import type { RepositoryShaderSpec } from '../shared/repositoryShader'

type MountRecord = { host: HTMLElement; mount: ShaderMount }

declare global {
  interface Window {
    ScobeShaderRuntime?: {
      apply: (patches: Array<{ selector: string; pathname?: string; shader?: RepositoryShaderSpec | null }>) => void
      dispose: () => void
    }
  }
}

const HOST_ATTR = 'data-scobe-shader-host'
const mounts = new Map<string, MountRecord>()

function sizing(paint: RepositoryShaderSpec) {
  const p = paint.params || {}
  return {
    u_fit: ShaderFitOptions[(paint.options?.fit as keyof typeof ShaderFitOptions) || defaultObjectSizing.fit] ?? ShaderFitOptions.contain,
    u_scale: p.scale ?? defaultObjectSizing.scale,
    u_rotation: p.rotation ?? defaultObjectSizing.rotation,
    u_offsetX: p.offsetX ?? defaultObjectSizing.offsetX,
    u_offsetY: p.offsetY ?? defaultObjectSizing.offsetY,
    u_originX: defaultObjectSizing.originX,
    u_originY: defaultObjectSizing.originY,
    u_worldWidth: defaultObjectSizing.worldWidth,
    u_worldHeight: defaultObjectSizing.worldHeight
  }
}

function colors(list: string[] | undefined) {
  return (list || []).map((c) => getShaderColorFromString(c))
}

function opt(paint: RepositoryShaderSpec, key: string, fallback: string) {
  return paint.options?.[key] || fallback
}

function num(paint: RepositoryShaderSpec, key: string, fallback: number) {
  const value = paint.params?.[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function enumIndex(map: Record<string, number>, key: string, fallback: string) {
  return map[key] ?? map[fallback] ?? 0
}

function fragmentAndUniforms(paint: RepositoryShaderSpec): { fragment: string; uniforms: Record<string, unknown>; speed: number } | null {
  const c = colors(paint.colors)
  const back = getShaderColorFromString(paint.colorBack || '#000000')
  const c0 = c[0] || getShaderColorFromString('#5100ff')
  const c1 = c[1] || getShaderColorFromString('#00ff80')
  const c2 = c[2] || getShaderColorFromString('#ffcc00')
  const size = sizing(paint)
  const speed = paint.speed ?? 1

  switch (paint.shader) {
    case 'mesh-gradient':
      return {
        fragment: meshGradientFragmentShader,
        speed,
        uniforms: {
          ...size,
          u_colors: c,
          u_colorsCount: c.length,
          u_distortion: num(paint, 'distortion', 0.8),
          u_swirl: num(paint, 'swirl', 0.5),
          u_grainMixer: num(paint, 'grainMixer', 0),
          u_grainOverlay: num(paint, 'grainOverlay', 0)
        }
      }
    case 'static-mesh-gradient':
      return {
        fragment: staticMeshGradientFragmentShader,
        speed: 0,
        uniforms: {
          ...size,
          u_colors: c,
          u_colorsCount: c.length,
          u_positions: Math.max(1, Math.round(num(paint, 'positions', 2))),
          u_waveX: num(paint, 'waveX', 1),
          u_waveXShift: num(paint, 'waveXShift', 0.6),
          u_waveY: num(paint, 'waveY', 1),
          u_waveYShift: num(paint, 'waveYShift', 0.21),
          u_mixing: num(paint, 'mixing', 0.93),
          u_grainMixer: num(paint, 'grainMixer', 0),
          u_grainOverlay: num(paint, 'grainOverlay', 0)
        }
      }
    case 'static-radial-gradient':
      return {
        fragment: staticRadialGradientFragmentShader,
        speed: 0,
        uniforms: {
          ...size,
          u_colors: c,
          u_colorsCount: c.length,
          u_colorBack: back,
          u_radius: num(paint, 'radius', 0.8),
          u_focalDistance: num(paint, 'focalDistance', 0.99),
          u_focalAngle: num(paint, 'focalAngle', 0),
          u_falloff: num(paint, 'falloff', 0.24),
          u_mixing: num(paint, 'mixing', 0.5),
          u_distortion: num(paint, 'distortion', 0),
          u_distortionShift: num(paint, 'distortionShift', 0),
          u_distortionFreq: num(paint, 'distortionFreq', 8),
          u_grainMixer: num(paint, 'grainMixer', 0),
          u_grainOverlay: num(paint, 'grainOverlay', 0)
        }
      }
    case 'grain-gradient':
      return {
        fragment: grainGradientFragmentShader,
        speed,
        uniforms: {
          ...size,
          u_colors: c,
          u_colorsCount: c.length,
          u_colorBack: back,
          u_softness: num(paint, 'softness', 0.5),
          u_intensity: num(paint, 'intensity', 0.5),
          u_noise: num(paint, 'noise', 0.25),
          u_shape: enumIndex(GrainGradientShapes, opt(paint, 'shape', 'corners'), 'corners')
        }
      }
    case 'dot-orbit':
      return {
        fragment: dotOrbitFragmentShader,
        speed,
        uniforms: {
          ...size,
          u_colors: c,
          u_colorsCount: c.length,
          u_colorBack: back,
          u_size: num(paint, 'size', 0.4),
          u_sizeRange: num(paint, 'sizeRange', 0),
          u_spreading: num(paint, 'spreading', 0.5),
          u_stepsPerColor: Math.max(1, Math.round(num(paint, 'stepsPerColor', 1)))
        }
      }
    case 'dot-grid':
      return {
        fragment: dotGridFragmentShader,
        speed: 0,
        uniforms: {
          ...size,
          u_colorBack: back,
          u_colorFill: c0,
          u_colorStroke: c1,
          u_size: Math.max(1, num(paint, 'size', 2)),
          u_gapX: Math.max(2, num(paint, 'gapX', 32)),
          u_gapY: Math.max(2, num(paint, 'gapY', 32)),
          u_strokeWidth: num(paint, 'strokeWidth', 0),
          u_sizeRange: num(paint, 'sizeRange', 0),
          u_opacityRange: num(paint, 'opacityRange', 0),
          u_shape: enumIndex(DotGridShapes, opt(paint, 'shape', 'circle'), 'circle')
        }
      }
    case 'metaballs':
      return {
        fragment: metaballsFragmentShader,
        speed,
        uniforms: {
          ...size,
          u_colors: c,
          u_colorsCount: c.length,
          u_colorBack: back,
          u_count: Math.max(1, Math.round(num(paint, 'count', 10))),
          u_size: num(paint, 'size', 0.83)
        }
      }
    case 'waves':
      return {
        fragment: wavesFragmentShader,
        speed: 0,
        uniforms: {
          ...size,
          u_colorFront: paint.colorFront ? getShaderColorFromString(paint.colorFront) : c0,
          u_colorBack: paint.colorBack ? back : c1,
          u_shape: num(paint, 'shape', 1),
          u_frequency: num(paint, 'frequency', 0.5),
          u_amplitude: num(paint, 'amplitude', 0.45),
          u_softness: num(paint, 'softness', 0.3),
          u_spacing: num(paint, 'spacing', 0.5),
          u_proportion: num(paint, 'proportion', 0.5)
        }
      }
    case 'simplex-noise':
      return {
        fragment: simplexNoiseFragmentShader,
        speed,
        uniforms: {
          ...size,
          u_colors: c,
          u_colorsCount: c.length,
          u_softness: num(paint, 'softness', 0.4),
          u_stepsPerColor: Math.max(1, Math.round(num(paint, 'stepsPerColor', 1)))
        }
      }
    case 'perlin-noise':
      return {
        fragment: perlinNoiseFragmentShader,
        speed,
        uniforms: {
          ...size,
          u_colorBack: back,
          u_colorFront: c0,
          u_proportion: num(paint, 'proportion', 0.35),
          u_softness: num(paint, 'softness', 0.1),
          u_octaveCount: Math.max(1, Math.round(num(paint, 'octaveCount', 2))),
          u_persistence: num(paint, 'persistence', 1),
          u_lacunarity: num(paint, 'lacunarity', 2)
        }
      }
    case 'neuro-noise':
      return {
        fragment: neuroNoiseFragmentShader,
        speed,
        uniforms: {
          ...size,
          u_colorFront: c0,
          u_colorMid: paint.colorMid ? getShaderColorFromString(paint.colorMid) : c1,
          u_colorBack: paint.colorBack ? back : c2,
          u_brightness: num(paint, 'brightness', 0.7),
          u_contrast: num(paint, 'contrast', 0.5)
        }
      }
    case 'voronoi':
      return {
        fragment: voronoiFragmentShader,
        speed,
        uniforms: {
          ...size,
          u_colors: c,
          u_colorsCount: c.length,
          u_colorGlow: getShaderColorFromString(paint.colorGlow || paint.options?.colorGlow || '#ffffff'),
          u_colorGap: getShaderColorFromString(paint.colorGap || paint.options?.colorGap || '#2e0000'),
          u_stepsPerColor: Math.max(1, Math.round(num(paint, 'stepsPerColor', 2))),
          u_distortion: num(paint, 'distortion', 0.4),
          u_gap: num(paint, 'gap', 0.04),
          u_glow: num(paint, 'glow', 0)
        }
      }
    case 'warp':
      return {
        fragment: warpFragmentShader,
        speed,
        uniforms: {
          ...size,
          u_colors: c,
          u_colorsCount: c.length,
          u_proportion: num(paint, 'proportion', 0.45),
          u_softness: num(paint, 'softness', 1),
          u_distortion: num(paint, 'distortion', 0.25),
          u_swirl: num(paint, 'swirl', 0.8),
          u_swirlIterations: Math.max(0, Math.round(num(paint, 'swirlIterations', 10))),
          u_shapeScale: num(paint, 'shapeScale', 0.1),
          u_shape: enumIndex(WarpPatterns, opt(paint, 'shape', 'checks'), 'checks')
        }
      }
    case 'swirl':
      return {
        fragment: swirlFragmentShader,
        speed,
        uniforms: {
          ...size,
          u_colors: c,
          u_colorsCount: c.length,
          u_colorBack: back,
          u_bandCount: Math.max(0, Math.round(num(paint, 'bandCount', 6))),
          u_twist: num(paint, 'twist', 0.6),
          u_center: num(paint, 'center', 0),
          u_proportion: num(paint, 'proportion', 0.5),
          u_softness: num(paint, 'softness', 0.4),
          u_noise: num(paint, 'noise', 0),
          u_noiseFrequency: num(paint, 'noiseFrequency', 0)
        }
      }
    case 'spiral':
      return {
        fragment: spiralFragmentShader,
        speed,
        uniforms: {
          ...size,
          u_colorBack: back,
          u_colorFront: c0,
          u_density: num(paint, 'density', 1),
          u_distortion: num(paint, 'distortion', 0),
          u_strokeWidth: num(paint, 'strokeWidth', 0.5),
          u_strokeTaper: num(paint, 'strokeTaper', 0),
          u_strokeCap: num(paint, 'strokeCap', 0),
          u_noise: num(paint, 'noise', 0),
          u_noiseFrequency: num(paint, 'noiseFrequency', 0),
          u_softness: num(paint, 'softness', 0)
        }
      }
    case 'god-rays':
      return {
        fragment: godRaysFragmentShader,
        speed,
        uniforms: {
          ...size,
          u_colors: c,
          u_colorsCount: c.length,
          u_colorBack: back,
          u_colorBloom: getShaderColorFromString(paint.options?.colorBloom || '#ffffff'),
          u_density: num(paint, 'density', 0.5),
          u_spotty: num(paint, 'spotty', 0.3),
          u_midSize: num(paint, 'midSize', 0.4),
          u_midIntensity: num(paint, 'midIntensity', 0.5),
          u_intensity: num(paint, 'intensity', 0.7),
          u_bloom: num(paint, 'bloom', 0.3)
        }
      }
    case 'smoke-ring':
      return {
        fragment: smokeRingFragmentShader,
        speed,
        uniforms: {
          ...size,
          u_colors: c,
          u_colorsCount: c.length,
          u_colorBack: back,
          u_thickness: num(paint, 'thickness', 0.45),
          u_radius: num(paint, 'radius', 0.55),
          u_innerShape: num(paint, 'innerShape', 1),
          u_noiseScale: num(paint, 'noiseScale', 0.5),
          u_noiseIterations: Math.max(1, Math.round(num(paint, 'noiseIterations', 4)))
        }
      }
    case 'dithering':
      return {
        fragment: ditheringFragmentShader,
        speed,
        uniforms: {
          ...size,
          u_colorBack: back,
          u_colorFront: c0,
          u_size: Math.max(0.5, num(paint, 'size', 2)),
          u_shape: enumIndex(DitheringShapes, opt(paint, 'shape', 'sphere'), 'sphere'),
          u_type: enumIndex(DitheringTypes, opt(paint, 'type', '4x4'), '4x4')
        }
      }
    case 'color-panels':
      return {
        fragment: colorPanelsFragmentShader,
        speed,
        uniforms: {
          ...size,
          u_colors: c,
          u_colorsCount: c.length,
          u_colorBack: back,
          u_angle1: num(paint, 'angle1', 0),
          u_angle2: num(paint, 'angle2', 0),
          u_length: num(paint, 'length', 1.1),
          u_blur: num(paint, 'blur', 0.25),
          u_fadeIn: num(paint, 'fadeIn', 1),
          u_fadeOut: num(paint, 'fadeOut', 0.3),
          u_gradient: num(paint, 'gradient', 0.5),
          u_density: num(paint, 'density', 3)
        }
      }
    case 'pulsing-border':
      return {
        fragment: pulsingBorderFragmentShader,
        speed,
        uniforms: {
          ...size,
          u_colors: c,
          u_colorsCount: c.length,
          u_colorBack: back,
          u_roundness: num(paint, 'roundness', 0.25),
          u_thickness: num(paint, 'thickness', 0.1),
          u_softness: num(paint, 'softness', 0.75),
          u_intensity: num(paint, 'intensity', 0.2),
          u_bloom: num(paint, 'bloom', 0.25),
          u_spots: Math.max(1, Math.round(num(paint, 'spots', 4))),
          u_spotSize: num(paint, 'spotSize', 0.5),
          u_pulse: num(paint, 'pulse', 0.25),
          u_smoke: num(paint, 'smoke', 0.3),
          u_smokeSize: num(paint, 'smokeSize', 0.5),
          u_margin: num(paint, 'margin', 0)
        }
      }
    case 'paper-texture':
      return {
        fragment: paperTextureFragmentShader,
        speed: 0,
        uniforms: {
          ...size,
          u_colorFront: c0,
          u_colorBack: paint.colorBack ? back : c1,
          u_fiber: num(paint, 'fiber', 0.5),
          u_fiberSize: num(paint, 'fiberSize', 0.5),
          u_crumples: num(paint, 'crumples', 0.35),
          u_crumpleSize: num(paint, 'crumpleSize', 0.5),
          u_contrast: num(paint, 'contrast', 0.4),
          u_roughness: num(paint, 'roughness', 0.3),
          u_folds: num(paint, 'folds', 0.25),
          u_foldCount: Math.max(1, Math.round(num(paint, 'foldCount', 5))),
          u_fade: num(paint, 'fade', 0),
          u_drops: num(paint, 'drops', 0),
          u_seed: num(paint, 'seed', 0)
        }
      }
    case 'gem-smoke':
      return {
        fragment: gemSmokeFragmentShader,
        speed,
        uniforms: {
          ...size,
          u_colors: c,
          u_colorsCount: c.length,
          u_colorBack: back,
          u_colorInner: getShaderColorFromString(paint.colorInner || paint.options?.colorInner || '#fafaf5'),
          u_outerGlow: num(paint, 'outerGlow', 0.55),
          u_innerGlow: num(paint, 'innerGlow', 1),
          u_innerDistortion: num(paint, 'innerDistortion', 0.3),
          u_outerDistortion: num(paint, 'outerDistortion', 0.3),
          u_size: num(paint, 'size', 0.8),
          u_angle: num(paint, 'angle', 0),
          u_offset: num(paint, 'offset', 0),
          u_shape: enumIndex(GemSmokeShapes, opt(paint, 'shape', 'diamond'), 'diamond'),
          u_image: paint.image || ''
        }
      }
    case 'heatmap':
      return {
        fragment: heatmapFragmentShader,
        speed,
        uniforms: {
          ...size,
          u_colors: c,
          u_colorsCount: c.length,
          u_colorBack: back,
          u_image: paint.image || '',
          u_contour: num(paint, 'contour', 0.5),
          u_angle: num(paint, 'angle', 0),
          u_noise: num(paint, 'noise', 0),
          u_innerGlow: num(paint, 'innerGlow', 0.5),
          u_outerGlow: num(paint, 'outerGlow', 0.5)
        }
      }
    case 'liquid-metal':
      return {
        fragment: liquidMetalFragmentShader,
        speed,
        uniforms: {
          ...size,
          u_colorBack: back,
          u_colorTint: c0,
          u_image: paint.image || '',
          u_shape: enumIndex(LiquidMetalShapes, opt(paint, 'shape', 'diamond'), 'diamond'),
          u_repetition: num(paint, 'repetition', 2),
          u_softness: num(paint, 'softness', 0.1),
          u_shiftRed: num(paint, 'shiftRed', 0.3),
          u_shiftBlue: num(paint, 'shiftBlue', 0.3),
          u_distortion: num(paint, 'distortion', 0.07),
          u_contour: num(paint, 'contour', 0.4),
          u_angle: num(paint, 'angle', 70)
        }
      }
    default:
      return {
        fragment: meshGradientFragmentShader,
        speed,
        uniforms: {
          ...size,
          u_colors: c.length ? c : [c0, c1, c2],
          u_colorsCount: Math.max(c.length, 3),
          u_distortion: 0.8,
          u_swirl: 0.5,
          u_grainMixer: 0,
          u_grainOverlay: 0
        }
      }
  }
}

async function processUniforms(uniforms: Record<string, unknown>) {
  const out: Record<string, unknown> = {}
  await Promise.all(
    Object.entries(uniforms).map(async ([key, value]) => {
      if (typeof value !== 'string' || !value) {
        out[key] = value
        return
      }
      // Paper image uniforms are URLs / data URLs.
      if (!(value.startsWith('http') || value.startsWith('data:') || value.startsWith('/'))) {
        out[key] = value
        return
      }
      const img = await new Promise<HTMLImageElement | null>((resolve) => {
        const image = new Image()
        image.onload = () => resolve(image)
        image.onerror = () => resolve(null)
        image.src = value
      })
      out[key] = img || value
    })
  )
  return out
}

function ensureHost(el: HTMLElement) {
  const computed = getComputedStyle(el)
  if (computed.position === 'static') el.style.position = 'relative'
  let host = el.querySelector<HTMLElement>(`:scope > [${HOST_ATTR}]`)
  if (!host) {
    host = document.createElement('div')
    host.setAttribute(HOST_ATTR, '1')
    host.style.cssText =
      'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:0;overflow:hidden;border-radius:inherit;'
    el.insertBefore(host, el.firstChild)
  }
  return host
}

function disposeKey(key: string) {
  const record = mounts.get(key)
  if (!record) return
  try {
    record.mount.dispose()
  } catch {
    /* already gone */
  }
  record.host.remove()
  mounts.delete(key)
}

function disposeAll() {
  for (const key of [...mounts.keys()]) disposeKey(key)
}

async function mountOne(key: string, el: HTMLElement, paint: RepositoryShaderSpec) {
  const prepared = fragmentAndUniforms(paint)
  if (!prepared) return
  disposeKey(key)
  const host = ensureHost(el)
  host.style.opacity = String(paint.opacity ?? 1)
  const uniforms = await processUniforms(prepared.uniforms)
  const mount = new ShaderMount(host, prepared.fragment, uniforms as never, undefined, prepared.speed)
  mounts.set(key, { host, mount })
}

function apply(patches: Array<{ selector: string; pathname?: string; shader?: RepositoryShaderSpec | null }>) {
  const active = patches.filter((p) => p.pathname === undefined || p.pathname === location.pathname)
  const keep = new Set<string>()
  const jobs: Promise<void>[] = []
  for (const patch of active) {
    if (patch.shader === undefined) continue
    for (const [index, el] of Array.from(document.querySelectorAll(patch.selector)).entries()) {
      if (!(el instanceof HTMLElement)) continue
      const key = `${patch.pathname || ''}|${patch.selector}|${index}`
      if (patch.shader === null) {
        disposeKey(key)
        continue
      }
      keep.add(key)
      jobs.push(mountOne(key, el, patch.shader))
    }
  }
  for (const key of [...mounts.keys()]) if (!keep.has(key)) disposeKey(key)
  void Promise.all(jobs)
}

window.ScobeShaderRuntime = { apply, dispose: disposeAll }
export {}
