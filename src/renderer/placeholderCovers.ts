/**
 * Placeholder file covers for Home, so the page can be judged with real-looking work on it.
 * Each cover is a small SVG (a landing page, a mobile app, a dashboard, a style guide, a checkout,
 * a wireframe), picked by the file's id so a file always gets the same one.
 * Turn them off by setting PLACEHOLDER_COVERS to false; files then show their own thumbnails.
 */
export const PLACEHOLDER_COVERS = false

const svg = (body: string, background: string) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><rect width="400" height="400" fill="${background}"/>${body}</svg>`)}`

const line = (x: number, y: number, w: number, fill = '#D9DEE7', h = 8) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="${fill}"/>`

const COVERS = [
  // Landing page in a browser window.
  svg(`<rect x="48" y="70" width="304" height="260" rx="14" fill="#fff"/>
    <circle cx="68" cy="90" r="5" fill="#F26B5B"/><circle cx="84" cy="90" r="5" fill="#F5BF4F"/><circle cx="100" cy="90" r="5" fill="#61C454"/>
    <rect x="48" y="106" width="304" height="1" fill="#ECEEF2"/>
    ${line(72, 136, 150, '#1C2B45', 14)}${line(72, 160, 118, '#1C2B45', 14)}${line(72, 190, 160)}${line(72, 206, 132)}
    <rect x="72" y="232" width="86" height="28" rx="8" fill="#304D7A"/><rect x="166" y="232" width="70" height="28" rx="8" fill="#fff" stroke="#D9DEE7"/>
    <rect x="248" y="130" width="84" height="132" rx="10" fill="#C9D6EA"/><circle cx="290" cy="178" r="22" fill="#9FB4D6"/>
    ${line(72, 288, 60)}${line(148, 288, 60)}${line(224, 288, 60)}`, '#E8EEF7'),
  // Mobile app on a phone.
  svg(`<rect x="128" y="40" width="144" height="320" rx="26" fill="#1E1E1E"/><rect x="136" y="48" width="128" height="304" rx="20" fill="#FFF8F1"/>
    <rect x="182" y="56" width="36" height="8" rx="4" fill="#1E1E1E"/>
    ${line(150, 84, 70, '#2B2118', 10)}${line(150, 102, 96, '#D8C8B8', 6)}
    <rect x="150" y="122" width="100" height="70" rx="12" fill="#F0A36B"/><circle cx="226" cy="146" r="12" fill="#F7C9A4"/>
    <rect x="150" y="202" width="100" height="40" rx="10" fill="#fff"/><circle cx="168" cy="222" r="9" fill="#E9D7C6"/>${line(184, 216, 52, '#2B2118', 6)}${line(184, 226, 36, '#D8C8B8', 5)}
    <rect x="150" y="250" width="100" height="40" rx="10" fill="#fff"/><circle cx="168" cy="270" r="9" fill="#E9D7C6"/>${line(184, 264, 44, '#2B2118', 6)}${line(184, 274, 30, '#D8C8B8', 5)}
    <rect x="150" y="306" width="100" height="30" rx="15" fill="#2B2118"/>`, '#F3E6D8'),
  // Analytics dashboard.
  svg(`<rect x="40" y="70" width="320" height="260" rx="14" fill="#fff"/><rect x="40" y="70" width="70" height="260" rx="14" fill="#16372B"/><rect x="96" y="70" width="14" height="260" fill="#16372B"/>
    ${line(56, 96, 38, '#5FA889', 8)}${line(56, 120, 30, '#2F5A48', 6)}${line(56, 136, 34, '#2F5A48', 6)}${line(56, 152, 26, '#2F5A48', 6)}
    ${line(128, 94, 90, '#16372B', 12)}
    <rect x="128" y="120" width="68" height="46" rx="8" fill="#EAF5EF"/><rect x="204" y="120" width="68" height="46" rx="8" fill="#EAF5EF"/><rect x="280" y="120" width="62" height="46" rx="8" fill="#EAF5EF"/>
    ${line(138, 132, 30, '#7DB89D', 6)}${line(138, 146, 44, '#16372B', 10)}${line(214, 132, 30, '#7DB89D', 6)}${line(214, 146, 40, '#16372B', 10)}${line(290, 132, 26, '#7DB89D', 6)}${line(290, 146, 36, '#16372B', 10)}
    ${[60, 96, 72, 120, 88, 132, 104, 140].map((h, i) => `<rect x="${136 + i * 26}" y="${310 - h}" width="16" height="${h}" rx="4" fill="${i === 7 ? '#2E8B63' : '#A8D5BF'}"/>`).join('')}`, '#E3F0E8'),
  // Style guide: swatches and type.
  svg(`<rect x="44" y="60" width="312" height="280" rx="14" fill="#fff"/>
    <text x="68" y="142" font-family="Georgia, serif" font-size="64" fill="#2A1F3D">Aa</text>
    ${line(170, 104, 120, '#2A1F3D', 10)}${line(170, 124, 90)}${line(170, 140, 104)}
    ${['#2A1F3D', '#6B4FA0', '#A98BD6', '#E3D7F5', '#F4B860'].map((c, i) => `<circle cx="${92 + i * 54}" cy="216" r="22" fill="${c}"/>`).join('')}
    ${['#2A1F3D', '#6B4FA0', '#A98BD6', '#E3D7F5', '#F4B860'].map((_, i) => line(76 + i * 54, 250, 32, '#CFC6DE', 6)).join('')}
    <rect x="68" y="284" width="80" height="28" rx="14" fill="#6B4FA0"/><rect x="156" y="284" width="80" height="28" rx="14" fill="#fff" stroke="#CFC6DE"/>`, '#EFE9F7'),
  // Checkout card.
  svg(`<rect x="90" y="48" width="220" height="304" rx="16" fill="#fff"/>
    ${line(112, 74, 96, '#3A2A0F', 12)}
    <rect x="112" y="100" width="176" height="96" rx="12" fill="#F2B544"/><rect x="128" y="116" width="28" height="20" rx="4" fill="#FCE3A8"/>${line(128, 160, 110, '#FFF4D9', 8)}${line(128, 176, 50, '#FFF4D9', 6)}
    ${[212, 252].map(y => `<rect x="112" y="${y}" width="176" height="30" rx="8" fill="#FFF" stroke="#E8DFCF"/>${line(124, y + 11, 70, '#CDBFA6', 8)}`).join('')}
    <rect x="112" y="300" width="176" height="32" rx="10" fill="#3A2A0F"/>${line(170, 312, 60, '#F2B544', 8)}`, '#FBEFD6'),
  // Wireframe.
  svg(`<rect x="48" y="60" width="304" height="280" rx="12" fill="#fff" stroke="#D4D4D4" stroke-dasharray="6 5"/>
    ${line(72, 84, 70, '#BDBDBD', 10)}${line(250, 84, 30, '#D6D6D6', 10)}${line(290, 84, 38, '#D6D6D6', 10)}
    <rect x="72" y="116" width="256" height="96" rx="8" fill="#EDEDED"/><path d="M72 116 328 212M328 116 72 212" stroke="#D2D2D2" stroke-width="1.5"/>
    ${[72, 160, 248].map(x => `<rect x="${x}" y="228" width="80" height="56" rx="8" fill="#F2F2F2"/>${line(x, 294, 64, '#D6D6D6', 7)}${line(x, 307, 44, '#E3E3E3', 7)}`).join('')}`, '#F1F1F1')
]

/** The placeholder cover for a file (stable per id). */
export function placeholderCover(id: string): string {
  let hash = 0
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) | 0
  return COVERS[Math.abs(hash) % COVERS.length]
}
