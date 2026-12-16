(function (global) {
    "use strict";

    const knowledge = global.KAAMSETKnowledgeBase;
    const romanUrduMarkers = [
        "mera", "meri", "mere", "nahi", "nahin", "hai", "hain", "raha",
        "rahi", "bohat", "bhot", "pani", "paanee", "bijli", "bijlee",
        "masla", "kharab", "thanda", "thandi", "awaz", "awaaz", "ho raha"
    ];
    const urgentTerms = [
        "flooding", "flooded", "pipe burst", "burst pipe", "water overflowing",
        "severe leak", "emergency", "not safe", "no electricity whole house",
        "pani bhar", "bohat zyada leak", "پائپ پھٹ", "شدید رساؤ", "سیلاب"
    ];
    const mediumTerms = [
        "not working", "stopped working", "not cooling", "leaking",
        "leak", "blocked", "noisy", "unusual noise", "slow", "band ho",
        "kaam nahi", "nahi chal", "masla", "kharab", "کام نہیں کرتا",
        "کام نہیں کرتی", "نہیں چل رہا", "نہیں چل رہی", "خراب",
        "رساؤ", "لیک", "آواز", "سست"
    ];

    function normalize(value) {
        return String(value || "")
            .normalize("NFKD")
            .replace(/[\u0300-\u036f]/g, "")
            .toLowerCase()
            .replace(/[^a-z0-9\u0600-\u06ff]+/g, " ")
            .trim()
            .replace(/\s+/g, " ");
    }

    function includesTerm(text, term) {
        if (term.includes(" ")) return ` ${text} `.includes(` ${term} `);
        const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        return new RegExp(`(^|\\s)${escaped}(?=\\s|$)`).test(text);
    }

    function detectLanguage(text) {
        if (/[\u0600-\u06ff]/.test(text)) return "Urdu";
        const normalized = normalize(text);
        return romanUrduMarkers.some(marker => includesTerm(normalized, marker))
            ? "Roman Urdu / mixed English"
            : "English";
    }

    function classifyCategory(normalized, selectedCategory) {
        if (knowledge.categories.includes(selectedCategory)) {
            return { category: selectedCategory, matchStrength: "user-selected", source: "user-selected", tied: false };
        }

        const scores = knowledge.categoryRules.map(rule => ({
            category: rule.category,
            score: rule.terms.reduce((score, [term, weight]) =>
                score + (includesTerm(normalized, term) ? weight : 0), 0)
        })).sort((left, right) => right.score - left.score);
        const highest = scores[0]?.score || 0;
        const second = scores[1]?.score || 0;
        if (highest === 0) return { category: null, matchStrength: "none", source: "unmatched", tied: false };
        if (highest === second) return { category: null, matchStrength: "ambiguous", source: "ambiguous", tied: true };

        const matchStrength = highest >= 8 && highest - second >= 3 ? "strong" : "possible";
        return { category: scores[0].category, matchStrength, source: "keyword-match", tied: false };
    }

    function classifyUrgency(normalized, language) {
        const urdu = language === "Urdu";
        const safetyRule = knowledge.safetyRules.find(rule =>
            rule.terms.some(term => includesTerm(normalized, normalize(term))));
        if (safetyRule) {
            return {
                level: "high",
                urgent: true,
                safetyKind: safetyRule.kind,
                warnings: [urdu ? safetyRule.warningUrdu || safetyRule.warning : safetyRule.warning]
            };
        }
        const urgent = urgentTerms.some(term => includesTerm(normalized, term));
        if (urgent) {
            return {
                level: "high",
                urgent: true,
                safetyKind: "urgent-service",
                warnings: [urdu
                    ? "اس تفصیل میں فوری توجہ کی علامت ہے۔ لوگوں کو محفوظ رکھیں اور مستند ماہر سے جلد رابطہ کریں۔"
                    : "This description includes an urgent-service phrase. Keep people safe and contact a qualified professional promptly."]
            };
        }
        const medium = mediumTerms.some(term => includesTerm(normalized, term));
        return {
            level: medium ? "medium" : "low",
            urgent: false,
            safetyKind: "",
            warnings: []
        };
    }

    function createTitle(normalized, original, category, safetyKind) {
        if (safetyKind === "gas") return "Possible gas safety concern";
        if (safetyKind === "electrical-fire") return "Electrical safety concern";
        if (safetyKind === "water-electricity") return "Water and electrical safety concern";
        if (safetyKind === "flooding") return "Urgent water leak or flooding";
        if (category === "AC Repair" &&
            ["not cooling", "cooling nahi", "thandi hawa nahi", "thanda nahi", "garam hawa"].some(term =>
                normalized.includes(term))) return "Air conditioner not cooling";
        if (category === "Plumber" && ["leak", "leaking", "tapak"].some(term => includesTerm(normalized, term))) {
            return "Water leak or plumbing issue";
        }
        if (category === "Appliance Repair" && ["noise", "noisy", "awaaz", "awaz"].some(term => includesTerm(normalized, term))) {
            return "Appliance making unusual noise";
        }
        if (category === "Electrician" && includesTerm(normalized, "fan") &&
            ["slow", "speed", "kam"].some(term => includesTerm(normalized, term))) {
            return "Fan speed issue";
        }
        if (category === "Carpenter" && ["door", "darwaza", "cabinet"].some(term => includesTerm(normalized, term))) {
            return "Door or furniture repair";
        }
        if (category === "Painter" && ["paint", "painting", "rang"].some(term => includesTerm(normalized, term))) {
            return "Paint or wall finish issue";
        }
        if (category) return `${category} service request`;
        const clean = String(original || "").trim().replace(/\s+/g, " ");
        return clean.length > 72 ? `${clean.slice(0, 69).trim()}...` : clean || "Home repair question";
    }

    function analyzeComplaint(description, selectedCategory = "") {
        const original = String(description || "").trim();
        const normalized = normalize(original);
        const categoryResult = classifyCategory(normalized, selectedCategory);
        const category = categoryResult.category;
        const language = detectLanguage(original);
        const urgency = classifyUrgency(normalized, language);
        const playbook = category ? knowledge.playbooks[category] : null;
        const romanUrdu = language.startsWith("Roman Urdu");
        const urdu = language === "Urdu";
        const wordCount = normalized ? normalized.split(" ").length : 0;
        const vague = ["issue", "problem", "not working", "masla", "kharab", "مسئلہ", "خراب", "کام نہیں"]
            .some(term => includesTerm(normalized, term));
        const includesTiming = ["since", "started", "today", "yesterday", "kal", "se", "آج", "کل", "سے"]
            .some(term => includesTerm(normalized, term));
        const needsClarification = !category || categoryResult.tied || wordCount < 5 ||
            vague || (Boolean(category) && !includesTiming);
        const questions = playbook
            ? (urdu
                ? playbook.questionsUrdu
                : romanUrdu ? playbook.questionsRomanUrdu : playbook.questions)
                .slice(0, needsClarification ? 2 : 1)
            : romanUrdu
                ? ["Kis cheez mein masla hai aur kya symptom nazar aa raha hai?", "Masla kab shuru hua aur kya koi safety concern hai?"]
                : urdu
                    ? ["کون سی چیز یا جگہ متاثر ہے، اور کیا علامت نظر آتی ہے؟", "یہ کب شروع ہوا، اور کیا فوری حفاظتی خطرہ ہے؟"]
                    : ["Which item or area is affected, and what symptom do you notice?", "When did it start, and is there any immediate safety concern?"];
        const possibleCauses = playbook
            ? (urdu ? playbook.causesUrdu : romanUrdu ? playbook.causesRomanUrdu : playbook.causes)
            : romanUrdu
                ? ["Di hui maloomat se wajah confirm nahi ki ja sakti."]
                : urdu
                    ? ["دی گئی معلومات سے وجہ کی تصدیق نہیں ہو سکتی۔"]
                    : ["The cause cannot be confirmed from the details provided."];
        let safeNextSteps = playbook
            ? (urdu ? playbook.stepsUrdu : romanUrdu ? playbook.stepsRomanUrdu : playbook.steps)
            : romanUrdu
                ? ["Agar foran khatra ho to door ho kar local emergency services se rabta karein.", "Electrical, gas ya appliance covers na kholein."]
                : urdu
                    ? knowledge.genericSafety.urgentUrdu.slice()
                    : knowledge.genericSafety.urgent.slice();
        if (urgency.warnings.length) {
            safeNextSteps = romanUrdu
                ? knowledge.genericSafety.urgentRomanUrdu.concat(safeNextSteps.slice(0, 1))
                : urdu
                    ? knowledge.genericSafety.urgentUrdu.concat(safeNextSteps.slice(0, 1))
                    : urgency.warnings.concat(safeNextSteps.slice(0, 1));
        }
        return {
            language,
            title: createTitle(normalized, original, category, urgency.safetyKind),
            problem: original,
            category,
            categorySource: categoryResult.source,
            matchStrength: categoryResult.matchStrength,
            urgency: urgency.level,
            urgent: urgency.urgent,
            safetyWarnings: urgency.warnings,
            needsClarification,
            clarificationQuestions: questions,
            summary: category
                ? urdu
                    ? `الفاظ کی بنیاد پر ${category} کا ممکنہ مسئلہ لگتا ہے؛ یہ ابتدائی اندازہ ہے، حتمی تشخیص نہیں۔`
                    : `Rule-based keyword match suggests ${category}; this is a preliminary classification, not a confirmed diagnosis.`
                : urdu
                    ? "موجودہ سروس کیٹیگریز میں واضح مطابقت نہیں ملی۔ مزید تفصیل یا کیٹیگری منتخب کریں۔"
                    : "No existing service category matched confidently. Choose a category or add more details.",
            possibleCauses,
            safeNextSteps,
            professionalRequired: urgency.urgent || Boolean(category),
            matchedCategory: category
        };
    }

    global.KAAMSETClassifier = Object.freeze({
        normalize,
        detectLanguage,
        analyzeComplaint,
        classifyCategory,
        classifyUrgency
    });
})(window);
