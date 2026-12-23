import { Diamond, Plus, Repeat2 } from 'lucide-react'
import type { DesignNode } from '../shared/types'
import {
  ADD_VARIANT_EVENT,
  SWAP_INSTANCE_EVENT,
  componentSetOf,
  setVariants,
  variantName,
  variantSchema,
  variantTarget
} from '../shared/componentVariants'

function swap(rootId: string, componentId: string) {
  window.dispatchEvent(new CustomEvent(SWAP_INSTANCE_EVENT, { detail: { rootId, componentId } }))
}

/** Swappable targets: standalone mains, plus each component set (its first variant). */
function swapTargets(nodes: DesignNode[]): { id: string; label: string; setId?: string }[] {
  const out: { id: string; label: string; setId?: string }[] = []
  for (const node of nodes) {
    if (node.componentSet) {
      const first = setVariants(nodes, node.id)[0]
      if (first?.componentDefinition) out.push({ id: first.componentDefinition.id, label: node.name || 'Component set', setId: node.id })
    } else if (node.componentDefinition && !node.componentInstance && !componentSetOf(nodes, node)) {
      out.push({ id: node.componentDefinition.id, label: node.name || node.type })
    }
  }
  return out
}

/** Figma's variant UI: set properties, a variant's values, and an instance's variant + swap pickers. */
export function VariantControls({
  node,
  nodes,
  onPatch
}: {
  node: DesignNode
  nodes: DesignNode[]
  onPatch: (patch: Partial<DesignNode>) => void
}) {
  if (node.componentSet) {
    const schema = variantSchema(nodes, node.id)
    return (
      <section className="component-properties-section variant-controls">
        <div className="component-properties-heading">
          <span>Variants</span>
          <button
            type="button"
            title="Add variant"
            aria-label="Add variant"
            onClick={() => window.dispatchEvent(new CustomEvent(ADD_VARIANT_EVENT, { detail: node.id }))}
          >
            <Plus size={15} />
          </button>
        </div>
        {schema.map((property) => (
          <div className="variant-row" key={property.name}>
            <Diamond size={12} />
            <span>{property.name}</span>
            <em>{property.options.join(', ')}</em>
          </div>
        ))}
      </section>
    )
  }

  const set = node.componentDefinition && !node.componentInstance ? componentSetOf(nodes, node) : undefined
  if (set && node.componentDefinition) {
    const variant = node.componentDefinition.variant || {}
    const update = (key: string, value: string) => {
      const next = { ...variant, [key]: value.trim() || variant[key] }
      onPatch({ name: variantName(next), componentDefinition: { ...node.componentDefinition!, variant: next } })
    }
    return (
      <section className="component-properties-section variant-controls">
        <div className="component-properties-heading">
          <span>Variant</span>
        </div>
        {Object.entries(variant).map(([key, value]) => (
          <label className="variant-row is-field" key={key + value}>
            <Diamond size={12} />
            <span>{key}</span>
            <input
              defaultValue={value}
              aria-label={key}
              onBlur={(event) => {
                if (event.target.value.trim() !== value) update(key, event.target.value)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.currentTarget.blur()
              }}
            />
          </label>
        ))}
      </section>
    )
  }

  const meta = node.componentInstance
  if (!meta || meta.rootId !== node.id) return null
  const main = nodes.find((item) => item.componentDefinition?.id === meta.componentId)
  const instanceSet = componentSetOf(nodes, main)
  const schema = instanceSet ? variantSchema(nodes, instanceSet.id) : []
  const targets = swapTargets(nodes)
  const currentTarget = instanceSet ? targets.find((target) => target.setId === instanceSet.id)?.id : meta.componentId
  return (
    <section className="component-properties-section variant-controls">
      {main && instanceSet && schema.length > 0 && (
        <>
          <div className="component-properties-heading">
            <span>{instanceSet.name || 'Component'}</span>
          </div>
          {schema.map((property) => (
            <label className="variant-row is-field" key={property.name}>
              <Diamond size={12} />
              <span>{property.name}</span>
              <select
                value={main.componentDefinition?.variant?.[property.name] || ''}
                onChange={(event) => {
                  const target = variantTarget(nodes, main, property.name, event.target.value)
                  if (target?.componentDefinition) swap(node.id, target.componentDefinition.id)
                }}
              >
                {property.options.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </>
      )}
      {targets.length > 1 && (
        <label className="variant-row is-field is-swap">
          <Repeat2 size={12} />
          <span>Swap instance</span>
          <select
            value={currentTarget || ''}
            onChange={(event) => {
              if (event.target.value) swap(node.id, event.target.value)
            }}
          >
            {!currentTarget && <option value="">{main?.name || 'Missing component'}</option>}
            {targets.map((target) => (
              <option key={target.id} value={target.id}>
                {target.label}
              </option>
            ))}
          </select>
        </label>
      )}
    </section>
  )
}
