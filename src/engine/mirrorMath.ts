export type Side = 'LEFT' | 'RIGHT'
export function containRect(w: number, h: number, W: number, H: number) {
  const s = Math.min(W / w, H / h)
  return { x: (W - w * s) / 2, y: (H - h * s) / 2, width: w * s, height: h * s }
}
export function projectContain(
  p: { x: number; y: number },
  w: number,
  h: number,
  W: number,
  H: number,
) {
  const r = containRect(w, h, W, H)
  return { x: r.x + p.x * r.width, y: r.y + p.y * r.height }
}
export const screenX = (rawPx: number, width: number) => width - rawPx
export const opposite = (s: Side): Side => (s === 'RIGHT' ? 'LEFT' : 'RIGHT')
export const shouldFlipDemo = (
  clip: { activeScreenSide: Side | null },
  side: Side,
) => !!clip.activeScreenSide && clip.activeScreenSide !== side

export function coverRect(w: number, h: number, W: number, H: number) {
  const s = Math.max(W / w, H / h)
  return { x: (W - w * s) / 2, y: (H - h * s) / 2, width: w * s, height: h * s }
}
export function projectCover(
  p: { x: number; y: number },
  w: number,
  h: number,
  W: number,
  H: number,
) {
  const r = coverRect(w, h, W, H)
  return { x: r.x + p.x * r.width, y: r.y + p.y * r.height }
}
