import { legacyTags } from '../src/engine/noteTypes.js'

type Protection = keyof typeof legacyTags
const protections = Object.keys(legacyTags) as Protection[]
const anyOf = (...patterns: RegExp[]) => new RegExp(patterns.map(p => p.source).join('|'), 'u')

const balanceSymptoms = anyOf(
  /balance|dizz|vertigo|fall|chakkar|unsteady|light[- ]?headed|wobbly/,
  /चक्कर|संतुलन|तोल|माथा घूम|खर'\s*गिदिंनाय|भ्रम|চক্কর|মাথা ঘোর|মূৰ ঘূৰ|ভারসাম্য|ভাৰসাম্য/,
  /ચક્કર|સંતુલન|ತಲೆಸುತ್ತ|ಸಮತೋಲನ|തലകറക്ക|ബാലൻസ്|ମୁଣ୍ଡ ବୁଲ|ସନ୍ତୁଳନ|ਚੱਕਰ|ਸੰਤੁਲਨ|தலைச்சுற்ற|சமநிலை|తల తిర|కళ్ళు తిర|సమతుల్య/,
  /چکر|توازن|چڪر|ꯀꯣꯛ\s*ꯉꯥꯎ|ᱵᱚᱦᱚᱜ\s*ᱟᱹᱪᱩᱨ/,
)

// Region roots scope evidence to protections across all 23 Document AI languages.
const regions: Record<Protection, RegExp> = {
  'knee-gentle': anyOf(
    /knee|squat|ghutn|ghuntan|ghund|gudgh|mokal|muzhang|monakalu|kaalmutt|hantu|anthu|\bathu\b|\bgod[ea]\b|thehun|\bjanu(?:ni)?\b/,
    /घुट|गुडघ|घुँड|घुंड|गोड|ठेहुन|जानु|हानथु|स्क्व[ाैॉ]ट|হাঁটু|আঁঠু|স্কোয়াট|স্কুৱাট|ઘૂંટણ|સ્ક્વોટ|ಮೊಣಕಾಲ|ಸ್ಕ್ವಾಟ್|കാൽമുട്ട|മുട്ടു|സ്ക്വാട്ട്|ଆଣ୍ଠୁ|ସ୍କ୍ୱାଟ|ਗੋਡ|ਸਕੁਐਟ|முழங்கா|ஸ்குவாட்|మోకా|స్క్వాట్/,
    /گھٹن|گوڏ|زٲنگ|کوٹھ|سکواٹ|اسکواٹ|ꯈꯨꯕꯨ|ꯈꯨꯛꯎ|ꯁ꯭ꯀ꯭ꯋꯥꯠ|ᱜᱚᱱᱴᱷᱮ|ᱴᱷᱤᱴᱩ|ᱥᱠᱣᱟᱴ/,
  ),
  'shoulder-gentle': anyOf(
    /shoulder|over[- ]?head|\b(?:above|over) (?:(?:the|your|my) )?head\b|\barms?\b|kandh|khand|khambh|khabh|bhuj|thol|modh|skandh|kaandh/,
    /कंध|कन्ध|खांद|स्कन्ध|काँध|कान्ह|मोढ|फाफलि|फाखं|अंस|सिर (?:के |से )?ऊपर|माथ्यावर|डोक्या(?:च्या |पेक्षा )?वर|टाउको\s*माथि/,
    /কাঁধ|কান্ধ|মাথার [উও]পর|মূৰৰ ওপৰ|ખભ|માથા(?:થી)? ઉપર|ಭುಜ|ತಲೆಯ ಮೇಲ|തോൾ|തോള|തലയ്ക്ക[്ു] മുകള|କାନ୍ଧ|ମୁଣ୍ଡ ଉପର|ਮੋਢ|ਸਿਰ ਤੋਂ ਉੱਪਰ/,
    /தோள|தலைக்கு\s*மேல|భుజ|తల(?:కు)?\s*(?:పై|మీద)|کندھ|ڪله|پھۄک|سر (?:سے |کے )?اوپر|سر کان مٿي|ꯂꯦꯡꯕꯥꯟ|ᱛᱟᱨᱮᱱ/,
  ),
  'back-gentle': anyOf(
    /\b(?:low|lower|mid|upper)?back|spine|spinal|neck|lumbar|twist|deep bends?|kamar|nadumu|mudugu|peeth|pith/,
    /पीठ|पिठ|पाठ|फाट|कमर|कंबर|कम्मर|गर्दन|घाँटी|ढाड|रीढ़|पृष्ठ|कटि|ग्रीवा|बिखुं|गोदोना|डाँड़|लक्क/,
    /পিঠ|কোমর|কঁকাল|ঘাড়|ডিঙি|પીઠ|કમર|ગરદન|ಬೆನ್ನ|ಸೊಂಟ|ಕುತ್ತಿಗ|മുതുക|പുറം|കഴുത്ത|ପିଠି|ଅଣ୍ଟା|ବେକ|ਪਿੱਠ|ਲੱਕ|ਗਰਦਨ|முதுக|கழுத்த|వెన్న|నడుము|మెడ/,
    /کمر|گردن|پٔٹ|چيلهه|پٺي|ꯅꯝꯒꯜ|ꯉꯛ|ᱫᱮᱭᱟ|ᱰᱟᱱᱰᱟ/,
  ),
  'balance-support': anyOf(balanceSymptoms, /support|सहार|سہار/),
}
const mentionsRegion = (clause: string) => protections.some(id => regions[id].test(clause))

// Absence can be a separate word or part of the symptom (e.g. ನೋವಿಲ್ಲ).
const absence = anyOf(
  /नही|नाही|नहि|नेई|नै अछि|छैन|नसल्य|नास्ति|न विद्यते|न सन्ति|न वर्तते|नास्त्य|नङा|गैया|गौया|गैयो|मोनाखै|नासा/,
  /নেই|নাই|নয়|নহয়|পোৱা নগ’ল|নাথাকে|নাছিল|নহয়/,
  /નથી|નહિ|નહીં|ವಿಲ್ಲ|ಇಲ್ಲ|ಯಿಲ್ಲ|ഇല്ല|ില്ല|ନାହିଁ|ନାହି|ନାଇଁ|ନଥି|ਨਹੀਂ|ਨਹੀ|ਨਹਿਂ/,
  /[இி]?ல்லை|கிடையாது|లేదు|లేవు|లేని|లేదని|లేకుండా/,
  /نہیں|نہيں|ناهي|ناهن|ڪونهي|ڪونھي|نٿو|ناہِ|چھُ?\s*نہ|نہٕ/,
  /ꯂꯩꯇ|ꯅꯥꯗꯦ|ꯅꯥꯇꯦ|ꯅꯥꯏꯗꯦ|ꯅꯥꯔꯣꯏ|ꯐꯪꯗꯦ|ᱵᱟᱝ|ᱵᱟᱹᱱᱩ|ᱵᱟᱱᱩ/,
  /\b(?:nahi+n?|nahee?n?|naahi|nein|nai|nei|noy|nathi|chh?aina|nasti|gaiya|illa|illai|illae|ledu|levu|leydhu|ledhu|naahe|leite|banu|bang)\b/,
)
const pain = anyOf(
  /\b(?:pain(?:ful|s)?|hurts?|(?:back|neck|knee|shoulder)?aches?|aching|sore(?:ness)?|discomfort|dard|darad|noppi|vali|novu|vedana|byatha|batha|betha|bikh|pida|peeda|jantrana|yantrana|hasu|naba|soor|dukh\w*)\b/,
  /दर्द|दरद|पीडा|पीड़|शूल|दुख|वेदना|पीड़ा|रुजा|सानाय|ব্যথা|বিষ|দুখ|দূখ|દુખ|ನೋವ|വേദന|ଯନ୍ତ୍ରଣା|ବ୍ୟଥା|ਦਰਦ|வலி|నొప్పి|درد|دگ|سور|ᱦᱟᱹ?ᱥᱩ|ꯅꯥꯕ|ꯅꯥꯏ|ꯅꯥꯔꯦ/,
)
const injury = /injur|strain|sprain|fracture|\btear\b|chot|gaayam|kaayam|aghat|parikku|चोट|मोच|आघात|जखम|আঘাত|ઈજા|ಗಾಯ|പരിക്ക|ଆଘାତ|ਸੱਟ|காயம்|గాయం|چوٹ|ᱪᱚᱴ|ꯁꯣꯛ/
const condition = anyOf(
  pain, injury,
  /restrict|limit|protection|precaution|adjustment|modification|guardrail|contraindication|problem|issue|trouble|symptom|dizz|vertigo|fall risk|risk of fall|imbalance|poor balance|unsteady|light[- ]?headed|wobbly|chakkar/,
  /चक्कर|रोक|प्रतिबंध|निर्बंध|बंदी|निषेध|बेराम|सावस्रिनि नट|বাধা|પ્રતિબંધ|ನಿರ್ಬಂಧ|നിയന്ത്രണ|କଟକଣା|ਰੋਕ|தடை|ఆంక్ష|پابندی/,
  /माथा घूम|মাথা ঘোর|মূৰ ঘূৰ|ચક્કર|ತಲೆಸುತ್ತ|തലകറക്ക|ମୁଣ୍ଡ ବୁଲ|ਚੱਕਰ|தலைச்சுற்ற|తల తిర|కళ్ళు తిర|چکر|چڪر/,
)
const withoutPrefix = /\bwithout\b|बिना|बिनु|विना(?= |$)|بغیر/
const withoutSuffix = /के बिना|रहित|शिवाय|विना(?= |$)|বিহীন|ছাড়া|অবিহনে|વિના|વગર|ರಹಿತ|ವಿಲ್ಲದೆ|ഇല്ലാതെ|ବିନା|ਬਿਨਾਂ|[இி]?ல்லா(?:த|மல்)|[இி]ன்றி|లేకుండా|کے بغیر|کان سواءِ/
const withoutSymptom = anyOf(withoutPrefix, withoutSuffix)
// These symptoms can have their own negation without implying a movement
// restriction. Keep them out of the affirmative condition vocabulary.
const accompanying = anyOf(
  /\b(?:swelling|o?edema|redness|bruising|numbness|tingling|fever|nausea|sujan|soojan)\b/,
  /सूजन|सूज|सुन्निएको|शोथ[ःं]?|फुलाव|ফোলা|ফুলা|স্ফীতি|સોજ[ોા]|ଫୁଲା|ସୁଜନ|ਸੋਜ/,
  /ಊತ|വീക്കം|വീക്കമ|வீக்கம்|வீக்கம|వాపు|سوجن|سوڄ/,
)
const beforeSymptom = anyOf(withoutPrefix, /\bno\b/)
const afterSymptom = anyOf(withoutSuffix, absence, /ना(?= |$)/)
const absentCompanion = new RegExp(
  `(?:${beforeSymptom.source}) *(?:any |visible |significant )*(?:${accompanying.source})|` +
  `(?:${accompanying.source}) *(?:${afterSymptom.source})`, 'u',
)
const alternative = /(?:^| )(?:or|nor|या|अथवा|किंवा|वा|বা|অথবা|કે|ಅಥವಾ|അല്ലെങ്കിൽ|କିମ୍ବା|ਜਾਂ|அல்லது|లేదా|یا|يا)(?= |$)/
const negative = /\b(?:no|not|without|never|denies|denied|doesn['’]t|don['’]t|hasn['’]t|free of|free from|absent|none|resolved|nil|negative for|na)\b|(?:^|\s)(?:न|ना|मत|নাই|না|ન|ના|ନ|ਨਾ|نہ|مت|نه)(?=\s|$)/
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
  /\bno (?:arms?|hands?) (?:above|over|higher than) (?:(?:the|your|my) )?(?:shoulders?|head)\b/,
  /\b(?:sit|sits|sitting|crouch\w*|baith\w*|bosben|boshben|basantu|kurch\w*|koorch\w*|utkaar\w*|utkar\w*)\b/,
  /बैठ|बैस|बसू|बस्न|उकड़|उकड|टेक|उपविश|বস|বহি|ঝুঁক|নত হ|বাঁক|બેસ|વળ|બેઠ|ਬੈਠ|ਟੇਕ|ବସ|ଆଣ୍ଠେଇ|ଝୁକ/,
  /ಕುಳಿತ|ಕೂರ|ಮಂಡಿಯೂರ|ಬಾಗ|ಬಗ್ಗ|ഇരിക്ക|ഇരുന്ന|മുട്ടുകുത്ത|കുനി|அமர|உட்கார|குந்த|மண்டியிட|குனி|కూర్చ|మోకరిల్ల|వంగ/,
  /بیٹھ|ٹیک|ويه|ويھ|گوڏا کوڙ|ꯐꯝ|ᱫᱩᱲᱩᱵ/,
  /\b(?:squat\w*|kneel\w*|rais\w*|lift\w*|reach\w*|over[- ]?head|bend\w*|flexion|twist\w*|stand\w*|avoid|use support|modantu|nobhongabo|modo|vakay|nakhumchyaunuhos|namayet|korben|tola|tulben)\b/,
  /उठा|उचल|डाल|झुक|मोड़|मोड|चढा|वाकव|वाकय|बचें|स्क्व[ाैॉ]ट|तोल्नु|खुम्च|नमय|नमा|उत्थाप|ऊर्ध्व|सिर के ऊपर|माथ्यावरून|डोक्याच्या वर|टाउकोमाथि/,
  /তুল|তোল|উঠ|ভাঁজ|ভঙ|বাঁকা|নম|স্কোয়াট|স্কুৱাট|মাথার উপর|মূৰৰ ওপৰ/,
  /ઊંચ|નમવ|વાળ|ઝૂક|સ્ક્વોટ|ಎತ್ತ|ತಪ್ಪಿಸ|ಬಗ್ಗಿಸ|ಮಡಚ|ಸ್ಕ್ವಾಟ್|ഉയർത്ത|മടക്ക|കുനിയ|സ്ക്വാട്ട്|ଉଠା|ମୋଡ଼|ନଇଁ|ବାଙ୍କ|ସ୍କ୍ୱାଟ/,
  /ਚੁੱਕ|ਮੋੜ|ਝੁਕ|ਸਕੁਐਟ|உயர்த்த|தூக்க|வளைக்க|குனிய|ஸ்குவாட்|తీయ|ఎత్త|వంచ|ఒంగ|స్క్వాట్/,
  /اٹھا|موڑ|موڙ|جھک|جهڪ|سکواٹ|اسکواٹ|کھس|خَم|ꯁ꯭ꯀ꯭ꯋꯥꯠ|ꯊꯥꯡꯒꯠ|ꯀꯣꯟ|ꯂꯨꯞ|ᱥᱠᱣᱟᱴ|ᱛᱩᱞ|ᱞᱟᱛᱟᱨ|ᱠᱚᱪᱟ/,
)
const noRestriction = /\b(?:no|without)(?:\s+[a-z-]+){0,4}\s+(?:restrictions?|limitations?|precautions?|contraindications?)\b/
const negativeImperative = anyOf(
  /\b(?:(?:do|must|should) not|don['’]t|never) (?:sit|crouch)\b/,
  /(?:^| )(?:न|ना|मत|नहीं|नहि|नेईं)\s*(?:बैठ|बैस|बस्न|टेक|उपविश)|(?:نہ|مت)\s*(?:بیٹھ|ٹیک)|نه\s*(?:ويه|ويھ)|ਨਾ\s*(?:ਬੈਠ|ਟੇਕ)|ન\s*(?:બેસ|વળ)/,
  /(?:বসবেন|বসো|বসিস|ঝুঁকবেন|বাঁকবেন|তুলুন|তুলবে)\s*না|(?:তুলতে|ভাঁজ করতে) নেই|নবহিব|(?:ବସନ୍ତୁ|ବସିବେ|ଆଣ୍ଠେଇବେ|ମୋଡ଼ନ୍ତୁ|ଉଠାନ୍ତୁ|ଉଠାଇବେ)\s*ନାହିଁ/,
  /(?:அமர|உட்கார|குந்த|மண்டியிட|குனிய|வளைக்க|மடக்க|உயர்த்த|தூக்க)ாதீ(?:ர்|ங்க)|(?:కూర్చో|మోకరిల్ల|వంగ|వంచ|ఎత్త)(?:వద్దు|కండి|ొద్దు)/,
  /\b(?:(?:do|must|should) not|don['’]t|cannot|can['’]t|never|no) (?:(?:perform|do|attempt) )?(?:deep |over[- ]?head )?(?:knee |shoulder |arm )?(?:rais(?:e|ing)|reach|lift|bend|flexion|twist|squat|kneel|stand)/,
  /\bno over[- ]?head (?:arm )?(?:exercises?|press(?:es)?|work|movements?|activit(?:y|ies)|motions?)\b/,
  /(?:^| )(?:न|नहीं|ना|मत|नहि|नेईं)\s*(?:उठा|उचल|झुक|डाल|मोड़|मोड|नमय|खुम्च)| न हों|(?:نہ|مت)\s*(?:اٹھا|موڑ|جھک)|نه\s*(?:موڙ|اٺا|جهڪ)|ਨਾ\s*(?:ਮੋੜ|ਚੁੱਕ|ਝੁਕ)|ન\s*(?:વાળ|ઊંચ|ઝૂક)|(?:করবেন|তুলবেন|তোলা যাবে|করা যাবে|বাঁকাবেন)\s*না/,
  /\b(?:na|nahi|mat) (?:utha|mod|mor|valo|jhuk|baith)|vaddu\b|vendaam|vendam|aruthu\b|bedi\b|\bnakat?\b|korben na|\bmat karo\b/,
)
const prohibited = anyOf(
  /\b(?:prohibited|forbidden|not (?:recommended|allowed|cleared|advised))\b/,
  /मना|मनाही|मनाइ|निषेध|निषिद्ध|वर्जित|वर्जयेत्|उचित नहीं|যাবে না|উচিত নয়|নিষেধ|বারণ|নকৰিব|নাপায়|মনা|منع|ممنوع|جائز نہیں|ممنوع آهي/,
  /ಕೂಡದು|ಬಾರದು|പാടില്ല|கூடாது|కూడదు|କରିବେ ନାହିଁ|ਮਨ੍ਹਾ|મનાઈ|ꯇꯧꯔꯣꯏ|ᱵᱟᱝ\s*ᱜᱟᱱᱚᱜ/,
)
const limit = /\b(?:avoids?|limit|restrict|refrain|stop|skip|use support)\b|बचें|बचाव|टाळा|नका|नाकात|बचावें|निषेध|वर्जयेत्|दा खालाम|এড়িয়ে|এড়িয়ে|নকৰিব|নভঙাব|নুঠাব|ટાળ|ತಪ್ಪಿಸ|ಬೇಡಿ|ഒഴിവാക്ക|രുത്|ଏଡ଼ା|ਬਚੋ|வேண்டாம்|தவிர்க்க|వద్దు|నివారించ|پرهیز|مہٕ ک|ꯇꯧꯒꯅꯨ|ᱟᱞᱚᱢ/

function hasDirective(clause: string) {
  if (negativeImperative.test(clause) || (movement.test(clause) && prohibited.test(clause))) return true
  // A symptom can explain a prohibition. Scope negation to the movement
  // before its reason, keeping the whole clause for body-region evidence.
  const [instruction] = clause.split(/\b(?:due to|because(?: of)?|owing to|secondary to|on account of)\b/, 1)
  return movement.test(instruction) && !condition.test(instruction) &&
    (negative.test(instruction) || absence.test(instruction))
}

function classify(clause: string) {
  if (identifier.test(clause) && (negative.test(clause) || /\b(?:avoid|remove|exclude)\b/.test(clause))) return 'denial'
  const future = pending.exec(clause)
  // "No lifting restrictions" denies a limit. "No lifting until restrictions
  // are lifted" prohibits movement now, even if the same words occur later.
  if (noRestriction.test(future ? clause.slice(0, future.index) : clause) ||
      /\b(?:no need to|not required to|no longer (?:needs?|requires?)|(?:do(?:es)? not|do(?:es)?n['’]t) (?:need|require))\b/.test(clause)) return 'denial'
  const directive = hasDirective(clause)
  if (future) {
    if (directive || limit.test(clause) || movement.test(clause)) return 'limit'
    if (condition.test(clause) || clearance.test(clause) || /clearance|pending|awaiting/.test(clause)) return 'pending'
  }
  if (clearance.test(clause)) return 'denial'
  if (directive) return 'limit'
  const symptom = condition.test(clause) || accompanying.test(clause)
  if (negative.test(clause) && (symptom || /\b(?:need|require|recommended|support)\b/.test(clause))) return 'denial'
  if (withoutSymptom.test(clause) && symptom) return 'denial'
  // A bare absence such as “নেই” has no symptom or region to deny.
  if (absence.test(clause) && (symptom || mentionsRegion(clause))) return 'denial'
  if (limit.test(clause)) return 'limit'
  return condition.test(clause) ? 'finding' : 'neutral'
}

// Only isolate a negated symptom if a finding remains. Keep shared denials
// ("without swelling or knee pain") and any other negation or clearance.
function scopeSymptoms(clause: string) {
  if (!accompanying.test(clause) || !condition.test(clause)) return [clause]
  const match = absentCompanion.exec(clause)
  if (!match || classify(clause) !== 'denial') return [clause]
  const before = clause.slice(0, match.index).trim()
  const after = clause.slice(match.index + match[0].length).trim()
  const rest = (before + ' ' + after).trim()
  if (classify(rest) !== 'finding') return [clause]
  if (condition.test(before)) {
    if (alternative.test(before) || (condition.test(after) && !mentionsRegion(after))) return [clause]
    // A region named after "without" belongs to the absent symptom.
    return [before, clause.slice(match.index)]
  }
  if (match[0].startsWith('no ') || alternative.test(after)) return [clause]
  return [rest, match[0]]
}

const boundary = /[.;!?\n।॥؛۔꯫᱾]|\b(?:but|however|although|though)\b|\s(?:लेकिन|परंतु|मगर|मात्र|पण|किंतु|কিন্তু|কিন্ত|પણ|ਪਰ|କିନ୍ତୁ|ஆனால்|కానీ|ಆದರೆ|പക്ഷേ|لیکن|مگر)\s/
// Alternatives joined by "or" or its equivalents share a predicate, even
// with repeated nouns ("no knee pain or shoulder pain").
const conjunction = anyOf(
  /[,،]|\s+(?:and|aur|ani|ebong|mattu|mariyu|matrum|और|आणि|आनी|आनि|आरो|ते|आ|औरि|र|च|এবং|আর|আৰু|અને|ಮತ್ತು|കൂടാതെ|ഒപ്പം|ଏବଂ|ਅਤੇ|மற்றும்|మరియు|اور|۽|تہٕ|ꯑꯃꯁꯨꯡ|ᱟᱨ)\s+/,
  // पर and پر can also mean "on". Require predicates on both sides.
  / (?:पर|परन्तु|किन्तु|तर|नाथाय|पूण|मुदा|তবে|কিন্তুও|എന്നാൽ|پر|ꯑꯗꯨꯕꯨ|ᱢᱮᱱᱠᱷᱟᱱ|lekin|magar|par) /,
)
const consequence = anyOf(
  /:| (?:so|therefore|hence|isliye|isiliye|इसलिए|इसलिये|इसीलिए|त्यामुळे|म्हणून|त्यसैले|तसर्थ|तस्मात्|अतः|बेखायनो|इसलेई|देखून|तेँ|एहि लेल) /,
  / (?:তাই|সুতরাং|সেয়ে|সেয়ে|તેથી|એટલે|ಆದ್ದರಿಂದ|ಹಾಗಾಗಿ|അതുകൊണ്ട്|അതിനാൽ|ତେଣୁ|ਇਸ ਲਈ|ਇਸ ਕਰਕੇ|ஆகவே|எனவே|அதனால்|కాబట్టి|అందుకే|అందువల్ల) /,
  / (?:اس لیے|اس لئے|تنهنڪري|امہٕ موجوب|ꯃꯔꯝ ꯑꯗꯨꯅ|ᱚᱱᱟ ᱠᱷᱟᱛᱤᱨ) /,
)
const separators = new RegExp('(' + conjunction.source + '|' + consequence.source + ')', 'u')
// An incidental movement ("shoulders on overhead reach") is a qualifier.
// Split it off only when it carries its own instruction or finding.
const predicate = anyOf(condition, identifier, negativeImperative, prohibited, clearance, absence, limit, pending)

function* clauses(text: string) {
  const normalized = text.normalize('NFKC').toLowerCase().replace(/[\u200b-\u200d]/g, '').replace(/[^\S\n]+/g, ' ')
  for (const sentence of normalized.split(boundary)) {
    // Keep a bare list of regions together. After a complete finding, a
    // negative starts a new clause even if its spoken verb is unfamiliar.
    let clause = ''
    let hasPredicate = false
    const parts = sentence.split(separators)
    for (let i = 0; i < parts.length; i += 2) {
      const next = parts[i].trim()
      if (!next) continue
      const hasNextPredicate = predicate.test(next) || hasDirective(next)
      const negated = negative.test(next)
      // A colon can introduce the value of a finding ("pain: none").
      // Keep a regionless instruction with the finding it relies on.
      const result = i > 0 && consequence.test(parts[i - 1])
      const split = result
        ? classify(next) === 'limit' && (mentionsRegion(next) || classify(clause + ' ' + next) !== 'limit')
        : hasNextPredicate || negated
      if (hasPredicate && split) {
        yield* scopeSymptoms(clause)
        clause = ''
        hasPredicate = false
      }
      clause = clause ? clause + ' ' + next : next
      // “Don't overdo it, knee pain” has two clauses. “No knee and
      // shoulder pain” instead shares the denial across the bare regions.
      hasPredicate ||= hasNextPredicate || (negated && !mentionsRegion(next))
    }
    if (clause) yield* scopeSymptoms(clause)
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
    accompanyingOnly: accompanying.test(clause) && !condition.test(clause) && !clearance.test(clause),
    past: historical.test(clause),
    rest: atRest.test(clause),
    moving: active.test(clause) || movement.test(clause),
  }
}
type Context = ReturnType<typeof context>
function independent(finding: Context, denial: Context) {
  return denial.accompanyingOnly || (denial.past && !finding.past) ||
    (denial.rest && finding.moving) || (denial.moving && finding.rest) ||
    (denial.injury && !denial.pain && finding.pain && !finding.injury) ||
    (denial.pain && !denial.injury && finding.injury && !finding.pain)
}

const standingAid = anyOf(
  /\b(?:wall|chair|cane|walker|handrail|deewar|kursi)\b/,
  /दीवार|कुर्सी|भिंत|खुर्ची|دیوار|کرسی|দেওয়া[লৰ]|দেয়াল|চেয়ার|দেৱাল|চকী/,
  /ಗೋಡೆ|ಕುರ್ಚಿ|గోడ|కుర్చీ|சுவர|நாற்காலி|ചുമര|കസേര|દીવાલ|ખુરશી|ਕੰਧ|ਕੁਰਸੀ|କାନ୍ଥ|ଚେୟାର/,
)
const supportingAction = anyOf(
  /\b(?:hold|lean|need|use|support|require|sahara)\b|(?:cannot|can['’]t|do not|don['’]t|never) (?:stand|walk) without/,
  /खड़|सहार|आधार|کھڑ|سہار|ধর|হাত রাখ|ভৰ/,
  /ಆಸರೆ|ಆಧಾರ|పట్టు|ఆధార|సహాయ|பிடி|ஆதர|പിടി|താങ്ങ്|ટેકો|ਸਹਾਰ|ଧର/,
)

function standingSupport(clause: string) {
  const text = clause.replace(/\b(?:back|lumbar|knee|neck|shoulder) supports?\b/g, '')
  return (standingAid.test(text) && supportingAction.test(text)) ||
    (/support|सहार|سہار/.test(text) && /stand|walk|खड़|चलने|کھڑ|چلنے/.test(text)) ||
    /\b(?:use|need|require) support\b|गिरने|गिरता|गिरती|گرنے|گرنا/.test(text)
}

// A back support or brace alone does not imply trouble standing. Keep an
// explicit balance finding even when its calibrated score is unusually low.
export function hasBalanceEvidence(text: string) {
  for (const clause of clauses(text)) {
    if (classify(clause) === 'denial') continue
    if (balanceSymptoms.test(clause) || standingSupport(clause)) return true
  }
  return false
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
    const aid = standingSupport(clause)
    const targets = protections.filter(id => id === 'balance-support'
      ? aid || balanceSymptoms.test(clause) : regions[id].test(clause))
    const classified = classify(clause)
    const kind = aid && classified === 'neutral' ? 'limit' : classified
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
  const contradicts = (id: Protection, source: 'note' | 'summary') => {
    if (explicitLimits.has(id)) return false
    const denials = rejected.get(id)
    if (denials) return !findings.get(id)?.some(finding => denials.every(denial => independent(finding, denial)))
    return !mentioned.has(id) && (unscoped || source === 'note' && hasDenial)
  }
  const supported = protections.filter(id =>
    (explicitLimits.has(id) || (findings.get(id)?.some(finding => !finding.past) ?? false)) &&
    !contradicts(id, 'note'),
  )
  return {
    onlyDenials: hasDenial && onlyDenials,
    conflictsWithNone,
    hasScopedEvidence,
    supported,
    contradicts,
  }
}
