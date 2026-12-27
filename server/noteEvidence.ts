import { legacyTags } from '../src/engine/noteTypes.js'

type Protection = keyof typeof legacyTags

// These roots only scope a denial to a body region. They cannot add an ID.
const regions: Record<Protection, RegExp> = {
  'knee-gentle': /knee|squat|ghutn|gudgh|mokali|muzhang|घुट|गुडघ|घुँड|घुंड|गोड|ठेहुन|जानु|হাঁটু|আঁঠু|ઘૂંટણ|ಮೊಣಕಾಲ|കാൽമുട്ട|ଆଣ୍ଠୁ|ਗੋਡ|முழங்கா|మోకా|گھٹن|گوڏ|زٲنگ|ꯈꯨꯕꯨ/,
  'shoulder-gentle': /shoulder|overhead|\barms?\b|kandh|bhuj|कंध|कन्ध|खांद|स्कन्ध|काँध|কাঁধ|ખભ|ಭುಜ|തോൾ|തോള|କାନ୍ଧ|ਮੋਢ|தோள|భుజ|کندھ|ڪله/,
  'back-gentle': /back|spine|spinal|neck|lumbar|twist|deep bends?|kamar|nadumu|mudugu|पीठ|पाठ|कमर|गर्दन|ढाड|रीढ़|पृष्ठ|পিঠ|কোমর|কঁকাল|ঘাড়|પીઠ|કમર|ગરદન|ಬೆನ್ನ|ಸೊಂಟ|ಕುತ್ತಿಗ|മുതുക|പുറം|കഴുത്ത|ପିଠି|ଅଣ୍ଟା|ବେକ|ਪਿੱਠ|ਲੱਕ|ਗਰਦਨ|முதுக|கழுத்த|వెన్న|నడుము|మెడ|کمر|گردن|چيلهه/,
  'balance-support': /balance|dizz|vertigo|fall|support|chakkar|चक्कर|संतुलन|तोल|माथा घूम|মাথা ঘোর|ভারসাম্য|ચક્કર|સંતુલન|ತಲೆಸುತ್ತ|ಸಮತೋಲನ|തലകറക്ക|ബാലൻസ്|ମୁଣ୍ଡ ବୁଲ|ସନ୍ତୁଳନ|ਚੱਕਰ|ਸੰਤੁਲਨ|தலைச்சுற்ற|சமநிலை|తల తిర|కళ్ళు తిర|సమతుల్య|چکر|توازن/,
}

// Absence can be a separate word or part of the symptom (e.g. ನೋವಿಲ್ಲ).
// Do not treat a bare imperative "न", "না", "نہ" etc. as an absent symptom.
const absence = [
  /नही|नाही|नहि|नेई|नै अछि|छैन|नसल्य|नास्ति|न विद्यते|न सन्ति|न वर्तते|नास्त्य|नङा|गैया|गौया|गैयो|मोनाखै|नासा/,
  /নেই|নাই|নয়|নহয়|পোৱা নগ’ল|নাথাকে|নাছিল|নহয়/,
  /નથી|નહિ|નહીં|ವಿಲ್ಲ|ಇಲ್ಲ|ಯಿಲ್ಲ|ഇല്ല|ില്ല|ନାହିଁ|ନାହି|ନାଇଁ|ନଥି|ਨਹੀਂ|ਨਹੀ|ਨਹਿਂ/,
  /ல்லை|கிடையாது|లేదు|లేవు|లేని|లేదని|లేకుండా/,
  /نہیں|نہيں|ناهي|ناهن|ڪونهي|ڪونھي|نٿو|ناہِ|چھُ?\s*نہ|نہٕ/,
  /ꯂꯩꯇ|ꯅꯥꯗꯦ|ꯅꯥꯇꯦ|ꯅꯥꯏꯗꯦ|ꯅꯥꯔꯣꯏ|ꯐꯪꯗꯦ|ᱵᱟᱝ|ᱵᱟᱹᱱᱩ|ᱵᱟᱱᱩ/,
  /\b(?:nahi+n?|nahee?n?|naahi|nein|nai|nei|noy|nathi|chh?aina|nasti|gaiya|illa|illai|illae|ledu|levu|leydhu|ledhu|naahe|leite|banu|bang)\b/,
]

const condition = /pain|hurt|injur|ache|strain|soreness|discomfort|restrict|limit|protection|precaution|adjustment|modification|guardrail|contraindication|problem|issue|trouble|symptom|dizz|vertigo|fall risk|imbalance|dard|darad|noppi|vali|novu|vedana|byatha|dukh|दर्द|दरद|पीडा|शूल|दुख|वेदना|पीड़ा|चोट|चक्कर|रोक|प्रतिबंध|निर्बंध|बंदी|निषेध|ব্যথা|বিষ|আঘাত|বাধা|দুখ|દુખ|ઈજા|પ્રતિબંધ|ನೋವ|ಗಾಯ|ನಿರ್ಬಂಧ|വേദന|പരിക്ക്|നിയന്ത്രണ|ଯନ୍ତ୍ରଣା|ବ୍ୟଥା|କଟକଣା|ਦਰਦ|ਸੱਟ|ਰੋਕ|வலி|காயம்|தடை|నొప్పి|గాయం|ఆంక్ష|درد|سور|چوٹ|پابندی|ᱦᱟᱹ?ᱥᱩ|ꯅꯥꯕ/
const withoutSymptom = /बिना|रहित|বিহীন|ছাড়া|વિના|વગર|ರಹಿತ|ல்லாத|ல்லாமல்/
const negative = /\b(?:no|not|without|never|denies|denied|doesn['’]t|don['’]t|hasn['’]t|free of|free from|absent|none|resolved|nil|negative for|na)\b|(?:^|\s)(?:न|ना|নাই|না|ન|ના|نہ|نه)(?=\s|$)/
const clearance = /\b(?:cleared|unrestricted|asymptomatic|pain[- ]free|no contraindications?)\b/
const identifier = new RegExp(Object.entries(legacyTags).flat().join('|'))
const movement = /\b(?:squat\w*|kneel\w*|rais\w*|lift\w*|reach\w*|overhead|bend\w*|twist\w*|stand\w*|avoid|use support)\b|उठा|उचल|डाल|झुक|मोड़|चढा|वाकव|बचें|स्क्वाट|तोल्नु|তুল|স্কোয়াট|স্কুৱাট|ઊંચ|નમવ|ಎತ್ತ|ತಪ್ಪಿಸ|ഉയർത്ത|ଉଠା|ਚੁੱਕ|உயர்த்த|வளைக்க|తీయ|ఎత్త|వంచ|اٹھا/

const noRestriction = /\b(?:no|without)(?:\s+[a-z-]+){0,4}\s+(?:restrictions?|limitations?|precautions?|contraindications?)\b/
const negativeImperative = /\b(?:(?:do|must|should) not|don['’]t|never|no) (?:deep |overhead )?(?:knee )?(?:raise|reach|lift|bend|twist|squat|kneel|overhead (?:arm|exercise|press|work|movement)|stand)|(?:न|नहीं|ना)\s*(?:उठा|उचल|झुक|डाल|मोड़)|نہ\s*اٹھا/
const limit = /\b(?:avoid|limit|restrict|refrain|stop|skip|use support)\b|बचें|बचाव|टाळा|नका|बचावें|এড়িয়ে|এড়িয়ে|নকৰিব|ટાળ|ತಪ್ಪಿಸ|ഒഴിവാക്ക|ଏଡ଼ା|ਬਚੋ|வேண்டாம்|தவிர்க்க|వద్దు|నివారించ|پرهیز/

function denies(clause: string) {
  if (identifier.test(clause) && (negative.test(clause) || /\b(?:avoid|remove|exclude)\b/.test(clause))) return true
  if (noRestriction.test(clause)) return true
  if (clearance.test(clause) && !/\bnot cleared\b/.test(clause)) return true
  if (/\b(?:no need to|not required to|no longer (?:needs?|requires?))\b/.test(clause)) return true
  if (negativeImperative.test(clause) ||
      movement.test(clause) && /\bnot (?:recommended|allowed|cleared|advised)\b/.test(clause)) return false
  if (negative.test(clause) && (condition.test(clause) || /\b(?:need|require|recommended|support)\b/.test(clause))) return true
  if (withoutSymptom.test(clause) && condition.test(clause)) return true
  return absence.some(pattern => pattern.test(clause)) && (condition.test(clause) || !movement.test(clause))
}

// A prohibition on a movement is positive evidence, even if a different
// clause says the patient currently feels no pain. A summary cannot override
// the original document. A conflict with either is left unconfirmed.
export function contradicted(text: string, source: 'note' | 'summary') {
  const rejected = new Set<Protection>()
  const mentioned = new Set<Protection>()
  const explicitLimits = new Set<Protection>()
  let blanket = false
  const clauses = text.normalize('NFKC').toLowerCase().replace(/[\u200b-\u200d]/g, '')
    .split(/[.,;!?\n।॥،؛۔꯫᱾]|\b(?:but|however|although|though|and (?=(?:has|reports|avoid|do |no |without)))\b|\s(?:लेकिन|परंतु|मगर|मात्र|पण|কিন্তু|কিন্ত|ஆனால்|కానీ|ಆದರೆ|പക്ഷേ|لیکن)\s/)
  for (const clause of clauses) {
    if (!clause.trim()) continue
    const targets = (Object.keys(regions) as Protection[]).filter(id => regions[id].test(clause))
    if (denies(clause)) {
      if (!targets.length) blanket = true
      for (const id of targets) rejected.add(id)
    } else {
      for (const id of targets) {
        mentioned.add(id)
        if (negativeImperative.test(clause) || limit.test(clause)) explicitLimits.add(id)
      }
    }
  }
  return (id: Protection) => !explicitLimits.has(id) &&
    (blanket || rejected.has(id) || (source === 'note' && rejected.size > 0 && !mentioned.has(id)))
}
