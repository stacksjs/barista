/**
 * Vector PDF artwork for Barista's animated steaming menu bar mug.
 *
 * The mug body and handle match `src/assets/tray-brewing.pdf` pixel-for-pixel
 * in a `32×32` coordinate space so the cup stays rock-steady while the three
 * steam wisps rise and curl gently with staggered phases.
 *
 * Craft decodes each PDF data URL once into a retained template `NSImage` and
 * cycles them on the native main run loop — crisp at every Retina scale with
 * automatic macOS light/dark/highlight tinting.
 */
import { Buffer } from 'node:buffer'

export const BREWING_FRAME_COUNT = 8
export const BREWING_FRAME_INTERVAL_MS = 190

const CUP_BODY = [
  '2.2 w 1 J 1 j',
  '0 0 0 RG 0 0 0 rg',
  '6 19 m 6 9 l 6 6.2 8.2 4 11 4 c 19 4 l 21.8 4 24 6.2 24 9 c 24 19 l h f',
  '24 16.5 m 29 16.5 29 9.5 24 9.5 c S',
]

const WISP_X = [10.5, 15.5, 20.5] as const

function fmt(n: number): string {
  return Number(n.toFixed(2)).toString()
}

/**
 * Render one rising steam wisp as a cubic Bézier S-curve.
 *
 * Advancing `phase` from `0` to `2π` shifts the inflection wave continuously
 * upward along the wisp while gently breathing its base and tip height, giving
 * a natural rising-steam motion rather than a stiff side-to-side wobble.
 */
function steamWispPath(x0: number, phase: number): string {
  const s = Math.sin(phase)
  const c = Math.cos(phase)
  const lift = Math.sin(phase - 0.7) * 0.55

  const yStart = 22.1 + lift * 0.5
  const yEnd = 29.5 + lift
  const h = yEnd - yStart

  const xStart = x0 + 0.65 * s
  const xC1 = x0 + 2.5 * c
  const yC1 = yStart + h * 0.34
  const xC2 = x0 - 2.5 * c
  const yC2 = yStart + h * 0.68
  const xEnd = x0 - 0.75 * s

  return `${fmt(xStart)} ${fmt(yStart)} m ${fmt(xC1)} ${fmt(yC1)} ${fmt(xC2)} ${fmt(yC2)} ${fmt(xEnd)} ${fmt(yEnd)} c S`
}

/**
 * Wrap PDF drawing commands in a minimal, spec-valid 32×32 PDF 1.4 document
 * with exact byte offsets in the xref table.
 */
export function buildVectorPdf(streamBody: string): string {
  const header = '%PDF-1.4\n'
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 32 32] /Contents 4 0 R /Resources << >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(streamBody, 'utf8')} >>\nstream\n${streamBody}\nendstream\nendobj\n`,
  ]

  let pdf = header
  const offsets: number[] = []
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'))
    pdf += obj
  }

  const xrefOffset = Buffer.byteLength(pdf, 'utf8')
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (const offset of offsets)
    pdf += `${String(offset).padStart(10, '0')} 00000 n \n`
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  return pdf
}

/** Generate the vector PDF data URL for one animation frame (`0..frameCount-1`). */
export function buildBrewingFrameDataUrl(frameIndex: number, frameCount: number = BREWING_FRAME_COUNT): string {
  const basePhase = (2 * Math.PI * (frameIndex % frameCount)) / frameCount
  const wisps = WISP_X.map((x0, wispIdx) =>
    steamWispPath(x0, basePhase + (wispIdx * 2 * Math.PI) / WISP_X.length),
  )
  const pdf = buildVectorPdf([...CUP_BODY, ...wisps].join('\n'))
  return `data:application/pdf;base64,${Buffer.from(pdf, 'utf8').toString('base64')}`
}

/** Pre-built looping frames for the steaming menu bar cup. */
export const TRAY_BREWING_FRAMES: readonly string[] = Array.from(
  { length: BREWING_FRAME_COUNT },
  (_, index) => buildBrewingFrameDataUrl(index, BREWING_FRAME_COUNT),
)
