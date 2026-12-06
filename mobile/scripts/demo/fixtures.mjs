// Demo fixture database for screenshot capture (no live backend).
// Rows already carry their embedded relations (orders.services, orders.mofaser, …),
// so the PostgREST emulator in mock-supabase.mjs can ignore `select`.
// buildFixtures(lang) returns { tables, rpc, personas } with content in Arabic or English.

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

export function buildFixtures(lang = "ar") {
  const L = (ar, en) => (lang === "en" ? en : ar);
  const now = Date.now();
  const ago = (ms) => new Date(now - ms).toISOString();
  const ahead = (ms) => new Date(now + ms).toISOString();
  /** next day at a fixed local hour (so call slots look like real times) */
  const slotAt = (days, h, m = 0) => {
    const d = new Date(now + days * DAY + 3 * HOUR); // Makkah time (UTC+3), the capture timezone
    d.setUTCHours(h - 3, m, 0, 0);
    return d.toISOString();
  };

  // ── ids ────────────────────────────────────────────────────────────────
  const ids = {
    u1: "11111111-1111-4111-8111-111111111111", // dreamer persona
    u2: "11111111-1111-4111-8111-111111111112",
    u3: "11111111-1111-4111-8111-111111111113",
    u4: "11111111-1111-4111-8111-111111111114",
    u5: "11111111-1111-4111-8111-111111111115",
    m1: "22222222-2222-4222-8222-222222222221", // interpreter persona
    m2: "22222222-2222-4222-8222-222222222222",
    m3: "22222222-2222-4222-8222-222222222223",
    m4: "22222222-2222-4222-8222-222222222224",
    m5: "22222222-2222-4222-8222-222222222225",
    a1: "33333333-3333-4333-8333-333333333331", // admin persona
  };

  // ── profiles ───────────────────────────────────────────────────────────
  const baseProfile = {
    avatar_url: null, bio: null, specialties: [], languages: ["ar"], is_available: true, is_verified: false,
    is_suspended: false, rating_avg: 0, rating_count: 0, followers_count: 0, completed_orders: 0,
    avg_response_minutes: null, locale: lang, years_experience: null, contact_hours: null, daily_free_quota: null,
    fulfilled_count: 0, profile_views: 0, allow_public_feed: true, terms_accepted_at: "2026-11-01T09:00:00Z",
  };
  const mofasers = [
    {
      id: ids.m1, display_name: L("الشيخ أبو عبدالله", "Sheikh Abu Abdullah"), is_verified: true, is_available: true,
      rating_avg: 4.9, rating_count: 312, followers_count: 1240, completed_orders: 860, fulfilled_count: 74, profile_views: 15230,
      years_experience: 18, avg_response_minutes: 35, daily_free_quota: 3, languages: ["ar", "en"],
      contact_hours: L("يوميًا من ٨ مساءً حتى ١٢ ليلًا", "Daily, 8 pm – midnight"),
      bio: L("مفسّر رؤى منذ ثمانية عشر عامًا، أعتمد على أصول التفسير المعروفة مع مراعاة حال الرائي وظروفه. أحرص على الوضوح والطمأنينة في كل تفسير.",
        "Interpreting dreams for eighteen years, following the classical principles while taking the dreamer's circumstances into account. Every answer aims to be clear and reassuring."),
      created_at: ago(400 * DAY),
    },
    {
      id: ids.m2, display_name: L("د. خالد المطيري", "Dr. Khalid Al-Mutairi"), is_verified: true, is_available: true,
      rating_avg: 4.8, rating_count: 205, followers_count: 830, completed_orders: 540, fulfilled_count: 41, profile_views: 9120,
      years_experience: 12, avg_response_minutes: 50,
      bio: L("باحث في علم تعبير الرؤى، أقدّم تفسيرًا مفصّلًا ومكالمات مباشرة لمن يرغب بالنقاش.", "Researcher in dream interpretation; detailed written answers and live calls for those who prefer to talk it through."),
      created_at: ago(300 * DAY),
    },
    {
      id: ids.m3, display_name: L("الأستاذة منى الحربي", "Ms. Muna Al-Harbi"), is_verified: true, is_available: true,
      rating_avg: 4.7, rating_count: 148, followers_count: 610, completed_orders: 395, fulfilled_count: 29, profile_views: 6400,
      years_experience: 9, avg_response_minutes: 25,
      bio: L("أفسّر الرؤى بلغة بسيطة وقريبة، وأهتم برؤى الأسرة والعمل.", "Plain, warm explanations, with a focus on family and work dreams."),
      created_at: ago(250 * DAY),
    },
    {
      id: ids.m4, display_name: L("الشيخ سالم الدوسري", "Sheikh Salem Al-Dosari"), is_verified: true, is_available: false,
      rating_avg: 4.6, rating_count: 97, followers_count: 420, completed_orders: 260, fulfilled_count: 18, profile_views: 3900,
      years_experience: 22, avg_response_minutes: 180,
      bio: L("خبرة طويلة في تعبير الرؤى وفق المنهج التراثي.", "Long experience interpreting dreams in the traditional way."),
      created_at: ago(200 * DAY),
    },
    {
      id: ids.m5, display_name: L("الأستاذة هيفاء القحطاني", "Ms. Haifa Al-Qahtani"), is_verified: false, is_available: true,
      rating_avg: 4.5, rating_count: 61, followers_count: 190, completed_orders: 120, fulfilled_count: 7, profile_views: 1500,
      years_experience: 6, avg_response_minutes: 90,
      bio: L("مفسّرة رؤى، أرحب بأسئلتكم في أي وقت.", "Dream interpreter, happy to help any time."),
      created_at: ago(90 * DAY),
    },
  ].map((p) => ({ ...baseProfile, role: "mofaser", ...p }));

  const users = [
    { id: ids.u1, display_name: L("ريم العتيبي", "Reem Al-Otaibi"), created_at: ago(60 * DAY) },
    { id: ids.u2, display_name: L("عبدالله الشهري", "Abdullah Al-Shehri"), created_at: ago(5 * DAY) },
    { id: ids.u3, display_name: L("نورة الزهراني", "Noura Al-Zahrani"), created_at: ago(9 * DAY) },
    { id: ids.u4, display_name: L("فهد القرني", "Fahad Al-Qarni"), created_at: ago(14 * DAY) },
    { id: ids.u5, display_name: L("سارة المالكي", "Sarah Al-Maliki"), created_at: ago(20 * DAY) },
  ].map((p) => ({ ...baseProfile, role: "user", ...p }));
  const admins = [
    { ...baseProfile, id: ids.a1, role: "admin", display_name: L("ياسر الغامدي", "Yasser Al-Ghamdi"), created_at: ago(500 * DAY) },
  ];
  const byId = Object.fromEntries([...mofasers, ...users, ...admins].map((p) => [p.id, p]));
  const name = (id) => byId[id].display_name;
  const mini = (id) => ({ id, display_name: name(id), avatar_url: null, is_verified: byId[id].is_verified });

  // ── services & tiers ───────────────────────────────────────────────────
  const svc = (id, mofaser_id, o) => ({
    id, mofaser_id, kind: "text", description: null, sla_hours: 24, call_minutes: null, is_express: false,
    bundle_size: 1, active: true, max_followups: 2, created_at: ago(100 * DAY),
    profiles: { display_name: name(mofaser_id) }, ...o,
  });
  const services = [
    svc("s1", ids.m1, { title: L("تفسير رؤيا مكتوب", "Written dream interpretation"), price_cents: 4900, sla_hours: 24,
      description: L("تفسير مفصّل مكتوب مع سؤالي متابعة.", "A detailed written answer with two follow-up questions.") }),
    svc("s2", ids.m1, { title: L("تفسير عاجل", "Express interpretation"), price_cents: 9900, sla_hours: 3, is_express: true,
      description: L("رد خلال ٣ ساعات للرؤى المقلقة.", "An answer within 3 hours for worrying dreams.") }),
    svc("s3", ids.m1, { title: L("باقة ٥ رؤى", "Bundle of 5 dreams"), price_cents: 19900, bundle_size: 5, sla_hours: 24,
      description: L("وفّر مع باقة خمس تفسيرات صالحة ٩٠ يومًا.", "Save with five interpretations, valid for 90 days.") }),
    svc("s4", ids.m1, { kind: "voice_call", title: L("مكالمة تفسير مباشرة", "Live interpretation call"), price_cents: 14900, sla_hours: 48, call_minutes: 20,
      description: L("مكالمة صوتية لمناقشة الرؤيا بالتفصيل.", "A voice call to talk the dream through in detail.") }),
    svc("s5", ids.m1, { title: L("تفسير مجاني مختصر", "Short free interpretation"), price_cents: 0, sla_hours: 72,
      description: L("عدد محدود يوميًا.", "Limited number per day.") }),
    svc("s6", ids.m2, { title: L("تفسير رؤيا مكتوب", "Written dream interpretation"), price_cents: 3900 }),
    svc("s7", ids.m2, { kind: "voice_call", title: L("مكالمة تفسير", "Interpretation call"), price_cents: 12900, call_minutes: 15, sla_hours: 48 }),
    svc("s8", ids.m3, { title: L("تفسير رؤيا مكتوب", "Written dream interpretation"), price_cents: 3500 }),
    svc("s9", ids.m3, { title: L("باقة ٣ رؤى", "Bundle of 3 dreams"), price_cents: 9000, bundle_size: 3 }),
    svc("s10", ids.m4, { title: L("تفسير رؤيا مكتوب", "Written dream interpretation"), price_cents: 5900, sla_hours: 48 }),
    svc("s11", ids.m5, { title: L("تفسير رؤيا مكتوب", "Written dream interpretation"), price_cents: 2500 }),
  ];
  const service_tiers = [
    { service_id: "s1", hours: 6, price_cents: 8900, active: true },
    { service_id: "s1", hours: 12, price_cents: 6900, active: true },
    { service_id: "s6", hours: 12, price_cents: 5900, active: true },
  ];
  // Discover list embeds services(price_cents, kind) into each interpreter.
  for (const m of mofasers) m.services = services.filter((s) => s.mofaser_id === m.id).map((s) => ({ price_cents: s.price_cents, kind: s.kind }));
  const svcTitle = (id) => ({ title: services.find((s) => s.id === id).title, max_followups: 2 });

  // ── dreams (shared text) ───────────────────────────────────────────────
  const D = {
    sea: L("رأيت في المنام أنني أقف على شاطئ البحر وقت الفجر، وكان الماء صافيًا جدًا، ثم وجدت نفسي أطير فوق الموج بهدوء دون خوف، وفي يدي مفتاح ذهبي يلمع.",
      "I dreamt I was standing on the seashore at dawn. The water was very clear, then I found myself flying calmly over the waves without fear, holding a shining golden key."),
    seaAnswer: L("بارك الله فيكِ. البحر الصافي في الرؤيا يدل على سعة الرزق وصفاء الحال، والطيران بهدوء دون خوف يشير إلى علوّ الهمة وبلوغ أمر تسعين إليه، أما المفتاح الذهبي فيرمز إلى فتح باب خير جديد كعمل أو فرصة طيبة قريبة بإذن الله. والله أعلم.",
      "May God bless you. Clear sea water points to ample provision and peace of mind; flying calmly without fear suggests high aspiration and reaching something you are working towards; the golden key symbolises a new door of good opening for you, such as work or a good opportunity, God willing. And God knows best."),
    rain: L("رأيت مطرًا غزيرًا ينزل على بيتنا القديم، وكانت أمي تفتح النوافذ وتبتسم.", "I saw heavy rain falling on our old house, and my mother was opening the windows and smiling."),
    stairs: L("رأيت أنني أصعد درجًا طويلًا وفي آخره باب أخضر، فلما فتحته وجدت حديقة واسعة مليئة بالورد.", "I saw myself climbing a long staircase with a green door at the top; when I opened it I found a wide garden full of roses."),
    stairsAnswer: L("الصعود يدل على الترقي وتحسّن الحال، والباب الأخضر بشارة بخير قريب، والحديقة سعة وطمأنينة في البيت أو العمل.", "Climbing points to progress and better circumstances; the green door is good news coming soon, and the garden is ease and calm at home or at work."),
    train: L("أرى منذ أسابيع حلمًا متكررًا عن قطار يفوتني في آخر لحظة، وأريد مناقشته في مكالمة.", "For weeks I've had a recurring dream about missing a train at the last moment, and I'd like to discuss it on a call."),
    moon: L("رأيت القمر مكتملًا فوق جبل عالٍ ثم نزل نوره على يديّ.", "I saw a full moon above a high mountain and its light fell on my hands."),
    lion: L("رأيت أسدًا هادئًا يمشي بجانبي في السوق ولم يؤذِ أحدًا.", "I saw a calm lion walking beside me in the market without harming anyone."),
    well: L("رأيت أنني أشرب ماءً باردًا من بئر قديمة في قريتنا، وكان طعمه عذبًا.", "I saw myself drinking cold, sweet water from an old well in our village."),
    palm: L("رأيت نخلة كبيرة مثمرة أمام بيتي الجديد، وكان أطفالي يجمعون التمر.", "I saw a large fruit-bearing palm tree in front of my new home, and my children were gathering dates."),
    mosque: L("رأيت أنني أصلي في مسجد واسع مضيء ومعي أهلي.", "I saw myself praying in a wide, bright mosque together with my family."),
    gold: L("رأيت أن أبي أهداني سوارًا من الذهب.", "I saw my father giving me a gold bracelet as a gift."),
  };

  // ── conversations / members / messages ─────────────────────────────────
  const conversations = [
    { id: "c1", kind: "consultation", is_open: true, subject: null },
    { id: "c2", kind: "consultation", is_open: true, subject: null },
    { id: "c3", kind: "consultation", is_open: false, subject: null },
    { id: "c4", kind: "consultation", is_open: true, subject: null },
    { id: "c5", kind: "support", is_open: true, subject: L("استفسار عن الدفع بالتحويل", "Question about bank transfer") },
    { id: "c6", kind: "admin_mofaser", is_open: true, subject: null },
    { id: "c7", kind: "consultation", is_open: true, subject: null },
    { id: "c8", kind: "consultation", is_open: true, subject: null },
  ];
  const pair = { c1: [ids.u1, ids.m1], c2: [ids.u1, ids.m2], c3: [ids.u1, ids.m3], c4: [ids.u1, ids.m1], c5: [ids.u1, ids.a1], c6: [ids.m1, ids.a1], c7: [ids.u2, ids.m1], c8: [ids.u3, ids.m1] };
  const conversation_members = Object.entries(pair).flatMap(([cid, us]) => us.map((u) => ({
    conversation_id: cid, user_id: u, last_read_at: ago(HOUR), profiles: { display_name: name(u), role: byId[u].role },
  })));

  let mid = 0;
  const msg = (cid, sender, body, at, kind = "text") => ({ id: `msg-${++mid}`, conversation_id: cid, sender_id: sender, kind, body, audio_path: null, audio_seconds: null, created_at: at });
  const messages = [
    msg("c1", null, L("تم استلام طلبك ودفعه بنجاح ✅ سيصلك التفسير خلال ١٢ ساعة بإذن الله.", "Your request was received and paid ✅ The interpretation will arrive within 12 hours."), ago(26 * HOUR), "system"),
    msg("c1", ids.u1, D.sea, ago(26 * HOUR - MIN)),
    msg("c1", ids.m1, L("وعليكم السلام ورحمة الله. هل كنتِ تشعرين بالراحة أثناء الرؤيا؟ وهل تمرّين حاليًا بمرحلة انتظار لأمر ما؟", "Peace be upon you. Did you feel at ease during the dream? And are you currently waiting on something?"), ago(22 * HOUR)),
    msg("c1", ids.u1, L("نعم كنت مرتاحة جدًا، وأنتظر نتيجة مقابلة عمل.", "Yes, I felt very calm, and I'm waiting for the result of a job interview."), ago(21 * HOUR)),
    msg("c1", ids.m1, D.seaAnswer, ago(20 * HOUR)),
    msg("c1", ids.u1, L("جزاك الله خيرًا يا شيخ. هل لوقت الفجر دلالة خاصة في الرؤيا؟", "Thank you, Sheikh. Does seeing it at dawn have a special meaning?"), ago(3 * HOUR)),
    msg("c1", ids.m1, L("نعم، رؤيا وقت الفجر غالبًا أصدق، والفجر نفسه يدل على بداية جديدة وانفراج بعد انتظار. أسأل الله لكِ التوفيق.", "Yes, dreams near dawn are often clearer, and dawn itself suggests a new beginning and relief after waiting. I wish you every success."), ago(2 * HOUR)),
    msg("c2", ids.u1, D.rain, ago(5 * HOUR)),
    msg("c2", ids.m2, L("أهلًا بكِ، استلمت رؤياكِ وسأرسل التفسير قريبًا بإذن الله.", "Welcome, I have your dream and will send the interpretation soon."), ago(4 * HOUR)),
    msg("c3", ids.u1, D.stairs, ago(70 * DAY)),
    msg("c3", ids.m3, D.stairsAnswer, ago(69 * DAY)),
    msg("c4", ids.u1, D.train, ago(DAY)),
    msg("c4", ids.m1, L("حياكِ الله، اختاري موعدًا مناسبًا من المواعيد المتاحة وسنتحدث بالتفصيل.", "Welcome, please pick a time from my open slots and we'll talk it through."), ago(20 * HOUR)),
    msg("c5", ids.u1, L("حوّلت المبلغ قبل ساعتين، متى يتم تأكيد الطلب؟", "I made the transfer two hours ago, when will the order be confirmed?"), ago(2 * HOUR)),
    msg("c5", ids.a1, L("أهلًا ريم، نراجع التحويلات خلال ساعات العمل وسيصلك إشعار فور التأكيد.", "Hi Reem, we review transfers during working hours and you'll be notified as soon as it's confirmed."), ago(HOUR)),
    msg("c6", ids.a1, L("مرحبًا شيخ، نذكّرك بتحديث مواعيد المكالمات لهذا الأسبوع.", "Hello Sheikh, a reminder to update your call slots for this week."), ago(DAY)),
    msg("c6", ids.m1, L("تم بحمد الله، أضفت مواعيد جديدة.", "Done, I've added new slots."), ago(23 * HOUR)),
    msg("c7", ids.u2, D.well, ago(7 * HOUR)),
    msg("c7", ids.m1, L("استلمت رؤياك، وسأوافيك بالتفسير اليوم بإذن الله.", "I've received your dream and will send the interpretation today."), ago(6 * HOUR)),
    msg("c8", ids.u3, D.palm, ago(40 * MIN)),
  ];

  // ── orders ─────────────────────────────────────────────────────────────
  const order = (o) => ({
    currency: "SAR", tier_hours: null, is_anonymous: false, followups_used: 0, ai_summary_opt_in: false, ai_summary: null,
    payment_method: "card", bank_submitted_at: null, bank_sender_name: null, bank_reference: null, dream_fulfilled_at: null,
    reviews: null, fulfilled_stories: null, public_dreams: null, call_slots: [], conversation_id: null, due_at: null,
    ...o,
    commission_cents: Math.round(o.price_cents * 0.2), mofaser_earnings_cents: Math.round(o.price_cents * 0.8),
    services: svcTitle(o.service_id), mofaser: { display_name: name(o.mofaser_id) },
    u: { display_name: name(o.user_id) }, m: { display_name: name(o.mofaser_id) },
  });
  const orders = [
    order({ id: "o1", user_id: ids.u1, mofaser_id: ids.m1, service_id: "s1", service_kind: "text", status: "answered", dream_text: D.sea, price_cents: 6900, tier_hours: 12,
      conversation_id: "c1", created_at: ago(26 * HOUR), due_at: ago(14 * HOUR), followups_used: 1, ai_summary_opt_in: true,
      ai_summary: L("رؤيا بحر صافٍ وطيران هادئ ومفتاح ذهبي؛ الرائية تنتظر نتيجة مقابلة عمل.", "Clear sea, calm flight and a golden key; the dreamer is awaiting a job interview result.") }),
    order({ id: "o2", user_id: ids.u1, mofaser_id: ids.m2, service_id: "s6", service_kind: "text", status: "in_progress", dream_text: D.rain, price_cents: 3900,
      conversation_id: "c2", created_at: ago(5 * HOUR), due_at: ahead(19 * HOUR) }),
    order({ id: "o3", user_id: ids.u1, mofaser_id: ids.m3, service_id: "s8", service_kind: "text", status: "completed", dream_text: D.stairs, price_cents: 3500,
      conversation_id: "c3", created_at: ago(70 * DAY), dream_fulfilled_at: ago(10 * DAY), reviews: { rating: 5 },
      fulfilled_stories: { id: "st1", status: "approved" }, public_dreams: { id: "p1", status: "approved" } }),
    order({ id: "o4", user_id: ids.u1, mofaser_id: ids.m1, service_id: "s4", service_kind: "voice_call", status: "paid", dream_text: D.train, price_cents: 14900,
      conversation_id: "c4", created_at: ago(DAY), due_at: ahead(DAY), call_slots: [{ starts_at: slotAt(2, 21, 0) }] }),
    order({ id: "o5", user_id: ids.u1, mofaser_id: ids.m5, service_id: "s11", service_kind: "text", status: "pending_payment", dream_text: D.moon, price_cents: 2500,
      payment_method: "bank_transfer", created_at: ago(30 * MIN) }),
    order({ id: "o6", user_id: ids.u1, mofaser_id: ids.m4, service_id: "s10", service_kind: "text", status: "refunded", dream_text: D.lion, price_cents: 5900,
      created_at: ago(9 * DAY) }),
    order({ id: "o7", user_id: ids.u2, mofaser_id: ids.m1, service_id: "s1", service_kind: "text", status: "in_progress", dream_text: D.well, price_cents: 4900, is_anonymous: true,
      conversation_id: "c7", created_at: ago(7 * HOUR), due_at: ahead(17 * HOUR) }),
    order({ id: "o8", user_id: ids.u3, mofaser_id: ids.m1, service_id: "s2", service_kind: "text", status: "paid", dream_text: D.palm, price_cents: 9900,
      conversation_id: "c8", created_at: ago(40 * MIN), due_at: ahead(2 * HOUR + 20 * MIN) }),
    order({ id: "o9", user_id: ids.u4, mofaser_id: ids.m1, service_id: "s1", service_kind: "text", status: "completed", dream_text: D.mosque, price_cents: 4900,
      created_at: ago(4 * DAY), reviews: { rating: 5 } }),
    order({ id: "o10", user_id: ids.u2, mofaser_id: ids.m2, service_id: "s6", service_kind: "text", status: "pending_payment", dream_text: D.gold, price_cents: 3900,
      payment_method: "bank_transfer", bank_submitted_at: ago(2 * HOUR), bank_sender_name: L("عبدالله سعيد الشهري", "Abdullah Saeed Al-Shehri"), bank_reference: "TRX-884120",
      created_at: ago(3 * HOUR) }),
  ];

  // ── stories & public feed ──────────────────────────────────────────────
  const story = (o) => ({ status: "approved", reads_count: 0, favorites_count: 0, interpretation: null, ...o, mofaser: mini(o.mofaser_id) });
  const fulfilled_stories = [
    story({ id: "st1", order_id: "o3", mofaser_id: ids.m3, dream_text: D.stairs, interpretation: D.stairsAnswer,
      fulfillment: L("بعد شهرين حصلت على قبول في وظيفة كنت أتمناها، وانتقلنا إلى بيت تحيط به حديقة!", "Two months later I was accepted into a job I had hoped for, and we moved into a house with a garden!"),
      reads_count: 1840, favorites_count: 212, created_at: ago(9 * DAY), published_at: ago(8 * DAY) }),
    story({ id: "st2", order_id: "ox2", mofaser_id: ids.m1,
      dream_text: L("رأيت أنني أمسك مفتاحًا قديمًا وأفتح بابًا مغلقًا منذ زمن طويل.", "I saw myself holding an old key and opening a door that had been shut for a long time."),
      interpretation: L("المفتاح فتحٌ لأمر متعسّر، والباب المغلق حاجة طال انتظارها، وفتحه تيسيرها قريبًا بإذن الله.", "The key is the easing of a difficult matter; the closed door is a long-awaited need, and opening it means it will be eased soon, God willing."),
      fulfillment: L("تيسّرت معاملة نقل عمل متوقفة منذ سنة خلال أسبوعين فقط من الرؤيا، والحمد لله.", "A job transfer that had been stuck for a year went through just two weeks after the dream."),
      reads_count: 3120, favorites_count: 405, created_at: ago(3 * DAY), published_at: ago(2 * DAY) }),
    story({ id: "st3", order_id: "ox3", mofaser_id: ids.m2, dream_text: D.rain,
      interpretation: L("المطر رحمة وخير ينزل على أهل البيت، وابتسامة الأم بشارة سارّة للأسرة.", "Rain is mercy and good coming to the household; the mother's smile is happy news for the family."),
      fulfillment: L("بعد أسابيع وصلنا خبر حمل أختي بعد انتظار سنوات، وفرحت أمي كثيرًا.", "A few weeks later we heard my sister was expecting after years of waiting, and my mother was overjoyed."),
      reads_count: 2260, favorites_count: 318, created_at: ago(6 * DAY), published_at: ago(5 * DAY) }),
    story({ id: "st4", order_id: "ox4", mofaser_id: ids.m1,
      dream_text: L("رأيت أنني أطير فوق حقول خضراء واسعة وأرى مدينتي من الأعلى.", "I saw myself flying over wide green fields, looking down on my city."),
      interpretation: L("الطيران فوق الخضرة علوّ وتوفيق في أمر تسعى له.", "Flying over greenery is elevation and success in something you're striving for."),
      fulfillment: L("نجحت في اختبار الرخصة المهنية من المحاولة الأولى بتقدير مرتفع.", "I passed my professional licence exam on the first attempt with a high score."),
      reads_count: 970, favorites_count: 120, created_at: ago(13 * DAY), published_at: ago(12 * DAY) }),
    story({ id: "st5", order_id: "ox5", mofaser_id: ids.m4, dream_text: D.lion,
      interpretation: L("الأسد الهادئ قوة وسلطان مع أمان، ومشيه بجانبك سند ومكانة.", "A calm lion is strength with safety; walking beside you means support and standing."),
      fulfillment: L("تمت ترقيتي إلى مدير قسم بعد شهر من الرؤيا.", "I was promoted to head of department a month after the dream."),
      reads_count: 1405, favorites_count: 176, created_at: ago(20 * DAY), published_at: ago(19 * DAY) }),
    story({ id: "st6", order_id: "ox6", mofaser_id: ids.m5, status: "pending", dream_text: D.gold,
      fulfillment: L("وصلتني هدية غير متوقعة من والدي بمناسبة تخرجي.", "My father surprised me with a gift for my graduation."),
      created_at: ago(5 * HOUR), published_at: null }),
  ];
  const story_favorites = [
    { user_id: ids.u1, story_id: "st3", created_at: ago(DAY), fulfilled_stories: fulfilled_stories[2] },
    { user_id: ids.u1, story_id: "st5", created_at: ago(4 * DAY), fulfilled_stories: fulfilled_stories[4] },
  ];

  const post = (o) => ({ status: "approved", ...o, mofaser: mini(o.mofaser_id) });
  const public_dreams = [
    post({ id: "p1", order_id: "o3", mofaser_id: ids.m3, dream_text: D.stairs, interpretation: D.stairsAnswer, created_at: ago(30 * DAY), published_at: ago(29 * DAY) }),
    post({ id: "p2", order_id: "ox7", mofaser_id: ids.m1, dream_text: D.well,
      interpretation: L("الماء العذب من البئر رزق حلال وعلم نافع، والبئر القديمة في القرية تدل على الأصل والأهل، فهي بشارة بخير يأتيك من جهتهم.", "Sweet well water is lawful provision and useful knowledge; the old village well points to roots and family, so good may come to you through them."),
      created_at: ago(2 * DAY), published_at: ago(DAY) }),
    post({ id: "p3", order_id: "ox8", mofaser_id: ids.m2, dream_text: D.moon,
      interpretation: L("القمر المكتمل وجاهة وظهور أمر حسن، ونزول نوره على اليدين عمل مبارك وثمرة جهد.", "A full moon is honour and something good becoming visible; its light on your hands is blessed work and the fruit of effort."),
      created_at: ago(3 * DAY), published_at: ago(3 * DAY - 2 * HOUR) }),
    post({ id: "p4", order_id: "ox9", mofaser_id: ids.m1, dream_text: D.palm,
      interpretation: L("النخلة المثمرة رجل كريم أو بيت فيه خير دائم، وجمع الأطفال للتمر رزق يعم الأسرة.", "A fruit-bearing palm is a generous person or a home with lasting good; children gathering dates is provision for the whole family."),
      created_at: ago(5 * DAY), published_at: ago(4 * DAY) }),
    post({ id: "p5", order_id: "ox10", mofaser_id: ids.m3, dream_text: D.mosque,
      interpretation: L("الصلاة في مسجد مضيء مع الأهل صلاح حال واجتماع على الخير.", "Praying in a bright mosque with family is righteousness and a household united in good."),
      created_at: ago(8 * DAY), published_at: ago(7 * DAY) }),
    post({ id: "p6", order_id: "ox11", mofaser_id: ids.m5, status: "pending", dream_text: D.gold,
      interpretation: L("الذهب للمرأة زينة وفرح، وهدية الأب بر وعطاء.", "For a woman, gold is adornment and joy; a gift from the father is kindness and generosity."),
      created_at: ago(6 * HOUR), published_at: null }),
    post({ id: "p7", order_id: "ox12", mofaser_id: ids.m2, status: "pending", dream_text: D.lion,
      interpretation: L("الأسد الهادئ سلطان مع أمان.", "A calm lion is authority with safety."), created_at: ago(3 * HOUR), published_at: null }),
  ];

  // ── dream symbols ──────────────────────────────────────────────────────
  const sym = (id, letter, name_ar, name_en, meaning_ar, meaning_en, published = true) => ({
    id, letter, name_ar, name_en, meaning_ar, meaning_en, published, sort: 0, created_at: ago(30 * DAY), updated_at: ago(2 * DAY),
  });
  const dream_symbols = [
    sym("sym-asad", "ا", "الأسد", "Lion", "يدل الأسد في المنام على القوة والسلطان، فإن كان هادئًا فهو أمان ومكانة، وإن هاجم فهو خصم قوي ينبغي الحذر منه.", "A lion suggests strength and authority. A calm lion means safety and standing; an attacking one is a strong rival to be wary of."),
    sym("sym-bahr", "ب", "البحر", "Sea", "يدل البحر غالبًا على السعة والرزق، وصفاؤه صفاء للحال وطمأنينة، واضطراب موجه همٌّ عارض يزول.", "The sea usually stands for abundance and provision. Calm, clear water is peace of mind; rough waves are a passing worry."),
    sym("sym-bab", "ب", "الباب", "Door", "الباب المفتوح تيسير وفرج، والمغلق أمر مؤجل، ودخول باب جديد بداية مرحلة.", "An open door is ease and relief, a closed one something postponed, and entering a new door the start of a new stage."),
    sym("sym-jabal", "ج", "الجبل", "Mountain", "الجبل رمز للثبات والهدف العالي، وصعوده بلوغ مراد بعد جهد.", "A mountain is steadfastness and a high goal; climbing it is reaching an aim after effort."),
    sym("sym-hadiqa", "ح", "الحديقة", "Garden", "الحديقة الخضراء سعة وبهجة وصلاح في البيت أو العمل.", "A green garden is ease, joy and wellbeing at home or work."),
    sym("sym-khatam", "خ", "الخاتم", "Ring", "الخاتم يدل على ملك أو عهد أو زواج بحسب حال الرائي.", "A ring may point to ownership, a promise or marriage, depending on the dreamer."),
    sym("sym-dhahab", "ذ", "الذهب", "Gold", "الذهب للمرأة زينة وفرح، وللرجل قد يدل على همّ أو مسؤولية، والهدية منه عطاء ومحبة.", "For a woman gold is adornment and joy; for a man it may mean a burden or responsibility. Gold as a gift is generosity and affection."),
    sym("sym-safar", "س", "السفر", "Travel", "السفر انتقال من حال إلى حال، فإن كان مريحًا فهو تحسن، وإن كان شاقًا فهو تعب يعقبه فرج.", "Travel is moving from one state to another; an easy journey is improvement, a hard one is effort followed by relief."),
    sym("sym-shams", "ش", "الشمس", "Sun", "الشمس المشرقة وضوح وعزّ وظهور أمر حسن.", "A rising sun is clarity, honour and something good coming to light."),
    sym("sym-tayaran", "ط", "الطيران", "Flying", "الطيران بلا خوف علوّ همة وتحقيق أمنية، والطيران المضطرب تشتت يحتاج إلى تركيز.", "Flying without fear is high ambition and a wish fulfilled; unsteady flight is distraction that calls for focus."),
    sym("sym-asal", "ع", "العسل", "Honey", "العسل رزق طيب وشفاء وعلم نافع.", "Honey is good provision, healing and useful knowledge."),
    sym("sym-qamar", "ق", "القمر", "Moon", "القمر المكتمل وجاهة وظهور أمر حسن، وقد يدل على شخص له مكانة في حياة الرائي.", "A full moon is honour and something good becoming visible; it may also stand for a respected person in the dreamer's life."),
    sym("sym-maa", "م", "الماء", "Water", "الماء الصافي حياة وطهارة ورزق، وشرب الماء العذب راحة بعد تعب.", "Clear water is life, purity and provision; drinking sweet water is relief after fatigue."),
    sym("sym-matar", "م", "المطر", "Rain", "المطر الهادئ رحمة وخير عام، ونزوله على البيت بركة لأهله.", "Gentle rain is mercy and general good; rain on a house is blessing for its people."),
    sym("sym-miftah", "م", "المفتاح", "Key", "المفتاح فتح وتيسير لأمر متعسّر، وقد يدل على علم أو ولاية.", "A key is the opening and easing of a difficult matter; it may also mean knowledge or responsibility."),
    sym("sym-nakhla", "ن", "النخلة", "Palm tree", "النخلة المثمرة رجل كريم أو بيت فيه خير دائم.", "A fruit-bearing palm is a generous person or a home of lasting good."),
    sym("sym-ward", "و", "الورد", "Roses", "الورد فرح ومودّة وكلام طيب.", "Roses are joy, affection and kind words."),
    sym("sym-loaloa", "ل", "اللؤلؤ", "Pearls", "اللؤلؤ علم أو كلام حسن أو ذرية صالحة.", "Pearls are knowledge, fine words or good offspring.", false),
  ];

  // ── reviews, follows, offers, slots, ledger ────────────────────────────
  const reviews = [
    { order_id: "o9", mofaser_id: ids.m1, user_id: ids.u4, rating: 5, created_at: ago(3 * DAY),
      comment: L("تفسير واضح ومطمئن، وردّ على أسئلتي بصبر. جزاه الله خيرًا.", "A clear and reassuring interpretation, and he answered my questions patiently."),
      mofaser_reply: L("وجزاك خيرًا، أسعدني تواصلك.", "Thank you, it was a pleasure.") },
    { order_id: "or2", mofaser_id: ids.m1, user_id: ids.u2, rating: 5, created_at: ago(6 * DAY),
      comment: L("سرعة في الرد ودقة في التفسير.", "Quick reply and an accurate interpretation."), mofaser_reply: null },
    { order_id: "or3", mofaser_id: ids.m1, user_id: ids.u3, rating: 4, created_at: ago(11 * DAY),
      comment: L("جميل جدًا، تمنيت لو كان أطول قليلًا.", "Very good, I wish it had been a little longer."),
      mofaser_reply: L("شكرًا لملاحظتك، يمكنك دائمًا طرح سؤال متابعة.", "Thanks for the feedback, you can always ask a follow-up question.") },
    { order_id: "or4", mofaser_id: ids.m1, user_id: ids.u5, rating: 5, created_at: ago(18 * DAY),
      comment: L("من أفضل المفسرين، أنصح به.", "One of the best interpreters, highly recommended."), mofaser_reply: null },
  ];
  const follows = [];
  const offers = [
    { id: "of1", mofaser_id: ids.m1, service_id: "s1", title: L("عرض نهاية الأسبوع", "Weekend offer"), body: L("خصم على التفسير المكتوب حتى نهاية الأحد.", "A discount on written interpretations until Sunday night."),
      discount_percent: 15, recipients: 1240, expires_at: ahead(2 * DAY), created_at: ago(5 * HOUR) },
    { id: "of2", mofaser_id: ids.m1, service_id: null, title: L("رمضان كريم", "Ramadan Kareem"), body: L("خصم خاص لمتابعيّ طوال الشهر.", "A special discount for my followers all month."),
      discount_percent: 20, recipients: 1185, expires_at: ago(40 * DAY), created_at: ago(70 * DAY) },
    { id: "of3", mofaser_id: ids.m1, service_id: null, title: L("مواعيد مكالمات جديدة", "New call times"), body: L("أضفت مواعيد مكالمات مسائية هذا الأسبوع.", "I've added evening call slots this week."),
      discount_percent: null, recipients: 1100, expires_at: ago(80 * DAY), created_at: ago(85 * DAY) },
  ];
  const call_slots = [
    { id: "sl1", mofaser_id: ids.m1, starts_at: slotAt(1, 20, 0), order_id: null },
    { id: "sl2", mofaser_id: ids.m1, starts_at: slotAt(1, 21, 30), order_id: null },
    { id: "sl3", mofaser_id: ids.m1, starts_at: slotAt(2, 21, 0), order_id: "o4" },
    { id: "sl4", mofaser_id: ids.m1, starts_at: slotAt(3, 20, 30), order_id: null },
    { id: "sl5", mofaser_id: ids.m1, starts_at: slotAt(4, 22, 0), order_id: null },
  ];
  const ledger_entries = [
    { id: "l1", mofaser_id: ids.m1, kind: "earning", amount_cents: 3900, currency: "SAR", created_at: ago(4 * DAY) },
    { id: "l2", mofaser_id: ids.m1, kind: "earning", amount_cents: 5500, currency: "SAR", created_at: ago(20 * HOUR) },
    { id: "l3", mofaser_id: ids.m1, kind: "commission", amount_cents: 1400, currency: "SAR", created_at: ago(20 * HOUR) },
    { id: "l4", mofaser_id: ids.m1, kind: "payout", amount_cents: 125000, currency: "SAR", created_at: ago(7 * DAY) },
    { id: "l5", mofaser_id: ids.m1, kind: "earning", amount_cents: 11900, currency: "SAR", created_at: ago(8 * DAY) },
    { id: "l6", mofaser_id: ids.m1, kind: "refund", amount_cents: 3900, currency: "SAR", created_at: ago(12 * DAY) },
  ].sort((a, b) => b.created_at.localeCompare(a.created_at));

  // ── notifications ──────────────────────────────────────────────────────
  let nid = 0;
  const notif = (user_id, title, body, data, at, read = true) => ({ id: ++nid, user_id, title, body, data, created_at: at, read_at: read ? at : null });
  const notifications = [
    notif(ids.u1, L("وصل تفسير رؤياك 🌙", "Your dream has been interpreted 🌙"), L("أرسل الشيخ أبو عبدالله التفسير، اطّلعي عليه الآن.", "Sheikh Abu Abdullah sent the interpretation, take a look."), { type: "order", conversation_id: "c1" }, ago(2 * HOUR), false),
    notif(ids.u1, L("رسالة جديدة", "New message"), L("د. خالد المطيري: استلمت رؤياكِ وسأرسل التفسير قريبًا.", "Dr. Khalid: I have your dream and will reply soon."), { type: "message", conversation_id: "c2" }, ago(4 * HOUR), false),
    notif(ids.u1, L("عرض خاص 🎁", "Special offer 🎁"), L("خصم ١٥٪ من الشيخ أبو عبدالله حتى نهاية الأحد.", "15% off from Sheikh Abu Abdullah until Sunday."), { type: "offer", mofaser_id: ids.m1, offer_id: "of1" }, ago(5 * HOUR)),
    notif(ids.u1, L("نُشرت قصتك ✨", "Your story is live ✨"), L("شكرًا لمشاركتك، قصتك الآن في «رؤى تحققت».", "Thanks for sharing, your story is now in Dreams that came true."), { type: "story", story_id: "st1" }, ago(8 * DAY)),
    notif(ids.u1, L("تحديث على شكواك #1042", "Update on complaint #1042"), L("فريق الدعم يراجع طلبك.", "The support team is reviewing your request."), { type: "complaint", complaint_id: "cm1" }, ago(DAY)),
    notif(ids.m1, L("طلب جديد ⚡", "New express request ⚡"), L("رؤيا جديدة بانتظار تفسيرك خلال ٣ ساعات.", "A new dream is waiting for you, due within 3 hours."), { type: "order", conversation_id: "c8" }, ago(40 * MIN), false),
    notif(ids.m1, L("تقييم جديد ★★★★★", "New 5-star review"), L("«تفسير واضح ومطمئن…»", "“A clear and reassuring interpretation…”"), { type: "order" }, ago(3 * DAY)),
    notif(ids.m1, L("طلب جديد", "New request"), L("رؤيا جديدة من رائٍ مجهول الهوية.", "A new dream from an anonymous dreamer."), { type: "order", conversation_id: "c7" }, ago(7 * HOUR)),
    notif(ids.m1, L("رسالة من الإدارة", "Message from the admin team"), L("نذكّرك بتحديث مواعيد المكالمات.", "A reminder to update your call slots."), { type: "message", conversation_id: "c6" }, ago(DAY)),
    notif(ids.a1, L("تحويل بنكي بانتظار التأكيد", "Bank transfer awaiting confirmation"), L("طلب بقيمة ٣٩ ر.س من عبدالله الشهري.", "An order of SAR 39 from Abdullah Al-Shehri."), { type: "bank_transfer" }, ago(2 * HOUR), false),
    notif(ids.a1, L("طلب انضمام مفسّر", "New interpreter application"), L("فهد القرني تقدّم للانضمام كمفسّر.", "Fahad Al-Qarni applied to become an interpreter."), { type: "other" }, ago(6 * HOUR), false),
    notif(ids.a1, L("شكوى متأخرة", "Overdue complaint"), L("الشكوى #1047 تجاوزت مهلة الرد.", "Complaint #1047 passed its reply deadline."), { type: "complaint", complaint_id: "cm3" }, ago(DAY)),
  ];

  // ── complaints ─────────────────────────────────────────────────────────
  const complaint = (o) => ({ channel: "app", whatsapp_phone: null, escalated_at: null, resolution: null, orders: null, ...o, profiles: { display_name: name(o.user_id) } });
  const complaints = [
    complaint({ id: "cm1", number: 1042, user_id: ids.u1, category: "interpretation", status: "in_review", subject: L("تأخر الرد على سؤال المتابعة", "Late reply to my follow-up question"),
      updated_at: ago(DAY), created_at: ago(2 * DAY), orders: { id: "o1", conversation_id: "c1" } }),
    complaint({ id: "cm2", number: 1031, user_id: ids.u1, category: "payment", status: "resolved", subject: L("خُصم المبلغ مرتين من البطاقة", "I was charged twice"),
      resolution: L("تم استرداد المبلغ المكرر إلى بطاقتك.", "The duplicate charge was refunded to your card."), updated_at: ago(12 * DAY), created_at: ago(14 * DAY) }),
    complaint({ id: "cm3", number: 1047, user_id: ids.u3, category: "technical", status: "open", channel: "whatsapp", whatsapp_phone: "+966 55 012 3344",
      subject: L("لا تصلني الإشعارات على الجوال", "I don't receive notifications on my phone"), escalated_at: ago(3 * HOUR), updated_at: ago(3 * HOUR), created_at: ago(30 * HOUR) }),
    complaint({ id: "cm4", number: 1045, user_id: ids.u2, category: "interpreter", status: "open", subject: L("المفسر لم يرد على سؤالي الثاني", "The interpreter didn't answer my second question"),
      updated_at: ago(5 * HOUR), created_at: ago(9 * HOUR), orders: { id: "o7", conversation_id: "c7" } }),
  ];
  const complaint_messages = [
    { id: "cmm1", complaint_id: "cm1", sender: "user", via: "app", body: L("أرسلت سؤال متابعة قبل يومين ولم يصلني رد حتى الآن.", "I sent a follow-up question two days ago and haven't had a reply yet."), created_at: ago(2 * DAY) },
    { id: "cmm2", complaint_id: "cm1", sender: "system", via: "app", body: L("تم تحويل الشكوى إلى المراجعة.", "The complaint is now under review."), created_at: ago(2 * DAY - HOUR) },
    { id: "cmm3", complaint_id: "cm1", sender: "admin", via: "app", body: L("أهلًا ريم، تواصلنا مع المفسّر وسيصلك الرد اليوم بإذن الله. شكرًا لصبرك.", "Hi Reem, we've contacted the interpreter and you'll get a reply today. Thanks for your patience."), created_at: ago(DAY) },
    { id: "cmm4", complaint_id: "cm1", sender: "user", via: "app", body: L("وصلني الرد الآن، شكرًا لكم.", "I just got the reply, thank you."), created_at: ago(2 * HOUR) },
  ];

  // ── applications, reports, settings ────────────────────────────────────
  const mofaser_applications = [
    { id: "ap1", user_id: ids.u4, status: "pending", created_at: ago(6 * HOUR), profiles: { display_name: name(ids.u4) },
      bio: L("درست علم تعبير الرؤى على يد مشايخ معروفين، وأفسّر للمقربين منذ سنوات.", "Studied dream interpretation with well-known scholars and have interpreted for people close to me for years."),
      experience: L("٧ سنوات خبرة، إجازة في كتب التعبير.", "7 years of experience, licensed in the classical texts.") },
    { id: "ap2", user_id: ids.u5, status: "pending", created_at: ago(2 * DAY), profiles: { display_name: name(ids.u5) },
      bio: L("مهتمة بتفسير الرؤى وفق الأصول، وأحرص على الأسلوب اللطيف المطمئن.", "Interested in principled dream interpretation, with a gentle and reassuring style."),
      experience: L("٤ سنوات في الإجابة عن الرؤى عبر منصات التواصل.", "4 years answering dreams on social media.") },
  ];
  const reports = [
    { id: "r1", reporter_id: ids.m1, target_user_id: ids.u5, message_id: "msg-x", reason: L("محتوى غير لائق", "Inappropriate content"), resolved: false, created_at: ago(5 * HOUR),
      target: { display_name: name(ids.u5) }, messages: { body: L("رسالة تحتوي على إعلان خارجي", "A message containing an external advert") } },
    { id: "r2", reporter_id: ids.u1, target_user_id: ids.u3, message_id: "msg-y", reason: L("احتيال", "Fraud"), resolved: false, created_at: ago(DAY),
      target: { display_name: name(ids.u3) }, messages: { body: L("طلب تحويل مبلغ خارج التطبيق", "Asked for payment outside the app") } },
  ];
  const app_settings = [{
    id: 1, app_name: L("رموز الرؤى", "Rumooz Al-Ruya"), commission_percent: 20, currency: "SAR", min_price_cents: 1500, max_offers_per_day: 2,
    default_sla_hours: 24, audio_retention_days: 30, support_email: "support@example.com",
    bank_name: L("البنك الأهلي السعودي", "Saudi National Bank"), bank_account_name: L("مؤسسة رموز الرؤى", "Rumooz Al-Ruya Est."), bank_iban: "SA03 8000 0000 6080 1016 7519",
    sla_grace_hours: 6, speed_tier_hours: [6, 12], bundle_refund_mode: "full", updated_at: ago(DAY),
    ...Object.fromEntries(["new_orders", "text_orders", "voice_calls", "express", "offers", "follows", "reviews", "mofaser_applications", "support_tickets", "passkeys",
      "google_signin", "phone_signin", "bank_transfer", "complaints", "fulfilled_stories", "bundles", "ai_summary", "symbols", "public_feed", "speed_tiers", "mada"].map((k) => [`feature_${k}`, true])),
  }];

  // Admin request detail joins parties by alias (u = dreamer, m = interpreter).
  const allProfiles = [...mofasers, ...users, ...admins];
  const profileById = (id) => allProfiles.find((p) => p.id === id);
  for (const o of orders) {
    o.u = o.u ?? { id: o.user_id, display_name: profileById(o.user_id)?.display_name ?? "—" };
    o.m = o.m ?? { id: o.mofaser_id, display_name: profileById(o.mofaser_id)?.display_name ?? "—" };
    o.services = o.services ?? { title: services.find((x) => x.id === o.service_id)?.title ?? null };
  }
  const admin_audit_log = [
    { id: 3, admin_id: ids.a1, action: "order.extend_deadline", target_type: "order", target_id: "o7", details: { from_status: "in_progress", hours: 24 }, created_at: ago(2 * HOUR), admin: { display_name: profileById(ids.a1)?.display_name } },
    { id: 2, admin_id: ids.a1, action: "settings.update", target_type: "app_settings", target_id: "1", details: { feature_mada: { from: false, to: true } }, created_at: ago(DAY), admin: { display_name: profileById(ids.a1)?.display_name } },
    { id: 1, admin_id: ids.a1, action: "user.update", target_type: "profile", target_id: ids.m1, details: { is_verified: true }, created_at: ago(3 * DAY), admin: { display_name: profileById(ids.a1)?.display_name } },
  ];

  const tables = {
    admin_audit_log,
    profiles: [...mofasers, ...users, ...admins],
    services, service_tiers, orders, conversations, conversation_members, messages, fulfilled_stories, story_favorites,
    public_dreams, dream_symbols, reviews, follows, offers, call_slots, ledger_entries, notifications, complaints,
    complaint_messages, mofaser_applications, reports, app_settings, bundle_credits: [], push_tokens: [], web_push_subscriptions: [],
  };

  // ── RPCs (persona-aware) ───────────────────────────────────────────────
  const convRow = (cid, me) => {
    const c = conversations.find((x) => x.id === cid);
    const other = pair[cid].find((u) => u !== me);
    const last = messages.filter((m) => m.conversation_id === cid).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    const ord = orders.find((o) => o.conversation_id === cid);
    const anonymous = ord?.is_anonymous && ord.mofaser_id === me;
    return {
      id: cid, kind: c.kind, subject: c.subject, is_open: c.is_open, last_message_at: last.created_at, last_message_preview: last.body,
      unread: 0, other_name: anonymous ? L("رائي الرؤيا", "Dreamer") : name(other), other_avatar: null, other_id: other, order_id: ord?.id ?? null,
    };
  };
  const unread = { c1: 1, c2: 1, c8: 1, c5: 1 };
  const myConversations = (me) => Object.keys(pair).filter((cid) => pair[cid].includes(me))
    .map((cid) => ({ ...convRow(cid, me), unread: unread[cid] && !(cid === "c5" && me === ids.u1) ? unread[cid] : 0 }))
    .sort((a, b) => b.last_message_at.localeCompare(a.last_message_at));

  const series = (days) => Array.from({ length: days }, (_, i) => {
    const d = new Date(now - (days - 1 - i) * DAY);
    const wave = Math.round(38 + 14 * Math.sin(i / 3.2) + (i % 7 === 4 ? 12 : 0) + i * 0.4);
    return { date: d.toISOString().slice(0, 10), orders: wave, revenue_cents: wave * 5200 + (i % 5) * 3100 };
  });
  const riyals = (cents) => Math.round(cents / 100) * 100;
  const s30 = series(30);
  const gmv30 = s30.reduce((n, d) => n + d.revenue_cents, 0);

  const rpc = {
    my_unread_counts: (_a, ctx) => ({ chats: myConversations(ctx.uid).filter((c) => c.unread > 0).length, notifications: notifications.filter((n) => n.user_id === ctx.uid && !n.read_at).length }),
    my_conversations: (_a, ctx) => myConversations(ctx.uid),
    suggest_mofasers: (a) => [{ id: ids.m1, response_minutes: 35 }, { id: ids.m3, response_minutes: 25 }, { id: ids.m2, response_minutes: 50 }, { id: ids.m5, response_minutes: 90 }].slice(0, a?.lim ?? 3),
    free_quota_left: () => 2,
    admin_order_counts: () => {
      const c = { total: orders.length, overdue: orders.filter((o) => ["paid", "in_progress"].includes(o.status) && o.due_at && Date.parse(o.due_at) < Date.now()).length,
        bank_waiting: orders.filter((o) => o.status === "pending_payment" && o.payment_method === "bank_transfer" && o.bank_submitted_at).length };
      for (const o of orders) c[o.status] = (c[o.status] ?? 0) + 1;
      return c;
    },
    admin_search_orders: (a) => {
      const term = (a?.q ?? "").trim().replace(/^#/, "").toLowerCase();
      return orders
        .filter((o) => !a?.statuses || a.statuses.includes(o.status))
        .filter((o) => !a?.overdue || (["paid", "in_progress"].includes(o.status) && o.due_at && Date.parse(o.due_at) < Date.now()))
        .filter((o) => !a?.bank_waiting || (o.status === "pending_payment" && o.payment_method === "bank_transfer" && o.bank_submitted_at))
        .filter((o) => !term || [o.id, o.u?.display_name, o.m?.display_name, o.services?.title].some((v) => String(v ?? "").toLowerCase().includes(term)))
        .map((o) => ({ id: o.id, status: o.status, created_at: o.created_at, paid_at: o.paid_at ?? null, due_at: o.due_at ?? null, answered_at: o.answered_at ?? null,
          price_cents: o.price_cents, currency: o.currency ?? "SAR", payment_method: o.payment_method ?? "card", service_kind: o.service_kind, tier_hours: o.tier_hours ?? null,
          service_title: o.services?.title ?? null, dreamer_name: o.is_anonymous ? o.u?.display_name : o.u?.display_name, interpreter_name: o.m?.display_name,
          conversation_id: o.conversation_id ?? null, bank_submitted_at: o.bank_submitted_at ?? null,
          is_overdue: ["paid", "in_progress"].includes(o.status) && !!o.due_at && Date.parse(o.due_at) < Date.now() }));
    },
    admin_order_action: (a) => orders.find((o) => o.id === a?.oid)?.status ?? "paid",
    admin_set_feature: () => null,
    free_orders_today: () => 1,
    record_profile_view: () => null,
    record_story_read: () => null,
    search_symbols: (a, ctx) => {
      const q = (a?.q ?? "").toString().trim().toLowerCase();
      let rows = dream_symbols.filter((s) => ctx.role === "admin" || s.published);
      if (a?.letter) rows = rows.filter((s) => s.letter === a.letter);
      if (q) rows = rows.filter((s) => [s.name_ar, s.name_en, s.meaning_ar, s.meaning_en].some((v) => (v ?? "").toLowerCase().includes(q)));
      rows = rows.slice().sort((x, y) => x.letter.localeCompare(y.letter, "ar") || x.name_ar.localeCompare(y.name_ar, "ar"));
      const off = a?.off ?? 0;
      return rows.slice(off, off + (a?.lim ?? 30));
    },
    admin_stats: () => ({ users: 4820, mofasers: 37, gmv_30d_cents: gmv30, commission_30d_cents: riyals(gmv30 * 0.2), orders_30d: s30.reduce((n, d) => n + d.orders, 0), late_orders: 3, pending_applications: 2, open_support: 4, open_reports: 2 }),
    admin_analytics: (a) => {
      const days = a?.days ?? 30;
      const s = series(days);
      const ordersN = s.reduce((n, d) => n + d.orders, 0);
      const gmv = s.reduce((n, d) => n + d.revenue_cents, 0);
      return {
        days, currency: "SAR", orders: ordersN + 64, paid_orders: ordersN,
        orders_by_status: { completed: Math.round(ordersN * 0.71), answered: Math.round(ordersN * 0.12), in_progress: 41, paid: 18, refunded: 12, cancelled: 9, refund_pending: 2 },
        gmv_cents: gmv, revenue_cents: riyals(gmv * 0.2) - 41_000, commission_cents: riyals(gmv * 0.2), refunds_count: 12, refunds_cents: 61_200,
        new_users: Math.round(days * 21.4), new_mofasers: Math.max(1, Math.round(days / 10)), active_mofasers: 29, avg_first_response_minutes: 42,
        complaints_open: 4, complaints_overdue: 1, series: s,
      };
    },
    complaint_stats: () => ({ open: 4, escalated: 1, new_30d: 27, resolved_30d: 23, avg_first_reply_hours: 3 }),
    my_earnings: () => ({ balance_cents: 284_600, earned_cents: 2_016_800 }),
    my_payout_status: () => ({ connected: true }),
    my_phone: () => "+966 55 123 4567",
    admin_commission_overrides: (a) => (a?.ids ?? []).map((id) => ({ id, commission_override: id === ids.m1 ? 15 : null })),
    open_admin_channel: () => "c6",
    open_support_ticket: () => "c5",
    open_complaint: () => "cm1",
    share_fulfilled_story: () => "st1",
    share_to_public_feed: () => "p1",
  };

  const personas = {
    dreamer: { uid: ids.u1, role: "user", email: "reem@example.com", phone: "966551234567" },
    interpreter: { uid: ids.m1, role: "mofaser", email: "abuabdullah@example.com", phone: "966501112233" },
    admin: { uid: ids.a1, role: "admin", email: "admin@example.com", phone: "966509998877" },
  };

  // Row-level security the screens rely on (everything else is filtered explicitly by the app).
  const rls = {
    complaints: (row, ctx) => ctx.role === "admin" || row.user_id === ctx.uid,
    complaint_messages: (row, ctx) => ctx.role === "admin" || complaints.some((c) => c.id === row.complaint_id && c.user_id === ctx.uid),
  };

  return { tables, rpc, rls, personas, ids };
}
