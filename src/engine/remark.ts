import type { Language } from '../catalog'

export type Remark = {
  moment: 'persistent_issue' | 'improvement' | 'transition_preview'
  cue?: string
  nextPose?: string
}

const scripts: Record<Exclude<Language, 'unknown'>, RegExp> = {
  'en-IN': /\p{Script_Extensions=Latin}/u,
  'hi-IN': /\p{Script_Extensions=Devanagari}/u,
  'mr-IN': /\p{Script_Extensions=Devanagari}/u,
  'te-IN': /\p{Script_Extensions=Telugu}/u,
  'ta-IN': /\p{Script_Extensions=Tamil}/u,
  'kn-IN': /\p{Script_Extensions=Kannada}/u,
  'bn-IN': /\p{Script_Extensions=Bengali}/u,
  'gu-IN': /\p{Script_Extensions=Gujarati}/u,
  'pa-IN': /\p{Script_Extensions=Gurmukhi}/u,
  'ml-IN': /\p{Script_Extensions=Malayalam}/u,
  'od-IN': /\p{Script_Extensions=Oriya}/u,
}

// Hindi and Marathi share Devanagari, and Latin letters can also be romanized
// Indic speech. Require a language marker and reject clear cross-script leakage.
const vocabulary = (words: string) => new Set(words.split(' '))
const markers = {
  'hi-IN': vocabulary('आप आपने आपका आपके आपकी है हैं अब साँस सांस बहुत अच्छा अच्छी अच्छे बढ़िया करें कीजिए रखें रखिए ' +
    'अगला अगली हम थोड़ा रहें लीजिए लें चाहें बाद हुआ रहा रही और गया गई के की को से में दें आराम सहज सुंदर'),
  'mr-IN': vocabulary('तुम्ही तुमचे तुमची तुमचा आहे आहेत आता छान खूप हळू राहा ठेवा घ्या करा पुढे यानंतर आपण करूया ' +
    'निवडा शकता सोपी झाली झाला झाले सुधारलीत चांगले चांगली द्या अशीच असेच आणि जा श्वास श्वासावर शांतपणे स्थिर लक्ष वर'),
  'en-IN': vocabulary('you your we it the this that and is are with next good nice great lovely well beautiful ' +
    'excellent wonderful gentle gently steady steadier breath breathe breathing keep try ease easier soften relax ' +
    'feel hold adjustment balance work shift strong take recovery softer lighter may stay smooth calm'),
}

export function remarkSpeech(value: unknown, code: Language): string | undefined {
  if (code === 'unknown' || typeof value !== 'string') return
  const text = value.trim()
  if (text.length > 180 || !/^\p{L}[\p{L}\p{M}\u200c\u200d ,;’'–—-]*[.!?।]?$/u.test(text)) return
  const letters = text.match(/[\p{L}\p{M}]/gu)!
  if (letters.length < 2 || !letters.every(letter => scripts[code].test(letter))) return
  if (code === 'hi-IN' || code === 'mr-IN' || code === 'en-IN') {
    const words = text.toLowerCase().match(/[\p{L}\p{M}]+/gu)!
    if (!words.some(word => markers[code].has(word))) return
    if (code === 'hi-IN' && words.some(word => word === 'तुम्ही' || word === 'आहे' || word === 'आहेत' || word === 'छान')) return
    if (code === 'mr-IN' && words.some(word => word === 'आप' || word === 'है' || word === 'हैं' || word === 'कीजिए')) return
  }
  return text
}
