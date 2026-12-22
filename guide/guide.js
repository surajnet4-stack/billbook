/* BillBook phone guide language toggle. No tracking, no network calls. */
(function () {
  'use strict';

  var STORAGE_KEY = 'billbook-landing-lang';

  var TEXT = {
    en: {
      pageTitle: 'How to use BillBook — phone guide',
      metaDesc: 'How to use BillBook on your phone: open the link, add to home screen, add your shop name, make a bill, show the UPI QR, send on WhatsApp and see reports.',
      brandTag: 'Bills for small shops.',
      headerCta: 'Open app',
      guideKicker: 'Phone guide',
      guideTitle: 'How to use BillBook',
      guideLead: 'Seven easy steps on your phone. Works on Android and iPhone.',
      openApp: 'Open BillBook',
      watchVideo: 'Watch the video',
      langNote: 'BillBook works in English and Hindi. Tap हिंदी at the top of the app to change the language.',
      videoKicker: 'Short video',
      videoTitle: 'See BillBook in use',
      videoLead: '45 seconds. Make a bill, show the UPI QR, send on WhatsApp, and check reports.',
      videoNote: 'The video has English voice and subtitles.',
      videoFallback: 'Open the video file',
      s1Title: 'Open the link',
      s1Text: 'Open https://surajnet4-stack.github.io/billbook/ in Chrome on Android or Safari on iPhone. Tap Open BillBook. The app opens. Tap Try with demo data to look around, or Set up shop to start.',
      s1Alt: "BillBook home dashboard with today's sales, this month's sales and the bottom menu",
      s2Title: 'Add to home screen',
      s2AndroidTitle: 'Android (Chrome)',
      s2AndroidText: 'In the app, tap Install at the top, then tap Install again. If you do not see Install, open the three-dot menu and tap Add to Home screen.',
      s2IosTitle: 'iPhone (Safari)',
      s2IosText: 'Tap the Share button (a square with an arrow). Scroll down and tap Add to Home Screen, then tap Add.',
      s2Extra: 'BillBook now opens from its own icon. After this, it works without internet.',
      s3Title: 'Add your shop name',
      s3Text: 'Open Shop from the bottom bar. Type your shop name, phone and address. If you want a UPI QR on your bills, type your UPI ID too, like yourshop@okhdfcbank. Tap Save shop details.',
      s3Alt: 'Shop setup screen with shop name, owner name, phone and address fields',
      s4Title: 'Make your first bill',
      s4Text: 'Tap New bill. Type the customer name. Type the item name, quantity and rate. Tap Add item for more items. Check the total, then tap Save bill.',
      s4Alt: 'New bill form with two items, quantity, rate, line totals and a grand total of ₹882.00',
      s5Title: 'Show the UPI QR',
      s5Text: 'Open the bill from Bills. The UPI QR is near the bottom of the bill. Show the phone to your customer. They scan the QR with any UPI app and pay. You can also tap Pay by UPI.',
      s5Alt: 'Bottom of a bill with a UPI QR code, Pay by UPI line and amount',
      s6Title: 'Send the bill on WhatsApp',
      s6Text: 'Open the bill. Tap Share on WhatsApp. WhatsApp opens with the shop name, bill number, total and UPI ID. Pick the customer and tap Send.',
      s6Alt: 'Top of a bill with Share on WhatsApp, Download PDF, Print and Pay by UPI buttons',
      s7Title: 'See reports',
      s7Text: "Tap Reports in the bottom bar. See today's sales, this week, this month and your top items. Use the buttons to change the dates.",
      s7Alt: "Reports screen with today's sales, week total, month total, a 7-day bar chart and top items",
      tipTitle: 'Keep a backup',
      tipText: 'Your bills stay on your phone. Open Settings → Backup JSON now and then. Keep the backup file safe. To move to a new phone, use Restore JSON in Settings.',
      footerNote: 'Free offline bill maker for small shops.',
      footerCredit: 'Made by',
      footerHome: 'Home',
      footerApp: 'Open app',
      footerNoTrack: 'No tracking scripts on this page.',
      langSwitchToHi: 'Switch to Hindi',
      langSwitchToEn: 'Switch to English',
    },
    hi: {
      pageTitle: 'BillBook कैसे चलाएँ — फ़ोन गाइड',
      metaDesc: 'फ़ोन पर BillBook कैसे चलाएँ: लिंक खोलें, होम स्क्रीन पर जोड़ें, दुकान का नाम जोड़ें, पहला बिल बनाएँ, UPI QR दिखाएँ, WhatsApp पर भेजें और रिपोर्ट देखें।',
      brandTag: 'बिल आसान। दुकान खुश।',
      headerCta: 'ऐप खोलें',
      guideKicker: 'फ़ोन गाइड',
      guideTitle: 'BillBook कैसे चलाएँ',
      guideLead: 'फ़ोन पर सात आसान स्टेप। Android और iPhone दोनों पर चलता है।',
      openApp: 'BillBook खोलें',
      watchVideo: 'वीडियो देखें',
      langNote: 'BillBook अंग्रेज़ी और हिंदी में चलता है। भाषा बदलने के लिए ऐप में ऊपर “हिंदी” दबाएँ।',
      videoKicker: 'छोटा वीडियो',
      videoTitle: 'BillBook चलते हुए देखें',
      videoLead: '45 सेकंड। बिल बनाएँ, UPI QR दिखाएँ, WhatsApp पर भेजें और रिपोर्ट देखें।',
      videoNote: 'वीडियो में अंग्रेज़ी आवाज़ और सबटाइटल हैं।',
      videoFallback: 'वीडियो फ़ाइल खोलें',
      s1Title: 'लिंक खोलें',
      s1Text: 'फ़ोन में https://surajnet4-stack.github.io/billbook/ खोलें (Android पर Chrome, iPhone पर Safari)। “BillBook खोलें” दबाएँ। ऐप खुल जाएगा। ऐप देखने के लिए “डेमो डेटा से देखें” दबाएँ, या शुरू करने के लिए “दुकान सेट करें” दबाएँ।',
      s1Alt: 'BillBook होम डैशबोर्ड: आज की बिक्री, इस महीने की बिक्री और नीचे का मेन्यू',
      s2Title: 'होम स्क्रीन पर जोड़ें',
      s2AndroidTitle: 'Android (Chrome)',
      s2AndroidText: 'ऐप में ऊपर “इंस्टॉल” दबाएँ, फिर “इंस्टॉल” दबाएँ। अगर “इंस्टॉल” न दिखे, तो तीन बिंदु वाला मेन्यू खोलें और “Add to Home screen” चुनें।',
      s2IosTitle: 'iPhone (Safari)',
      s2IosText: 'Safari में Share बटन (तीर वाला चौकोर) दबाएँ। नीचे “Add to Home Screen” चुनें, फिर “Add” दबाएँ।',
      s2Extra: 'अब BillBook अपने आइकन से खुलेगा। इसके बाद इसे बिना इंटरनेट भी चला सकते हैं।',
      s3Title: 'अपनी दुकान का नाम जोड़ें',
      s3Text: 'नीचे की पट्टी से “दुकान” खोलें। दुकान का नाम, फ़ोन और पता भरें। बिल पर UPI QR चाहिए तो अपनी UPI आईडी भी भरें, जैसे yourshop@okhdfcbank। “दुकान की जानकारी सेव करें” दबाएँ।',
      s3Alt: 'दुकान सेटअप स्क्रीन: दुकान का नाम, मालिक का नाम, फ़ोन और पता',
      s4Title: 'पहला बिल बनाएँ',
      s4Text: '“नया बिल” दबाएँ। ग्राहक का नाम भरें। आइटम का नाम, मात्रा और दर भरें। और आइटम के लिए “आइटम जोड़ें” दबाएँ। कुल रकम देखें, फिर “बिल सेव करें” दबाएँ।',
      s4Alt: 'नया बिल फ़ॉर्म: दो आइटम, मात्रा, दर, कुल राशि और कुल योग ₹882.00',
      s5Title: 'UPI QR दिखाएँ',
      s5Text: '“बिल” में जाकर बिल खोलें। UPI QR बिल के नीचे की तरफ़ है। फ़ोन ग्राहक को दिखाएँ। ग्राहक किसी भी UPI ऐप से QR स्कैन करके भुगतान कर सकता है। “UPI से भुगतान करें” भी दबा सकते हैं।',
      s5Alt: 'बिल के नीचे UPI QR कोड, UPI से भुगतान की लाइन और रकम',
      s6Title: 'बिल WhatsApp पर भेजें',
      s6Text: 'बिल खोलें। “WhatsApp पर भेजें” दबाएँ। WhatsApp में दुकान का नाम, बिल नंबर, कुल रकम और UPI आईडी पहले से लिखी आएगी। ग्राहक चुनें और Send दबाएँ।',
      s6Alt: 'बिल के ऊपर WhatsApp पर भेजें, PDF डाउनलोड करें, प्रिंट करें और UPI से भुगतान करें बटन',
      s7Title: 'रिपोर्ट देखें',
      s7Text: 'नीचे की पट्टी में “रिपोर्ट” दबाएँ। आज की बिक्री, इस हफ़्ते, इस महीने और टॉप आइटम देखें। तारीख बदलने के लिए बटन दबाएँ।',
      s7Alt: 'रिपोर्ट स्क्रीन: आज की बिक्री, हफ़्ते का कुल, महीने का कुल, 7 दिन का चार्ट और टॉप आइटम',
      tipTitle: 'बैकअप रखें',
      tipText: 'बिल आपके फ़ोन में रहते हैं। समय-समय पर सेटिंग्स → Backup JSON से बैकअप लें। बैकअप फ़ाइल संभालकर रखें। नए फ़ोन पर जाने के लिए सेटिंग्स में Restore JSON चलाएँ।',
      footerNote: 'छोटी दुकानों के लिए मुफ़्त ऑफ़लाइन बिल मेकर।',
      footerCredit: 'बनाया:',
      footerHome: 'होम',
      footerApp: 'ऐप खोलें',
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

    var shots = document.querySelectorAll('img[data-i18n-src]');
    for (var k = 0; k < shots.length; k++) {
      if (!shots[k].getAttribute('data-src-en')) {
        shots[k].setAttribute('data-src-en', shots[k].getAttribute('src'));
      }
      shots[k].setAttribute('src', lang === 'hi' ? shots[k].getAttribute('data-i18n-src') : shots[k].getAttribute('data-src-en'));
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
