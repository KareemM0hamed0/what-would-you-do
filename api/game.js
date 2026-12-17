// «WHAT WOULD YOU DO? – اختار مصيرك» online API.
// No dependencies. Runs locally via ../server.js and on Vercel as a
// serverless function (POST /api/game with JSON {action, ...}).
//
// State is kept IN MEMORY in this process. That is perfect locally and for
// a single warm serverless instance, but on Vercel a cold start (or a
// second instance) resets rooms. For durable production state, persist
// `state` to Vercel Blob / Redis / a database — the game logic itself
// does not change.
//
// Secrecy rule: a player's secret answer and predictions are NEVER sent
// to anyone else before the reveal phase. publicRoom() only exposes
// "has answered / has predicted" booleans plus your own choices.
'use strict';
const crypto = require('crypto');

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const REACTIONS = ['😂', '🔥', '👏', '😱', '🤔', '👍', '🎉', '😎', '🙈', '💀', '🍕', '❤️'];
const AVATARS = ['🦊', '🐼', '🦁', '🐸', '🦉', '🐙', '🦄', '🐯', '🐰', '🦖', '🐳', '🦩'];
const MODES = ['classic', 'hotseat', 'team', 'speed', 'chaos', 'custom'];
const TWISTS = ['double', 'reversed', 'jackpot', 'frenzy'];
const MAX_PLAYERS = 12;
const MIN_PLAYERS = 2;
const TIMER_CHOICES = [10, 15, 20, 30, 45, 60];
const PRESETS = {
  classic: { rounds: 5, timer: 30 },
  hotseat: { rounds: 6, timer: 30 },
  team: { rounds: 5, timer: 30 },
  speed: { rounds: 5, timer: 10 },
  chaos: { rounds: 5, timer: 30 },
  custom: { rounds: 5, timer: 30 },
};
const CATEGORIES = ['food', 'money', 'travel', 'friends', 'work', 'family', 'tech', 'adventure', 'ethics', 'funny'];

// Original bilingual dilemma bank written for this rebuild (160 situations,
// 16 per category). Format: [category, Arabic, English, [[arChoice, enChoice], ...]]
const QUESTIONS = [
// ---- food ----
['food','آخر حتة بيتزا على الترابيزة وانت وصحبك جعانين، تعمل إيه؟','One last pizza slice, you and your friend are both hungry. What do you do?',[['آخدها بسرعة','Grab it fast'],['أقسمها نصين','Split it in half'],['أسيبها له','Let them have it']]],
['food','أكل أمك مش عاجبك النهاردة، تقول إيه؟','You don\'t like your mum\'s cooking today. What do you say?',[['أقول بصراحة','Be honest'],['آكل وأسكت','Eat quietly'],['أقول شبعان','Say I\'m full']]],
['food','معاك فلوس أكلة واحدة بس: برجر غالي ولا ٣ ساندويتشات رخيصة؟','Money for one meal: one pricey burger or three cheap sandwiches?',[['البرجر الغالي','The pricey burger'],['التلاتة الرخيصة','The three cheap ones']]],
['food','لقيت شعرة في أكلك في مطعم شيك، تعمل إيه؟','You find a hair in your food at a fancy restaurant. What do you do?',[['أنده الجرسون بهدوء','Quietly call the waiter'],['أعمل فضيحة','Make a scene'],['أشيلها وآكل','Remove it and eat']]],
['food','صحبك عزمك على أكلة غريبة جدًا من بلده، تجرب؟','Your friend offers a very strange dish from their country. Try it?',[['أجرب فورًا','Try it right away'],['أدوّق حتة صغيرة','Taste a tiny bite'],['أرفض بأدب','Politely refuse']]],
['food','الشوكولاتة بتاعتك اختفت من التلاجة، تشك في مين؟','Your chocolate vanished from the fridge. Who do you suspect?',[['أخويا أكيد','My brother, surely'],['يمكن أنا أكلتها ونسيت','Maybe I ate it and forgot'],['أعمل تحقيق رسمي','Launch an official investigation']]],
['food','تاكل نفس الأكلة كل يوم لمدة سنة مقابل مبلغ كبير؟','Eat the same meal every day for a year for a big payout?',[['أوافق فورًا','Yes, immediately'],['على حسب الأكلة','Depends on the meal'],['مستحيل','Never']]],
['food','القهوة خلصت وانت عندك شغل مهم، تعمل إيه؟','The coffee ran out and you have important work. What do you do?',[['أنزل أشتري دلوقتي','Go buy some now'],['أشتغل من غيرها','Work without it'],['أنام وأأجل الشغل','Sleep and postpone']]],
['food','في عزومة، الأكل قليل وانت لسه جعان، تزوّد تاني؟','At a dinner party food is scarce and you\'re still hungry. Take more?',[['أزوّد عادي','Take more, no problem'],['أستنى الكل يخلص','Wait for everyone'],['أكتفي وأكل في البيت','Hold back, eat at home']]],
['food','اكتشفت إن أكلة بتحبها من سنين معمولة بمكون بتكرهه، تكمل؟','A dish you loved for years contains an ingredient you hate. Keep eating it?',[['أكمل، الطعم حلو','Keep eating, it tastes good'],['أبطلها فورًا','Stop immediately'],['أحاول أنسى','Try to forget']]],
['food','تطبخ لصحابك ولا تطلب دليفري وتريح دماغك؟','Cook for your friends or order delivery and relax?',[['أطبخ بنفسي','Cook myself'],['دليفري أكيد','Delivery, definitely'],['كل واحد يجيب حاجة','Potluck style']]],
['food','أكلة حارة جدًا قدامك وتحدي من صحابك، تدخل التحدي؟','An extremely spicy dish and a dare from your friends. Accept?',[['أدخل وأكسب','Accept and win'],['أدوّق بس','Just a taste'],['أهرب','Run away']]],
['food','التلاجة فاضية إلا بيضة وطماطماية، تعمل إيه؟','The fridge has only one egg and one tomato. What do you make?',[['شكشوكة بسيطة','Simple shakshuka'],['أطلب أكل','Order food'],['أنام جعان','Sleep hungry']]],
['food','صحبك بياكل من طبقك من غير ما يستأذن، رد فعلك؟','Your friend eats from your plate without asking. Your reaction?',[['عادي، احنا صحاب','Fine, we\'re friends'],['أزعل وأقوله','Get annoyed and say so'],['آكل من طبقه أنا كمان','Eat from theirs too']]],
['food','تختار تعيش من غير حلويات ولا من غير أكل حادق؟','Live without sweets or without savoury food?',[['من غير حلويات','Without sweets'],['من غير حادق','Without savoury']]],
['food','مطعمك المفضل رفع الأسعار الضعف، تكمل تروح؟','Your favourite restaurant doubled its prices. Keep going?',[['أكمل، يستاهل','Keep going, it\'s worth it'],['أدور على بديل','Find an alternative'],['أروح في المناسبات بس','Only on special occasions']]],
// ---- money ----
['money','لقيت محفظة فيها فلوس في الشارع ومفيش حد شايفك، تعمل إيه؟','You find a wallet with cash on the street, nobody saw you. What do you do?',[['أدور على صاحبها','Look for the owner'],['آخدها','Keep it'],['أسيبها مكانها','Leave it there']]],
['money','جالك مبلغ مفاجئ كبير، أول حاجة تعملها؟','You suddenly receive a large sum. First thing you do?',[['أحوشه','Save it'],['أصرف على نفسي','Treat myself'],['أساعد أهلي','Help my family'],['أستثمره','Invest it']]],
['money','صحبك استلف منك واتأخر كتير، تعمل إيه؟','Your friend borrowed money and is very late repaying. What do you do?',[['أطالبه بصراحة','Ask directly'],['أستنى أكتر','Wait longer'],['أنسى الموضوع','Forget about it']]],
['money','عرض شغل بمرتب ضعف بس شغل ممل جدًا، تقبل؟','A job offer with double pay but extremely boring work. Accept?',[['أقبل فورًا','Accept immediately'],['أرفض، راحتي أهم','Refuse, happiness first'],['أجرب فترة','Try it for a while']]],
['money','تخسر نص فلوسك ولا تشتغل سنة من غير إجازة؟','Lose half your money or work a year with no vacation?',[['أخسر الفلوس','Lose the money'],['أشتغل السنة','Work the year']]],
['money','فيه تخفيض ٩٠٪ على حاجة مش محتاجها، تشتري؟','90% off something you don\'t need. Buy it?',[['أشتري، فرصة','Buy it, it\'s a deal'],['لا، مش محتاجها','No, I don\'t need it'],['أشتري وأبيعها','Buy and resell it']]],
['money','الكاشير غلط ورجعلك فلوس زيادة، تعمل إيه؟','The cashier gave you too much change. What do you do?',[['أرجع الزيادة','Return the extra'],['أحتفظ بيها','Keep it'],['أتبرع بيها','Donate it']]],
['money','تفضل مرتب ثابت ولا دخل متغير ممكن يبقى أعلى بكتير؟','Steady salary or variable income that could be much higher?',[['الثابت أأمن','Steady is safer'],['المتغير يستاهل المخاطرة','Variable is worth the risk']]],
['money','صحبك عايز يدخلك شريك في مشروع واعد بس مخاطرة، تدخل؟','Your friend wants you as a partner in a promising but risky project. Join?',[['أدخل بمبلغ صغير','Join with a small amount'],['أدخل بكل حماس','All in'],['أرفض بأدب','Politely decline']]],
['money','اشتريت حاجة غالية وندمت، تعمل إيه؟','You bought something expensive and regret it. What do you do?',[['أرجعها لو ينفع','Return it if possible'],['أبيعها','Sell it'],['أتقبل وأتعلم','Accept and learn']]],
['money','تختار مليون دلوقتي ولا مبلغ صغير كل شهر طول عمرك؟','One million now or a small amount every month for life?',[['المليون دلوقتي','The million now'],['الشهري طول العمر','Monthly for life']]],
['money','حد غريب عرض عليك فلوس مقابل مهمة غريبة بسيطة، توافق؟','A stranger offers money for a simple strange task. Agree?',[['أوافق لو آمنة','Yes if it\'s safe'],['أرفض فورًا','Refuse immediately'],['أسأل عن التفاصيل','Ask for details']]],
['money','ميزانيتك ضيقة وفيه خروجة مع صحابك، تعمل إيه؟','Your budget is tight and friends plan an outing. What do you do?',[['أروح وأقتصد','Go and spend little'],['أعتذر بصراحة','Honestly decline'],['أستلف وأروح','Borrow and go']]],
['money','تكسب جايزة وتختار: عربية فخمة ولا قيمتها كاش؟','You win a prize: a luxury car or its cash value?',[['العربية','The car'],['الكاش','The cash']]],
['money','استثمار خسر نص قيمته، تبيع ولا تستنى؟','An investment lost half its value. Sell or wait?',[['أبيع وأوقف الخسارة','Sell and cut losses'],['أستنى يمكن يرجع','Wait, it may recover'],['أشتري زيادة','Buy more']]],
['money','تفضل تشتغل أقل وتكسب أقل ولا تشتغل كتير وتكسب كتير؟','Work less and earn less, or work a lot and earn a lot?',[['أقل وأرتاح','Less work, more rest'],['كتير وأكسب','More work, more money'],['توازن بينهم','Balance both']]],
// ---- travel ----
['travel','طيارتك اتأخرت ٨ ساعات في مطار غريب، تعمل إيه؟','Your flight is delayed 8 hours in a strange airport. What do you do?',[['أستكشف المطار','Explore the airport'],['أنام على الكراسي','Sleep on the chairs'],['أتعرف على ناس','Meet new people']]],
['travel','تختار رحلة لبلد جديدة لوحدك ولا مع صحابك؟','Trip to a new country alone or with friends?',[['لوحدي، حرية','Alone, freedom'],['مع صحابي أكيد','With friends, definitely']]],
['travel','ضاعت شنطتك في السفر، أول رد فعل؟','Your suitcase got lost while travelling. First reaction?',[['أبلغ بهدوء','Report it calmly'],['أتوتر جدًا','Panic hard'],['أشتري بديل وأكمل','Buy replacements and carry on']]],
['travel','معاك يوم واحد بس في مدينة جديدة، تقضيه إزاي؟','One day only in a new city. How do you spend it?',[['أشهر المعالم','Famous landmarks'],['أتمشى من غير خطة','Wander with no plan'],['أجرب أكلها','Try its food']]],
['travel','فندق فخم ولا شقة بسيطة وتوفر للخروجات؟','Luxury hotel or a simple flat and save for outings?',[['الفندق الفخم','Luxury hotel'],['الشقة والتوفير','Flat and savings']]],
['travel','الطريق طويل: عربية مع صحابك ولا طيارة سريعة؟','Long journey: road trip with friends or a quick flight?',[['عربية وصحاب','Road trip with friends'],['طيارة سريعة','Quick flight']]],
['travel','لقيت مكان سري جميل مش معروف للسياح، تنشره؟','You found a beautiful secret spot tourists don\'t know. Share it?',[['أنشره للكل','Share it with everyone'],['أحتفظ بيه لنفسي','Keep it to myself'],['أقول لصحابي بس','Tell only my friends']]],
['travel','تتوه في مدينة غريبة والموبايل فصل، تعمل إيه؟','Lost in a strange city and your phone died. What do you do?',[['أسأل الناس','Ask people'],['أمشي لحد ما ألاقي علامة','Walk until I find a landmark'],['أركب تاكسي','Take a taxi']]],
['travel','تفضل البحر ولا الجبل في الإجازة؟','Beach or mountains for vacation?',[['البحر','Beach'],['الجبل','Mountains'],['الاتنين','Both']]],
['travel','عرض سفر مجاني بس بكرة الصبح ومش جاهز، توافق؟','A free trip tomorrow morning but you\'re not ready. Accept?',[['أوافق وأجهز بسرعة','Accept and pack fast'],['أرفض، محتاج أخطط','Refuse, I need to plan']]],
['travel','في السفر تصحى بدري تستكشف ولا تنام براحتك؟','On a trip, wake up early to explore or sleep in?',[['أصحى بدري','Wake up early'],['أنام براحتي','Sleep in']]],
['travel','شنطة واحدة بس لرحلة أسبوع، تقدر؟','One small bag for a week-long trip. Can you do it?',[['أقدر بسهولة','Easily'],['مستحيل','Impossible'],['أحاول وأعاني','Try and suffer']]],
['travel','رفيق سفرك عايز برنامج مختلف تمامًا عنك، تعمل إيه؟','Your travel partner wants a completely different plan. What do you do?',[['نتقسم ونتلاقى بالليل','Split up, meet at night'],['أمشي على برنامجه','Follow their plan'],['نتفاوض على حل وسط','Negotiate a middle ground']]],
['travel','تختار تسافر الماضي ولا المستقبل ليوم واحد؟','Travel to the past or the future for one day?',[['الماضي','The past'],['المستقبل','The future']]],
['travel','مطر شديد بوّظ خطة اليوم في السفر، تعمل إيه؟','Heavy rain ruined today\'s travel plan. What do you do?',[['خطة بديلة جوه مكان مقفول','Indoor backup plan'],['أطلع في المطر عادي','Go out in the rain anyway'],['أرتاح في الفندق','Rest at the hotel']]],
['travel','تسكن في مدينة أحلامك بس بعيد عن أهلك، توافق؟','Live in your dream city but far from family. Accept?',[['أوافق','Accept'],['أهلي أهم','Family comes first'],['أجرب سنة وأرجع','Try a year then return']]],
// ---- friends ----
['friends','صحبك لغى الخروجة آخر لحظة للمرة التالتة، تعمل إيه؟','Your friend cancelled plans last minute for the third time. What do you do?',[['أعاتبه بصراحة','Confront them honestly'],['أعديها','Let it slide'],['أبطل أعزمه','Stop inviting them']]],
['friends','صحبك طلب رأيك في حاجة عملها ومش عاجباك، تقول الحقيقة؟','Your friend asks your opinion on something you dislike. Tell the truth?',[['أقول الحقيقة بلطف','Truth, gently'],['أجامله','Flatter them'],['أتهرب من الإجابة','Dodge the question']]],
['friends','اكتشفت إن صحبك بيكلم عنك من وراك، تواجهه؟','You discover your friend talks about you behind your back. Confront them?',[['أواجهه فورًا','Confront immediately'],['أبعد عنه بهدوء','Quietly distance myself'],['أتأكد الأول','Verify first']]],
['friends','صحبك نجح نجاح كبير وانت لسه مكانك، إحساسك؟','Your friend achieved big success while you\'re still in place. How do you feel?',[['فرحان له بجد','Genuinely happy for them'],['غيرة بسيطة وتحفيز','A little jealous, but motivated'],['إحباط','Discouraged']]],
['friends','خروجة مع صحاب جداد ولا قعدة هادية مع صحابك القدام؟','Outing with new friends or a quiet hangout with old ones?',[['صحاب جداد','New friends'],['القدام أكيد','Old friends, definitely']]],
['friends','صحبك محتاجك في نص الليل لطارئ، تروح؟','Your friend needs you at midnight for an emergency. Go?',[['أروح فورًا','Go immediately'],['أساعده بالتليفون','Help by phone'],['على حسب الطارئ','Depends on the emergency']]],
['friends','صحابك اختلفوا وحطوك في النص، تعمل إيه؟','Your friends are fighting and put you in the middle. What do you do?',[['أصلح بينهم','Mediate between them'],['أبعد عن المشكلة','Stay out of it'],['أقف مع الأقرب لي','Side with the closer one']]],
['friends','صحبك نسي عيد ميلادك، تزعل؟','Your friend forgot your birthday. Upset?',[['أزعل وأقوله','Upset and tell them'],['عادي، بيحصل','Fine, it happens'],['أفكره بهزار','Remind them jokingly']]],
['friends','تفضل صحاب كتير سطحيين ولا اتنين قريبين جدًا؟','Many casual friends or two very close ones?',[['اتنين قريبين','Two close ones'],['كتير ووناسة','Many, more fun']]],
['friends','صحبك عايزك تكذب عشانه في موقف صغير، توافق؟','Your friend wants you to lie for them in a small situation. Agree?',[['أوافق، ده صحبي','Yes, they\'re my friend'],['أرفض أكذب','Refuse to lie'],['على حسب الموقف','Depends on the situation']]],
['friends','قعدة صحاب والكل ماسك موبايله، تعمل إيه؟','Friends hanging out, everyone on their phone. What do you do?',[['أقترح لعبة','Suggest a game'],['أمسك موبايلي زيهم','Join them on my phone'],['أمشي','Leave']]],
['friends','صحبك بيمر بوقت صعب ومش بيرد، تعمل إيه؟','Your friend is going through a hard time and not replying. What do you do?',[['أروح له البيت','Go to their house'],['أبعت رسايل دعم','Send supportive messages'],['أسيبه لحد ما يهدى','Give them space']]],
['friends','تختار تسافر مع صحبك المضحك ولا المنظم؟','Travel with your funny friend or your organised friend?',[['المضحك','The funny one'],['المنظم','The organised one']]],
['friends','صحبك خد فكرتك ونسبها لنفسه قدام الناس، رد فعلك؟','Your friend took your idea and claimed it publicly. Your reaction?',[['أوضح بهدوء إنها فكرتي','Calmly clarify it was mine'],['أكلمه على انفراد','Talk to them privately'],['أعديها المرة دي','Let it go this time']]],
['friends','مجموعة صحابك قررت حاجة انت مش موافق عليها، تعمل إيه؟','Your friend group decided something you disagree with. What do you do?',[['أقول رأيي وأمشي معاهم','Speak up, then go along'],['أنسحب من الخطة','Opt out of the plan'],['أسكت وأمشي معاهم','Stay silent and go along']]],
['friends','أقرب صحبك هيسافر ويعيش بره، تعمل إيه قبل ما يمشي؟','Your closest friend is moving abroad. What do you do before they leave?',[['حفلة وداع كبيرة','Big farewell party'],['قعدة هادية وذكريات','Quiet hangout and memories'],['أخطط أزوره','Plan to visit them']]],
// ---- work ----
['work','مديرك طلب شغل إضافي يوم إجازتك، توافق؟','Your boss asks for extra work on your day off. Agree?',[['أوافق','Agree'],['أرفض بأدب','Politely refuse'],['أوافق مقابل تعويض','Agree for compensation']]],
['work','زميلك بياخد مجهودك وينسبه لنفسه، تعمل إيه؟','A coworker takes credit for your work. What do you do?',[['أوثق شغلي وأواجه','Document and confront'],['أكلم المدير','Tell the manager'],['أسكت وأركز في شغلي','Stay silent and focus']]],
['work','تفضل شغل من البيت ولا من المكتب؟','Work from home or from the office?',[['من البيت','From home'],['من المكتب','From the office'],['هجين','Hybrid']]],
['work','غلطت غلطة كبيرة في الشغل ومحدش لاحظ، تعترف؟','You made a big mistake at work and nobody noticed. Confess?',[['أعترف وأصلح','Confess and fix'],['أصلحها من سكات','Fix it quietly'],['أسيبها','Leave it']]],
['work','عرض شغل جديد بمرتب أعلى بس بيئة مجهولة، تروح؟','New job, higher pay, unknown environment. Go?',[['أروح وأجرب','Go and try'],['أفضل في مكاني الآمن','Stay in my safe place'],['أتفاوض مع شغلي الحالي','Negotiate with my current job']]],
['work','اجتماع طويل وممل وانت عندك شغل مهم، تعمل إيه؟','A long boring meeting while you have important work. What do you do?',[['أحضر وأركز','Attend and focus'],['أعتذر وأشتغل','Excuse myself and work'],['أحضر وأشتغل من تحت الترابيزة','Attend and secretly work']]],
['work','تختار مدير صارم بيعلمك ولا مدير لطيف مبيطوركش؟','Strict boss who teaches you or kind boss who doesn\'t develop you?',[['الصارم المعلم','Strict teacher'],['اللطيف','The kind one']]],
['work','مشروعك فشل بعد تعب شهور، أول خطوة؟','Your project failed after months of work. First step?',[['أحلل الغلط وأبدأ تاني','Analyse and restart'],['آخد إجازة وأفكر','Take a break and think'],['أغير المجال','Change fields']]],
['work','زميلك الجديد بيغلط كتير وبيسألك كل شوية، تعمل إيه؟','Your new coworker makes many mistakes and keeps asking you. What do you do?',[['أساعده بصبر','Help patiently'],['أعلمه يعتمد على نفسه','Teach self-reliance'],['أتهرب منه','Avoid them']]],
['work','تفضل تبقى مشهور في مجالك ولا غني من غير شهرة؟','Famous in your field or rich without fame?',[['مشهور','Famous'],['غني في هدوء','Quietly rich']]],
['work','فكرة مشروعك ممكن تنجح بس محتاجة تسيب وظيفتك، تخاطر؟','Your project idea could succeed but requires quitting your job. Risk it?',[['أخاطر','Take the risk'],['أبدأ جنب الشغل','Start it on the side'],['أستنى الظروف تتحسن','Wait for better timing']]],
['work','عميل بيكلمك بأسلوب وحش، رد فعلك؟','A client speaks to you rudely. Your reaction?',[['أفضل هادي ومهني','Stay calm and professional'],['أرد بنفس الأسلوب','Reply in kind'],['أحول الموضوع لمديري','Escalate to my manager']]],
['work','يومك مليان مهام ومش هتلحق، تبدأ بإيه؟','Your day is packed and you can\'t finish everything. Start with what?',[['الأهم','The most important'],['الأسهل عشان أتحمس','The easiest, for momentum'],['الأقرب لموعد التسليم','Closest deadline']]],
['work','ترقية جاتلك بس هتبقى مدير صحابك في الشغل، تقبل؟','A promotion would make you your work friends\' manager. Accept?',[['أقبل وأتعامل بمهنية','Accept, stay professional'],['أرفض عشان الصحوبية','Refuse for the friendship']]],
['work','تتعلم مهارة جديدة صعبة ولا تطور اللي عندك؟','Learn a hard new skill or improve what you have?',[['مهارة جديدة','New skill'],['أطور الحالي','Improve current']]],
['work','الشغل خلص بدري النهاردة، تعمل إيه بباقي اليوم؟','Work finished early today. What do you do with the rest of the day?',[['أتعلم حاجة جديدة','Learn something new'],['أرتاح وأستمتع','Rest and enjoy'],['أخلص شغل بكرة بدري','Get ahead on tomorrow']]],
// ---- family ----
['family','أهلك مش موافقين على قرار مهم في حياتك، تعمل إيه؟','Your family disapproves of an important life decision. What do you do?',[['أقنعهم بالحوار','Persuade them with dialogue'],['أعمل اللي شايفه صح','Do what I think is right'],['أأجل القرار','Postpone the decision']]],
['family','تجمع عائلي كبير وانت تعبان، تروح؟','Big family gathering and you\'re tired. Go?',[['أروح ولو شوية','Go, even briefly'],['أعتذر وأرتاح','Decline and rest'],['أروح وأمشي بدري','Go and leave early']]],
['family','أخوك الصغير كسر حاجة غالية عندك، رد فعلك؟','Your little brother broke something precious of yours. Your reaction?',[['أزعل بس أسامحه','Upset but forgive'],['أعلمه يتحمل المسؤولية','Teach him responsibility'],['أخبي حاجتي بعد كده','Hide my things from now on']]],
['family','تفضل تعيش قريب من أهلك ولا بعيد ومستقل؟','Live near your family or far and independent?',[['قريب منهم','Near them'],['بعيد ومستقل','Far and independent'],['قريب بس في بيت لوحدي','Near but my own place']]],
['family','والدك طلب مساعدتك في حاجة وانت مشغول جدًا، تعمل إيه؟','Your father asks for help while you\'re very busy. What do you do?',[['أسيب كل حاجة وأساعده','Drop everything and help'],['أحدد وقت قريب','Schedule a soon time'],['أطلب من أخويا يساعد','Ask my sibling to help']]],
['family','سر عائلي عرفته بالصدفة، تقوله لحد؟','You accidentally learned a family secret. Tell anyone?',[['أحتفظ بيه','Keep it'],['أقول لأقرب حد','Tell the closest person'],['أواجه صاحب السر','Confront the secret owner']]],
['family','هدية لأمك: حاجة غالية ولا حاجة من صنع إيدك؟','A gift for your mum: something expensive or handmade?',[['غالية وتليق بيها','Expensive, she deserves it'],['من صنع إيدي','Handmade by me'],['تجربة وخروجة معاها','An experience outing with her']]],
['family','أهلك بيقارنوك بقرايبك دايمًا، رد فعلك؟','Your family constantly compares you to relatives. Your reaction?',[['أتجاهل وأركز في طريقي','Ignore and focus on my path'],['أصارحهم إن ده بيضايقني','Tell them it bothers me'],['أحاول أثبت نفسي','Try to prove myself']]],
['family','يوم إجازة نادر: تقضيه مع العيلة ولا لوحدك؟','A rare day off: spend it with family or alone?',[['مع العيلة','With family'],['لوحدي أرتاح','Alone to recharge'],['نص ونص','Half and half']]],
['family','أختك اختلفت معاك على حاجة تافهة وكبرت، تعمل إيه؟','A silly disagreement with your sister blew up. What do you do?',[['أصالحها الأول','Make peace first'],['أستنى هي تبدأ','Wait for her to start'],['أجيب وسيط من العيلة','Bring a family mediator']]],
['family','تختار اسم ابنك المستقبلي على اسم حد من العيلة ولا اسم جديد؟','Name your future child after a family member or a new name?',[['على اسم العيلة','Family name'],['اسم جديد تمامًا','Brand new name']]],
['family','قريبك طلب سلفة كبيرة وانت عارف إنه مش هيرجعها، تعمل إيه؟','A relative asks for a big loan you know won\'t be repaid. What do you do?',[['أديه اللي أقدر عليه','Give what I can afford'],['أرفض بأدب','Politely refuse'],['أديه كل اللي طلب','Give the full amount']]],
['family','أهلك عايزينك تشتغل شغلانة معينة وانت حابب مجال تاني، تعمل إيه؟','Your family wants you in a certain job, you love another field. What do you do?',[['أمشي ورا شغفي','Follow my passion'],['أسمع كلامهم','Listen to them'],['أجرب الاتنين','Try both']]],
['family','صورة عائلية قديمة لقيتها، تعمل بيها إيه؟','You found an old family photo. What do you do with it?',[['أبرزها وأعلقها','Frame and hang it'],['أنشرها للعيلة','Share it with family'],['أحتفظ بيها في درج','Keep it in a drawer']]],
['family','عيد ميلاد جدتك التسعين، تحتفل إزاي؟','Your grandmother\'s 90th birthday. How do you celebrate?',[['لمة عيلة كبيرة','Big family gathering'],['زيارة هادية وهدية','Quiet visit and a gift'],['فيديو من كل العيلة','A video from the whole family']]],
['family','لو تقدر ترجع تعيش يوم من طفولتك، تختار إيه؟','If you could relive one childhood day, which would you pick?',[['يوم لعب مع صحابي','A play day with friends'],['يوم عائلي دافي','A warm family day'],['أول يوم مدرسة','First day of school']]],
// ---- tech ----
['tech','موبايلك وقع والشاشة اتكسرت، تصلح ولا تشتري جديد؟','Your phone fell and the screen cracked. Repair or buy new?',[['أصلحها','Repair it'],['أشتري جديد','Buy a new one'],['أعيش بيها مكسورة','Live with the crack']]],
['tech','تفضل تعيش من غير موبايل أسبوع ولا من غير إنترنت شهر؟','Live without your phone for a week or without internet for a month?',[['من غير موبايل أسبوع','No phone for a week'],['من غير إنترنت شهر','No internet for a month']]],
['tech','ذكاء اصطناعي يقدر يعمل شغلك أسرع، إحساسك؟','AI can do your job faster. How do you feel?',[['أتعلمه وأستغله','Learn and use it'],['قلقان على مستقبلي','Worried about my future'],['مش هيقدر يستبدلني','It can\'t replace me']]],
['tech','رسالة مهمة وصلتك وانت سايق، تعمل إيه؟','An important message arrives while you\'re driving. What do you do?',[['أستنى لما أقف','Wait until I stop'],['أبص بسرعة','Glance quickly'],['أرد بصوتي','Reply by voice']]],
['tech','حسابك اتهكر، أول خطوة؟','Your account got hacked. First step?',[['أغير الباسورد فورًا','Change password immediately'],['أبلغ الدعم','Contact support'],['أحذر صحابي','Warn my friends']]],
['tech','تختار موبايل بكاميرا خرافية ولا بطارية تعيش أسبوع؟','Phone with an amazing camera or a week-long battery?',[['الكاميرا','The camera'],['البطارية','The battery']]],
['tech','صحبك بيبعت فويسات طويلة جدًا دايمًا، تعمل إيه؟','Your friend always sends very long voice notes. What do you do?',[['أسمعها كلها','Listen to them all'],['أسرّعها ٢x','Speed them up 2x'],['أطلب يكتب','Ask them to type']]],
['tech','لعبة جديدة نازلة وكل صحابك بيلعبوها، تنضم؟','A new game is out and all your friends play it. Join?',[['أنضم فورًا','Join immediately'],['أستنى أشوف رأيهم','Wait for their verdict'],['مش مهتم','Not interested']]],
['tech','تنشر صورك على السوشيال ولا تحتفظ بخصوصيتك؟','Post your photos on social media or keep your privacy?',[['أنشر عادي','Post normally'],['خصوصيتي أهم','Privacy first'],['أنشر بحساب خاص','Private account only']]],
['tech','النت فصل في أهم لحظة في ماتش أونلاين، رد فعلك؟','Internet cut at the most important moment of an online match. Your reaction?',[['أضحك على حظي','Laugh at my luck'],['أتعصب جدًا','Get furious'],['أكلم شركة النت','Call the ISP']]],
['tech','تفضل تقرا كتاب ورقي ولا على الشاشة؟','Read a paper book or on a screen?',[['ورقي أكيد','Paper, definitely'],['على الشاشة عملي','Screen is practical']]],
['tech','روبوت يقدر يعمل شغل البيت كله، تشتريه؟','A robot can do all housework. Buy it?',[['أشتريه فورًا','Buy it immediately'],['أفضل أعمل بنفسي','Prefer doing it myself'],['على حسب سعره','Depends on price']]],
['tech','إشعارات موبايلك كتير ومزعجة، تعمل إيه؟','Your phone notifications are many and annoying. What do you do?',[['أقفل معظمها','Turn most off'],['أسيبها، ممكن مهمة','Leave them, might be important'],['وضع عدم الإزعاج','Do-not-disturb mode']]],
['tech','تتعلم برمجة ولا تصميم ولا تسويق رقمي؟','Learn programming, design, or digital marketing?',[['برمجة','Programming'],['تصميم','Design'],['تسويق رقمي','Digital marketing']]],
['tech','فيديو محرج ليك انتشر بين صحابك بهزار، رد فعلك؟','An embarrassing video of you spread among friends as a joke. Your reaction?',[['أضحك معاهم','Laugh with them'],['أطلب يمسحوه','Ask them to delete it'],['أزعل بجد','Get genuinely upset']]],
['tech','تختار تعيش في المستقبل بتكنولوجيا متقدمة ولا الماضي البسيط؟','Live in the high-tech future or the simple past?',[['المستقبل','The future'],['الماضي البسيط','The simple past']]],
// ---- adventure ----
['adventure','فرصة تنط بالبراشوت مجانًا بكرة، توافق؟','A free parachute jump tomorrow. Accept?',[['أوافق فورًا','Accept immediately'],['أفكر وأخاف','Think and get scared'],['مستحيل','Never']]],
['adventure','تختار تتسلق جبل ولا تغوص في البحر؟','Climb a mountain or dive in the sea?',[['أتسلق جبل','Climb a mountain'],['أغوص في البحر','Dive in the sea']]],
['adventure','باب سري ظهر في بيتك بيودي لمكان مجهول، تدخل؟','A secret door appeared in your house leading somewhere unknown. Enter?',[['أدخل فورًا','Enter immediately'],['أجيب صحابي الأول','Get my friends first'],['أقفل الباب وأنسى','Close it and forget']]],
['adventure','تعيش سنة في جزيرة مهجورة مع حاجة واحدة بس، تختار إيه؟','A year on a deserted island with one item. What do you pick?',[['سكينة متعددة','Multi-tool knife'],['كتاب ضخم','A huge book'],['آلة موسيقية','A musical instrument']]],
['adventure','سباق عربيات على حلبة حقيقية ولا طيران شراعي؟','Race cars on a real track or paragliding?',[['سباق عربيات','Car racing'],['طيران شراعي','Paragliding']]],
['adventure','تلاقي خريطة كنز قديمة في العلية، تعمل إيه؟','You find an old treasure map in the attic. What do you do?',[['أروح أدور فورًا','Go search immediately'],['أتحقق من صحتها','Verify it first'],['أحتفظ بيها ذكرى','Keep it as a souvenir']]],
['adventure','تنام في خيمة في الصحرا تحت النجوم ولا فندق خمس نجوم؟','Sleep in a desert tent under the stars or a five-star hotel?',[['الخيمة والنجوم','Tent and stars'],['الفندق أكيد','Hotel, definitely']]],
['adventure','تحدي تعيش من غير ما تتكلم يوم كامل، تقدر؟','A challenge: no talking for a whole day. Can you?',[['أقدر بسهولة','Easily'],['هفشل في أول ساعة','Fail within an hour'],['أحاول','I\'ll try']]],
['adventure','سفينة فضا هتاخدك رحلة حوالين القمر، تركب؟','A spaceship offers a trip around the moon. Board it?',[['أركب فورًا','Board immediately'],['أخاف وأرفض','Too scared, refuse'],['أسأل عن الأمان الأول','Ask about safety first']]],
['adventure','تدخل بيت رعب في مدينة ملاهي مع صحابك؟','Enter a haunted house at an amusement park with friends?',[['أدخل وأنا قدامهم','Enter, leading the way'],['أدخل وأنا وراهم','Enter, hiding behind them'],['أستنى بره','Wait outside']]],
['adventure','تختار قدرة خارقة: تطير ولا تختفي ولا تقرا الأفكار؟','Pick a superpower: fly, invisibility, or mind reading?',[['أطير','Fly'],['أختفي','Invisibility'],['أقرا الأفكار','Read minds']]],
['adventure','رحلة سفاري في الغابة ولا رحلة قطبية للتلج؟','A jungle safari or a polar ice trip?',[['السفاري','Safari'],['القطبية','Polar trip']]],
['adventure','موجة كبيرة جاية وانت على الشط، تعمل إيه؟','A big wave is coming while you\'re at the beach. What do you do?',[['أركبها','Ride it'],['أجري بعيد','Run away'],['أصورها','Film it']]],
['adventure','تعيش أسبوع من غير فلوس في مدينة غريبة كتحدي، توافق؟','Live a week with no money in a strange city as a challenge. Accept?',[['أوافق، مغامرة','Accept, adventure!'],['أرفض','Refuse'],['أوافق لو معايا صحب','Only with a friend']]],
['adventure','كهف مظلم قدامك وكشافك بيضعف، تكمل ولا ترجع؟','A dark cave ahead and your torch is dying. Continue or turn back?',[['أكمل','Continue'],['أرجع فورًا','Turn back immediately'],['أستنى وأفكر','Wait and think']]],
['adventure','تشارك في برنامج مسابقات تليفزيوني قدام ملايين، توافق؟','Join a TV game show in front of millions. Accept?',[['أوافق بحماس','Accept with excitement'],['أتوتر وأرفض','Too nervous, refuse'],['أوافق لو الجايزة كبيرة','Only if the prize is big']]],
// ---- ethics ----
['ethics','شفت حد بيغش في امتحان مهم، تعمل إيه؟','You saw someone cheating in an important exam. What do you do?',[['أبلغ المراقب','Tell the invigilator'],['أسكت، مش شغلي','Stay silent, not my business'],['أنصحه بعد الامتحان','Advise them after']]],
['ethics','تقدر تنقذ شخص غريب بس هتتأخر على مقابلة شغل مصيرية، تعمل إيه؟','You can help a stranger but will miss a crucial job interview. What do you do?',[['أساعد الغريب','Help the stranger'],['أروح المقابلة','Go to the interview'],['أطلب مساعدة من حد تاني','Get someone else to help']]],
['ethics','صحبك عمل غلطة وطلب منك تغطي عليه قدام مديره، توافق؟','Your friend made a mistake and asks you to cover for them. Agree?',[['أغطي عليه','Cover for them'],['أرفض وأشجعه يعترف','Refuse, encourage honesty']]],
['ethics','لقيت غلطة في حسابك البنكي لصالحك بمبلغ كبير، تعمل إيه؟','A bank error credited you a large amount. What do you do?',[['أبلغ البنك','Notify the bank'],['أحتفظ بيه','Keep it'],['أستنى أشوف هيكتشفوا','Wait to see if they notice']]],
['ethics','وعدت صحبك بحاجة وبعدين جت فرصة أحسن، تعمل إيه؟','You promised your friend something, then a better opportunity came. What do you do?',[['أوفي بوعدي','Keep my promise'],['أختار الفرصة وأعتذر','Take the opportunity and apologise'],['أحاول أجمع الاتنين','Try to do both']]],
['ethics','شفت طفل بيضرب قطة في الشارع، تتدخل؟','You see a kid hitting a cat in the street. Intervene?',[['أتدخل بهدوء','Intervene calmly'],['أكلم أهله','Talk to his parents'],['أعدي، مش شغلي','Walk by, not my business']]],
['ethics','تقول الحقيقة المؤلمة لصحبك ولا كذبة بيضا تريحه؟','Painful truth to your friend or a comforting white lie?',[['الحقيقة بلطف','Truth, gently'],['كذبة بيضا','White lie'],['على حسب الموقف','Depends']]],
['ethics','مكانك في الطابور جه وحد كبير في السن واقف وراك تعبان، تعمل إيه؟','Your turn in the queue came; a tired elderly person is behind you. What do you do?',[['أديله مكاني','Give them my place'],['أكمل، أنا مستعجل','Continue, I\'m in a hurry']]],
['ethics','اكتشفت إن منتج شركتك فيه عيب خطير، تعمل إيه؟','You discover your company\'s product has a dangerous defect. What do you do?',[['أبلغ فورًا','Report immediately'],['أسكت عشان شغلي','Stay silent to keep my job'],['أجمع أدلة الأول','Gather evidence first']]],
['ethics','حد محتاج مساعدة مالية وانت على قدك، تساعد؟','Someone needs financial help and you\'re barely getting by. Help?',[['أساعد باللي أقدر عليه','Help with what I can'],['أعتذر، ظروفي صعبة','Decline, my situation is hard'],['أساعده يلاقي حل تاني','Help find another solution']]],
['ethics','صحبك بيقود وهو تعبان جدًا وممكن ينام، تعمل إيه؟','Your friend is driving exhausted and might fall asleep. What do you do?',[['أصر أبدل معاه','Insist on swapping'],['أفضل أكلمه عشان يصحى','Keep talking to keep him awake'],['أنزل من العربية','Get out of the car']]],
['ethics','تقدر تقرا رسايل صحبك من غير ما يعرف، تقرا؟','You could read your friend\'s messages without them knowing. Read?',[['مستحيل، خصوصية','Never, privacy'],['أبص بصه سريعة','Quick peek'],['على حسب الشك','Depends on suspicion']]],
['ethics','غلطة حكم في ماتش كانت لصالح فريقك، تعترف إنها غلط؟','A referee error favoured your team. Admit it was wrong?',[['أعترف، دي رياضة','Admit it, that\'s sport'],['أحتفل وأسكت','Celebrate and stay silent']]],
['ethics','جارك بيعمل دوشة كل ليلة، تعمل إيه؟','Your neighbour makes noise every night. What do you do?',[['أكلمه بأدب','Talk politely'],['أبلغ الإدارة','Report to management'],['أتحمل وأنام بسماعات','Endure with earplugs']]],
['ethics','عرفت إن صحبك هيتعرض لمقلب تقيل من الشلة، تحذره؟','You learn your friend will be heavily pranked by the group. Warn them?',[['أحذره فورًا','Warn immediately'],['أسيب المقلب يحصل','Let the prank happen'],['أخفف المقلب من وراهم','Secretly soften the prank']]],
['ethics','تختار تنقذ كتاب نادر من حريق ولا ألبوم صور عيلتك؟','Save a rare book or your family photo album from a fire?',[['ألبوم العيلة','Family album'],['الكتاب النادر','The rare book']]],
// ---- funny ----
['funny','صحيت لقيت شعرك لونه أخضر فجأة، تعمل إيه؟','You wake up and your hair is suddenly green. What do you do?',[['أخرج بيه عادي','Go out with it proudly'],['ألبس كاب لحد ما يتصلح','Wear a cap until fixed'],['أصبغه فورًا','Dye it immediately']]],
['funny','تقدر تتكلم مع الحيوانات ولا تفهم كل لغات البشر؟','Talk to animals or understand all human languages?',[['أتكلم مع الحيوانات','Talk to animals'],['أفهم كل اللغات','Understand all languages']]],
['funny','في اجتماع مهم، بطنك عملت صوت عالي، تعمل إيه؟','In an important meeting, your stomach growls loudly. What do you do?',[['أضحك وأكمل','Laugh and carry on'],['أعمل نفسي مش أنا','Pretend it wasn\'t me'],['أعتذر وأخرج','Excuse myself and leave']]],
['funny','لو بقيت غير مرئي ليوم واحد، أول حاجة تعملها؟','Invisible for one day. First thing you do?',[['مقالب في صحابي','Prank my friends'],['أدخل أماكن ممنوعة','Enter forbidden places'],['أنام في أي مكان','Sleep anywhere']]],
['funny','بعت رسالة لشخص غلط فيها كلام عنه، تعمل إيه؟','You sent a message about someone to that very person. What do you do?',[['أعتذر بصراحة','Apologise honestly'],['أقول اتبعتت بالغلط لحد تاني','Claim it was meant for someone else'],['أختفي أسبوع','Disappear for a week']]],
['funny','تختار دايمًا تتكلم بصوت عالي ولا دايمًا تهمس؟','Always speak loudly or always whisper?',[['بصوت عالي','Loudly'],['أهمس','Whisper']]],
['funny','قطة الجيران بقت تدخل بيتك كل يوم، تعمل إيه؟','The neighbour\'s cat now enters your house daily. What do you do?',[['أتبناها عمليًا','Basically adopt it'],['أرجعها كل مرة','Return it every time'],['أقفل كل الشبابيك','Close all windows']]],
['funny','لو حياتك فيلم، نوعه إيه؟','If your life were a movie, what genre?',[['كوميدي','Comedy'],['دراما','Drama'],['أكشن','Action'],['رومانسي','Romance']]],
['funny','نسيت اسم شخص بتكلمه من ساعة، تعمل إيه؟','You forgot the name of someone you\'ve talked to for an hour. What do you do?',[['أسأله بصراحة','Ask honestly'],['أناديه يا بطل','Call them "champ"'],['أستنى حد يناديه','Wait for someone to say it']]],
['funny','تختار تعيش من غير موسيقى ولا من غير أفلام؟','Live without music or without movies?',[['من غير أفلام','Without movies'],['من غير موسيقى','Without music']]],
['funny','صحبك بيضحك على نكتة انت قلتها من أسبوع، إحساسك؟','Your friend is laughing at a joke you told a week ago. How do you feel?',[['فخور بنفسي','Proud of myself'],['أخيرًا فهمها','Finally got it'],['أعيد النكتة تاني','Tell it again']]],
['funny','لو تقدر تبدل جسمك مع حد ليوم، تختار مين؟','Swap bodies with someone for a day. Who?',[['رياضي مشهور','A famous athlete'],['صحبي المقرب','My best friend'],['قطتي','My cat']]],
['funny','وقعت قدام ناس كتير في الشارع، تعمل إيه؟','You fell in front of many people in the street. What do you do?',[['أقوم وأضحك','Get up and laugh'],['أعمل نفسي كنت بقعد','Pretend I meant to sit'],['أمشي بسرعة','Walk away fast']]],
['funny','تختار إيدين طويلة جدًا ولا رجلين قصيرة جدًا؟','Very long arms or very short legs?',[['إيدين طويلة','Long arms'],['رجلين قصيرة','Short legs']]],
['funny','كل ما تتكلم بيطلع صوت بطة بدل صوتك ليوم، تعمل إيه؟','For one day, every word you speak sounds like a duck. What do you do?',[['أستغلها في الضحك','Use it for comedy'],['أسكت اليوم كله','Stay silent all day'],['أكتب بدل ما أتكلم','Write instead of speaking']]],
['funny','لو النوم بقى اختياري، هتعمل إيه بالوقت الزيادة؟','If sleep became optional, what would you do with the extra time?',[['أتعلم كل حاجة','Learn everything'],['ألعب وأتفرج','Play and watch'],['أنام برضه، بحبه','Sleep anyway, I love it']]],
];

class ApiError extends Error {}
const fail = m => { throw new ApiError(m); };
const now = () => Date.now();
const rid = () => crypto.randomBytes(9).toString('base64url');
const hash = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const rand = n => crypto.randomInt(n);

// ---- state (in-memory; see header note) ----
const state = global.__wwydState || (global.__wwydState = { rooms: {}, rev: 0 });
function prune() {
  const cutoff = now() - 24 * 3600e3;
  for (const c of Object.keys(state.rooms)) if (state.rooms[c].updatedAt < cutoff) delete state.rooms[c];
}
function newCode() {
  let code;
  do { code = Array.from({ length: 4 }, () => CODE_CHARS[rand(CODE_CHARS.length)]).join(''); }
  while (state.rooms[code]);
  return code;
}
function cleanSettings(mode, s) {
  s = s || {};
  const preset = PRESETS[mode];
  if (mode !== 'custom') return { rounds: preset.rounds, timer: preset.timer, category: 'all' };
  const rounds = Math.max(3, Math.min(15, parseInt(s.rounds, 10) || preset.rounds));
  const timer = TIMER_CHOICES.includes(parseInt(s.timer, 10)) ? parseInt(s.timer, 10) : preset.timer;
  const category = CATEGORIES.includes(s.category) ? s.category : 'all';
  return { rounds, timer, category };
}
function newPlayer(name, avatar) {
  const secret = rid() + rid();
  return {
    player: {
      id: rid(),
      name: String(name || 'لاعب').trim().slice(0, 24) || 'لاعب',
      avatar: AVATARS.includes(avatar) ? avatar : AVATARS[rand(AVATARS.length)],
      secretHash: hash(secret), lastSeen: now(),
      score: 0, streak: 0, bestStreak: 0, correct: 0, predicted: 0, team: null,
    },
    secret,
  };
}
function getRoom(a) {
  const room = state.rooms[String(a.code || '').toUpperCase()];
  if (!room) fail('الغرفة دي مش موجودة — يمكن السيرفر عمل ريستارت');
  room.updatedAt = now();
  return room;
}
function auth(room, a) {
  const p = room.players.find(x => x.id === a.playerId);
  if (!p || p.secretHash !== hash(a.secret || '')) fail('الجلسة مش صالحة — ادخل الغرفة تاني');
  p.lastSeen = now(); return p;
}

// Who must answer this round, and who each player must predict.
function answerers(room) {
  if (room.mode === 'hotseat') return [room.players[room.targetIdx % room.players.length]];
  return room.players.slice();
}
function requiredTargets(room, me) {
  return answerers(room).filter(t =>
    t.id !== me.id &&
    room.answers[t.id] !== undefined &&
    (room.mode !== 'team' || t.team !== me.team));
}
function pickQuestion(room) {
  const pool = QUESTIONS.map((q, i) => i)
    .filter(i => room.settings.category === 'all' || QUESTIONS[i][0] === room.settings.category)
    .filter(i => !room.used.includes(i));
  const list = pool.length ? pool : QUESTIONS.map((q, i) => i)
    .filter(i => room.settings.category === 'all' || QUESTIONS[i][0] === room.settings.category);
  if (!pool.length) room.used = room.used.filter(i => QUESTIONS[i][0] !== room.settings.category);
  const idx = list[rand(list.length)];
  room.used.push(idx);
  return idx;
}
function startRound(room) {
  room.phase = 'answering';
  room.questionIdx = pickQuestion(room);
  room.answers = {};
  room.predictions = {};
  room.reveal = null;
  room.twist = room.mode === 'chaos' ? TWISTS[rand(TWISTS.length)] : null;
  if (room.mode === 'hotseat') room.targetIdx = (room.round - 1) % room.players.length;
  room.phaseEndsAt = now() + room.settings.timer * 1000;
  const target = room.mode === 'hotseat' ? answerers(room)[0] : null;
  room.log.push({ t: now(), text: '🎯 الجولة ' + room.round + (target ? ' — على الكرسي السخن: ' + target.name : '') + (room.twist ? ' — تويست: ' + room.twist : '') });
}
function toPredicting(room) {
  // Nobody answered: nothing to predict, go straight to an empty reveal.
  if (!Object.keys(room.answers).length) return doReveal(room);
  room.phase = 'predicting';
  room.phaseEndsAt = now() + room.settings.timer * 1000;
  maybeReveal(room);
}
function predictionsComplete(room) {
  return room.players.every(p => {
    const req = requiredTargets(room, p);
    const mine = room.predictions[p.id] || {};
    return req.every(t => mine[t.id] !== undefined);
  });
}
function maybeReveal(room) {
  if (room.phase === 'predicting' && predictionsComplete(room)) doReveal(room);
}
// Server-calculated scoring. +100 per correct prediction; a round with at
// least one correct prediction extends your streak, bonus = min(50,
// (streak-1)*10). Chaos twists: double = x2 everything, jackpot = 250 per
// correct, reversed = a prediction scores when it does NOT match the
// answer, frenzy = streak bonus doubled (cap 100). Hot-seat target earns
// +50 "mystery" per wrong prediction about them and keeps their streak.
function doReveal(room) {
  room.phase = 'reveal';
  room.phaseEndsAt = null;
  const gains = {};
  const target = room.mode === 'hotseat' ? answerers(room)[0] : null;
  for (const p of room.players) {
    const req = requiredTargets(room, p);
    const mine = room.predictions[p.id] || {};
    let correct = 0, made = 0;
    for (const t of req) {
      if (mine[t.id] === undefined) continue;
      made++;
      const hit = room.twist === 'reversed' ? mine[t.id] !== room.answers[t.id] : mine[t.id] === room.answers[t.id];
      if (hit) correct++;
    }
    let mystery = 0;
    if (target && p.id === target.id) {
      for (const other of room.players) {
        if (other.id === p.id) continue;
        const pred = (room.predictions[other.id] || {})[p.id];
        if (pred !== undefined && pred !== room.answers[p.id]) mystery += 50;
      }
    }
    let bonus = 0;
    if (target && p.id === target.id) {
      // streak untouched for the hot-seat target
    } else if (correct > 0) {
      p.streak += 1;
      p.bestStreak = Math.max(p.bestStreak, p.streak);
      const cap = room.twist === 'frenzy' ? 100 : 50;
      const step = room.twist === 'frenzy' ? 20 : 10;
      bonus = Math.min(cap, (p.streak - 1) * step);
    } else {
      p.streak = 0;
    }
    const per = room.twist === 'jackpot' ? 250 : 100;
    let base = correct * per;
    let total = base + bonus + mystery;
    if (room.twist === 'double') { base *= 2; bonus *= 2; total *= 2; }
    p.score += total;
    p.correct += correct;
    p.predicted += made;
    gains[p.id] = { correct, made, base, bonus, mystery, total, streak: p.streak };
  }
  room.reveal = {
    questionIdx: room.questionIdx, twist: room.twist,
    answers: { ...room.answers },
    predictions: JSON.parse(JSON.stringify(room.predictions)),
    gains,
  };
  room.log.push({ t: now(), text: '🎉 اتكشفت إجابات الجولة ' + room.round });
}
function tick(room) {
  if ((room.phase === 'answering' || room.phase === 'predicting') &&
      room.phaseEndsAt && now() >= room.phaseEndsAt) {
    if (room.phase === 'answering') toPredicting(room);
    else doReveal(room);
  }
}
function teamScores(room) {
  if (room.mode !== 'team') return null;
  const s = { A: 0, B: 0 };
  for (const p of room.players) if (p.team) s[p.team] += p.score;
  return s;
}
function publicQuestion(room) {
  if (room.questionIdx === null || room.questionIdx === undefined) return null;
  const q = QUESTIONS[room.questionIdx];
  return {
    id: room.questionIdx, category: q[0], ar: q[1], en: q[2],
    choices: q[3].map(c => ({ ar: c[0], en: c[1] })),
  };
}
// The ONLY view of a room that ever leaves the server. Before reveal it
// contains no other player's answer or predictions — only booleans and
// the requesting player's own choices.
function publicRoom(room, meId) {
  const revealed = room.phase === 'reveal' || room.phase === 'finished';
  const target = room.mode === 'hotseat' && room.phase !== 'lobby' ? answerers(room)[0] : null;
  const standings = room.players.slice().sort((a, b) => b.score - a.score)
    .map(p => ({ id: p.id, name: p.name, avatar: p.avatar, score: p.score, team: p.team }));
  return {
    code: room.code, mode: room.mode, settings: room.settings,
    phase: room.phase, round: room.round, roundsTotal: room.settings.rounds,
    hostId: room.hostId, phaseEndsAt: room.phaseEndsAt,
    question: room.phase === 'lobby' ? null : publicQuestion(room),
    twist: room.twist,
    targetId: target ? target.id : null,
    myAnswer: room.answers[meId] !== undefined ? room.answers[meId] : null,
    myPredictions: room.predictions[meId] || {},
    players: room.players.map(p => ({
      id: p.id, name: p.name, avatar: p.avatar, score: p.score,
      streak: p.streak, bestStreak: p.bestStreak, team: p.team,
      isHost: p.id === room.hostId,
      hasAnswered: room.answers[p.id] !== undefined,
      predictionsMade: Object.keys(room.predictions[p.id] || {}).length,
    })),
    reveal: revealed ? room.reveal : null,
    standings,
    teamScores: teamScores(room),
    winner: room.phase === 'finished' ? standings[0] : null,
    chat: room.chat.slice(-50),
    reactions: room.reactions.slice(-12),
    log: room.log.slice(-30),
  };
}

const actions = {
  create(a) {
    prune();
    const mode = MODES.includes(a.mode) ? a.mode : 'classic';
    const { player, secret } = newPlayer(a.name, a.avatar);
    const room = {
      code: newCode(), hostId: player.id, mode,
      settings: cleanSettings(mode, a.settings),
      phase: 'lobby', round: 1, players: [player],
      questionIdx: null, answers: {}, predictions: {}, reveal: null,
      twist: null, targetIdx: 0, used: [], phaseEndsAt: null,
      chat: [], reactions: [], log: [], createdAt: now(), updatedAt: now(),
    };
    state.rooms[room.code] = room;
    return { code: room.code, playerId: player.id, secret, room: publicRoom(room, player.id) };
  },
  join(a) {
    const room = state.rooms[String(a.code || '').toUpperCase()];
    if (!room) fail('الغرفة دي مش موجودة — اتأكد من الكود');
    if (room.phase !== 'lobby') fail('الماتش بدأ خلاص، استنى اللي بعده');
    if (room.players.length >= MAX_PLAYERS) fail('الغرفة كملت ' + MAX_PLAYERS + ' لاعب');
    const { player, secret } = newPlayer(a.name, a.avatar);
    room.players.push(player); room.updatedAt = now();
    room.log.push({ t: now(), text: '👋 ' + player.name + ' دخل الغرفة' });
    return { code: room.code, playerId: player.id, secret, room: publicRoom(room, player.id) };
  },
  state(a) {
    const room = getRoom(a); const me = auth(room, a); tick(room);
    return { room: publicRoom(room, me.id) };
  },
  setMode(a) {
    const room = getRoom(a); const me = auth(room, a);
    if (room.hostId !== me.id) fail('صاحب الغرفة بس اللي يغير الوضع');
    if (room.phase !== 'lobby') fail('الوضع بيتغير في اللوبي بس');
    if (!MODES.includes(a.mode)) fail('وضع مش معروف');
    room.mode = a.mode;
    room.settings = cleanSettings(a.mode, a.settings);
    return { room: publicRoom(room, me.id) };
  },
  start(a) {
    const room = getRoom(a); const me = auth(room, a);
    if (room.hostId !== me.id) fail('صاحب الغرفة بس اللي يبدأ');
    if (room.phase !== 'lobby') fail('الماتش شغال أصلًا');
    if (room.players.length < MIN_PLAYERS) fail('محتاج لاعب تاني على الأقل');
    if (room.mode === 'team' && room.players.length < 4) fail('معركة الفرق محتاجة ٤ لاعبين على الأقل');
    room.players.forEach((p, i) => {
      p.score = 0; p.streak = 0; p.bestStreak = 0; p.correct = 0; p.predicted = 0;
      p.team = room.mode === 'team' ? (i % 2 === 0 ? 'A' : 'B') : null;
    });
    room.round = 1; room.used = [];
    startRound(room); room.updatedAt = now();
    return { room: publicRoom(room, me.id) };
  },
  answer(a) {
    const room = getRoom(a); const me = auth(room, a); tick(room);
    if (room.phase !== 'answering') fail('مش وقت الإجابة دلوقتي');
    if (!answerers(room).some(p => p.id === me.id))
      fail(room.mode === 'hotseat' ? 'الكرسي السخن بس اللي يجاوب الجولة دي' : 'مش دورك تجاوب');
    const q = QUESTIONS[room.questionIdx];
    const choice = parseInt(a.choice, 10);
    if (!(choice >= 0 && choice < q[3].length)) fail('اختيار مش صالح');
    room.answers[me.id] = choice;
    if (answerers(room).every(p => room.answers[p.id] !== undefined)) toPredicting(room);
    room.updatedAt = now();
    return { room: publicRoom(room, me.id) };
  },
  predict(a) {
    const room = getRoom(a); const me = auth(room, a); tick(room);
    if (room.phase !== 'predicting') fail('مش وقت التوقع دلوقتي');
    const target = room.players.find(p => p.id === a.targetId);
    if (!target) fail('اللاعب ده مش موجود');
    if (target.id === me.id) fail('متقدرش تتوقع إجابتك انت');
    if (room.mode === 'hotseat' && answerers(room)[0].id === me.id)
      fail('اللي على الكرسي السخن مبيتوقعش');
    if (room.mode === 'team' && target.team === me.team)
      fail('في معركة الفرق بتتوقع الفريق المنافس بس');
    if (room.answers[target.id] === undefined) fail('اللاعب ده مجاوبش أصلًا');
    const q = QUESTIONS[room.questionIdx];
    const choice = parseInt(a.choice, 10);
    if (!(choice >= 0 && choice < q[3].length)) fail('اختيار مش صالح');
    (room.predictions[me.id] = room.predictions[me.id] || {})[target.id] = choice;
    maybeReveal(room);
    room.updatedAt = now();
    return { room: publicRoom(room, me.id) };
  },
  next(a) {
    const room = getRoom(a); const me = auth(room, a); tick(room);
    if (room.hostId !== me.id) fail('صاحب الغرفة بس اللي يكمّل');
    if (room.phase !== 'reveal') fail('لسه مفيش كشف نكمّل بعده');
    if (room.round >= room.settings.rounds) {
      room.phase = 'finished'; room.phaseEndsAt = null;
      room.log.push({ t: now(), text: '🏆 خلص الماتش! شوفوا المنصة' });
    } else {
      room.round++; startRound(room);
    }
    room.updatedAt = now();
    return { room: publicRoom(room, me.id) };
  },
  rematch(a) {
    const room = getRoom(a); const me = auth(room, a);
    if (room.hostId !== me.id) fail('صاحب الغرفة بس اللي يعيد');
    if (room.phase !== 'finished') fail('الماتش لسه مخلصش');
    room.phase = 'lobby'; room.round = 1; room.reveal = null;
    room.answers = {}; room.predictions = {}; room.questionIdx = null; room.twist = null;
    for (const p of room.players) { p.score = 0; p.streak = 0; p.bestStreak = 0; p.correct = 0; p.predicted = 0; p.team = null; }
    return { room: publicRoom(room, me.id) };
  },
  chat(a) {
    const room = getRoom(a); const me = auth(room, a);
    const text = String(a.text || '').trim().slice(0, 200);
    if (!text) fail('الرسالة فاضية');
    room.chat.push({ name: me.name, avatar: me.avatar, text, t: now() });
    if (room.chat.length > 100) room.chat = room.chat.slice(-100);
    return { room: publicRoom(room, me.id) };
  },
  reaction(a) {
    const room = getRoom(a); const me = auth(room, a);
    const emoji = REACTIONS.includes(a.emoji) ? a.emoji : '😂';
    room.reactions.push({ name: me.name, emoji, t: now() });
    return { room: publicRoom(room, me.id) };
  },
};

async function handler(req, res) {
  const send = (status, obj) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(obj));
  };
  try {
    let body = req.body;
    if (!body || typeof body === 'string') {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    }
    const fn = actions[body.action];
    if (!fn) return send(400, { ok: false, error: 'أكشن مش معروف' });
    state.rev++;
    return send(200, { ok: true, data: fn(body) });
  } catch (e) {
    if (e instanceof ApiError) return send(400, { ok: false, error: e.message });
    return send(500, { ok: false, error: 'حصلت مشكلة في السيرفر' });
  }
}

module.exports = handler;
module.exports._test = { actions, state, QUESTIONS, CATEGORIES, MODES, TWISTS };
