import { LANGUAGES, LanguageOption, SupportedLang, TranslationDict } from './types';
import { KN } from './kn';
import { HI } from './hi';
import { TA } from './ta';
import { TE } from './te';
import { ML } from './ml';

export { LANGUAGES };
export type { LanguageOption, SupportedLang, TranslationDict };

const DICTS: Record<Exclude<SupportedLang, 'en'>, TranslationDict> = {
  kn: KN,
  hi: HI,
  ta: TA,
  te: TE,
  ml: ML,
};

// Precomputed lowercase lookup maps for case-insensitive matching
const LOWER_DICTS: Record<Exclude<SupportedLang, 'en'>, Map<string, string>> = {
  kn: new Map(Object.entries(KN).map(([k, v]) => [k.toLowerCase(), v])),
  hi: new Map(Object.entries(HI).map(([k, v]) => [k.toLowerCase(), v])),
  ta: new Map(Object.entries(TA).map(([k, v]) => [k.toLowerCase(), v])),
  te: new Map(Object.entries(TE).map(([k, v]) => [k.toLowerCase(), v])),
  ml: new Map(Object.entries(ML).map(([k, v]) => [k.toLowerCase(), v])),
};

const DYNAMIC_PATTERNS: Record<
  Exclude<SupportedLang, 'en'>,
  Array<[RegExp, (...args: string[]) => string]>
> = {
  kn: [
    [/^PLAYORA Verified \((\d+)\)$/i, (_, n) => `PLAYORA ಪರಿಶೀಲಿಸಿದವು (${n})`],
    [/^All-India Clubs — Live Map \((\d+)\)$/i, (_, n) => `ಅಖಿಲ-ಭಾರತ ಕ್ಲಬ್‌ಗಳು — ನಕ್ಷೆ (${n})`],
    [/^Tournaments & Matches \((\d+)\)$/i, (_, n) => `ಟೂರ್ನಮೆಂಟ್ ಮತ್ತು ಪಂದ್ಯಗಳು (${n})`],
    [/^Nearby Tournaments \((\d+)\)$/i, (_, n) => `ಹತ್ತಿರದ ಟೂರ್ನಮೆಂಟ್‌ಗಳು (${n})`],
    [/^Open Match Calls \((\d+)\)$/i, (_, n) => `ತೆರೆದ ಪಂದ್ಯ ಕರೆಗಳು (${n})`],
    [/^Live India Sports Clubs Map \((\d+) found\)$/i, (_, n) => `ಲೈವ್ ಭಾರತ ಕ್ರೀಡಾ ಕ್ಲಬ್ ನಕ್ಷೆ (${n} ಸಿಕ್ಕಿವೆ)`],
    [/^([\d.]+) km away$/i, (_, d) => `${d} ಕಿಮೀ ದೂರ`],
    [/^([\d.]+) km$/i, (_, d) => `${d} ಕಿಮೀ`],
    [/^₹([\d,]+)\/hr$/i, (_, p) => `₹${p}/ಗಂ`],
    [/^(\d+) Verified Rating$/i, (_, r) => `${r} ಪರಿಶೀಲಿಸಿದ ರೇಟಿಂಗ್`],
    [/^([\d.]+) Verified Rating$/i, (_, r) => `${r} ಪರಿಶೀಲಿಸಿದ ರೇಟಿಂಗ್`],
  ],
  hi: [
    [/^PLAYORA Verified \((\d+)\)$/i, (_, n) => `PLAYORA सत्यापित (${n})`],
    [/^All-India Clubs — Live Map \((\d+)\)$/i, (_, n) => `अखिल-भारत क्लब — नक्शा (${n})`],
    [/^Tournaments & Matches \((\d+)\)$/i, (_, n) => `टूर्नामेंट और मैच (${n})`],
    [/^Nearby Tournaments \((\d+)\)$/i, (_, n) => `नज़दीकी टूर्नामेंट (${n})`],
    [/^Open Match Calls \((\d+)\)$/i, (_, n) => `खुले मैच कॉल (${n})`],
    [/^Live India Sports Clubs Map \((\d+) found\)$/i, (_, n) => `लाइव भारत स्पोर्ट्स क्लब नक्शा (${n} मिले)`],
    [/^([\d.]+) km away$/i, (_, d) => `${d} किमी दूर`],
    [/^([\d.]+) km$/i, (_, d) => `${d} किमी`],
    [/^₹([\d,]+)\/hr$/i, (_, p) => `₹${p}/घंटा`],
    [/^([\d.]+) Verified Rating$/i, (_, r) => `${r} सत्यापित रेटिंग`],
  ],
  ta: [
    [/^PLAYORA Verified \((\d+)\)$/i, (_, n) => `PLAYORA சரிபார்க்கப்பட்டது (${n})`],
    [/^All-India Clubs — Live Map \((\d+)\)$/i, (_, n) => `அகில இந்திய கிளப்புகள் (${n})`],
    [/^Tournaments & Matches \((\d+)\)$/i, (_, n) => `தொடர்கள் & போட்டிகள் (${n})`],
    [/^Nearby Tournaments \((\d+)\)$/i, (_, n) => `அருகிலுள்ள தொடர்கள் (${n})`],
    [/^Open Match Calls \((\d+)\)$/i, (_, n) => `திறந்த போட்டி அழைப்புகள் (${n})`],
    [/^([\d.]+) km away$/i, (_, d) => `${d} கிமீ தொலைவு`],
    [/^([\d.]+) km$/i, (_, d) => `${d} கிமீ`],
    [/^₹([\d,]+)\/hr$/i, (_, p) => `₹${p}/மணி`],
  ],
  te: [
    [/^PLAYORA Verified \((\d+)\)$/i, (_, n) => `PLAYORA ధృవీకరించినవి (${n})`],
    [/^All-India Clubs — Live Map \((\d+)\)$/i, (_, n) => `ఆల్-ఇండియా క్లబ్‌లు (${n})`],
    [/^Tournaments & Matches \((\d+)\)$/i, (_, n) => `టోర్నమెంట్లు & మ్యాచ్‌లు (${n})`],
    [/^Nearby Tournaments \((\d+)\)$/i, (_, n) => `సమీప టోర్నమెంట్లు (${n})`],
    [/^Open Match Calls \((\d+)\)$/i, (_, n) => `ఓపెన్ మ్యాచ్ కాల్స్ (${n})`],
    [/^([\d.]+) km away$/i, (_, d) => `${d} కిమీ దూరం`],
    [/^([\d.]+) km$/i, (_, d) => `${d} కిమీ`],
    [/^₹([\d,]+)\/hr$/i, (_, p) => `₹${p}/గంట`],
  ],
  ml: [
    [/^PLAYORA Verified \((\d+)\)$/i, (_, n) => `PLAYORA പരിശോധിച്ചവ (${n})`],
    [/^All-India Clubs — Live Map \((\d+)\)$/i, (_, n) => `അഖിലേന്ത്യാ ക്ലബ്ബുകൾ (${n})`],
    [/^Tournaments & Matches \((\d+)\)$/i, (_, n) => `ടൂർണമെന്റുകളും മത്സരങ്ങളും (${n})`],
    [/^Nearby Tournaments \((\d+)\)$/i, (_, n) => `സമീപ ടൂർണമെന്റുകൾ (${n})`],
    [/^Open Match Calls \((\d+)\)$/i, (_, n) => `തുറന്ന മത്സര വിളികൾ (${n})`],
    [/^([\d.]+) km away$/i, (_, d) => `${d} കിമീ അകലെ`],
    [/^([\d.]+) km$/i, (_, d) => `${d} കിമീ`],
    [/^₹([\d,]+)\/hr$/i, (_, p) => `₹${p}/മണിക്കൂർ`],
  ],
};

export function translatePhrase(raw: string, lang: SupportedLang): string {
  if (lang === 'en') return raw;
  const trimmed = raw.trim();
  if (!trimmed) return raw;

  const exact = DICTS[lang][trimmed];
  if (exact) return raw.replace(trimmed, exact);

  const lower = LOWER_DICTS[lang].get(trimmed.toLowerCase());
  if (lower) return raw.replace(trimmed, lower);

  for (const [regex, formatter] of DYNAMIC_PATTERNS[lang]) {
    const match = trimmed.match(regex);
    if (match) {
      return raw.replace(trimmed, formatter(...match));
    }
  }

  return raw;
}
