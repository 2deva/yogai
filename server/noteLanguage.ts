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
export const documentCodes = Object.keys(summaries)
export function documentLanguage(hint: unknown): DocumentLanguage | 'auto' {
  const code = typeof hint === 'string' ? hint.trim() : ''
  if (code === 'or-IN') return 'od-IN'
  return Object.hasOwn(summaries, code) ? code as DocumentLanguage : 'auto'
}

const scripts = {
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
  Devanagari: 'hi-IN', Bengali: 'bn-IN', Arabic: 'ur-IN', Gurmukhi: 'pa-IN',
  Gujarati: 'gu-IN', Kannada: 'kn-IN', Malayalam: 'ml-IN', Odia: 'od-IN',
  Tamil: 'ta-IN', Telugu: 'te-IN', 'Ol Chiki': 'sat-IN', 'Meetei Mayek': 'mni-IN',
} as const

// Latin headings and clinic names often occur alongside a native-script note.
export function noteLanguage(note: string, hint: unknown) {
  const letters = note.match(/\p{L}/gu) ?? []
  let dominant: keyof typeof scripts | undefined
  let most = 0
  for (const name of Object.keys(scripts) as (keyof typeof scripts)[]) {
    const count = letters.filter(letter => scripts[name].test(letter)).length
    if (count > most) {
      most = count
      dominant = name
    }
  }
  const script = dominant ? scripts[dominant] : /\p{Script=Latin}/u
  const code = documentLanguage(hint)
  return {
    script: dominant ?? 'Latin',
    matches(summary: string) {
      const letters = summary.match(/\p{L}/gu) ?? []
      return letters.filter(letter => script.test(letter)).length > letters.length / 2
    },
    fallback(outcome: ScanOutcome, detected?: unknown) {
      const language = [code, documentLanguage(detected)].find(
        candidate => candidate !== 'auto' && (!dominant || script.test(summaries[candidate][0])),
      )
      const resolved = language && language !== 'auto' ? language : dominant ? fallbackLanguage[dominant] : 'en-IN'
      return summaries[resolved][{ restrictions: 0, none: 1, unrelated: 2, uncertain: 3 }[outcome]]
    },
  }
}
