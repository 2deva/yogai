export const noteTextLimit = 24000

// Read only Markdown entries from the Parse ZIP. Central offsets also work
// when the local header defers compressed sizes to a data descriptor.
export async function markdown(zip: Blob) {
  if (zip.size > 32 * 1024 * 1024) throw Error()
  const view = new DataView(await zip.arrayBuffer())
  const u16 = (i: number) => view.getUint16(i, true)
  const u32 = (i: number) => view.getUint32(i, true)
  let end = zip.size - 22
  while (end >= 0 && u32(end) !== 0x06054b50) end--
  if (end < 0) throw Error()
  const limit = noteTextLimit
  let pos = u32(end + 16),
    text = ''
  for (let n = u16(end + 10); n > 0 && text.length <= limit; n--) {
    if (u32(pos) !== 0x02014b50) throw Error()
    const name = await zip.slice(pos + 46, pos + 46 + u16(pos + 28)).text()
    if (/\.md$/i.test(name)) {
      const local = u32(pos + 42)
      const start = local + 30 + u16(local + 26) + u16(local + 28)
      const entry = zip.slice(start, start + u32(pos + 20))
      const method = u16(pos + 10)
      if (u32(pos + 24) > 4 * 1024 * 1024 || ![0, 8].includes(method))
        throw Error()
      text +=
        (method === 0
          ? await entry.text()
          : await new Response(
              entry
                .stream()
                .pipeThrough(new DecompressionStream('deflate-raw')),
            ).text()) + '\n'
    }
    pos += 46 + u16(pos + 28) + u16(pos + 30) + u16(pos + 32)
  }
  return { text: text.slice(0, limit), truncated: text.length > limit }
}
