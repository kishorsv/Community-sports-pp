export type SupportedLang = 'en' | 'kn' | 'hi' | 'ta' | 'te' | 'ml';

export interface LanguageOption {
  code: SupportedLang;
  name: string;
  nativeName: string;
  shortLabel: string;
  speechLocale: string;
}

export const LANGUAGES: LanguageOption[] = [
  { code: 'en', name: 'English', nativeName: 'English', shortLabel: 'EN', speechLocale: 'en-IN' },
  { code: 'kn', name: 'Kannada', nativeName: 'ಕನ್ನಡ', shortLabel: 'ಕನ್ನಡ', speechLocale: 'kn-IN' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', shortLabel: 'हिन्दी', speechLocale: 'hi-IN' },
  { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்', shortLabel: 'தமிழ்', speechLocale: 'ta-IN' },
  { code: 'te', name: 'Telugu', nativeName: 'తెలుగు', shortLabel: 'తెలుగు', speechLocale: 'te-IN' },
  { code: 'ml', name: 'Malayalam', nativeName: 'മലയാളം', shortLabel: 'മലയാളം', speechLocale: 'ml-IN' },
];

export type TranslationDict = Record<string, string>;
