/* BillBook landing page language toggle. No tracking, no network calls. */
(function () {
  'use strict';

  var STORAGE_KEY = 'billbook-landing-lang';

  var TEXT = {
    en: {
      pageTitle: 'BillBook — Free offline bill maker for small shops',
      metaDesc: 'BillBook is a free offline bill maker for small shops. Works on phone and PC. No login. No internet needed.',
      brandTag: 'Bills for small shops.',
      navScreens: 'Screenshots',
      navGuide: 'How to use',
      navFeatures: 'Features',
      headerCta: 'Open app',
      heroEyebrow: 'For small shops in India',
      heroTitle: 'Free offline bill maker for small shops.',
      heroLead: 'Works on phone and PC. No login. No internet needed.',
      ctaOpen: 'Open BillBook',
      ctaSee: 'See screenshots',
      ctaGuide: 'How to use',
      demoBadge: 'Try demo',
      demoNote: 'Open BillBook, then tap “Try with demo data”. No sign-up needed.',
      chipOffline: 'Works offline',
      chipPhone: 'Phone + PC',
      chipHindi: 'English + हिंदी',
      illoShop: 'Your shop',
      illoBill: 'BILL',
      illoTotal: 'Total',
      illoSaved: 'Saved on this device',
      screensKicker: 'A quick look',
      screensTitle: 'Simple on a phone. Clear on paper.',
      screensLead: 'Four real screens from the app, shown on a phone. Screenshots use sample shop data.',
      swipeHint: 'Swipe to see all four →',
      shot1Title: 'Home dashboard',
      shot1Text: "Today's sales, month total, top item and a 7-day chart.",
      shot1Alt: "BillBook dashboard with today's sales, month's sales, bill count, top item and a 7-day sales chart",
      shot2Title: 'New bill',
      shot2Text: 'Add items, discount and tax. The total updates as you type.',
      shot2Alt: 'New bill form with two items, 10% discount and a grand total of ₹794.00',
      shot3Title: 'Bill view',
      shot3Text: 'A clean bill with shop details, total and amount in words.',
      shot3Alt: 'Bill view for Sharma General Store with four items, discount, tax, amount in words and grand total',
      shot4Title: 'Settings & backup',
      shot4Text: 'Switch language, take a backup or load demo data safely.',
      shot4Alt: 'BillBook settings with English and Hindi language options, data summary and demo mode note',
      promoKicker: 'Short video',
      promoTitle: 'See BillBook in use',
      promoLead: '45 seconds. Make a bill, show the UPI QR, send on WhatsApp, and check reports.',
      promoNote: 'The video has English voice and subtitles.',
      promoFallback: 'Open the video file',
      promoGuide: 'How to use',
      featKicker: 'What it does',
      featTitle: 'What you can do with BillBook',
      featLead: 'Runs on a normal phone. Easy enough for anyone in the shop.',
      feat1Title: 'Works offline',
      feat1Text: 'Open it once. After that, make bills without internet.',
      feat2Title: 'Bill in under a minute',
      feat2Text: 'Pick items, add quantity and rate. Totals update as you type.',
      feat3Title: 'English + हिंदी',
      feat3Text: 'Change labels and amount in words. Your saved data stays the same.',
      feat4Title: 'Discount, tax, round-off',
      feat4Text: 'Percent or rupee discount, tax on or off, and nearest-rupee rounding.',
      feat5Title: 'Print or download PDF',
      feat5Text: 'Print a clean A4 bill, or download a PDF directly.',
      feat6Title: 'Save, search, edit',
      feat6Text: 'Every bill is saved on your device. Find it by name, number or date.',
      feat7Title: 'Backup and restore',
      feat7Text: 'Download a backup file. Restore it later or on a new phone.',
      feat8Title: 'No login. No tracking.',
      feat8Text: 'No account and no server. Your shop data stays on your device.',
      featNote: 'Direct PDF download supports English text. If a bill has Hindi names, use Print → Save as PDF.',
      ctaKicker: 'Free to use',
      ctaTitle: 'Make your first bill in under a minute.',
      ctaText: 'Works on phone and PC. No login. No internet needed after first load.',
      ctaDemoBold: 'Try demo:',
      ctaDemo: 'Open BillBook, then choose “Try with demo data” on the dashboard or load demo data in Settings. Your real bills stay separate.',
      footerNote: 'Free offline bill maker for small shops.',
      footerCredit: 'Made by',
      footerGuide: 'How to use',
      footerNoTrack: 'No tracking scripts on this page.',
      langSwitchToHi: 'Switch to Hindi',
      langSwitchToEn: 'Switch to English',
    },
    hi: {
      pageTitle: 'BillBook — छोटी दुकानों के लिए मुफ़्त ऑफ़लाइन बिल मेकर',
      metaDesc: 'BillBook छोटी दुकानों के लिए मुफ़्त ऑफ़लाइन बिल मेकर है। फ़ोन और कंप्यूटर पर चलता है। न लॉगिन, न इंटरनेट की ज़रूरत।',
      brandTag: 'आसान बिल। खुश दुकान।',
      navScreens: 'स्क्रीनशॉट',
      navGuide: 'कैसे चलाएँ',
      navFeatures: 'खासियत',
      headerCta: 'ऐप खोलें',
      heroEyebrow: 'भारत की छोटी दुकानों के लिए',
      heroTitle: 'छोटी दुकानों के लिए मुफ़्त ऑफ़लाइन बिल मेकर।',
      heroLead: 'फ़ोन और कंप्यूटर पर चलता है। न लॉगिन, न इंटरनेट की ज़रूरत।',
      ctaOpen: 'BillBook खोलें',
      ctaSee: 'स्क्रीनशॉट देखें',
      ctaGuide: 'कैसे चलाएँ',
      demoBadge: 'डेमो देखें',
      demoNote: 'BillBook खोलें, फिर “डेमो डेटा से देखें” दबाएँ। किसी साइन-अप की ज़रूरत नहीं।',
      chipOffline: 'ऑफ़लाइन चलता है',
      chipPhone: 'फ़ोन + कंप्यूटर',
      chipHindi: 'English + हिंदी',
      illoShop: 'आपकी दुकान',
      illoBill: 'बिल',
      illoTotal: 'कुल',
      illoSaved: 'इसी डिवाइस पर सेव',
      screensKicker: 'एक झलक',
      screensTitle: 'फ़ोन पर आसान। कागज़ पर साफ़।',
      screensLead: 'ऐप की चार असली स्क्रीन, फ़ोन फ़्रेम में। स्क्रीनशॉट में नमूना दुकान का डेटा है।',
      swipeHint: 'चारों देखने के लिए स्वाइप करें →',
      shot1Title: 'होम डैशबोर्ड',
      shot1Text: 'आज की बिक्री, महीने का कुल, टॉप आइटम और 7 दिन का चार्ट।',
      shot1Alt: 'BillBook डैशबोर्ड: आज की बिक्री, महीने की बिक्री, बिलों की संख्या, टॉप आइटम और 7 दिन का बिक्री चार्ट',
      shot2Title: 'नया बिल',
      shot2Text: 'आइटम, छूट और टैक्स जोड़ें। कुल रकम तुरंत अपडेट होती है।',
      shot2Alt: 'नया बिल फ़ॉर्म: बासमती चावल और तूर दाल के आइटम, 10% छूट और कुल ₹794.00',
      shot3Title: 'बिल की स्क्रीन',
      shot3Text: 'दुकान की जानकारी, कुल रकम और शब्दों में रकम के साथ साफ़ बिल।',
      shot3Alt: 'BillBook बिल व्यू: शर्मा जनरल स्टोर का टैक्स इनवॉइस, चार आइटम, छूट, टैक्स और कुल ₹1,563.00',
      shot4Title: 'सेटिंग्स और बैकअप',
      shot4Text: 'भाषा बदलें, बैकअप लें या सुरक्षित तरीके से डेमो डेटा लोड करें।',
      shot4Alt: 'BillBook सेटिंग्स: भाषा विकल्प अंग्रेज़ी और हिंदी, डेटा की जानकारी और डेमो मोड की सूचना',
      promoKicker: 'छोटा वीडियो',
      promoTitle: 'BillBook चलते हुए देखें',
      promoLead: '45 सेकंड। बिल बनाएँ, UPI QR दिखाएँ, WhatsApp पर भेजें और रिपोर्ट देखें।',
      promoNote: 'वीडियो में अंग्रेज़ी आवाज़ और सबटाइटल हैं।',
      promoFallback: 'वीडियो फ़ाइल खोलें',
      promoGuide: 'कैसे चलाएँ',
      featKicker: 'यह क्या करता है',
      featTitle: 'छोटी दुकान की हर ज़रूरत। कुछ फ़ालतू नहीं।',
      featLead: 'कम कीमत वाले फ़ोन के लिए भी हल्का। दुकान में हर कोई आसानी से चला सके।',
      feat1Title: 'ऑफ़लाइन चलता है',
      feat1Text: 'एक बार खोलें। उसके बाद बिना इंटरनेट बिल बनाएँ।',
      feat2Title: 'एक मिनट में बिल',
      feat2Text: 'आइटम चुनें, मात्रा और भाव भरें। कुल रकम तुरंत दिखती है।',
      feat3Title: 'English + हिंदी',
      feat3Text: 'लेबल और शब्दों में रकम बदलें। आपका सेव डेटा वही रहता है।',
      feat4Title: 'छूट, टैक्स, राउंड-ऑफ़',
      feat4Text: 'प्रतिशत या रुपये में छूट, टैक्स चालू या बंद, और नज़दीकी रुपये में राउंड-ऑफ़।',
      feat5Title: 'प्रिंट करें या PDF डाउनलोड करें',
      feat5Text: 'साफ़ A4 बिल प्रिंट करें या सीधे PDF डाउनलोड करें।',
      feat6Title: 'सेव, खोजें, बदलें',
      feat6Text: 'हर बिल आपके डिवाइस पर सेव रहता है। नाम, नंबर या तारीख से खोजें।',
      feat7Title: 'बैकअप और रिस्टोर',
      feat7Text: 'बैकअप फ़ाइल डाउनलोड करें। बाद में या नए फ़ोन पर रिस्टोर करें।',
      feat8Title: 'न लॉगिन। न ट्रैकिंग।',
      feat8Text: 'न अकाउंट, न सर्वर। आपकी दुकान का डेटा आपके डिवाइस पर रहता है।',
      featNote: 'सीधा PDF डाउनलोड अंग्रेज़ी टेक्स्ट के साथ काम करता है। अगर बिल में हिंदी नाम हैं, तो Print → Save as PDF इस्तेमाल करें।',
      ctaKicker: 'मुफ़्त इस्तेमाल',
      ctaTitle: 'एक मिनट से कम में पहला बिल बनाएँ।',
      ctaText: 'फ़ोन और कंप्यूटर पर चलता है। न लॉगिन। पहली बार खोलने के बाद इंटरनेट की ज़रूरत नहीं।',
      ctaDemoBold: 'डेमो देखें:',
      ctaDemo: 'BillBook खोलें, फिर डैशबोर्ड पर “डेमो डेटा से देखें” दबाएँ या सेटिंग्स से डेमो डेटा लोड करें। आपके असली बिल अलग रहते हैं।',
      footerNote: 'छोटी दुकानों के लिए मुफ़्त ऑफ़लाइन बिल मेकर।',
      footerCredit: 'बनाया:',
      footerGuide: 'कैसे चलाएँ',
      footerNoTrack: 'इस पेज पर कोई ट्रैकिंग स्क्रिप्ट नहीं है।',
      langSwitchToHi: 'हिंदी में दिखाएँ',
      langSwitchToEn: 'अंग्रेज़ी में दिखाएँ',
    },
  };

  var root = document.documentElement;
  var toggle = document.getElementById('lang-toggle');
  var label = document.getElementById('lang-label');
  var metaDesc = document.querySelector('meta[name="description"]');

  function readSaved() {
    try {
      return localStorage.getItem(STORAGE_KEY) === 'hi' ? 'hi' : 'en';
    } catch (err) {
      return 'en';
    }
  }

  function save(lang) {
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch (err) {
      /* Private mode or storage blocked: the toggle still works for this page view. */
    }
  }

  function apply(lang) {
    var dict = TEXT[lang] || TEXT.en;
    root.lang = lang;
    document.title = dict.pageTitle;
    if (metaDesc) metaDesc.setAttribute('content', dict.metaDesc);

    var nodes = document.querySelectorAll('[data-i18n]');
    for (var i = 0; i < nodes.length; i++) {
      var key = nodes[i].getAttribute('data-i18n');
      if (Object.prototype.hasOwnProperty.call(dict, key)) {
        nodes[i].textContent = dict[key];
      }
    }

    var alts = document.querySelectorAll('[data-i18n-alt]');
    for (var j = 0; j < alts.length; j++) {
      var altKey = alts[j].getAttribute('data-i18n-alt');
      if (Object.prototype.hasOwnProperty.call(dict, altKey)) {
        alts[j].setAttribute('alt', dict[altKey]);
      }
    }

    if (toggle && label) {
      var next = lang === 'en' ? 'hi' : 'en';
      var aria = lang === 'en' ? dict.langSwitchToHi : dict.langSwitchToEn;
      label.textContent = next === 'hi' ? 'हिंदी' : 'English';
      label.setAttribute('lang', next);
      toggle.setAttribute('aria-label', aria);
      toggle.setAttribute('title', aria);
      toggle.setAttribute('data-next-lang', next);
    }
  }

  var current = readSaved();
  apply(current);

  if (toggle) {
    toggle.addEventListener('click', function () {
      current = current === 'en' ? 'hi' : 'en';
      apply(current);
      save(current);
    });
  }
})();
