export type ComponentPropertyType = 'variant' | 'text' | 'boolean' | 'instance-swap' | 'slot'
export type ComponentProperty = { id:string; name:string; type:ComponentPropertyType; value:string|boolean; options?:string[] }
/** Layer → property links, as in Figma: a boolean shows/hides the layer, a text property sets its characters. */
export type ComponentPropertyRefs = { visible?: string; characters?: string; mainComponent?: string }
/** `variant` holds this main's values when it sits inside a component set ("Size" → "Small"). */
export type ComponentDefinition = { id:string; properties:ComponentProperty[]; variant?:Record<string,string> }
