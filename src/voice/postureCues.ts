import type { Language } from '../catalog'

// Text-only cues use the same speech cache and caption path as bundled cues.
function lines(hinge: string, liftChest: string, showHands: string) {
  return {
    chair_hinge: { text: hinge },
    chair_lift_chest: { text: liftChest },
    show_hands: { text: showHands },
  }
}
export const postureCues: Record<Exclude<Language, 'unknown'>, ReturnType<typeof lines>> = {
  'en-IN': lines('Lean forward slightly from your hips.', 'Lift your chest a little.', 'Show both hands at chest level.'),
  'hi-IN': lines('कूल्हों से थोड़ा आगे झुकिए।', 'सीना थोड़ा ऊपर उठाइए।', 'दोनों हाथ सीने के सामने दिखाइए।'),
  'te-IN': lines('నడుము దగ్గర కొంచెం ముందుకు వంగండి.', 'ఛాతీని కాస్త పైకి ఎత్తండి.', 'రెండు చేతులూ ఛాతీ దగ్గర కనిపించేలా ఉంచండి.'),
  'ta-IN': lines('இடுப்பிலிருந்து சற்று முன்னால் சாயுங்கள்.', 'மார்பைச் சற்று உயர்த்துங்கள்.', 'இரு கைகளும் மார்பருகே தெரியும்படி வையுங்கள்.'),
  'kn-IN': lines('ಸೊಂಟದಿಂದ ಸ್ವಲ್ಪ ಮುಂದೆ ಬಾಗಿ.', 'ಎದೆಯನ್ನು ಸ್ವಲ್ಪ ಮೇಲಕ್ಕೆತ್ತಿ.', 'ಎರಡೂ ಕೈಗಳು ಎದೆಯ ಬಳಿ ಕಾಣುವಂತೆ ಇಡಿ.'),
  'ml-IN': lines('ഇടുപ്പിൽ നിന്ന് അല്പം മുന്നോട്ട് ചരിയൂ.', 'നെഞ്ച് അല്പം ഉയർത്തൂ.', 'രണ്ടു കൈകളും നെഞ്ചിനരികിൽ കാണുന്ന വിധം വയ്ക്കൂ.'),
  'bn-IN': lines('কোমর থেকে একটু সামনে ঝুঁকুন।', 'বুকটা একটু তুলুন।', 'দুই হাত বুকের কাছে রাখুন যাতে দেখা যায়।'),
  'gu-IN': lines('કમરથી થોડા આગળ નમો.', 'છાતી થોડી ઊંચી કરો.', 'બંને હાથ છાતી પાસે દેખાય તેમ રાખો.'),
  'mr-IN': lines('कमरेतून थोडे पुढे वाका.', 'छाती थोडी वर उचला.', 'दोन्ही हात छातीजवळ दिसतील असे ठेवा.'),
  'pa-IN': lines('ਲੱਕ ਤੋਂ ਥੋੜ੍ਹਾ ਅੱਗੇ ਝੁਕੋ।', 'ਛਾਤੀ ਥੋੜ੍ਹੀ ਉੱਪਰ ਚੁੱਕੋ।', 'ਦੋਵੇਂ ਹੱਥ ਛਾਤੀ ਕੋਲ ਵਿਖਾਓ।'),
  'od-IN': lines('ଅଣ୍ଟାରୁ ଟିକେ ଆଗକୁ ନଅଁନ୍ତୁ।', 'ଛାତି ଟିକେ ଉପରକୁ ଉଠାନ୍ତୁ।', 'ଦୁଇ ହାତ ଛାତି ପାଖରେ ଦେଖାଯିବା ଭଳି ରଖନ୍ତୁ।'),
}
