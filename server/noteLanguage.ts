import type { DocumentLanguage, ScanOutcome } from '../src/engine/noteTypes.js'

// A short, non-identifying fallback for each outcome. Never copy the OCR text,
// which can include patient names and other personal information.
const summaries = {
  'en-IN': ['Comfort adjustments applied from your note.', 'No specific comfort restrictions were found in this note.', 'No medical or injury notes were found in this upload, so no comfort adjustments were applied.', 'The note was unclear.'],
  'hi-IN': ['नोट के अनुसार अभ्यास बदला गया है।', 'अभ्यास पर कोई रोक नहीं मिली।', 'स्वास्थ्य संबंधी नोट नहीं मिला।', 'नोट स्पष्ट नहीं है।'],
  'bn-IN': ['নোট অনুযায়ী অনুশীলন বদলানো হয়েছে।', 'অনুশীলনে কোনো বাধা পাওয়া যায়নি।', 'স্বাস্থ্য সংক্রান্ত নোট পাওয়া যায়নি।', 'নোটটি স্পষ্ট নয়।'],
  'gu-IN': ['નોંધ મુજબ અભ્યાસ બદલ્યો છે.', 'અભ્યાસ પર કોઈ પ્રતિબંધ મળ્યો નથી.', 'આરોગ્યની નોંધ મળી નથી.', 'નોંધ સ્પષ્ટ નથી.'],
  'kn-IN': ['ಟಿಪ್ಪಣಿಯಂತೆ ಅಭ್ಯಾಸ ಬದಲಿಸಲಾಗಿದೆ.', 'ಅಭ್ಯಾಸಕ್ಕೆ ಯಾವುದೇ ನಿರ್ಬಂಧ ಕಂಡುಬಂದಿಲ್ಲ.', 'ಆರೋಗ್ಯದ ಟಿಪ್ಪಣಿ ಕಂಡುಬಂದಿಲ್ಲ.', 'ಟಿಪ್ಪಣಿ ಸ್ಪಷ್ಟವಾಗಿಲ್ಲ.'],
  'ml-IN': ['കുറിപ്പനുസരിച്ച് പരിശീലനം മാറ്റി.', 'പരിശീലനത്തിന് നിയന്ത്രണങ്ങളൊന്നും കണ്ടില്ല.', 'ആരോഗ്യവുമായി ബന്ധപ്പെട്ട കുറിപ്പ് കണ്ടില്ല.', 'കുറിപ്പ് വ്യക്തമല്ല.'],
  'mr-IN': ['नोंदीनुसार सराव बदलला आहे.', 'सरावावर कोणतेही निर्बंध आढळले नाहीत.', 'आरोग्यविषयक नोंद आढळली नाही.', 'नोंद स्पष्ट नाही.'],
  'od-IN': ['ଟିପ୍ପଣୀ ଅନୁସାରେ ଅଭ୍ୟାସ ବଦଳିଛି।', 'ଅଭ୍ୟାସ ପାଇଁ କୌଣସି କଟକଣା ମିଳିଲା ନାହିଁ।', 'ସ୍ୱାସ୍ଥ୍ୟ ସମ୍ବନ୍ଧୀୟ ଟିପ୍ପଣୀ ମିଳିଲା ନାହିଁ।', 'ଟିପ୍ପଣୀ ସ୍ପଷ୍ଟ ନୁହେଁ।'],
  'pa-IN': ['ਨੋਟ ਮੁਤਾਬਕ ਅਭਿਆਸ ਬਦਲਿਆ ਗਿਆ ਹੈ।', 'ਅਭਿਆਸ ਉੱਤੇ ਕੋਈ ਰੋਕ ਨਹੀਂ ਮਿਲੀ।', 'ਸਿਹਤ ਸੰਬੰਧੀ ਨੋਟ ਨਹੀਂ ਮਿਲਿਆ।', 'ਨੋਟ ਸਪਸ਼ਟ ਨਹੀਂ ਹੈ।'],
  'ta-IN': ['குறிப்பின்படி பயிற்சி மாற்றப்பட்டது.', 'பயிற்சிக்குத் தடைகள் எதுவும் காணப்படவில்லை.', 'உடல்நலக் குறிப்பு கிடைக்கவில்லை.', 'குறிப்பு தெளிவாக இல்லை.'],
  'te-IN': ['గమనిక ప్రకారం సాధన మార్చాం.', 'సాధనపై ఆంక్షలు కనిపించలేదు.', 'ఆరోగ్యానికి సంబంధించిన గమనిక కనిపించలేదు.', 'గమనిక స్పష్టంగా లేదు.'],
  'as-IN': ['টোকা অনুসৰি অনুশীলন সলনি কৰা হৈছে।', 'অনুশীলনত কোনো বাধা পোৱা নগ’ল।', 'স্বাস্থ্যৰ টোকা পোৱা নগ’ল।', 'টোকাটো স্পষ্ট নহয়।'],
  'brx-IN': ['नट मथे सरावखौ सोलायनाय जाबाय।', 'सरावाव जेबो हेंथा मोनाखै।', 'सावस्रिनि नट मोनाखै।', 'नटआ रोखा नङा।'],
  'doi-IN': ['नोट मताबक अभ्यास बदलेआ गेआ ऐ।', 'अभ्यास पर कोई रोक नेईं मिली।', 'सेहत दा नोट नेईं मिलेआ।', 'नोट साफ नेईं ऐ।'],
  'kok-IN': ['नोंदी प्रमाण सराव बदलला.', 'सरावाचेर कसलीच बंदी मेळूंक ना.', 'भलायकेची नोंद मेळूंक ना.', 'नोंद स्पश्ट ना.'],
  'ks-IN': ['نوٹ مُطٲبِق مشق بدلٲوِتھ آیہٕ۔', 'مشقس پٮ۪ٹھ کانٛہہ پابندی آیہٕ نہٕ اَتھِ۔', 'صحتُک نوٹ میول نہٕ۔', 'نوٹ چھُ نہٕ صاف۔'],
  'mai-IN': ['नोटक अनुसार अभ्यास बदलल गेल।', 'अभ्यास पर कोनो रोक नहि भेटल।', 'स्वास्थ्य संबंधी नोट नहि भेटल।', 'नोट स्पष्ट नहि अछि।'],
  'mni-IN': ['ꯅꯣꯠ ꯑꯁꯤꯒꯤ ꯃꯇꯨꯡ ꯏꯟꯅꯥ ꯌꯣꯒꯥ ꯍꯣꯡꯂꯦ꯫', 'ꯑꯊꯤꯡꯕꯥ ꯐꯪꯗꯦ꯫', 'ꯍꯛꯁꯦꯜꯒꯤ ꯅꯣꯠ ꯐꯪꯗꯦ꯫', 'ꯅꯣꯠ ꯑꯁꯤ ꯃꯌꯦꯛ ꯁꯦꯡꯗꯦ꯫'],
  'ne-IN': ['टिपोटअनुसार अभ्यास परिवर्तन गरियो।', 'अभ्यासमा कुनै रोक भेटिएन।', 'स्वास्थ्यसम्बन्धी टिपोट भेटिएन।', 'टिपोट स्पष्ट छैन।'],
  'sa-IN': ['टिप्पण्यनुसारम् अभ्यासः परिवर्तितः।', 'अभ्यासे कश्चिदपि निषेधो न प्राप्तः।', 'स्वास्थ्यसम्बन्धिनी टिप्पणी न प्राप्ता।', 'टिप्पणी अस्पष्टा अस्ति।'],
  'sat-IN': ['ᱱᱚᱴ ᱞᱮᱠᱟᱛᱮ ᱡᱚᱜᱚ ᱵᱚᱫᱚᱞ ᱮᱱᱟ᱾', 'ᱡᱟᱦᱟᱱ ᱢᱟᱱᱟ ᱵᱟᱝ ᱧᱟᱢ ᱮᱱᱟ᱾', 'ᱱᱤᱨᱚᱜ ᱱᱚᱴ ᱵᱟᱝ ᱧᱟᱢ ᱮᱱᱟ᱾', 'ᱱᱚᱴ ᱫᱚ ᱥᱟᱯᱷᱟ ᱵᱟᱝᱟ᱾'],
  'sd-IN': ['نوٽ موجب مشق تبديل ڪئي وئي.', 'مشق تي ڪا پابندي نه ملي.', 'صحت جو نوٽ نه مليو.', 'نوٽ صاف ناهي.'],
  'ur-IN': ['نوٹ کے مطابق مشق بدل دی گئی ہے۔', 'مشق پر کوئی پابندی نہیں ملی۔', 'صحت سے متعلق نوٹ نہیں ملا۔', 'نوٹ واضح نہیں ہے۔'],
} satisfies Record<DocumentLanguage, [restrictions: string, none: string, unrelated: string, uncertain: string]>

// For transliterated notes, keep the language identified by metadata in the
// same alphabet as the document, even if a summary needs to be repaired.
const romanized = {
  'en-IN': summaries['en-IN'],
  'hi-IN': ['Note ke anusaar abhyas badla gaya hai.', 'Abhyas par koi rok nahin mili.', 'Swasthya sambandhi note nahin mila.', 'Note spasht nahin hai.'],
  'bn-IN': ['Note onujayi onushilon bodlano hoyechhe.', 'Onushilone kono badha paoa jayni.', 'Swasthyo songkranto note paoa jayni.', 'Noteti sposhto noy.'],
  'gu-IN': ['Nondh mujab abhyas badalyo chhe.', 'Abhyas par koi pratibandh malyo nathi.', 'Arogyani nondh mali nathi.', 'Nondh spasht nathi.'],
  'kn-IN': ['Tippaniyante abhyasa badalayisalagide.', 'Abhyasakke yavude nirbandha kandubandilla.', 'Arogyada tippani kandubandilla.', 'Tippani spashtavagilla.'],
  'ml-IN': ['Kurippanusarichu parisheelanam maatti.', 'Parisheelanathinu niyanthranangalonnum kandilla.', 'Arogyavumayi bandhappetta kurippu kandilla.', 'Kurippu vyakthamalla.'],
  'mr-IN': ['Nondinusar sarav badalala aahe.', 'Saravavar konatehi nirbandh aadhalale nahit.', 'Arogyavishayak nond aadhalali nahi.', 'Nond spashta nahi.'],
  'od-IN': ['Tippani anusare abhyasa badalichhi.', 'Abhyasa pain kaunasi katakana milila nahin.', 'Swasthya sambandhiya tippani milila nahin.', 'Tippani spashta nuhen.'],
  'pa-IN': ['Note mutabak abhyaas badliya gaya hai.', 'Abhyaas utte koi rok nahi mili.', 'Sehat sambandhi note nahi milya.', 'Note spasht nahi hai.'],
  'ta-IN': ['Kurippinpadi payirchi maatrappattathu.', 'Payirchikku thadaigal kaanappadavillai.', 'Udalnala kurippu kidaikkavillai.', 'Kurippu thelivaga illai.'],
  'te-IN': ['Gamanika prakaram sadhana marcham.', 'Sadhanapai ankshalu kanipinchaledu.', 'Arogyaniki sambandhinchina gamanika kanipinchaledu.', 'Gamanika spashtanga ledu.'],
  'as-IN': ['Toka onuxori onuxilon soloni kora hoise.', 'Onuxilonot kunu badha puwa nogol.', 'Swasthyor toka puwa nogol.', 'Tokatu sposto nohoi.'],
  'brx-IN': ['Not mothe sorabkhou solainai jabai.', 'Sorabao jebo hentha monakhai.', 'Sawsrini not monakhai.', 'Not-a rokha nonga.'],
  'doi-IN': ['Note matabak abhyaas badleya gea ai.', 'Abhyaas par koi rok nein mili.', 'Sehat da note nein mileya.', 'Note saaf nein ai.'],
  'kok-IN': ['Nondi praman sarav badalla.', 'Saravacher kaslich bondi mellunk na.', 'Bholaykechi nond mellunk na.', 'Nond sposht na.'],
  'ks-IN': ['Note mutabiq mashq badlaavith aayi.', 'Mashqas peth kaanh pabandi aayi na athi.', 'Sehatuk note myol na.', 'Note chhu na saaf.'],
  'mai-IN': ['Notak anusar abhyas badalal gel.', 'Abhyas par kono rok nahi bhetal.', 'Swasthya sambandhi note nahi bhetal.', 'Note spasht nahi achhi.'],
  'mni-IN': ['Note asigi matung inna yoga hongle.', 'Athingba phangde.', 'Hakshelgi note phangde.', 'Note asi mayek sengde.'],
  'ne-IN': ['Tipot anusar abhyas pariwartan gariyo.', 'Abhyasma kunai rok bhetiyena.', 'Swasthya sambandhi tipot bhetiyena.', 'Tipot spashta chhaina.'],
  'sa-IN': ['Tippanyanusaram abhyasah parivartitah.', 'Abhyase kashchidapi nishedho na praptah.', 'Swasthyasambandhini tippani na prapta.', 'Tippani aspashta asti.'],
  'sat-IN': ['Not lekate jogo bodol ena.', 'Jahan mana bang nyam ena.', 'Nirog not bang nyam ena.', 'Not do sapha banga.'],
  'sd-IN': ['Note moojib mashq tabdeel kai wai.', 'Mashq te ka pabandi na mili.', 'Sehat jo note na milyo.', 'Note saaf naahe.'],
  'ur-IN': ['Note ke mutabiq mashq badal di gayi hai.', 'Mashq par koi pabandi nahin mili.', 'Sehat se mutalliq note nahin mila.', 'Note wazeh nahin hai.'],
} satisfies Record<DocumentLanguage, [string, string, string, string]>
export const documentCodes = Object.keys(summaries)
export function documentLanguage(hint: unknown): DocumentLanguage | 'auto' {
  const code = typeof hint === 'string' ? hint.trim() : ''
  if (code === 'or-IN') return 'od-IN'
  return Object.hasOwn(summaries, code) ? code as DocumentLanguage : 'auto'
}

const scripts = {
  Latin: /\p{Script=Latin}/u,
  Devanagari: /\p{Script=Devanagari}/u,
  Bengali: /\p{Script=Bengali}/u,
  Arabic: /\p{Script=Arabic}/u,
  Gurmukhi: /\p{Script=Gurmukhi}/u,
  Gujarati: /\p{Script=Gujarati}/u,
  Kannada: /\p{Script=Kannada}/u,
  Malayalam: /\p{Script=Malayalam}/u,
  Odia: /\p{Script=Oriya}/u,
  Tamil: /\p{Script=Tamil}/u,
  Telugu: /\p{Script=Telugu}/u,
  'Ol Chiki': /\p{Script=Ol_Chiki}/u,
  'Meetei Mayek': /\p{Script=Meetei_Mayek}/u,
}
const fallbackLanguage = {
  Latin: 'en-IN',
  Devanagari: 'hi-IN', Bengali: 'bn-IN', Arabic: 'ur-IN', Gurmukhi: 'pa-IN',
  Gujarati: 'gu-IN', Kannada: 'kn-IN', Malayalam: 'ml-IN', Odia: 'od-IN',
  Tamil: 'ta-IN', Telugu: 'te-IN', 'Ol Chiki': 'sat-IN', 'Meetei Mayek': 'mni-IN',
} as const

type Script = keyof typeof scripts

// A complete word or phrase carries more weight than an inflected root or a
// distinctive letter. Count each clue once so repeated headings cannot dominate.
function vocabulary(words: RegExp, roots?: RegExp) {
  const whole = new RegExp('(?<![\\p{L}\\p{M}])(?:' + words.source + ')(?![\\p{L}\\p{M}])', 'giu')
  const partial = roots && new RegExp(roots.source, 'giu')
  return (text: string) =>
    2 * new Set(text.match(whole)).size + (partial ? new Set(text.match(partial)).size : 0)
}

const languageMarkers: Partial<Record<Script, Partial<Record<DocumentLanguage, (text: string) => number>>>> = {
  Devanagari: {
    'brx-IN': vocabulary(/मोनाखै|गैया|नङा|बेराम/, /सावस्रि|खौ/),
    'doi-IN': vocabulary(/गोडे च|नेईं|गेआ ऐ|मिलेआ|बदलेआ/, /गोड्ड/),
    'kok-IN': vocabulary(/गुडघ्यांत|गुडघ्यांक|आसा|आसता|करचें|टाळचें|मेळूंक|सरावाचेर/, /भलायके/),
    'mai-IN': vocabulary(/अछि|छैक|नहि|कोनो|भेटल|बदलल/, /ठेहुन/),
    'ne-IN': vocabulary(/दुखाइ|दुखाई|छैन|गर्नु|नगर्न|भेटिएन|टिपोट|कुनै/, /घुँड|घुंडा/),
    // Bare निषेध is also common in modern languages. Its inflection is useful.
    'sa-IN': vocabulary(/अस्ति|नास्ति|वर्जयेत्|अभ्यासः|निषेधः|निषेधो/, /जानु|शूलम्/),
    'mr-IN': vocabulary(/आहे|नाही|नका|नोंद|बदलला|सराव/, /गुडघ|खांद|दुखण|दुखत|पाठदुखी/),
    'hi-IN': vocabulary(/दर्द है|नहीं|मिला है|अनुसार अभ्यास बदला|करें|है/, /घुटन|कंध/),
  },
  Bengali: {
    'as-IN': vocabulary(/বিষ আছে|বিষ নাই|অনুশীলনত|নহয়/, /[ৰৱ]|আঁঠু|কঁকাল/),
    'bn-IN': vocabulary(/ব্যথা|পাওয়া|হয়েছে/, /হাঁটু/),
  },
  Arabic: {
    'ks-IN': vocabulary(/چھُ|چھِ|نہٕ|کانٛہہ|مشقس/, /[ٲٮۍۄ]/),
    'sd-IN': vocabulary(/ناهي|گوڏي|صحت جو|سور آهي/, /[ٻڄڃڊڏڦڻڳ۾ٽ]/),
    'ur-IN': vocabulary(/گھٹنے|نہیں|کے مطابق|ہے|ہاتھ/),
  },
  Latin: {
    'en-IN': vocabulary(/your|should|avoid|keep|knees?|shoulders?|practice|pain/),
    'te-IN': vocabulary(/noppi|mokali|bhujam|nadumu/),
    'ta-IN': vocabulary(/vali illai|muzhang\w*|tholpattai/),
    'mr-IN': vocabulary(/gudgh\w*|dukhat|aahe/),
    'ne-IN': vocabulary(/dukhai|chhaina/),
    'gu-IN': vocabulary(/ghuntan|dukhavo/),
    'kn-IN': vocabulary(/novu|monakalu/),
    'ml-IN': vocabulary(/vedana illa|kaalmuttu/),
    'pa-IN': vocabulary(/gode vich/),
    'hi-IN': vocabulary(/ghutn\w*|kandh\w*|dard hai/),
  },
}

function identify(script: Script, text: string) {
  const markers = languageMarkers[script] ?? {}
  const normalized = text.toLowerCase()
  let best = 0
  let runnerUp = 0
  let language: DocumentLanguage | undefined
  for (const code of Object.keys(markers) as DocumentLanguage[]) {
    const score = markers[code]!(normalized)
    if (score > best) {
      runnerUp = best
      best = score
      language = code
    } else runnerUp = Math.max(runnerUp, score)
  }
  // A single root or distinctive letter can help when no language is known.
  // Overruling metadata or rejecting a summary takes a full word's lead.
  // In Latin script, shared terms such as ghutne and gudghe need a second
  // clue. An English instruction can still be clear even in a short summary.
  const clearEnglish = language === 'en-IN' && /\b(?:avoid|keep|your|should|practice)\b/.test(normalized)
  const enough = script !== 'Latin' || best >= 4 || clearEnglish
  return {
    inferred: best > runnerUp ? language : undefined,
    strong: enough && best - runnerUp >= 2 ? language : undefined,
  }
}

export function noteLanguage(note: string, hint: unknown) {
  // A standalone report heading carries little information about the body.
  const text = note.normalize('NFC').replace(/^[#* \t]*(?:clinic|medical|physiotherapy|doctor['’]?s?)[ \t]+(?:report|note)[* :\t]*$/gim, '').trim() || note
  const letters = text.match(/\p{L}/gu) ?? []
  let dominant: Script = 'Latin'
  let most = 0
  for (const name of Object.keys(scripts) as (keyof typeof scripts)[]) {
    const count = letters.filter(letter => scripts[name].test(letter)).length
    if (count > most) {
      most = count
      dominant = name
    }
  }
  const script = scripts[dominant]
  const choices = dominant === 'Latin' && most ? romanized : summaries
  function compatible(value: unknown) {
    const code = documentLanguage(value)
    if (code !== 'auto' && (!most || script.test(choices[code][0]))) return code
  }
  const source = identify(dominant, text)
  const resolve = (detected: unknown) =>
    compatible(hint) ?? source.strong ?? compatible(detected) ?? source.inferred
  return {
    script: dominant,
    matches(summary: string, detected?: unknown) {
      const letters = summary.match(/\p{L}/gu) ?? []
      const expected = resolve(detected)
      const summaryLanguage = identify(dominant, summary.normalize('NFC')).strong
      return letters.filter(letter => script.test(letter)).length > letters.length / 2 &&
        (!expected || !summaryLanguage || expected === summaryLanguage)
    },
    fallback(outcome: ScanOutcome, detected?: unknown) {
      const resolved = resolve(detected) ?? fallbackLanguage[dominant]
      return choices[resolved][{ restrictions: 0, none: 1, unrelated: 2, uncertain: 3 }[outcome]]
    },
  }
}
