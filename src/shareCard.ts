import { formatElapsed } from './duration'
import type { SessionState } from './engine/sessionMachine'

// The recap and saved card should always report the same measurements.
export function recapStats(s: SessionState) {
  const stats = [
    [String(s.completed), s.simulated ? 'Poses previewed' : 'Poses completed'],
    [formatElapsed(s.elapsed), s.simulated ? 'Preview time' : 'Practice time'],
  ]
  if (!s.simulated) {
    stats.push(
      [s.samples ? formatElapsed(s.total) : '—', 'Aligned hold'],
      [s.samples ? Math.round(s.points / s.samples) + '%' : '—', 'Full-body alignment'],
    )
  }
  return stats
}

export async function shareCard(subtitle: string, stats: string[][], title = 'Practice') {
  const canvas = document.createElement('canvas')
  canvas.width = 1200
  canvas.height = 720
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('Canvas unavailable')
  const paper = ctx.createLinearGradient(0, 0, 0, canvas.height)
  paper.addColorStop(0, '#f6e3d2')
  paper.addColorStop(1, '#fffcf6')
  ctx.fillStyle = paper
  ctx.fillRect(0, 0, 1200, 720)
  ctx.strokeStyle = '#c85a3266'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.roundRect(30, 30, 1140, 660, 36)
  ctx.stroke()
  ctx.textAlign = 'center'
  ctx.fillStyle = '#b54521'
  ctx.font = '44px Georgia, serif'
  ctx.fillText('Y O G A I', 600, 135)
  ctx.fillStyle = '#78675b'
  ctx.font = '28px Arial, sans-serif'
  ctx.fillText(subtitle, 600, 200)
  ctx.fillStyle = '#302a25'
  ctx.font = 'italic 92px Georgia, serif'
  ctx.fillText(title + ' complete.', 600, 350)
  stats.forEach(([value, label], i) => {
    const column = 1080 / stats.length
    const x = 60 + (i + 0.5) * column
    ctx.fillStyle = '#4f775c'
    ctx.font = '64px Georgia, serif'
    ctx.fillText(value, x, 520, column - 18)
    ctx.fillStyle = '#78675b'
    ctx.font = '23px Arial, sans-serif'
    ctx.fillText(label.toUpperCase(), x, 578, column - 18)
  })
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
