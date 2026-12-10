import type { LaunchedAppInfo, SupportedAppId, VoiceCommandResponse } from '../types/assistant';

interface AppDescriptor {
  id: SupportedAppId;
  displayName: string;
  aliases: string[];
  importantByDefault?: boolean;
  getUrls: (query?: string) => { deepLinkUrl: string; webUrl: string };
}

const APP_REGISTRY: AppDescriptor[] = [
  {
    id: 'whatsapp',
    displayName: 'WhatsApp',
    aliases: ['whatsapp', 'whats app', 'व्हाट्सएप', 'व्हाट्सऐप', 'वॉट्सऐप'],
    getUrls: (query) => {
      const textParam = query ? `?text=${encodeURIComponent(query)}` : '';
      const webUrl = query
        ? `https://wa.me/?text=${encodeURIComponent(query)}`
        : 'https://web.whatsapp.com/';
      const fallback = encodeURIComponent(webUrl);
      return {
        deepLinkUrl: `intent://send${textParam}#Intent;package=com.whatsapp;scheme=whatsapp;S.browser_fallback_url=${fallback};end`,
        webUrl,
      };
    },
  },
  {
    id: 'youtube',
    displayName: 'YouTube',
    aliases: ['youtube', 'you tube', 'यूट्यूब'],
    getUrls: (query) => {
      const q = query ? encodeURIComponent(query) : '';
      const webUrl = q
        ? `https://www.youtube.com/results?search_query=${q}`
        : 'https://www.youtube.com/';
      const pathPart = q ? `results?search_query=${q}` : '';
      const fallback = encodeURIComponent(webUrl);
      return {
        deepLinkUrl: `intent://www.youtube.com/${pathPart}#Intent;package=com.google.android.youtube;scheme=https;S.browser_fallback_url=${fallback};end`,
        webUrl,
      };
    },
  },
  {
    id: 'instagram',
    displayName: 'Instagram',
    aliases: ['instagram', 'insta', 'इंस्टाग्राम', 'इंस्टा'],
    getUrls: () => {
      const webUrl = 'https://www.instagram.com/';
      const fallback = encodeURIComponent(webUrl);
      return {
        deepLinkUrl: `intent://www.instagram.com/#Intent;package=com.instagram.android;scheme=https;S.browser_fallback_url=${fallback};end`,
        webUrl,
      };
    },
  },
  {
    id: 'google_maps',
    displayName: 'Google Maps',
    aliases: ['google maps', 'maps', 'गूगल मैप्स', 'मैप्स', 'रास्ता'],
    getUrls: (query) => {
      const q = query ? encodeURIComponent(query) : '';
      return {
        deepLinkUrl: q ? `geo:0,0?q=${q}` : 'geo:0,0',
        webUrl: q
          ? `https://www.google.com/maps/search/?api=1&query=${q}`
          : 'https://maps.google.com/',
      };
    },
  },
  {
    id: 'spotify',
    displayName: 'Spotify',
    aliases: ['spotify', 'स्पॉटिफाई'],
    getUrls: (query) => {
      const q = query ? encodeURIComponent(query) : '';
      return {
        deepLinkUrl: q ? `spotify:search:${q}` : 'spotify://',
        webUrl: q
          ? `https://open.spotify.com/search/${q}`
          : 'https://open.spotify.com/',
      };
    },
  },
  {
    id: 'gmail',
    displayName: 'Gmail',
    aliases: ['gmail', 'email', 'जीमेल', 'ईमेल'],
    importantByDefault: true,
    getUrls: () => ({
      deepLinkUrl: 'googlegmail://',
      webUrl: 'https://mail.google.com/',
    }),
  },
  {
    id: 'chrome',
    displayName: 'Chrome',
    aliases: ['chrome', 'browser', 'google', 'क्रोम', 'गूगल'],
    getUrls: (query) => {
      const q = query ? encodeURIComponent(query) : '';
      return {
        deepLinkUrl: q
          ? `googlechrome://www.google.com/search?q=${q}`
          : 'googlechrome://',
        webUrl: q
          ? `https://www.google.com/search?q=${q}`
          : 'https://www.google.com/',
      };
    },
  },
  {
    id: 'phone',
    displayName: 'Phone',
    aliases: ['phone', 'dialer', 'call', 'फ़ोन', 'डायलर'],
    importantByDefault: true,
    getUrls: () => ({
      deepLinkUrl: 'tel:',
      webUrl: 'tel:',
    }),
  },
  {
    id: 'camera',
    displayName: 'Camera',
    aliases: ['camera', 'कैमरा'],
    importantByDefault: true,
    getUrls: () => ({
      deepLinkUrl: 'intent:#Intent;action=android.media.action.IMAGE_CAPTURE;end',
      webUrl: 'intent:#Intent;action=android.media.action.IMAGE_CAPTURE;end',
    }),
  },
  {
    id: 'settings',
    displayName: 'Settings',
    aliases: ['device settings', 'android settings', 'phone settings', 'settings', 'सेटिंग्स'],
    importantByDefault: true,
    getUrls: () => ({
      deepLinkUrl: 'intent:#Intent;action=android.settings.SETTINGS;end',
      webUrl: 'intent:#Intent;action=android.settings.SETTINGS;end',
    }),
  },
  {
    id: 'clock',
    displayName: 'Clock & Alarms',
    aliases: ['clock', 'alarm', 'timer', 'अलार्म', 'घड़ी'],
    getUrls: () => ({
      deepLinkUrl: 'intent:#Intent;action=android.intent.action.SHOW_ALARMS;end',
      webUrl: 'intent:#Intent;action=android.intent.action.SHOW_ALARMS;end',
    }),
  },
  {
    id: 'calculator',
    displayName: 'Calculator',
    aliases: ['calculator', 'calc', 'कैलकुलेटर'],
    getUrls: () => ({
      deepLinkUrl: 'intent:#Intent;action=android.intent.action.MAIN;category=android.intent.category.APP_CALCULATOR;end',
      webUrl: 'intent:#Intent;action=android.intent.action.MAIN;category=android.intent.category.APP_CALCULATOR;end',
    }),
  },
  {
    id: 'messages',
    displayName: 'Messages',
    aliases: ['messages', 'sms', 'text messages', 'मैसेज', 'एसएमएस'],
    importantByDefault: true,
    getUrls: (query) => ({
      deepLinkUrl: query ? `sms:?body=${encodeURIComponent(query)}` : 'sms:',
      webUrl: query ? `sms:?body=${encodeURIComponent(query)}` : 'sms:',
    }),
  },
  {
    id: 'contacts',
    displayName: 'Contacts',
    aliases: ['contacts', 'phonebook', 'कॉन्टैक्ट्स'],
    getUrls: () => ({
      deepLinkUrl: 'content://contacts/people/',
      webUrl: 'content://contacts/people/',
    }),
  },
  {
    id: 'files',
    displayName: 'Files',
    aliases: ['files', 'file manager', 'downloads', 'फाइल्स'],
    getUrls: () => ({
      deepLinkUrl: 'intent:#Intent;action=android.intent.action.VIEW;type=vnd.android.document/directory;end',
      webUrl: 'intent:#Intent;action=android.intent.action.VIEW;type=vnd.android.document/directory;end',
    }),
  },
];

const OPEN_VERBS = [
  'open',
  'launch',
  'start',
  'kholo',
  'khol',
  'chalao',
  'chala',
  'खोलो',
  'खोल',
  'चलाओ',
  'चला',
];

const STOP_PHRASES = [
  'stop',
  'stop listening',
  'stop voice',
  'exit',
  'quit',
  'bye',
  'band karo',
  'band kar',
  'ruk jao',
  'ruko',
  'बंद करो',
  'रुक जाओ',
  'रुको',
];

const CONFIRM_PHRASES = [
  'yes',
  'yeah',
  'yep',
  'ok',
  'okay',
  'sure',
  'confirm',
  'do it',
  'go ahead',
  'open it',
  'haan',
  'ha',
  'hanji',
  'haanji',
  'theek hai',
  'thik hai',
  'kar do',
  'khol do',
  'bhej do',
  'हाँ',
  'हां',
  'जी हाँ',
  'ठीक है',
  'कर दो',
  'खोल दो',
];

const CANCEL_PHRASES = [
  'no',
  'nope',
  'cancel',
  'abort',
  'dont',
  "don't",
  'stop',
  'nahi',
  'na',
  'mat karo',
  'rehne do',
  'band karo',
  'नहीं',
  'मत करो',
  'रहने दो',
  'कैंसल',
];

function containsHindiScript(text: string): boolean {
  return /[\u0900-\u097F]/.test(text);
}

function containsHinglishWord(lower: string): boolean {
  return /\b(kholo|khol|chalao|chala|band|karo|ruko|jao|mera|meri|kya|hai|kaise|batao|bhejo|haan|nahi)\b/.test(
    lower
  );
}

export function matchConfirmationReply(transcript: string): 'confirm' | 'cancel' | null {
  const lower = transcript.trim().toLowerCase().replace(/[.!?।]/g, '');
  if (!lower) return null;

  if (
    CONFIRM_PHRASES.some(
      (p) => lower === p || lower.startsWith(`${p} `) || lower.endsWith(` ${p}`)
    )
  ) {
    return 'confirm';
  }
  if (
    CANCEL_PHRASES.some(
      (p) => lower === p || lower.startsWith(`${p} `) || lower.endsWith(` ${p}`)
    )
  ) {
    return 'cancel';
  }
  return null;
}

let fastPhraseCursor = 0;

function pickNaturalPhrase(options: string[]): string {
  fastPhraseCursor = (fastPhraseCursor + 1) % options.length;
  return options[fastPhraseCursor];
}

/**
 * Ultra-fast (<5ms) client-side matcher for direct stop or open-app voice commands
 * in Hindi, Hinglish, and English. Important actions (Phone, Camera, Settings, Gmail)
 * automatically request user confirmation before launching.
 */
export function matchFastVoiceCommand(transcript: string): VoiceCommandResponse | null {
  const cleaned = transcript.trim();
  const lower = cleaned.toLowerCase();
  if (!cleaned) return null;

  const isHindi = containsHindiScript(cleaned) || containsHinglishWord(lower);

  // 1. Direct stop commands
  if (STOP_PHRASES.some((phrase) => lower === phrase || lower === `${phrase} please`)) {
    return {
      replyText: isHindi
        ? pickNaturalPhrase(['ठीक है, अभी रुकती हूँ।', 'चलो ठीक है, बाद में बात करते हैं।'])
        : pickNaturalPhrase(['Alright, pausing here.', 'Got it, talk to you later.']),
      language: isHindi ? 'hi' : 'en',
      action: 'stop_listening',
    };
  }

  // 1b. Short standalone greetings / thanks (0 Gemini tokens)
  const cleanGreeting = lower.replace(/[?!.।,]/g, '').trim();
  if (/^(hi|hello|hey|namaste|namaskar|नमस्ते|नमस्कार|good morning|good afternoon|good evening|hii+)$/i.test(cleanGreeting)) {
    return {
      replyText: isHindi
        ? pickNaturalPhrase(['नमस्ते! बताइए, मैं आपकी क्या मदद कर सकती हूँ?', 'नमस्ते! कैसे हैं आप?'])
        : pickNaturalPhrase(['Hey there! How can I help you today?', 'Hello! What would you like to do?']),
      language: isHindi ? 'hi' : 'en',
      action: 'none',
    };
  }
  if (/^(thanks|thank you|thankyou|shukriya|dhanyawad|शुक्रिया|धन्यवाद|thx)$/i.test(cleanGreeting)) {
    return {
      replyText: isHindi
        ? pickNaturalPhrase(['आपका स्वागत है!', 'कोई बात नहीं, बताइए और क्या मदद करूँ?'])
        : pickNaturalPhrase(["You're welcome!", 'Happy to help anytime.']),
      language: isHindi ? 'hi' : 'en',
      action: 'none',
    };
  }

  // 2. Local clock & calendar queries (exact local device answers, 0 API tokens)
  if (
    /^(?:what(?:'s| is) the time|what time is it|current time|time kya hua(?: hai)?|abhi kitne baje(?: hain)?|samay kya hua(?: hai)?)$/i.test(
      lower.replace(/[?!.।]/g, '')
    )
  ) {
    const nowTime = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
    return {
      replyText: isHindi ? `अभी ${nowTime} बजे हैं।` : `It's ${nowTime}.`,
      language: isHindi ? 'hi' : 'en',
      action: 'none',
    };
  }

  if (
    /^(?:what(?:'s| is) today'?s date|what date is today|aaj ki (?:date|tareekh|tarikh) kya hai|aaj kya date hai)$/i.test(
      lower.replace(/[?!.।]/g, '')
    )
  ) {
    const nowDate = new Date().toLocaleDateString(isHindi ? 'hi-IN' : 'en-IN', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
    });
    return {
      replyText: isHindi ? `आज ${nowDate} है।` : `Today is ${nowDate}.`,
      language: isHindi ? 'hi' : 'en',
      action: 'none',
    };
  }

  // 3. Direct app + search commands (e.g., "search lofi on youtube", "youtube pe arijit singh chalao")
  const enSearchMatch = lower.match(
    /^(?:open\s+)?(?:youtube|google|chrome|google maps|maps|spotify)\s+(?:and\s+)?(?:search|play|find|open)\s+(.+)$/i
  ) || lower.match(
    /^(?:search|play|find)\s+(.+?)\s+(?:on|in)\s+(youtube|google|chrome|google maps|maps|spotify)$/i
  );
  if (enSearchMatch) {
    const appToken = enSearchMatch[2]
      ? enSearchMatch[2].toLowerCase()
      : lower.match(/\b(youtube|google maps|maps|spotify|google|chrome)\b/i)?.[1]?.toLowerCase();
    const queryText = (enSearchMatch[2] ? enSearchMatch[1] : enSearchMatch[1]).trim();
    const resolvedId: SupportedAppId | undefined =
      appToken === 'youtube'
        ? 'youtube'
        : appToken === 'spotify'
          ? 'spotify'
          : appToken === 'maps' || appToken === 'google maps'
            ? 'google_maps'
            : appToken === 'google' || appToken === 'chrome'
              ? 'chrome'
              : undefined;
    if (resolvedId && queryText) {
      const desc = resolveAppDescriptor(resolvedId);
      const name = desc?.displayName || resolvedId;
      return {
        replyText: isHindi
          ? `${name} पर "${queryText}" खोल रही हूँ।`
          : `Searching ${name} for ${queryText}.`,
        language: isHindi ? 'hi' : 'en',
        action: 'open_app',
        appName: resolvedId,
        searchQuery: queryText,
        requiresConfirmation: false,
      };
    }
  }

  const hiSearchMatch = cleaned.match(
    /^(youtube|यूट्यूब|google|गूगल|chrome|क्रोम|maps|मैप्स|spotify|स्पॉटिफाई)\s+(?:pe|par|पर|में|mein)\s+(.+?)\s+(?:chalao|search karo|dhundo|dikhao|bajao|kholo|चलाओ|सर्च करो|ढूंढो|दिखाओ|बजाओ|खोलो)$/i
  );
  if (hiSearchMatch) {
    const rawApp = hiSearchMatch[1].toLowerCase();
    const queryText = hiSearchMatch[2].trim();
    const desc = resolveAppDescriptor(rawApp);
    if (desc && queryText) {
      return {
        replyText: `${desc.displayName} पर "${queryText}" खोल रही हूँ।`,
        language: 'hi',
        action: 'open_app',
        appName: desc.id,
        searchQuery: queryText,
        requiresConfirmation: false,
      };
    }
  }

  // 4. Direct simple app-opening commands (only short commands without complex message payloads)
  const wordCount = lower.split(/\s+/).length;
  const hasOpenVerb = OPEN_VERBS.some((v) => lower.includes(v));
  const mentionsMessageOrCall = /\b(message|send|bhejo|call|dial|text)\b/.test(lower);

  if (hasOpenVerb && wordCount <= 5 && !mentionsMessageOrCall) {
    for (const app of APP_REGISTRY) {
      if (app.aliases.some((alias) => lower.includes(alias))) {
        if (app.importantByDefault) {
          return {
            replyText: isHindi
              ? `क्या आप ${app.displayName} खोलना चाहते हैं? हाँ बोलें या टैप करें।`
              : `Just checking—should I open ${app.displayName}? Say yes to confirm.`,
            language: isHindi ? 'hi' : 'en',
            action: 'open_app',
            appName: app.id,
            requiresConfirmation: true,
            confirmationSummary: isHindi
              ? `${app.displayName} खोलें?`
              : `Open ${app.displayName}?`,
          };
        }

        return {
          replyText: isHindi
            ? pickNaturalPhrase([
                `${app.displayName} खोल रही हूँ।`,
                `अभी ${app.displayName} खोलती हूँ।`,
                `लीजिए, ${app.displayName} खुल रहा है।`,
              ])
            : pickNaturalPhrase([
                `Opening ${app.displayName}.`,
                `Pulling up ${app.displayName} for you.`,
                `Launching ${app.displayName} now.`,
              ]),
          language: isHindi ? 'hi' : 'en',
          action: 'open_app',
          appName: app.id,
          requiresConfirmation: false,
        };
      }
    }
  }

  return null;
}

export function resolveAppDescriptor(appName?: string): AppDescriptor | null {
  if (!appName) return null;
  const normalized = appName.toLowerCase().trim();
  return (
    APP_REGISTRY.find(
      (app) =>
        app.id === normalized ||
        app.displayName.toLowerCase() === normalized ||
        app.aliases.some((alias) => alias === normalized)
    ) || null
  );
}

/**
 * Safely triggers Android intent deep links or web URLs via an anchor click
 * (never calling window.open or window.alert), and returns launch metadata
 * for the UI fallback banner.
 */
export function launchAppByVoice(
  appName?: string,
  searchQuery?: string
): LaunchedAppInfo | null {
  const descriptor = resolveAppDescriptor(appName);
  if (!descriptor) return null;

  const { deepLinkUrl, webUrl } = descriptor.getUrls(searchQuery);
  const isAndroid =
    typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent);

  if (typeof document !== 'undefined') {
    const anchor = document.createElement('a');
    anchor.href = isAndroid ? deepLinkUrl : webUrl;
    if (!isAndroid) {
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
    }
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    try {
      anchor.click();
    } catch {
      // Fallback link remains clickable in the UI toast
    } finally {
      document.body.removeChild(anchor);
    }
  }

  return {
    appName: descriptor.id,
    displayName: descriptor.displayName,
    webUrl,
    deepLinkUrl,
    triggeredAt: Date.now(),
  };
}
