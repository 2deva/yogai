import { formatElapsed } from './duration'
import type { RecapText } from './recapTranslation'
import { observedAlignment, type SessionState } from './engine/sessionMachine'

// The recap and saved card should always report the same measurements.
export function recapStats(s: SessionState) {
  const stats = [
    [String(s.completed), s.simulated ? 'Poses previewed' : 'Poses completed'],
    [formatElapsed(s.elapsed), s.simulated ? 'Preview time' : 'Practice time'],
  ]
  if (!s.simulated) {
    const { alignment, scope } = observedAlignment(s)
    const label = scope === 'upper' ? 'Upper-body alignment'
      : scope === 'full' ? 'Full-body alignment'
      : scope === 'mixed' ? 'Observed alignment' : 'Alignment'
    stats.push(
      [scope ? formatElapsed(s.total + s.upper.total) : '—', scope === 'upper' ? 'Upper-body hold' : 'Aligned hold'],
      [alignment === null ? '—' : alignment + '%', label],
      [String(s.correctionsFixed), 'Corrections fixed'],
    )
  }
  return stats
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, width: number) {
  const lines: string[] = []
  let line = ''
  for (const word of text.trim().split(/\s+/)) {
    const joined = line ? line + ' ' + word : word
    if (ctx.measureText(joined).width <= width) {
      line = joined
      continue
    }
    if (line) lines.push(line)
    line = word
    if (ctx.measureText(word).width <= width) continue

    // Long compounds may have no spaces. Keep vowel signs and conjuncts together.
    const clusters = typeof Intl.Segmenter === 'function'
      ? Array.from(new Intl.Segmenter().segment(word), part => part.segment) : Array.from(word)
    line = ''
    for (const cluster of clusters) {
      if (line && ctx.measureText(line + cluster).width > width) {
        lines.push(line)
        line = ''
      }
      line += cluster
    }
  }
  return [...lines, line]
}

type Direction = 'ltr' | 'rtl'
type CardLine = { text: string, x: number, y: number, font: string, color: string, dir: Direction }

export async function shareCard(
  subtitle: string,
  stats: string[][],
  copy: string | Pick<RecapText, 'headline' | 'highlight' | 'nextLabel' | 'nextName'> = 'Practice',
  direction?: Direction,
) {
  const canvas = document.createElement('canvas')
  canvas.width = 1200
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('Canvas unavailable')
  const headline = typeof copy === 'string' ? copy + ' complete.' : copy.headline
  const reading = direction ?? (/\p{Script=Arabic}/u.test(headline) ? 'rtl' : 'ltr')
  const lines: CardLine[] = []
  // Lay out each block using its final font and direction before sizing the canvas.
  const block = (text: string, y: number, font: string, color: string, lineHeight: number,
    { x = 600, width = 1060, dir = reading }: { x?: number, width?: number, dir?: Direction } = {}) => {
    ctx.font = font
    ctx.direction = dir
    let bottom = -Infinity
    for (const line of wrapText(ctx, text, width)) {
      // Some fallback fonts have taller vowel marks than the nominal line height.
      const { actualBoundingBoxAscent = 0, actualBoundingBoxDescent = 0 } = ctx.measureText(line)
      y = Math.max(y, bottom + actualBoundingBoxAscent + Math.ceil(lineHeight / 8))
      lines.push({ text: line, x, y, font, color, dir })
      bottom = y + actualBoundingBoxDescent
      y += lineHeight
    }
    return y - lineHeight
  }
  block('Y O G A I', 135, '44px Georgia, serif', '#b54521', 56, { dir: 'ltr' })
  let y = block(subtitle, 200, '28px Arial, sans-serif', '#78675b', 44)
  // Keep complex scripts upright when the device would synthesize italics.
  const headingFont = /^\p{Script=Latin}/u.test(headline) ? 'italic 92px Georgia, serif' : '80px sans-serif'
  y = block(headline, y + 135, headingFont, '#302a25', 132)
  const rows = stats.length > 4 ? [stats.slice(0, 3), stats.slice(3)] : [stats]
  for (const row of rows) {
    if (!row.length) continue
    const width = 1080 / row.length
    const top = y + (rows.length === 1 ? 165 : 105)
    for (const [index, [value, label]] of row.entries()) {
      const column = reading === 'rtl' ? row.length - 1 - index : index
      const cell = { x: 60 + (column + 0.5) * width, width: width - 24 }
      const bottom = block(value, top, '56px Georgia, serif', '#4f775c', 68, { ...cell, dir: 'ltr' })
      y = Math.max(y, block(typeof copy === 'string' ? label.toUpperCase() : label,
        bottom + 44, '23px Arial, sans-serif', '#78675b', 36, cell))
    }
  }
  if (typeof copy !== 'string') {
    if (copy.highlight) y = block(copy.highlight, y + 78, '30px Arial, sans-serif', '#61412e', 46)
    y = block(copy.nextLabel + ' · ' + copy.nextName, y + 66, '30px Arial, sans-serif', '#4f775c', 46)
  }
  canvas.height = Math.max(720, y + 96)
  const paper = ctx.createLinearGradient(0, 0, 0, canvas.height)
  paper.addColorStop(0, '#f6e3d2')
  paper.addColorStop(1, '#fffcf6')
  ctx.fillStyle = paper
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.strokeStyle = '#c85a3266'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.roundRect(30, 30, 1140, canvas.height - 60, 36)
  ctx.stroke()
  ctx.textAlign = 'center'
  for (const line of lines) {
    ctx.direction = line.dir
    ctx.font = line.font
    ctx.fillStyle = line.color
    ctx.fillText(line.text, line.x, line.y)
  }
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/png'),
  )
  if (!blob) throw Error('PNG unavailable')
  const file = new File([blob], 'yogai-practice.png', { type: 'image/png' })
  const data = { files: [file] }
  try {
    if (navigator.share && navigator.canShare?.(data)) {
      await navigator.share(data)
      return
    }
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') return
  }
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = file.name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
