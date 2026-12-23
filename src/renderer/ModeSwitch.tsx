import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Code2 } from 'lucide-react'
import { motion } from 'motion/react'
import { GestureIcon, NearMeIcon } from './lucideIcons'
import type { SwitchMode } from '../shared/types'
import { readDevMode, writeDevMode, DEV_MODE_EVENT } from './devModeStore'

const FIGMA_SPRING = { type: 'spring' as const, stiffness: 520, damping: 38, mass: 0.55 }

type SwitchSlot = SwitchMode | 'dev'

/**
 * Workspace mode switch: Design · Draw · Dev (`</>`).
 * Dev lives inside the same pill track (not a separate button beside it).
 */
export function ModeSwitch({ mode, onMode }: { mode: SwitchMode; onMode: (mode: SwitchMode) => void }) {
  const trackRef = useRef<HTMLDivElement>(null)
  const btnRefs = useRef<Array<HTMLButtonElement | null>>([])
  const [pill, setPill] = useState({ x: 2, width: 28 })
  const [devMode, setDevMode] = useState(readDevMode)

  useLayoutEffect(() => {
    const syncDev = (event: Event) => setDevMode(Boolean((event as CustomEvent<{ on: boolean }>).detail?.on))
    window.addEventListener(DEV_MODE_EVENT, syncDev)
    return () => {
      window.removeEventListener(DEV_MODE_EVENT, syncDev)
    }
  }, [])

  const activeSlot: SwitchSlot = devMode ? 'dev' : mode === 'chat' ? 'design' : mode

  const items: Array<{ id: SwitchSlot; label: string; icon: ReactNode }> = [
    { id: 'design', label: 'Design', icon: <NearMeIcon sx={{ fontSize: 18 }} /> },
    { id: 'draw', label: 'Draw', icon: <GestureIcon sx={{ fontSize: 18 }} /> },
    { id: 'dev', label: 'Dev Mode', icon: <Code2 size={16} strokeWidth={2.35} /> }
  ]

  useLayoutEffect(() => {
    const track = trackRef.current
    const index = items.findIndex((item) => item.id === activeSlot)
    const btn = btnRefs.current[index]
    if (!track || !btn) return
    const trackBox = track.getBoundingClientRect()
    const btnBox = btn.getBoundingClientRect()
    setPill({ x: btnBox.left - trackBox.left, width: btnBox.width })
  }, [activeSlot, mode, devMode])

  const select = (id: SwitchSlot) => {
    if (id === 'dev') {
      writeDevMode(true)
      setDevMode(true)
      if (mode !== 'design') onMode('design')
      return
    }
    if (devMode) {
      writeDevMode(false)
      setDevMode(false)
    }
    onMode(id)
  }

  return (
    <div ref={trackRef} className={`canvas-toolbar-switch${devMode ? ' is-dev' : ''}`} role="tablist" aria-label="Workspace mode">
      <motion.span
        className="mode-switch-pill"
        initial={false}
        animate={{ x: pill.x, width: pill.width }}
        transition={FIGMA_SPRING}
      />
      {items.map((item, index) => {
        const active = activeSlot === item.id
        return (
          <button
            key={item.id}
            ref={(node) => {
              btnRefs.current[index] = node
            }}
            type="button"
            role="tab"
            aria-selected={active}
            className={active ? 'is-on' : ''}
            title={item.id === 'dev' ? 'Dev Mode (Shift+D)' : item.label}
            onClick={() => select(item.id)}
          >
            <motion.span
              className="mode-switch-icon"
              animate={{ color: active ? 'var(--mode-switch-on)' : 'var(--mode-switch-off)' }}
              transition={{ duration: 0.18 }}
            >
              {item.icon}
            </motion.span>
          </button>
        )
      })}
    </div>
  )
}
