import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { LANGUAGES, LanguageOption, SupportedLang, translatePhrase } from '../i18n';

interface LanguageContextValue {
  lang: SupportedLang;
  setLang: (next: SupportedLang) => void;
  t: (text: string) => string;
  currentLanguage: LanguageOption;
  languages: LanguageOption[];
}

const STORAGE_KEY = 'playora_lang';
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'CODE', 'PRE', 'NOSCRIPT', 'TEXTAREA']);
const ATTRS_TO_TRANSLATE = ['placeholder', 'title', 'aria-label'] as const;

const TITLES: Record<SupportedLang, string> = {
  en: 'PLAYORA — Find Your Game. Book Your Space.',
  kn: 'PLAYORA — ನಿಮ್ಮ ಆಟವನ್ನು ಹುಡುಕಿ. ನಿಮ್ಮ ಮೈದಾನವನ್ನು ಬುಕ್ ಮಾಡಿ.',
  hi: 'PLAYORA — अपना खेल खोजें। अपना मैदान बुक करें।',
  ta: 'PLAYORA — உங்கள் ஆட்டத்தைக் கண்டறியுங்கள். மைதானத்தை முன்பதிவு செய்யுங்கள்.',
  te: 'PLAYORA — మీ ఆటను కనుగొనండి. మీ మైదానాన్ని బుక్ చేయండి.',
  ml: 'PLAYORA — നിങ്ങളുടെ കളി കണ്ടെത്തുക. ഗ്രൗണ്ട് ബുക്ക് ചെയ്യുക.',
};

const LanguageContext = createContext<LanguageContextValue | undefined>(undefined);

function isSkippedElement(el: Element | null): boolean {
  let cur: Element | null = el;
  while (cur) {
    if (SKIP_TAGS.has(cur.tagName)) return true;
    if (cur.hasAttribute('data-no-translate')) return true;
    if (cur.classList?.contains('leaflet-pane') || cur.classList?.contains('leaflet-control-attribution')) {
      return true;
    }
    cur = cur.parentElement;
  }
  return false;
}

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<SupportedLang>(() => {
    if (typeof window === 'undefined') return 'en';
    const saved = window.localStorage.getItem(STORAGE_KEY) as SupportedLang | null;
    if (saved && LANGUAGES.some((l) => l.code === saved)) return saved;
    return 'en';
  });

  const origTextRef = useRef<WeakMap<Text, string>>(new WeakMap());
  const lastWrittenTextRef = useRef<WeakMap<Text, string>>(new WeakMap());
  const origAttrRef = useRef<WeakMap<Element, Record<string, string>>>(new WeakMap());
  const lastWrittenAttrRef = useRef<WeakMap<Element, Record<string, string>>>(new WeakMap());
  const applyingRef = useRef(false);

  const setLang = useCallback((next: SupportedLang) => {
    setLangState(next);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, next);
    }
  }, []);

  const t = useCallback((text: string) => translatePhrase(text, lang), [lang]);

  // Apply translation safely to a single text node
  const applyToTextNode = useCallback(
    (node: Text, activeLang: SupportedLang) => {
      const parent = node.parentElement;
      if (!parent || isSkippedElement(parent)) return;

      const currentVal = node.nodeValue ?? '';
      const lastWritten = lastWrittenTextRef.current.get(node);

      // If React changed the text node underneath us, refresh stored original English
      if (lastWritten !== undefined && currentVal !== lastWritten) {
        origTextRef.current.set(node, currentVal);
      } else if (!origTextRef.current.has(node)) {
        origTextRef.current.set(node, currentVal);
      }

      const original = origTextRef.current.get(node) ?? currentVal;
      const nextVal = activeLang === 'en' ? original : translatePhrase(original, activeLang);

      if (currentVal !== nextVal) {
        node.nodeValue = nextVal;
      }
      lastWrittenTextRef.current.set(node, nextVal);
    },
    []
  );

  // Apply translation safely to placeholder/title/aria-label attributes
  const applyToElementAttrs = useCallback((el: Element, activeLang: SupportedLang) => {
    if (isSkippedElement(el)) return;
    let origMap = origAttrRef.current.get(el);
    let lastMap = lastWrittenAttrRef.current.get(el);

    for (const attr of ATTRS_TO_TRANSLATE) {
      if (!el.hasAttribute(attr)) continue;
      const currentVal = el.getAttribute(attr) ?? '';
      if (!origMap) {
        origMap = {};
        origAttrRef.current.set(el, origMap);
      }
      if (!lastMap) {
        lastMap = {};
        lastWrittenAttrRef.current.set(el, lastMap);
      }

      if (lastMap[attr] !== undefined && currentVal !== lastMap[attr]) {
        origMap[attr] = currentVal;
      } else if (origMap[attr] === undefined) {
        origMap[attr] = currentVal;
      }

      const original = origMap[attr];
      const nextVal = activeLang === 'en' ? original : translatePhrase(original, activeLang);
      if (currentVal !== nextVal) {
        el.setAttribute(attr, nextVal);
      }
      lastMap[attr] = nextVal;
    }
  }, []);

  const translateSubtree = useCallback(
    (root: Node, activeLang: SupportedLang) => {
      if (applyingRef.current) return;
      applyingRef.current = true;
      try {
        if (root.nodeType === Node.TEXT_NODE) {
          applyToTextNode(root as Text, activeLang);
          return;
        }
        if (root.nodeType === Node.ELEMENT_NODE) {
          applyToElementAttrs(root as Element, activeLang);
        }

        const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
        let node: Node | null = walker.nextNode();
        while (node) {
          if (node.nodeType === Node.TEXT_NODE) {
            applyToTextNode(node as Text, activeLang);
          } else if (node.nodeType === Node.ELEMENT_NODE) {
            applyToElementAttrs(node as Element, activeLang);
          }
          node = walker.nextNode();
        }
      } finally {
        applyingRef.current = false;
      }
    },
    [applyToElementAttrs, applyToTextNode]
  );

  // Sync <html lang>, document.title, full DOM tree, and observe future route/modal/state updates
  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = TITLES[lang];

    translateSubtree(document.body, lang);

    const observer = new MutationObserver((mutations) => {
      if (applyingRef.current) return;
      if (lang === 'en') {
        // Still record new nodes if user switches later? translateSubtree restores EN cleanly.
        return;
      }
      for (const m of mutations) {
        if (m.type === 'childList') {
          m.addedNodes.forEach((n) => translateSubtree(n, lang));
        } else if (m.type === 'characterData' && m.target.nodeType === Node.TEXT_NODE) {
          if (!applyingRef.current) {
            applyingRef.current = true;
            try {
              applyToTextNode(m.target as Text, lang);
            } finally {
              applyingRef.current = false;
            }
          }
        } else if (m.type === 'attributes' && m.target.nodeType === Node.ELEMENT_NODE) {
          if (!applyingRef.current) {
            applyingRef.current = true;
            try {
              applyToElementAttrs(m.target as Element, lang);
            } finally {
              applyingRef.current = false;
            }
          }
        }
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['placeholder', 'title', 'aria-label'],
    });

    return () => observer.disconnect();
  }, [lang, translateSubtree, applyToTextNode, applyToElementAttrs]);

  const currentLanguage = useMemo(
    () => LANGUAGES.find((l) => l.code === lang) || LANGUAGES[0],
    [lang]
  );

  const value = useMemo(
    () => ({ lang, setLang, t, currentLanguage, languages: LANGUAGES }),
    [lang, setLang, t, currentLanguage]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used inside LanguageProvider');
  return ctx;
}
