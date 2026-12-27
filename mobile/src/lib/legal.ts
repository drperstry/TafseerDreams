// Privacy policy and terms of use (long-form, Arabic + English).
// Keep in sync with how the app actually works (see docs/TECHNICAL.md).
// Public pages: /privacy, /terms and /delete-account (no sign-in needed, linked from the store listings).

export type LegalDoc = {
  title: string;
  updated: string;
  intro: string;
  sections: { h: string; p: string[] }[];
};

export const LEGAL_UPDATED = "2026-12-27";

const privacyAr: LegalDoc = {
  title: "سياسة الخصوصية",
  updated: "آخر تحديث: 27 ديسمبر 2026",
  intro:
    "تشرح هذه السياسة البيانات التي يجمعها تطبيق «رموز الرؤى» وكيف نستخدمها ونحميها، وما لديك من خيارات. باستخدامك التطبيق فإنك توافق على ما ورد فيها.",
  sections: [
    {
      h: "البيانات التي نجمعها",
      p: [
        "• بيانات الحساب: بريدك الإلكتروني أو رقم جوالك الذي تسجّل به (برمز تحقق)، أو حساب Google أو Apple إن اخترت الدخول به (مع Apple يمكنك إخفاء بريدك)، ومفاتيح المرور (Passkeys) إن فعّلتها، ووقت تأكيدك أنك فوق 18 عامًا وموافقتك على الشروط. لا نخزّن كلمات مرور.",
        "• الأمان: البلاغات وقائمة المستخدمين الذين حظرتهم.",
        "• الملف الشخصي: الاسم الظاهر، ولغة التطبيق، وللمفسّرين: النبذة والتخصصات وسنوات الخبرة وأوقات التواصل والخدمات والأسعار.",
        "• الرؤى والمحادثات: نص الرؤيا وما تختار إضافته من معلومات تساعد على التفسير (مثل الجنس أو الحالة الاجتماعية أو وقت الرؤيا)، ورسائل المحادثة النصية مع المفسّر أو الدعم، والتقييمات والشكاوى والقصص التي تشاركها.",
        "• الطلبات والمدفوعات: تفاصيل الطلب والسعر وحالته. عند الدفع بالبطاقة أو Apple Pay أو Google Pay تُعالج بيانات البطاقة لدى Stripe مباشرة ولا تصل إلينا. عند التحويل البنكي نحفظ اسم المحوِّل ورقم المرجع اللذين تُدخلهما.",
        "• الإشعارات: رمز الإشعارات (Push token) لجهازك لإرسال التنبيهات.",
        "• مسودة الرؤيا: نص الرؤيا الذي لم ترسله بعد يُحفظ على جهازك فقط ولا يصل إلينا، ويُحذف عند إرسال الطلب أو تسجيل الخروج، ولا يُستعاد بعد 7 أيام.",
        "• مسودات المحادثة: الرسالة التي كتبتها ولم ترسلها تُحفظ على جهازك فقط ولا تصل إلينا، وتُحذف عند إرسالها أو تسجيل الخروج، ولا تُستعاد بعد 7 أيام.",
        "• بيانات الاستخدام الأساسية: أوقات الطلب والرد لحساب متوسط سرعة رد المفسّر، وعدد مشاهدات صفحة المفسّر (مرة واحدة لكل زائر يوميًا).",
      ],
    },
    {
      h: "ما لا نجمعه",
      p: [
        "• لا يدعم التطبيق رفع الصور أو الملفات أو الرسائل الصوتية بأي شكل؛ المحادثة نصية فقط.",
        "• المكالمات الصوتية المباشرة لا تُسجَّل ولا تُحفظ. تتم عبر خدمة LiveKit بغرفة خاصة لكل طلب وصلاحية تنتهي بانتهاء الدقائق المشتراة.",
        "• لا نستخدم إعلانات ولا نبيع بياناتك لأي طرف.",
      ],
    },
    {
      h: "كيف نستخدم البيانات",
      p: [
        "• لتقديم الخدمة: إنشاء الطلب وإيصال رؤياك للمفسّر الذي اخترته وفتح المحادثة بينكما.",
        "• للدفع والاسترداد التلقائي عند تأخر الرد عن المدة الموعودة، ولحساب أرباح المفسّرين وعمولة المنصة.",
        "• لإرسال الإشعارات المتعلقة بطلباتك ورسائلك، بلغتك المختارة.",
        "• للأمان ومنع إساءة الاستخدام ومعالجة البلاغات والشكاوى.",
      ],
    },
    {
      h: "خصوصية الرؤى والتواصل",
      p: [
        "• الطلب مجهول الاسم افتراضيًا: لا يرى المفسّر اسمك إلا إذا اخترت إظهاره.",
        "• لا يُشارَك بريدك أو رقم جوالك مع المفسّر. ويُخفي النظام تلقائيًا أرقام الهواتف والبريد والمعرّفات داخل الرسائل حفاظًا على خصوصية الطرفين.",
        "• قصص «رؤى تحققت» لا تُنشر إلا إذا شاركتها بنفسك وبعد مراجعة الإدارة، وتظهر دون اسمك.",
        "• التقييمات وأسماء المفسّرين وملفاتهم ظاهرة لمستخدمي التطبيق.",
      ],
    },
    {
      h: "مزوّدو الخدمة",
      p: [
        "نستعين بمزوّدين يعالجون البيانات نيابةً عنا وبالقدر اللازم فقط:",
        "• Supabase: قاعدة البيانات وتسجيل الدخول.",
        "• Stripe: معالجة المدفوعات وتحويل أرباح المفسّرين.",
        "• Moyasar (ميسر): الدفع بمدى والبطاقات السعودية إن اخترته؛ تُدخل بيانات البطاقة في صفحة ميسر ولا تصل إلينا.",
        "• Anthropic: كتابة ملخص آلي قصير لرؤياك للمفسّر، فقط إذا فعّلت خيار «ملخص آلي» عند الطلب (يُرسل نص الرؤيا والتفاصيل الاختيارية التي أضفتها فقط، دون اسمك أو بيانات تواصلك).",
        "• Twilio: إرسال رمز التحقق إلى جوالك عبر واتساب أو رسالة نصية.",
        "• Meta (WhatsApp Cloud API): استقبال الشكاوى والرد عليها عبر واتساب إن تواصلت معنا من خلاله، بما في ذلك رقمك ونص رسالتك.",
        "• Expo و Apple و Google: إيصال الإشعارات إلى جهازك.",
        "• LiveKit: نقل الصوت في المكالمات المباشرة دون تسجيل.",
        "• Google و Apple: تسجيل الدخول بحسابك لديهما إن اخترته.",
      ],
    },
    {
      h: "مدة الاحتفاظ",
      p: [
        "• تُحذف الإشعارات تلقائيًا بعد 120 يومًا.",
        "• تُحذف رموز التحقق المؤقتة لمفاتيح المرور فور انتهاء صلاحيتها.",
        "• نحتفظ بسجلات الطلبات والمدفوعات والأرباح لأغراض محاسبية ونظامية حتى بعد حذف الحساب، دون بياناتك الشخصية.",
        "• تبقى بقية البيانات ما دام حسابك قائمًا.",
      ],
    },
    {
      h: "حذف الحساب وحقوقك",
      p: [
        "• يمكنك حذف حسابك في أي وقت من: الملف الشخصي ← حذف الحساب (بعد إنهاء الطلبات الجارية). التفاصيل في صفحة «حذف الحساب» (/delete-account).",
        "• عند الحذف يُزال اسمك ونبذتك ورموز الإشعارات، وتُوقف خدماتك إن كنت مفسّرًا، ويُعطَّل تسجيل الدخول.",
        "• يمكنك تعديل ملفك الشخصي في أي وقت، وطلب نسخة من بياناتك أو تصحيحها عبر الدعم الفني داخل التطبيق.",
      ],
    },
    {
      h: "الأمان",
      p: [
        "تُنقل البيانات عبر اتصال مشفّر، ويُقيَّد الوصول إليها في قاعدة البيانات بحيث لا يرى كل مستخدم إلا ما يخصّه. لا توجد وسيلة حماية كاملة، لكننا نعمل على حماية بياناتك بعناية.",
      ],
    },
    {
      h: "الأطفال",
      p: ["التطبيق غير موجّه لمن هم دون 18 عامًا، ولا نجمع بياناتهم عن علم."],
    },
    {
      h: "التواصل والتعديلات",
      p: [
        "لأي سؤال عن الخصوصية تواصل معنا عبر «الدعم الفني» أو «الشكاوى» داخل التطبيق. قد نحدّث هذه السياسة ونغيّر تاريخ آخر تحديث أعلاه، وسنُعلمك داخل التطبيق بأي تغيير جوهري.",
      ],
    },
  ],
};

const privacyEn: LegalDoc = {
  title: "Privacy policy",
  updated: "Last updated: 27 December 2026",
  intro:
    "This policy explains what data the “رموز الرؤى” app collects, how we use and protect it, and the choices you have. By using the app you agree to it.",
  sections: [
    {
      h: "Data we collect",
      p: [
        "• Account: the email address or mobile number you sign in with (one-time code), your Google or Apple account if you choose to sign in with it (Apple lets you hide your email), passkeys if you add them, and when you confirmed you are 18+ and accepted the Terms. We do not store passwords.",
        "• Safety: reports you send and the users you block.",
        "• Profile: display name and app language; for interpreters also bio, specialties, years of experience, contact hours, services and prices.",
        "• Dreams and chats: your dream text and any optional details you add to help the interpretation (such as gender, marital status or time of the dream), text chat messages with your interpreter or support, reviews, complaints and stories you share.",
        "• Orders and payments: order details, price and status. Card, Apple Pay and Google Pay payments are processed by Stripe directly; your card details never reach us. For bank transfers we store the sender name and reference you enter.",
        "• Notifications: your device push token, to send you alerts.",
        "• Dream draft: a dream you have not sent yet is kept only on your device and never reaches us. It is deleted when you send the request or sign out, and is not restored after 7 days.",
        "• Chat drafts: a chat message you typed but have not sent is kept only on your device and never reaches us. It is deleted when you send it or sign out, and is not restored after 7 days.",
        "• Basic usage: request and reply times (to show an interpreter's average response time) and interpreter profile views (counted once per visitor per day).",
      ],
    },
    {
      h: "What we don't collect",
      p: [
        "• The app has no image, file or voice-note uploads of any kind; chat is text only.",
        "• Live voice calls are not recorded or stored. They run through LiveKit in a private room per order, with access that ends when the purchased minutes end.",
        "• We show no ads and never sell your data.",
      ],
    },
    {
      h: "How we use data",
      p: [
        "• To provide the service: create your request, deliver your dream to the interpreter you chose and open the chat between you.",
        "• For payments, automatic refunds when a reply is later than promised, and interpreter earnings and platform commission.",
        "• To send notifications about your orders and messages, in your chosen language.",
        "• For safety, abuse prevention, and handling reports and complaints.",
      ],
    },
    {
      h: "Privacy of dreams and contact details",
      p: [
        "• Requests are anonymous by default: the interpreter sees your name only if you choose to show it.",
        "• Your email and phone number are never shared with interpreters. Phone numbers, emails and handles typed into chat messages are masked automatically to protect both sides.",
        "• “Dreams that came true” stories are published only if you share them yourself, after admin review, and without your name.",
        "• Reviews and interpreter names and profiles are visible to app users.",
      ],
    },
    {
      h: "Service providers",
      p: [
        "We use providers that process data on our behalf, only as needed:",
        "• Supabase: database and sign-in.",
        "• Stripe: payment processing and interpreter payouts.",
        "• Moyasar: mada and Saudi card payments, if you choose them; you enter card details on Moyasar's page and they never reach us.",
        "• Anthropic: writing a short AI summary of your dream for the interpreter, only if you turn on “AI summary” when ordering (only the dream text and the optional details you added are sent, without your name or contact details).",
        "• Twilio: sending your sign-in code by WhatsApp or SMS.",
        "• Meta (WhatsApp Cloud API): receiving and answering complaints over WhatsApp if you contact us that way, including your number and message.",
        "• Expo, Apple and Google: delivering push notifications.",
        "• LiveKit: carrying audio for live calls, without recording.",
        "• Google and Apple: signing in with your account there, if you choose it.",
      ],
    },
    {
      h: "Retention",
      p: [
        "• Notifications are deleted automatically after 120 days.",
        "• Temporary passkey challenges are deleted as soon as they expire.",
        "• Order, payment and earnings records are kept for accounting and legal reasons even after account deletion, without your personal details.",
        "• Other data is kept while your account exists.",
      ],
    },
    {
      h: "Account deletion and your rights",
      p: [
        "• You can delete your account at any time in Profile → Delete account (after finishing active orders). Details: the “Delete your account” page (/delete-account).",
        "• Deletion removes your name, bio and push tokens, deactivates your services if you are an interpreter, and disables sign-in.",
        "• You can edit your profile at any time, and ask for a copy or correction of your data through in-app Support.",
      ],
    },
    {
      h: "Security",
      p: [
        "Data is sent over encrypted connections, and database access rules make sure each user sees only their own data. No method is perfectly secure, but we take care to protect your data.",
      ],
    },
    {
      h: "Children",
      p: ["The app is not intended for anyone under 18, and we do not knowingly collect their data."],
    },
    {
      h: "Contact and changes",
      p: [
        "For any privacy question, contact us through Support or Complaints in the app. We may update this policy and change the date above; we will tell you in the app about any significant change.",
      ],
    },
  ],
};

const termsAr: LegalDoc = {
  title: "شروط الاستخدام",
  updated: "آخر تحديث: 1 ديسمبر 2026",
  intro:
    "باستخدامك تطبيق «رموز الرؤى» فإنك توافق على هذه الشروط. يربط التطبيق بين أصحاب الرؤى ومفسّرين مستقلين، ويتولى الدفع والمحادثة بينهم.",
  sections: [
    {
      h: "طبيعة الخدمة",
      p: [
        "• تفسير الرؤى اجتهاد من المفسّر وليس حقيقة قاطعة، ولا يُعد استشارة طبية أو نفسية أو شرعية ملزمة أو قانونية أو مالية.",
        "• المفسّرون مستقلون وليسوا موظفين لدينا، وهم مسؤولون عن محتوى تفسيراتهم. نراجع طلبات الانضمام قبل قبولها.",
      ],
    },
    {
      h: "الحساب",
      p: [
        "• يجب أن يكون عمرك 18 عامًا أو أكثر، وتؤكد ذلك عند أول دخول.",
        "• أنت مسؤول عن صحة بياناتك وعن أي نشاط يتم من حسابك.",
        "• يحق لنا إيقاف أي حساب يخالف هذه الشروط.",
      ],
    },
    {
      h: "الطلبات والدفع",
      p: [
        "• يظهر السعر كاملًا قبل الدفع. يتم الدفع بالبطاقة أو Apple Pay أو Google Pay عبر Stripe، أو بالتحويل البنكي حيث يبدأ الطلب بعد تأكيد الإدارة لاستلام المبلغ.",
        "• إذا لم يرد المفسّر خلال المدة الموعودة يُسترد المبلغ كاملًا تلقائيًا.",
        "• بعد الرد يمكنك تأكيد الاكتمال، وإلا يُعتبر الطلب مكتملًا تلقائيًا بعد 72 ساعة.",
        "• تقتطع المنصة عمولة من قيمة الطلب، ويحصل المفسّر على الباقي.",
        "• يمكن للإدارة إصدار استرداد في الحالات التي تستحق ذلك بعد مراجعة الشكوى.",
      ],
    },
    {
      h: "قواعد السلوك",
      p: [
        "• يُمنع تبادل وسائل التواصل خارج التطبيق أو محاولة إتمام التعامل خارجه؛ تُخفى بيانات التواصل في الرسائل تلقائيًا.",
        "• لا تسامح إطلاقًا مع المحتوى المرفوض أو المسيء: يُمنع المحتوى المسيء أو المخالف للآداب أو المضلّل أو الذي يحض على الكراهية، والتحرش، وانتحال الشخصية.",
        "• يمكنك الإبلاغ عن أي رسالة أو مستخدم، وحظر أي مستخدم من قائمة المحادثة (⋯). يُنبَّه المشرفون فورًا، ونراجع البلاغات خلال 24 ساعة، ونحذف المحتوى المخالف ونوقف حساب من ينشره.",
      ],
    },
    {
      h: "المحتوى",
      p: [
        "• تبقى رؤاك ورسائلك ملكًا لك، وتمنحنا إذنًا بمعالجتها لتقديم الخدمة فقط.",
        "• عند مشاركة قصة في «رؤى تحققت» فإنك تأذن بنشرها دون اسمك بعد المراجعة، ويمكنك حذفها لاحقًا.",
        "• التطبيق نصي فقط ولا يدعم رفع الصور أو الملفات أو الرسائل الصوتية. المكالمات المباشرة لا تُسجَّل.",
      ],
    },
    {
      h: "حدود المسؤولية",
      p: [
        "نقدّم التطبيق «كما هو». لا نتحمّل مسؤولية القرارات التي تتخذها بناءً على أي تفسير، ولا عن انقطاع الخدمة لأسباب خارجة عن إرادتنا، في حدود ما يسمح به النظام.",
      ],
    },
    {
      h: "الإنهاء والتعديل",
      p: [
        "يمكنك حذف حسابك في أي وقت من الملف الشخصي. قد نعدّل هذه الشروط ونُعلمك داخل التطبيق، واستمرارك في الاستخدام يعني موافقتك على التعديل.",
      ],
    },
    {
      h: "التواصل",
      p: ["لأي استفسار تواصل معنا عبر «الدعم الفني» أو «الشكاوى» داخل التطبيق."],
    },
  ],
};

const termsEn: LegalDoc = {
  title: "Terms of use",
  updated: "Last updated: 1 December 2026",
  intro:
    "By using the “رموز الرؤى” app you agree to these terms. The app connects dreamers with independent interpreters and handles payment and chat between them.",
  sections: [
    {
      h: "The service",
      p: [
        "• A dream interpretation is the interpreter's personal view, not a certainty, and is not medical, psychological, binding religious, legal or financial advice.",
        "• Interpreters are independent, not our employees, and are responsible for their interpretations. We review applications before accepting interpreters.",
      ],
    },
    {
      h: "Your account",
      p: [
        "• You must be 18 or older, and you confirm this when you first sign in.",
        "• You are responsible for the accuracy of your details and for activity on your account.",
        "• We may suspend accounts that break these terms.",
      ],
    },
    {
      h: "Orders and payment",
      p: [
        "• The full price is shown before you pay. Pay by card, Apple Pay or Google Pay through Stripe, or by bank transfer, in which case the request starts once an admin confirms the payment.",
        "• If the interpreter doesn't reply within the promised time, you are refunded in full automatically.",
        "• After the reply you can confirm completion; otherwise the order completes automatically after 72 hours.",
        "• The platform keeps a commission from each order; the interpreter receives the rest.",
        "• Admins may issue refunds where justified after reviewing a complaint.",
      ],
    },
    {
      h: "Conduct",
      p: [
        "• Don't exchange contact details or try to move a deal outside the app; contact details in messages are masked automatically.",
        "• Zero tolerance for objectionable or abusive content: no abusive, indecent, hateful or misleading content, harassment or impersonation.",
        "• You can report any message or user, and block any user from the chat menu (⋯). Admins are alerted at once; we review reports within 24 hours, remove offending content and suspend the accounts that post it.",
      ],
    },
    {
      h: "Content",
      p: [
        "• Your dreams and messages remain yours; you allow us to process them only to provide the service.",
        "• When you share a “Dreams that came true” story, you allow us to publish it without your name after review; you can delete it later.",
        "• The app is text-only, with no image, file or voice-note uploads. Live calls are not recorded.",
      ],
    },
    {
      h: "Liability",
      p: [
        "The app is provided “as is”. To the extent the law allows, we are not responsible for decisions you make based on any interpretation, or for outages beyond our control.",
      ],
    },
    {
      h: "Ending and changes",
      p: [
        "You can delete your account at any time from Profile. We may change these terms and will tell you in the app; continuing to use the app means you accept the change.",
      ],
    },
    {
      h: "Contact",
      p: ["For any question, contact us through Support or Complaints in the app."],
    },
  ],
};


// Public page /delete-account (store requirement: account deletion explained outside the app).
// Must match supabase/functions/account (delete_account).
const deleteAr: LegalDoc = {
  title: "حذف الحساب",
  updated: "آخر تحديث: 1 ديسمبر 2026",
  intro: "يمكنك حذف حسابك في «رموز الرؤى» بنفسك في أي وقت، من التطبيق أو من موقع الويب، دون التواصل معنا.",
  sections: [
    {
      h: "الخطوات",
      p: [
        "1. سجّل الدخول (في التطبيق أو على الويب) بالطريقة نفسها التي أنشأت بها الحساب.",
        "2. افتح «حسابي» ثم اضغط «حذف الحساب» وأكّد.",
        "3. إن كان لديك طلب مدفوع لم يكتمل بعد فأنهِه أو انتظر اكتماله أو استرداده أولًا.",
      ],
    },
    {
      h: "ما يُحذف فورًا",
      p: [
        "• اسمك الظاهر (يُستبدل بـ «deleted»)، ونبذتك وصورتك.",
        "• رموز الإشعارات ومفاتيح المرور المرتبطة بأجهزتك.",
        "• خدماتك وأسعارك إن كنت مفسّرًا (تُوقف ولا تظهر لأحد).",
        "• إمكانية تسجيل الدخول: يُعطّل الحساب ولا يمكن استخدامه مرة أخرى.",
      ],
    },
    {
      h: "ما نحتفظ به ولماذا",
      p: [
        "• سجلات الطلبات والمدفوعات والاستردادات والأرباح، لأغراض محاسبية ونظامية، مرتبطة بحساب مجهول الاسم.",
        "• الرسائل التي أرسلتها سابقًا تبقى ظاهرة للطرف الآخر في المحادثة باسم «deleted».",
        "• تُحذف الإشعارات تلقائيًا بعد 120 يومًا.",
        "• إن أردت أيضًا حذف نصوص رؤاك ورسائلك، فاطلب ذلك من الدعم الفني قبل حذف الحساب، وسنحذف ما لا يلزمنا النظام بالاحتفاظ به.",
      ],
    },
    {
      h: "تحتاج مساعدة؟",
      p: ["إن لم تستطع تسجيل الدخول، تواصل معنا عبر واتساب الدعم أو صفحة المساعدة (/help) وسنتحقق من ملكيتك للحساب ثم نحذفه."],
    },
  ],
};

const deleteEn: LegalDoc = {
  title: "Delete your account",
  updated: "Last updated: 1 December 2026",
  intro: "You can delete your “رموز الرؤى” account yourself at any time, in the app or on the website, without contacting us.",
  sections: [
    {
      h: "Steps",
      p: [
        "1. Sign in (in the app or on the web) the same way you created the account.",
        "2. Open Profile, tap “Delete account” and confirm.",
        "3. If you have a paid request that isn't finished yet, finish it or wait until it completes or is refunded first.",
      ],
    },
    {
      h: "Deleted right away",
      p: [
        "• Your display name (replaced by “deleted”), bio and picture.",
        "• Push notification tokens and passkeys linked to your devices.",
        "• Your services and prices if you are an interpreter (deactivated and hidden).",
        "• Sign-in: the account is disabled and can't be used again.",
      ],
    },
    {
      h: "What we keep and why",
      p: [
        "• Order, payment, refund and earnings records, for accounting and legal reasons, linked to a nameless account.",
        "• Messages you already sent stay visible to the other person in that chat, under the name “deleted”.",
        "• Notifications are deleted automatically after 120 days.",
        "• If you also want your dream texts and messages erased, ask Support before deleting your account and we will erase whatever the law doesn't require us to keep.",
      ],
    },
    {
      h: "Need help?",
      p: ["If you can't sign in, contact us on WhatsApp support or through the Help page (/help); we will verify that the account is yours and delete it."],
    },
  ],
};

export const LEGAL = {
  privacy: { ar: privacyAr, en: privacyEn },
  terms: { ar: termsAr, en: termsEn },
  deleteAccount: { ar: deleteAr, en: deleteEn },
} as const;
