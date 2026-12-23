import ts from 'typescript'
import type { RepositoryElement, ScannedComponent } from '../shared/designSystemImport'

const names = (name: string) => name.replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase())
const exported = (node: ts.Node) => ts.canHaveModifiers(node) && ts.getModifiers(node)?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)
const unwrap = (node: ts.Expression): ts.Expression => ts.isParenthesizedExpression(node) || ts.isAsExpression(node) ? unwrap(node.expression) : node

export function readRepositoryComponents(path: string, source: string): ScannedComponent[] {
  if (!/\.[jt]sx?$/i.test(path)) return []
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, /\.tsx$/i.test(path) ? ts.ScriptKind.TSX : /\.jsx?$/i.test(path) ? ts.ScriptKind.JSX : ts.ScriptKind.TS)
  const returned = new Map<string, ts.Expression>()
  const exports = new Set<string>()
  for (const statement of file.statements) {
    if (exported(statement) && ts.isFunctionDeclaration(statement)) exports.add(statement.name?.text || 'default')
    if (ts.isFunctionDeclaration(statement) && statement.body) {
      const view = returnedView(statement.body)
      if (view) returned.set(statement.name?.text || 'default', view)
    }
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (!ts.isIdentifier(declaration.name) || !declaration.initializer) continue
        const name = declaration.name.text
        if (exported(statement)) exports.add(name)
        const view = initializerView(declaration.initializer)
        if (view) returned.set(name, view)
      }
    }
    if (ts.isExportDeclaration(statement) && !statement.moduleSpecifier && statement.exportClause && ts.isNamedExports(statement.exportClause)) {
      for (const entry of statement.exportClause.elements) exports.add((entry.propertyName || entry.name).text)
    }
    if (ts.isExportAssignment(statement)) {
      if (ts.isIdentifier(statement.expression)) exports.add(statement.expression.text)
      else {
        const view = initializerView(statement.expression)
        if (view) returned.set('default', view)
        exports.add('default')
      }
    }
  }

  const result: ScannedComponent[] = []
  for (const name of exports) {
    const view = returned.get(name)
    if (!view || (name !== 'default' && !/^[A-Z]/.test(name))) continue
    const seen = new Set([name])
    let count = 0
    let bindings = new Map<string, string>()
    let slot: RepositoryElement[] = []
    const walk = (node: ts.Node, depth = 0): RepositoryElement[] => {
      if (depth > 18 || count >= 320) return []
      if (ts.isJsxText(node) || ts.isStringLiteral(node)) {
        const text = node.text.replace(/\s+/g, ' ').trim()
        return text ? [{ tag: 'text', text }] : []
      }
      if (ts.isJsxExpression(node)) {
        if (!node.expression) return []
        const expression = node.expression.getText(file)
        if (expression === 'children' || expression === 'props.children') return slot
        const value = bindings.get(expression.replace(/^props\./, ''))
        return value ? [{ tag: 'text', text: value }] : walk(node.expression, depth)
      }
      if (ts.isParenthesizedExpression(node)) return walk(node.expression, depth)
      if (ts.isJsxFragment(node)) return node.children.flatMap((child) => walk(child, depth + 1))
      if (ts.isConditionalExpression(node)) {
        const yes = walk(node.whenTrue, depth)
        const no = walk(node.whenFalse, depth)
        return yes.length >= no.length ? yes : no
      }
      if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) {
        return walk(node.right, depth)
      }
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'map') {
        const callback = node.arguments[0]
        const body = callback && initializerView(callback)
        return body ? walk(body, depth + 1) : []
      }
      if (!ts.isJsxElement(node) && !ts.isJsxSelfClosingElement(node)) return []
      count++
      const open = ts.isJsxElement(node) ? node.openingElement : node
      const tag = open.tagName.getText(file)
      const children = ts.isJsxElement(node) ? node.children.flatMap((child) => walk(child, depth + 1)) : []
      const attributes = new Map<string, string>()
      for (const prop of open.attributes.properties) {
        if (!ts.isJsxAttribute(prop) || !prop.initializer) continue
        const text = staticValue(prop.initializer) || (ts.isJsxExpression(prop.initializer) && prop.initializer.expression
          ? bindings.get(prop.initializer.expression.getText(file).replace(/^props\./, ''))
          : undefined)
        if (text) attributes.set(prop.name.getText(file), text)
      }
      const local = returned.get(tag)
      if (local && !seen.has(tag)) {
        seen.add(tag)
        const oldBindings = bindings
        const oldSlot = slot
        bindings = attributes
        slot = children
        const expanded = walk(local, depth + 1)
        slot = oldSlot
        bindings = oldBindings
        seen.delete(tag)
        if (expanded.length) return expanded
      }
      const label = attributes.get('aria-label') || attributes.get('title') || attributes.get('placeholder') || attributes.get('label')
      const classes = attributes.get('className') || attributes.get('class')
      const role = attributes.get('role')
      const svg = tag === 'svg' && ts.isJsxElement(node) ? staticSvg(node) : undefined
      if (/^[A-Z]/.test(tag) && !children.length && !label && !/Icon$/.test(tag) && !classes) return []
      return [{ tag, children, ...(label ? { label } : {}), ...(classes ? { classes } : {}), ...(role ? { role } : {}), ...(svg ? { svg } : {}) }]
    }
    const roots = walk(view)
    if (!roots.some((root) => root.tag !== 'text' && visibleElement(root))) continue
    const fileName = path.split('/').at(-1)!.replace(/\.[^.]+$/, '')
    const folder = path.split('/').at(-2)
    result.push({ name: names(name === 'default' ? (fileName === 'index' ? folder || fileName : fileName) : name), path, exportName: name, tree: roots })
  }
  return result
}

function staticSvg(node: ts.JsxElement): string | undefined {
  const allowedTags = new Set(['svg', 'g', 'path', 'circle', 'ellipse', 'rect', 'polyline', 'polygon', 'line'])
  const allowedAttributes = new Set(['viewBox', 'd', 'fill', 'stroke', 'strokeWidth', 'strokeLinecap', 'strokeLinejoin',
    'fillRule', 'clipRule', 'x', 'y', 'x1', 'x2', 'y1', 'y2', 'width', 'height', 'cx', 'cy', 'r', 'rx', 'ry', 'points', 'transform'])
  const render = (child: ts.Node, depth: number): string => {
    if (depth > 8 || !(ts.isJsxElement(child) || ts.isJsxSelfClosingElement(child))) return ''
    const open = ts.isJsxElement(child) ? child.openingElement : child
    const tag = open.tagName.getText()
    if (!allowedTags.has(tag)) return ''
    const attributes = open.attributes.properties.flatMap((attr) => {
      if (!ts.isJsxAttribute(attr) || !attr.initializer) return []
      const name = attr.name.getText()
      const value = staticValue(attr.initializer)
      if (!allowedAttributes.has(name) || !value || !/^[\w#.,()+%\s-]{1,10000}$/.test(value) || /url\s*\(/i.test(value)) return []
      if (tag === 'svg' && (name === 'width' || name === 'height')) return []
      return [`${name === 'viewBox' ? name : name.replace(/[A-Z]/g, (letter) => '-' + letter.toLowerCase())}="${value}"`]
    })
    const contents = ts.isJsxElement(child) ? child.children.map((entry) => render(entry, depth + 1)).join('') : ''
    const namespace = tag === 'svg' ? ' xmlns="http://www.w3.org/2000/svg" color="#444444"' : ''
    return `<${tag}${namespace} ${attributes.join(' ')}>${contents}</${tag}>`
  }
  const result = render(node, 0)
  return /<(path|circle|ellipse|rect|polyline|polygon|line)\b/.test(result) ? result : undefined
}

function visibleElement(element: RepositoryElement): boolean {
  return Boolean(element.text || element.label || element.children?.some(visibleElement) ||
    /^(button|input|select|textarea|img|svg|hr)$/i.test(element.tag) || /Icon$/.test(element.tag))
}

function returnedView(block: ts.Block): ts.Expression | undefined {
  for (let i = block.statements.length - 1; i >= 0; i--) {
    const statement = block.statements[i]
    if (ts.isReturnStatement(statement) && statement.expression) return statement.expression
  }
  return undefined
}

function initializerView(value: ts.Expression): ts.Expression | undefined {
  const node = unwrap(value)
  if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) return ts.isBlock(node.body) ? returnedView(node.body) : node.body
  if (ts.isCallExpression(node) && /(?:^|\.)(memo|forwardRef)$/.test(node.expression.getText())) {
    return node.arguments[0] && initializerView(node.arguments[0])
  }
  if (ts.isJsxElement(node) || ts.isJsxFragment(node) || ts.isJsxSelfClosingElement(node)) return node
  return undefined
}

function staticValue(node: ts.Node): string | undefined {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isNumericLiteral(node)) return node.text
  if (ts.isJsxExpression(node) && node.expression) return staticValue(node.expression)
  if (ts.isTemplateExpression(node)) return node.head.text.trim()
  if (ts.isConditionalExpression(node)) return staticValue(node.whenFalse) || staticValue(node.whenTrue)
  return undefined
}

