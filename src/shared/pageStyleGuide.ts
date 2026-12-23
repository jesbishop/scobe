/** What Scobe reads from a live page to build its style guide on the canvas. */
export type PageColor = { hex: string; opacity: number; role: 'background' | 'surface' | 'text' | 'accent' | 'border'; weight: number; cssVar?: string }
export type PageTextStyle = { role: string; tag: string; fontFamily: string; fontSize: number; fontWeight: number; lineHeight: number; letterSpacing: number; color: string; sample: string; count: number }
export type PageComponent = {
  kind: 'button' | 'link' | 'input' | 'badge'
  label: string
  background: string
  backgroundOpacity: number
  color: string
  borderColor: string
  borderWidth: number
  radius: number
  paddingX: number
  paddingY: number
  fontFamily: string
  fontSize: number
  fontWeight: number
  width: number
  height: number
  shadow: string
}
export type PageStyleGuide = {
  title: string
  url: string
  host: string
  /** Best-effort site logo/favicon URL (absolute), shown at the top-left of the style guide. */
  logo?: string
  themeColor?: string
  colors: PageColor[]
  fonts: Array<{ family: string; count: number }>
  textStyles: PageTextStyle[]
  radii: Array<{ value: number; count: number }>
  shadows: Array<{ value: string; count: number }>
  spacing: Array<{ value: number; count: number }>
  components: PageComponent[]
  variables: Array<{ name: string; value: string }>
}
