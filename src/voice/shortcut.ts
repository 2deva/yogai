type Key = Pick<KeyboardEvent, 'code' | 'repeat' | 'metaKey' | 'ctrlKey' | 'altKey' |
  'shiftKey' | 'defaultPrevented' | 'isComposing'>

// The mic owns Space on keydown, including when its own button has focus.
// Other controls retain native activation. Block repeated Space scrolling.
export function spaceAction(
  key: Key,
  focus: 'mic' | 'control' | 'link' | 'page',
): 'native' | 'prevent' | 'toggle' {
  if (key.code !== 'Space' || key.defaultPrevented || key.isComposing || focus === 'control')
    return 'native'
  // A native button can generate a click on keyup even with Shift held.
  if (key.metaKey || key.ctrlKey || key.altKey || key.shiftKey)
    return focus === 'mic' ? 'prevent' : 'native'
  return key.repeat || focus === 'link' ? 'prevent' : 'toggle'
}

export function spaceFocus(target: EventTarget | null) {
  if (!(target instanceof Element)) return 'page'
  if (target.closest('input, textarea, select, [contenteditable]')) return 'control'
  if (target.closest('button[data-mic]')) return 'mic'
  if (target.closest('button, [role="button"]')) return 'control'
  if (target.closest('a, [role="link"]')) return 'link'
  return 'page'
}
