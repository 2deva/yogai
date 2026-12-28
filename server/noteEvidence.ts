import { legacyTags } from '../src/engine/noteTypes.js'

type Protection = keyof typeof legacyTags
const protections = Object.keys(legacyTags) as Protection[]
const anyOf = (...patterns: RegExp[]) => new RegExp(patterns.map(p => p.source).join('|'), 'u')

// Region roots scope evidence to proposed IDs. They never create an ID.
const regions: Record<Protection, RegExp> = {
  'knee-gentle': anyOf(
    /knee|squat|ghutn|ghuntan|ghund|gudgh|mokal|muzhang|monakalu|kaalmutt|hantu|anthu|\bathu\b|\bgod[ea]\b|thehun|\bjanu(?:ni)?\b/,
    /घुट|गुडघ|घुँड|घुंड|गोड|ठेहुन|जानु|हानथु|स्क्व[ाैॉ]ट|হাঁটু|আঁঠু|স্কোয়াট|স্কুৱাট|ઘૂંટણ|ಮೊಣಕಾಲ|കാൽമുട്ട|മുട്ടു|ଆଣ୍ଠୁ|ਗੋਡ|முழங்கா|మోకా/,
    /گھٹن|گوڏ|زٲنگ|کوٹھ|سکواٹ|ꯈꯨꯕꯨ|ꯈꯨꯛꯎ|ꯁ꯭ꯀ꯭ꯋꯥꯠ|ᱜᱚᱱᱴᱷᱮ|ᱥᱠᱣᱟᱴ/,
  ),
  'shoulder-gentle': anyOf(
    /shoulder|overhead|\barms?\b|kandh|khand|khambh|khabh|bhuj|thol|modh|skandh|kaandh/,
    /कंध|कन्ध|खांद|स्कन्ध|काँध|कान्ह|मोढ|फाफलि|কাঁধ|কান্ধ|ખભ|ಭುಜ|തോൾ|തോള|କାନ୍ଧ|ਮੋਢ|தோள|భుజ|کندھ|ڪله|پھۄک|ꯂꯦꯡꯕꯥꯟ|ᱛᱟᱨᱮᱱ/,
  ),
  'back-gentle': /back|spine|spinal|neck|lumbar|twist|deep bends?|kamar|nadumu|mudugu|peeth|pith|पीठ|पाठ|कमर|गर्दन|ढाड|रीढ़|पृष्ठ|পিঠ|কোমর|কঁকাল|ঘাড়|પીઠ|કમર|ગરદન|ಬೆನ್ನ|ಸೊಂಟ|ಕುತ್ತಿಗ|മുതുക|പുറം|കഴുത്ത|ପିଠି|ଅଣ୍ଟା|ବେକ|ਪਿੱਠ|ਲੱਕ|ਗਰਦਨ|முதுக|கழுத்த|వెన్న|నడుము|మెడ|کمر|گردن|چيلهه/,
  'balance-support': /balance|dizz|vertigo|fall|support|chakkar|चक्कर|संतुलन|तोल|सहार|माथा घूम|মাথা ঘোর|ভারসাম্য|ચક્કર|સંતુલન|ತಲೆಸುತ್ತ|ಸಮತೋಲನ|തലകറക്ക|ബാലൻസ്|ମୁଣ୍ଡ ବୁଲ|ସନ୍ତୁଳନ|ਚੱਕਰ|ਸੰਤੁਲਨ|தலைச்சுற்ற|சமநிலை|తల తిర|కళ్ళు తిర|సమతుల్య|چکر|توازن/,
}

// Absence can be a separate word or part of the symptom (e.g. ನೋವಿಲ್ಲ).
const absence = anyOf(
  /नही|नाही|नहि|नेई|नै अछि|छैन|नसल्य|नास्ति|न विद्यते|न सन्ति|न वर्तते|नास्त्य|नङा|गैया|गौया|गैयो|मोनाखै|नासा/,
  /নেই|নাই|নয়|নহয়|পোৱা নগ’ল|নাথাকে|নাছিল|নহয়/,
  /નથી|નહિ|નહીં|ವಿಲ್ಲ|ಇಲ್ಲ|ಯಿಲ್ಲ|ഇല്ല|ില്ല|ନାହିଁ|ନାହି|ନାଇଁ|ନଥି|ਨਹੀਂ|ਨਹੀ|ਨਹਿਂ/,
  /ல்லை|கிடையாது|లేదు|లేవు|లేని|లేదని|లేకుండా/,
  /نہیں|نہيں|ناهي|ناهن|ڪونهي|ڪونھي|نٿو|ناہِ|چھُ?\s*نہ|نہٕ/,
  /ꯂꯩꯇ|ꯅꯥꯗꯦ|ꯅꯥꯇꯦ|ꯅꯥꯏꯗꯦ|ꯅꯥꯔꯣꯏ|ꯐꯪꯗꯦ|ᱵᱟᱝ|ᱵᱟᱹᱱᱩ|ᱵᱟᱱᱩ/,
  /\b(?:nahi+n?|nahee?n?|naahi|nein|nai|nei|noy|nathi|chh?aina|nasti|gaiya|illa|illai|illae|ledu|levu|leydhu|ledhu|naahe|leite|banu|bang)\b/,
)
const pain = anyOf(
  /\b(?:pain(?:ful|s)?|hurts?|(?:back|neck|knee|shoulder)?aches?|soreness|discomfort|dard|darad|noppi|vali|novu|vedana|byatha|batha|betha|bikh|pida|peeda|jantrana|yantrana|hasu|naba|soor|dukh\w*)\b/,
  /दर्द|दरद|पीडा|शूल|दुख|वेदना|पीड़ा|सानाय|ব্যথা|বিষ|দুখ|દુખ|ನೋವ|വേദന|ଯନ୍ତ୍ରଣା|ବ୍ୟଥା|ਦਰਦ|வலி|నొప్పి|درد|سور|ᱦᱟᱹ?ᱥᱩ|ꯅꯥꯕ/,
)
const injury = /injur|strain|sprain|fracture|\btear\b|chot|gaayam|kaayam|aghat|parikku|चोट|मोच|आघात|जखम|আঘাত|ઈજા|ಗಾಯ|പരിക്ക|ଆଘାତ|ਸੱਟ|காயம்|గాయం|چوٹ|ᱪᱚᱴ|ꯁꯣꯛ/
const condition = anyOf(
  pain, injury,
  /restrict|limit|protection|precaution|adjustment|modification|guardrail|contraindication|problem|issue|trouble|symptom|dizz|vertigo|fall risk|imbalance|chakkar/,
  /चक्कर|रोक|प्रतिबंध|निर्बंध|बंदी|निषेध|बेराम|सावस्रिनि नट|বাধা|પ્રતિબંધ|ನಿರ್ಬಂಧ|നിയന്ത്രണ|କଟକଣା|ਰੋਕ|தடை|ఆంక్ష|پابندی/,
  /माथा घूम|মাথা ঘোর|ચક્કર|ತಲೆಸುತ್ತ|തലകറക്ക|ମୁଣ୍ଡ ବୁଲ|ਚੱਕਰ|தலைச்சுற்ற|తల తిర|కళ్ళు తిర|چکر/,
)
const withoutSymptom = /बिना|रहित|বিহীন|ছাড়া|વિના|વગર|ರಹಿತ|ல்லாத|ல்லாமல்/
const negative = /\b(?:no|not|without|never|denies|denied|doesn['’]t|don['’]t|hasn['’]t|free of|free from|absent|none|resolved|nil|negative for|na)\b|(?:^|\s)(?:न|ना|নাই|না|ન|ના|نہ|نه)(?=\s|$)/
const clearance = /\b(?:cleared|unrestricted|asymptomatic|pain[- ]free|no contraindications?|ruled out)\b/
const identifier = new RegExp(Object.entries(legacyTags).flat().join('|'))

// A future test or recovery milestone is not a finding. Many of these are
// suffixes, or pair with a negative verb meaning "until ... no longer ...".
const pending = anyOf(
  /\b(?:until|till|pending|awaiting|unless)\b/,
  /\b(?:before|once|when|if|after)(?: [a-z'-]+){0,5} (?:clearance|cleared|healed|pain[- ]free|ruled out)\b/,
  /\b(?:not|never|cannot|can['’]t|couldn['’]t|hasn['’]t|isn['’]t|being|to be|(?:must|should|will|could|may|can) be)(?: [a-z]+){0,3} (?:cleared|ruled out)\b/,
  /(?:^| )तक(?= |$)|खारिज नहीं|तगर|जाबत|ताबत|धरि|पर्यंत|पर्यन्त|जायसर|यावत्?|तावत्?|सम्म|यासिम|যতক্ষণ|যতদিন|পর্যন্ত|লৈকে|সাপেক্ষে|સુધી|ವರೆಗೆ|ವರೆಗೂ|വരെ|ପର୍ଯ୍ୟନ୍ତ|ତକ|ਤੱਕ|வரை|వరకు|దాకా/,
  /(?:^| )تک(?= |$)|جيستائين|یوتام|ꯐꯥꯎꯕ|ᱦᱟᱹ?ᱵᱤᱡ/,
  /\b(?:tak|jabtak|tabtak|jadon takk|jadun tagar|jabat|tabat|yavat|tavat|jaisar|varaku|varai|vare|porjonto|parjanta|parjyanta|sudhi|yotam|phaoba|habij|jestain)\b|(?:paryant|varege|samma|yasim|loi ?ke)\b/,
)
const movement = anyOf(
  /\b(?:squat\w*|kneel\w*|rais\w*|lift\w*|reach\w*|overhead|bend\w*|twist\w*|stand\w*|avoid|use support)\b/,
  /उठा|उचल|डाल|झुक|मोड़|चढा|वाकव|वाकय|बचें|स्क्व[ाैॉ]ट|तोल्नु|खुम्च|नमय|তুল|ভাঁজ|স্কোয়াট|স্কুৱাট|ઊંચ|નમવ|વાળ|ಎತ್ತ|ತಪ್ಪಿಸ|ಬಗ್ಗಿಸ|ഉയർത്ത|മടക്ക|ଉଠା|ମୋଡ଼|ਚੁੱਕ|ਮੋੜ|உயர்த்த|வளைக்க|తీయ|ఎత్త|వంచ|اٹھا|موڑ|موڙ/,
)
const noRestriction = /\b(?:no|without)(?:\s+[a-z-]+){0,4}\s+(?:restrictions?|limitations?|precautions?|contraindications?)\b/
const negativeImperative = anyOf(
  /\b(?:(?:do|must|should) not|don['’]t|never|no) (?:(?:perform|do|attempt) )?(?:deep |overhead )?(?:knee )?(?:raise|reach|lift|bend|twist|squat|kneel|overhead (?:arm|exercise|press|work|movement)|stand)/,
  /(?:^| )(?:न|नहीं|ना|नहि|नेईं)\s*(?:उठा|उचल|झुक|डाल|मोड़|नमय|खुम्च)| न हों|نہ\s*(?:اٹھا|موڑ)|نه موڙ|ਨਾ ਮੋੜ|ન વાળ|করবেন না/,
  /\b(?:na|nahi|mat) (?:utha|mod|mor|valo|jhuk)|vaddu\b|vendaam|vendam|aruthu\b|bedi\b|\bnaka\b|korben na|\bmat karo\b/,
)
const prohibited = /\b(?:prohibited|forbidden|not (?:recommended|allowed|cleared|advised))\b/
const limit = /\b(?:avoids?|limit|restrict|refrain|stop|skip|use support)\b|बचें|बचाव|टाळा|नका|नाकात|बचावें|निषेध|वर्जयेत्|दा खालाम|এড়িয়ে|এড়িয়ে|নকৰিব|নভঙাব|ટાળ|ತಪ್ಪಿಸ|ಬೇಡಿ|ഒഴിവാക്ക|രുത്|ଏଡ଼ା|ਬਚੋ|வேண்டாம்|தவிர்க்க|వద్దు|నివారించ|پرهیز|مہٕ ک|ꯇꯧꯒꯅꯨ|ᱟᱞᱚᱢ/

function classify(clause: string) {
  if (identifier.test(clause) && (negative.test(clause) || /\b(?:avoid|remove|exclude)\b/.test(clause))) return 'denial'
  const future = pending.exec(clause)
  // "No lifting restrictions" denies a limit. "No lifting until restrictions
  // are lifted" prohibits movement now, even if the same words occur later.
  if (noRestriction.test(future ? clause.slice(0, future.index) : clause) ||
      /\b(?:no need to|not required to|no longer (?:needs?|requires?))\b/.test(clause)) return 'denial'
  const directive = negativeImperative.test(clause) || movement.test(clause) && prohibited.test(clause)
  if (future) {
    if (directive || limit.test(clause) || movement.test(clause)) return 'limit'
    if (condition.test(clause) || clearance.test(clause) || /clearance|pending|awaiting/.test(clause)) return 'pending'
  }
  if (clearance.test(clause)) return 'denial'
  if (directive) return 'limit'
  if (negative.test(clause) && (condition.test(clause) || /\b(?:need|require|recommended|support)\b/.test(clause))) return 'denial'
  if (withoutSymptom.test(clause) && condition.test(clause)) return 'denial'
  if (absence.test(clause) && (condition.test(clause) || !movement.test(clause))) return 'denial'
  if (limit.test(clause)) return 'limit'
  return condition.test(clause) ? 'finding' : 'neutral'
}

const boundary = /[.;!?\n।॥؛۔꯫᱾]|\b(?:but|however|although|though)\b|\s(?:लेकिन|परंतु|मगर|मात्र|पण|किंतु|কিন্তু|কিন্ত|પણ|ਪਰ|କିନ୍ତୁ|ஆனால்|కానీ|ಆದರೆ|പക്ഷേ|لیکن|مگر)\s/
// Alternatives joined by "or" or its equivalents share a predicate, even
// with repeated nouns ("no knee pain or shoulder pain").
const conjunction = /[,،]|\s+(?:and|aur|ani|ebong|mattu|mariyu|matrum|और|आणि|आनी|आनि|आरो|ते|आ|औरि|र|च|এবং|আর|আৰু|અને|ಮತ್ತು|കൂടാതെ|ഒപ്പം|ଏବଂ|ਅਤੇ|மற்றும்|మరియు|اور|۽|تہٕ|ꯑꯃꯁꯨꯡ|ᱟᱨ)\s+/
// An incidental movement ("shoulders on overhead reach") is a qualifier.
// Split it off only when it carries its own instruction or finding.
const predicate = anyOf(condition, identifier, negativeImperative, prohibited, clearance, absence, limit, pending)

function* clauses(text: string) {
  const normalized = text.normalize('NFKC').toLowerCase().replace(/[\u200b-\u200d]/g, '').replace(/[^\S\n]+/g, ' ')
  for (const sentence of normalized.split(boundary)) {
    // A conjunction/comma separates findings only if both have predicates.
    // Bare regions inherit the predicate on either side of a list.
    let clause = ''
    let hasPredicate = false
    for (const part of sentence.split(conjunction)) {
      const next = part.trim()
      if (!next) continue
      const hasNextPredicate = predicate.test(next)
      if (hasPredicate && hasNextPredicate) {
        yield clause
        clause = ''
      }
      clause = clause ? clause + ' ' + next : next
      hasPredicate ||= hasNextPredicate
    }
    if (clause) yield clause
  }
}

// A denial can concern a different finding for the same region.
// Without a distinct symptom, time or circumstance a conflict stays uncertain.
const historical = /\b(?:prior|past|previous|previously|old|history of|pehle|purani)\b|पहले|पुरान|पूर्व|पिछल|आधी|আগে|পূর্ব|પહેલ|ਪਹਿਲ|ପୂର୍ବ|முன்பு|గతంలో|ಹಿಂದೆ|മുമ്പ്|پہلے/
const atRest = /\b(?:at rest|resting)\b|आराम|विश्राम|বিশ্রাম|આરામ|ਆਰਾਮ|ବିଶ୍ରାମ|ஓய்வ|విశ్రాంతి|ವಿಶ್ರಾಂತಿ|വിശ്രമ|آرام/
const active = /\b(?:elevation|exertion|motion|movement|walking|activity|weight[- ]bearing)\b|चलने|হাঁট|ચાલવ|ਤੁਰਨ|ଚାଲି|நடக்க|నడిచ|ನಡೆಯ|നടക്ക|چلنے/
function context(clause: string) {
  return {
    pain: pain.test(clause),
    injury: injury.test(clause),
    past: historical.test(clause),
    rest: atRest.test(clause),
    moving: active.test(clause) || movement.test(clause),
  }
}
type Context = ReturnType<typeof context>
function independent(finding: Context, denial: Context) {
  return (denial.past && !finding.past) ||
    (denial.rest && finding.moving) || (denial.moving && finding.rest) ||
    (denial.injury && !denial.pain && finding.pain && !finding.injury) ||
    (denial.pain && !denial.injury && finding.injury && !finding.pain)
}

export function noteEvidence(text: string) {
  const rejected = new Map<Protection, Context[]>()
  const findings = new Map<Protection, Context[]>()
  const mentioned = new Set<Protection>()
  const explicitLimits = new Set<Protection>()
  let unscoped = false
  let onlyDenials = true
  let conflictsWithNone = false
  let hasScopedEvidence = false
  for (const clause of clauses(text)) {
    const targets = protections.filter(id => regions[id].test(clause))
    const kind = classify(clause)
    if (targets.length && (kind === 'limit' || kind === 'pending' || pain.test(clause) || injury.test(clause))) hasScopedEvidence = true
    if (kind === 'denial') {
      if (!targets.length) unscoped = true
    } else {
      if (kind !== 'neutral' || targets.length) onlyDenials = false
      if (kind !== 'neutral') conflictsWithNone = true
      for (const id of targets) {
        mentioned.add(id)
        if (kind === 'limit') explicitLimits.add(id)
      }
    }
    if (kind === 'finding' || kind === 'denial') {
      const map = kind === 'finding' ? findings : rejected
      const detail = context(clause)
      for (const id of targets) {
        const list = map.get(id) ?? []
        list.push(detail)
        map.set(id, list)
      }
    }
  }
  const hasDenial = unscoped || rejected.size > 0
  return {
    onlyDenials: hasDenial && onlyDenials,
    conflictsWithNone,
    hasScopedEvidence,
    contradicts(id: Protection, source: 'note' | 'summary') {
      if (explicitLimits.has(id)) return false
      const denials = rejected.get(id)
      if (denials) return !findings.get(id)?.some(finding => denials.every(denial => independent(finding, denial)))
      return !mentioned.has(id) && (unscoped || source === 'note' && hasDenial)
    },
  }
}
