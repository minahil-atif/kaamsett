(function (global) {
    "use strict";

    const categories = [
        "Electrician",
        "Plumber",
        "AC Repair",
        "Carpenter",
        "Painter",
        "Appliance Repair"
    ];

    const categoryRules = [
        {
            category: "AC Repair",
            terms: [
                ["air conditioner", 5], ["air conditioning", 5], ["ac", 4],
                ["cooling", 3], ["thandi hawa", 5], ["garam hawa", 4],
                ["thanda nahi", 4], ["thandi nahi", 4], ["ac band", 4],
                ["aircon", 4], ["refrigerant", 3], ["اے سی", 5],
                ["ایئر کنڈیشنر", 5], ["ٹھنڈی ہوا", 5], ["ٹھنڈا نہیں", 4],
                ["گرم ہوا", 4], ["کولنگ", 3]
            ]
        },
        {
            category: "Plumber",
            terms: [
                ["water pipe", 5], ["pipe leak", 5], ["water leak", 5],
                ["leaking", 2], ["leak", 2], ["tap", 2], ["faucet", 3],
                ["drain", 3], ["sink", 2], ["toilet", 2], ["flush", 2],
                ["water pressure", 3], ["pani", 2], ["paanee", 2],
                ["nal", 2], ["nali", 2], ["tapak", 2], ["seepage", 2],
                ["water tank", 3], ["pipe", 2], ["پانی", 2], ["پائپ", 3],
                ["رساؤ", 4], ["نل", 2], ["نالی", 3], ["سنک", 2],
                ["ٹوائلٹ", 2], ["ٹینکی", 3]
            ]
        },
        {
            category: "Electrician",
            terms: [
                ["electrical", 4], ["electric", 3], ["wiring", 4], ["wire", 3],
                ["socket", 3], ["switch", 2], ["fuse", 3], ["breaker", 4],
                ["power trip", 4], ["bijli", 3], ["bijlee", 3], ["taar", 3],
                ["current", 2], ["light", 2], ["bulb", 2], ["sparking", 4],
                ["fan", 2], ["ceiling fan", 4], ["بجلی", 3], ["پنکھا", 3],
                ["وائرنگ", 4], ["تار", 3], ["سوئچ", 2], ["فیوز", 3],
                ["کرنٹ", 3], ["بلب", 2], ["چنگاری", 4]
            ]
        },
        {
            category: "Appliance Repair",
            terms: [
                ["washing machine", 5], ["washer", 4], ["refrigerator", 5],
                ["fridge", 4], ["microwave", 4], ["dishwasher", 4],
                ["oven", 3], ["dryer", 3], ["iron", 2], ["appliance", 4],
                ["machine", 2], ["motor", 2], ["geyser", 2], ["water heater", 3],
                ["kapray dhonay ki machine", 6], ["واشنگ مشین", 5],
                ["فریج", 4], ["ریفریجریٹر", 5], ["مائیکروویو", 4],
                ["اوون", 3], ["گیزر", 3]
            ]
        },
        {
            category: "Carpenter",
            terms: [
                ["carpenter", 4], ["wood", 2], ["wooden", 3], ["furniture", 4],
                ["cabinet", 3], ["drawer", 3], ["door", 2], ["hinge", 3],
                ["bed", 2], ["table", 2], ["chair", 2], ["lakri", 3],
                ["darwaza", 3], ["almari", 3], ["kursi", 2], ["لکڑی", 3],
                ["فرنیچر", 4], ["الماری", 3], ["دراز", 3], ["دروازہ", 3],
                ["کرسی", 2], ["میز", 2]
            ]
        },
        {
            category: "Painter",
            terms: [
                ["painting", 4], ["painter", 4], ["paint", 3], ["repaint", 4],
                ["wall color", 4], ["wall colour", 4], ["rang", 2],
                ["deewar", 2], ["peeling paint", 5], ["paint chipping", 5],
                ["پینٹ", 3], ["رنگ", 3], ["دیوار", 2], ["رنگائی", 4]
            ]
        }
    ];

    const safetyRules = [
        {
            level: "high",
            kind: "gas",
            terms: [
                "gas leak", "gas smell", "smell of gas", "smell gas",
                "gas ki smell", "gas ki boo", "gas ki bu", "sui gas leak",
                "gas aa rahi", "gas aa raha", "گیس کی بو", "گیس کی بو آ رہی",
                "گیس لیک", "گیس کا رساؤ"
            ],
            warning: "Possible gas leak: leave the area, avoid flames and electrical switches, and contact local emergency services or the gas provider from a safe location.",
            warningUrdu: "گیس کے ممکنہ رساؤ کی صورت میں جگہ خالی کریں، آگ اور بجلی کے سوئچ سے دور رہیں، اور محفوظ مقام سے مقامی ایمرجنسی سروس یا گیس فراہم کنندہ سے رابطہ کریں۔"
        },
        {
            level: "high",
            kind: "electrical-fire",
            terms: [
                "electric shock", "current laga", "current lag", "sparks",
                "spark", "sparking", "smoke", "burning smell", "burning",
                "jalne ki boo", "jalne ki smell", "chingari", "wire garam",
                "wire hot", "fire", "aag", "کرنٹ لگا", "چنگاری", "دھواں",
                "جلنے کی بو", "آگ"
            ],
            warning: "Possible electrical or fire hazard: keep people away, do not touch the equipment or wiring, and contact emergency services or a qualified electrician.",
            warningUrdu: "بجلی یا آگ کے ممکنہ خطرے میں لوگوں کو دور رکھیں، سامان یا تاروں کو نہ چھوئیں، اور ایمرجنسی سروس یا مستند الیکٹریشن سے رابطہ کریں۔"
        },
        {
            level: "high",
            kind: "water-electricity",
            terms: [
                "water near electricity", "water near socket", "pani bijli",
                "pani socket", "flooding near", "flooded outlet",
                "water reached the socket", "pani bhar gaya", "پانی بجلی",
                "بجلی کے قریب پانی", "ساکٹ میں پانی", "پانی ساکٹ"
            ],
            warning: "Water near electrical equipment can be dangerous: stay clear of the area and contact emergency services or a qualified professional. Do not touch wet switches or equipment.",
            warningUrdu: "بجلی کے سامان کے قریب پانی خطرناک ہو سکتا ہے۔ اس جگہ سے دور رہیں، گیلے سوئچ یا سامان کو نہ چھوئیں، اور ایمرجنسی سروس یا مستند ماہر سے رابطہ کریں۔"
        },
        {
            level: "high",
            kind: "flooding",
            terms: [
                "flooding", "flooded", "pipe burst", "burst pipe",
                "water overflowing", "pani bhar", "bohat zyada leak",
                "major leak", "water gushing", "پائپ پھٹ", "پانی بھر گیا",
                "شدید رساؤ", "سیلاب"
            ],
            warning: "For serious flooding, keep clear of electrical hazards and contact a qualified plumber. Shut off water only if the control is safely accessible.",
            warningUrdu: "زیادہ پانی جمع ہونے پر بجلی کے خطرات سے دور رہیں اور مستند پلمبر سے رابطہ کریں۔ پانی صرف اسی صورت بند کریں جب والو محفوظ طریقے سے پہنچ میں ہو۔"
        }
    ];

    const playbooks = {
        "Electrician": {
            causes: ["A loose connection, damaged component, overloaded circuit, or supply issue may be involved; the cause is not confirmed."],
            causesRomanUrdu: ["Loose connection, damaged part, overloaded circuit ya supply ka masla ho sakta hai; asal wajah confirm nahi."],
            causesUrdu: ["ڈھیلا کنکشن، خراب پرزہ، زیادہ لوڈ یا بجلی کی فراہمی کا مسئلہ ممکن ہے؛ اصل وجہ کی جانچ ضروری ہے۔"],
            questions: ["Which light, appliance, or circuit is affected?", "Did the problem begin after a power interruption or another change?"],
            questionsRomanUrdu: ["Kaunsi light, appliance ya circuit mutasir hai?", "Kya masla bijli jane ya kisi tabdeeli ke baad shuru hua?"],
            questionsUrdu: ["کون سی لائٹ، چیز یا سرکٹ متاثر ہے؟", "کیا مسئلہ بجلی جانے یا کسی تبدیلی کے بعد شروع ہوا؟"],
            steps: ["Stop using equipment that is hot, sparking, smoking, or causing a shock.", "Do not open electrical panels or touch exposed wiring; arrange a qualified electrician."],
            stepsRomanUrdu: ["Jo equipment garam, spark ya smoke kar raha ho ya shock de raha ho usay use na karein.", "Electrical panel na kholein aur khuli wiring ko na chhuyein; qualified electrician se rabta karein."],
            stepsUrdu: ["جو سامان گرم ہو، چنگاری دے، دھواں نکالے یا جھٹکا دے اسے استعمال نہ کریں۔", "بجلی کا پینل نہ کھولیں اور کھلی تاروں کو نہ چھوئیں؛ مستند الیکٹریشن سے رابطہ کریں۔"],
            checklist: ["Confirm the affected fixture or appliance from a safe distance.", "Ask whether breakers trip repeatedly; do not instruct the customer to open a panel.", "If heat, smoke, sparks, or shock are reported, stop and follow emergency procedures."],
            maintenance: ["Avoid overloading sockets and stop using damaged cords; have recurring trips assessed by a qualified electrician."]
        },
        "Plumber": {
            causes: ["A worn seal, blocked drain, loose joint, or supply issue may be involved; inspection is needed to confirm."],
            causesRomanUrdu: ["Worn seal, blocked drain, loose joint ya water supply ka masla ho sakta hai; tasdeeq ke liye inspection zaroori hai."],
            causesUrdu: ["خراب سیل، بند نالی، ڈھیلا جوڑ یا پانی کی فراہمی کا مسئلہ ممکن ہے؛ تصدیق کے لیے معائنہ ضروری ہے۔"],
            questions: ["Where is the leak or blockage, and when did it start?", "Is water still flowing, and is it near any electrical equipment?"],
            questionsRomanUrdu: ["Leak ya blockage kahan hai aur kab shuru hua?", "Kya pani abhi bhi beh raha hai, aur kya woh electrical equipment ke qareeb hai?"],
            questionsUrdu: ["رساؤ یا رکاوٹ کہاں ہے اور کب شروع ہوئی؟", "کیا پانی ابھی بھی بہہ رہا ہے، اور کیا وہ بجلی کے سامان کے قریب ہے؟"],
            steps: ["Keep clear of water near electrical equipment.", "For a small accessible leak, protect nearby belongings; shut off water only if the valve is safely reachable and you know how."],
            stepsRomanUrdu: ["Electrical equipment ke qareeb pani se door rahen.", "Chhoti aur accessible leak ho to saman bachayein; pani ka valve sirf tab band karein jab woh safely accessible ho aur aap usay pehchante hon."],
            stepsUrdu: ["بجلی کے سامان کے قریب پانی سے دور رہیں۔", "چھوٹے اور محفوظ طریقے سے پہنچ میں آنے والے رساؤ پر قریبی سامان بچائیں؛ پانی صرف تب بند کریں جب والو محفوظ طریقے سے پہنچ میں ہو۔"],
            checklist: ["Locate the visible leak or affected fixture without dismantling it.", "Check whether the issue is continuous or happens only during use.", "Keep water away from electrical areas and escalate serious flooding."],
            maintenance: ["Check visible connections and fixtures for recurring drips; arrange prompt inspection when leaks return."]
        },
        "AC Repair": {
            causes: ["An airflow restriction, thermostat setting, filter condition, or mechanical issue may be involved; the cause is not confirmed."],
            causesRomanUrdu: ["Airflow, thermostat setting, filter ya mechanical issue ho sakta hai; asal wajah confirm nahi."],
            causesUrdu: ["ہوا کے راستے، تھرموسٹیٹ کی ترتیب، فلٹر یا مشین کے مسئلے کا امکان ہے؛ وجہ ابھی تصدیق شدہ نہیں۔"],
            questions: ["Is the unit running, and is airflow weak or warm?", "When was the issue first noticed, and does it happen in every room?"],
            questionsRomanUrdu: ["Kya unit chal raha hai aur hawa kam ya garam hai?", "Masla pehli baar kab nazar aya, aur kya har kamray mein hai?"],
            questionsUrdu: ["کیا یونٹ چل رہا ہے، اور ہوا کم یا گرم ہے؟", "مسئلہ کب پہلی بار نظر آیا، اور کیا ہر کمرے میں ہے؟"],
            steps: ["Check the thermostat setting and keep the air inlet and outlet unobstructed.", "Do not open electrical covers or handle refrigerant; arrange service if cooling remains poor."],
            stepsRomanUrdu: ["Thermostat setting dekhein aur hawa ke inlet/outlet ko khula rakhein.", "Electrical cover na kholein aur refrigerant ko na chhuyein; cooling theek na ho to service book karein."],
            stepsUrdu: ["تھرموسٹیٹ کی ترتیب دیکھیں اور ہوا کے آنے جانے کا راستہ کھلا رکھیں۔", "بجلی کے کور نہ کھولیں اور ریفریجرنٹ نہ چھوئیں؛ مسئلہ برقرار ہو تو ماہر سے رابطہ کریں۔"],
            checklist: ["Ask whether the system runs continuously or stops.", "Check the reported thermostat setting and visible airflow obstruction only.", "Do not open electrical compartments or handle refrigerant."],
            maintenance: ["Follow the unit manual for accessible filter care and keep vents clear; book professional servicing for recurring cooling loss."]
        },
        "Carpenter": {
            causes: ["Wear, a loose fitting, alignment, or moisture-related movement may be involved; the cause needs inspection."],
            causesRomanUrdu: ["Wear, loose fitting, alignment ya nami se lakri mein tabdeeli ho sakti hai; inspection se wajah samajh ayegi."],
            causesUrdu: ["گھساؤ، ڈھیلی فٹنگ، ٹیڑھاپن یا نمی سے تبدیلی ممکن ہے؛ وجہ معائنے سے معلوم ہوگی۔"],
            questions: ["Which door, cabinet, or furniture item is affected?", "Did it change after moisture exposure or recent installation?"],
            questionsRomanUrdu: ["Kaunsa darwaza, cabinet ya furniture mutasir hai?", "Kya nami ya nayi installation ke baad masla aya?"],
            questionsUrdu: ["کون سا دروازہ، الماری یا فرنیچر متاثر ہے؟", "کیا نمی یا نئی تنصیب کے بعد مسئلہ شروع ہوا؟"],
            steps: ["Keep heavy or unstable items from falling and avoid forcing stuck fittings.", "Share a clear description of the affected item with the technician."],
            stepsRomanUrdu: ["Bhaari ya unstable saman ko girne se bachayein aur phansi hui fitting ko zor se na chalayein.", "Technician ko mutasir item ki wazeh tafseel dein."],
            stepsUrdu: ["بھاری یا غیر مستحکم چیزوں کو گرنے سے بچائیں اور پھنسی ہوئی فٹنگ کو زور سے نہ چلائیں۔", "متاثرہ چیز کی واضح تفصیل ٹیکنیشن کو دیں۔"],
            checklist: ["Identify the affected item and whether it is loose, misaligned, or damaged.", "Check stability before use; avoid dismantling or forcing it.", "Ask about moisture exposure or recent installation."],
            maintenance: ["Keep woodwork dry and report loose hinges or unstable furniture before the damage worsens."]
        },
        "Painter": {
            causes: ["Surface preparation, moisture, coating age, or application conditions may affect the finish; inspection is needed."],
            causesRomanUrdu: ["Surface preparation, nami, paint ki umar ya lagane ke halaat finish ko mutasir kar sakte hain; inspection zaroori hai."],
            causesUrdu: ["سطح کی تیاری، نمی، پینٹ کی عمر یا لگانے کے حالات سے فرق پڑ سکتا ہے؛ معائنہ ضروری ہے۔"],
            questions: ["Which surface is affected, and is the paint peeling, stained, or faded?", "Is there dampness or a leak behind the surface?"],
            questionsRomanUrdu: ["Kaunsi surface mutasir hai aur paint utar raha, daagh daar ya pheeka hai?", "Kya surface ke peechay nami ya leak hai?"],
            questionsUrdu: ["کون سی سطح متاثر ہے، اور پینٹ اکھڑ رہا ہے، داغ دار ہے یا پھیکا؟", "کیا سطح کے پیچھے نمی یا رساؤ ہے؟"],
            steps: ["Address visible moisture before repainting and keep the area ventilated during any professional work.", "Do not disturb unknown old coatings; ask a qualified professional to assess them."],
            stepsRomanUrdu: ["Dobara paint se pehle nami ka sabab check karein aur kaam ke dauran hawa-dari rakhein.", "Purani unknown coating ko na khurchein; qualified professional se check karwayein."],
            stepsUrdu: ["دوبارہ پینٹ سے پہلے نمی کی وجہ معلوم کریں اور کام کے دوران ہوا کی آمدورفت رکھیں۔", "نامعلوم پرانی تہہ کو نہ کھرچیں؛ مستند ماہر سے معائنہ کروائیں۔"],
            checklist: ["Note the surface and visible finish problem.", "Ask whether moisture or a leak is present.", "Do not disturb unknown old coatings or suspected hazardous materials."],
            maintenance: ["Investigate recurring damp patches before repainting and maintain ventilation appropriate to the room."]
        },
        "Appliance Repair": {
            causes: ["A setting, blocked filter, worn part, or power issue may be involved; the cause is not confirmed."],
            causesRomanUrdu: ["Setting, blocked filter, worn part ya power ka masla ho sakta hai; asal wajah confirm nahi."],
            causesUrdu: ["ترتیب، بند فلٹر، گھسا ہوا پرزہ یا بجلی کا مسئلہ ممکن ہے؛ وجہ ابھی تصدیق شدہ نہیں۔"],
            questions: ["What appliance and model is affected, and what symptom do you notice?", "Does it stop, leak, smell unusual, or make a new noise?"],
            questionsRomanUrdu: ["Kaunsa appliance aur model mutasir hai, aur kya symptom hai?", "Kya yeh band hota, leak karta, unusual smell deta ya nayi awaz karta hai?"],
            questionsUrdu: ["کون سا سامان اور ماڈل متاثر ہے، اور کیا علامت نظر آتی ہے؟", "کیا یہ بند ہوتا ہے، رساؤ کرتا ہے، عجیب بو دیتا ہے یا نئی آواز کرتا ہے؟"],
            steps: ["Stop using an appliance that smokes, sparks, overheats, or smells of gas.", "Do not remove covers or handle internal wiring; use the manual for simple user-level checks only."],
            stepsRomanUrdu: ["Jo appliance smoke, spark, zyada garam ya gas ki smell de usay use na karein.", "Cover na kholein aur andar ki wiring ko na chhuyein; sirf manual ke user-level checks karein."],
            stepsUrdu: ["جو سامان دھواں دے، چنگاری کرے، زیادہ گرم ہو یا گیس کی بو دے اسے استعمال نہ کریں۔", "کور نہ کھولیں اور اندرونی تاریں نہ چھوئیں؛ صرف دستی کتاب کے محفوظ صارف چیک کریں۔"],
            checklist: ["Confirm the appliance type and the exact symptom.", "Ask when it began and whether any warning code is displayed.", "Do not remove covers or inspect internal wiring."],
            maintenance: ["Follow the appliance manual for user-accessible cleaning and stop using it if unusual heat, smoke, or smells appear."]
        }
    };

    const genericSafety = {
        urgent: [
            "If anyone is in immediate danger, move to a safe place and contact local emergency services.",
            "Do not open electrical, gas, or appliance housings."
        ],
        urgentRomanUrdu: [
            "Agar foran khatra ho to mehfooz jagah par chale jayen aur local emergency services ko call karein.",
            "Electrical, gas ya appliance ke covers na kholein."
        ],
        urgentUrdu: [
            "اگر فوری خطرہ ہو تو محفوظ جگہ پر جائیں اور مقامی ایمرجنسی سروس سے رابطہ کریں۔",
            "بجلی، گیس یا سامان کے کور نہ کھولیں۔"
        ]
    };

    global.KAAMSETKnowledgeBase = Object.freeze({
        categories,
        categoryRules,
        safetyRules,
        playbooks,
        genericSafety
    });
})(window);
