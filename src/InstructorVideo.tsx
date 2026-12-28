import { useLayoutEffect, useRef } from 'react'
import { PosePoster } from './ComfortPose'
import { comfortMode, modifiesArms } from './engine/comfort'
import { clipUrl, instructorModification, InstructorPlayer, mirror, type InstructorState, type ModificationProps } from './engine/instructorPlayer'
import type { Language } from './catalog'

const reasons: Record<Exclude<Language, 'unknown'>, [shoulders: string, easier: string, back: string]> = {
  'en-IN': ['For shoulder comfort', 'Easier variation', 'For back comfort, keep the side stretch small.'],
  'hi-IN': ['कंधों के आराम के लिए', 'आसान तरीका', 'पीठ के आराम के लिए बगल में थोड़ा ही झुकिए।'],
  'te-IN': ['భుజాల సౌకర్యం కోసం', 'సులభమైన పద్ధతి', 'వీపుకు ఇబ్బంది లేకుండా పక్కకు కొద్దిగానే వంగండి.'],
  'ta-IN': ['தோள்களின் வசதிக்காக', 'எளிய முறை', 'முதுகுக்கு இதமாகப் பக்கவாட்டில் சற்றே சாயுங்கள்.'],
  'kn-IN': ['ಭುಜಗಳ ಆರಾಮಕ್ಕಾಗಿ', 'ಸುಲಭ ವಿಧಾನ', 'ಬೆನ್ನಿನ ಆರಾಮಕ್ಕಾಗಿ ಬದಿಗೆ ಸ್ವಲ್ಪವೇ ಬಾಗಿ.'],
  'ml-IN': ['തോളുകളുടെ ആശ്വാസത്തിന്', 'എളുപ്പമുള്ള രീതി', 'പുറത്തിന് ആയാസമാകാതെ വശത്തേക്ക് അല്പം മാത്രം ചരിയൂ.'],
  'bn-IN': ['কাঁধের আরামের জন্য', 'সহজ পদ্ধতি', 'পিঠের আরামের জন্য পাশে অল্প ঝুঁকুন।'],
  'gu-IN': ['ખભાના આરામ માટે', 'સરળ રીત', 'પીઠના આરામ માટે બાજુ તરફ થોડું જ નમો.'],
  'mr-IN': ['खांद्यांच्या आरामासाठी', 'सोपा पर्याय', 'पाठीच्या आरामासाठी बाजूला थोडेच वाका.'],
  'pa-IN': ['ਮੋਢਿਆਂ ਦੇ ਆਰਾਮ ਲਈ', 'ਸੌਖਾ ਤਰੀਕਾ', 'ਪਿੱਠ ਦੇ ਆਰਾਮ ਲਈ ਪਾਸੇ ਵੱਲ ਥੋੜ੍ਹਾ ਜਿਹਾ ਹੀ ਝੁਕੋ।'],
  'od-IN': ['କାନ୍ଧର ଆରାମ ପାଇଁ', 'ସହଜ ଉପାୟ', 'ପିଠିର ଆରାମ ପାଇଁ ପାର୍ଶ୍ୱକୁ ଅଳ୍ପ ନଅଁନ୍ତୁ।'],
}

// The collapsed phone instructor is too small to contain readable text.
// Give its instruction a separate row that persists during other feedback.
export function PracticeModification(props: ModificationProps) {
  const language = !props.language || props.language === 'unknown' ? 'en-IN' : props.language
  const [shoulders, easier, back] = reasons[language]
  const instruction = instructorModification(props)
  if (!instruction && !(props.comfort?.back && props.pose.slug === 'seated-side-stretch')) return null
  return (
    <div className="comfort-modification" role="status" lang={language}>
      {instruction && <strong>{props.easier ? easier : shoulders}{' '}</strong>}
      {instruction ?? back}
    </div>
  )
}

// One outstanding callback, even when a seek completes in the middle of a
// React update. A timeupdate listener also covers browsers without rAF.
export function connectInstructor(videos: [HTMLVideoElement, HTMLVideoElement], initial: InstructorState) {
  const player = new InstructorPlayer(videos, initial)
  let state = initial
  let cancel: (() => void) | undefined
  function draw(mediaTime?: number) {
    cancel?.()
    cancel = undefined
    const pending = player.step(state, performance.now(), mediaTime)
    if (!pending) return
    const video = videos[player.active]
    if (pending === 'video' && typeof video.requestVideoFrameCallback === 'function') {
      const id = video.requestVideoFrameCallback((_, frame) => draw(frame.mediaTime))
      cancel = () => video.cancelVideoFrameCallback(id)
    } else if (typeof requestAnimationFrame === 'function') {
      const id = requestAnimationFrame(refresh)
      cancel = () => cancelAnimationFrame(id)
    } else if (pending === 'fade') {
      const id = setTimeout(refresh, 16)
      cancel = () => clearTimeout(id)
    }
  }
  function refresh() { draw() }
  const events = ['loadeddata', 'canplay', 'seeked', 'ended']
  if (typeof videos[0].requestVideoFrameCallback !== 'function') events.push('timeupdate')
  for (const video of videos)
    for (const event of events) video.addEventListener(event, refresh)
  return {
    update(next: InstructorState) {
      state = next
      draw()
    },
    close() {
      cancel?.()
      for (const video of videos)
        for (const event of events) video.removeEventListener(event, refresh)
      player.stop()
    },
  }
}

export function InstructorVideo(props: InstructorState) {
  const modification = instructorModification(props)
  const { comfort, language, nextPose, pose, side } = props
  if (modification) return (
    <div className="modified-guide">
      <PosePoster pose={pose} side={side} comfort={comfort ?? comfortMode([])} easier={props.easier} />
      <div className="comfort-modification" role="status">
        <strong>Comfort modification</strong>
        <span lang={language === 'unknown' ? 'en-IN' : language}>{modification}</span>
      </div>
    </div>
  )
  // Discard both buffers on a plan change. Never crossfade into a
  // recording that will be replaced by an illustration on the next entry.
  const standby = nextPose && comfort && modifiesArms(nextPose.slug, comfort) ? undefined : nextPose
  return <RecordedGuide key={String(!!comfort?.shoulders)} {...props} nextPose={standby} />
}

function RecordedGuide(props: InstructorState) {
  // The initial sources and layer styles stay fixed in React. From mount to
  // unmount the player owns the same two elements, including across sides.
  const initial = useRef(props).current
  const first = useRef<HTMLVideoElement>(null)
  const second = useRef<HTMLVideoElement>(null)
  const player = useRef<ReturnType<typeof connectInstructor>>(undefined)
  useLayoutEffect(() => {
    const connection = connectInstructor([first.current!, second.current!], initial)
    player.current = connection
    return connection.close
  }, [initial])
  const { pose, nextPose, phase, side, paused, focusHold, entry, reuseClip, lineUntil, comfort, language } = props
  useLayoutEffect(() => {
    player.current?.update({ pose, nextPose, phase, side, paused, focusHold, entry, reuseClip, lineUntil, comfort, language })
  }, [pose, nextPose, phase, side, paused, focusHold, entry, reuseClip, lineUntil, comfort, language])
  return (
    <>
      <video
        ref={first}
        muted playsInline preload="auto"
        src={clipUrl(initial.pose.slug)}
        style={{ opacity: 1, zIndex: 0, transform: mirror(initial.pose, initial.side) }}
      />
      <video
        ref={second}
        muted playsInline preload="auto"
        src={initial.nextPose ? clipUrl(initial.nextPose.slug) : undefined}
        style={{ opacity: 0, zIndex: 1, transform: mirror(initial.nextPose) }}
      />
    </>
  )
}
