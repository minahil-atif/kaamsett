(function (global) {
    "use strict";

    const classifier = global.KAAMSETClassifier;
    const knowledge = global.KAAMSETKnowledgeBase;
    const statuses = {
        open: "open",
        pending: "pending",
        accepted: "accepted",
        confirmed: "confirmed",
        in_progress: "in progress",
        completed: "completed",
        cancelled: "cancelled"
    };

    function lastMessage(messages) {
        return Array.isArray(messages)
            ? String(messages.filter(message => message?.role === "user").at(-1)?.content || "").trim()
            : "";
    }

    function languageFor(text, requested) {
        if (["Roman Urdu", "Urdu", "English"].includes(requested)) return requested;
        const detected = classifier.detectLanguage(text);
        return detected.startsWith("Roman Urdu") ? "Roman Urdu" : detected;
    }

    function statusText(value) {
        return statuses[value] || String(value || "not recorded").replace(/_/g, " ");
    }

    function bookingAnswer(context, language) {
        const requests = Array.isArray(context?.requests) ? context.requests : [];
        const bookings = Array.isArray(context?.bookings) ? context.bookings : [];
        const quotations = Array.isArray(context?.quotations) ? context.quotations : [];
        if (!requests.length && !bookings.length) {
            if (language === "Roman Urdu") return "Is browser mein abhi aap ki koi service request ya booking saved nahi hai.";
            return language === "Urdu"
                ? "اس براؤزر میں ابھی آپ کی کوئی سروس درخواست یا بکنگ محفوظ نہیں ہے۔"
                : "There are no service requests or bookings saved for your account in this browser yet.";
        }
        const lines = requests.slice(0, 5).map(request => {
            const booking = bookings.find(item => item.requestId === request.requestId);
            const offers = quotations.filter(item => item.requestId === request.requestId).length;
            const bookingStatus = booking ? `; booking ${statusText(booking.status)}` : "";
            const offerStatus = offers ? `; ${offers} quotation${offers === 1 ? "" : "s"} available` : "";
            if (language === "Urdu") {
                return `${request.title}: درخواست ${statusText(request.status)}${booking ? `؛ بکنگ ${statusText(booking.status)}` : ""}${offers ? `؛ ${offers} کوٹیشن دستیاب` : ""}۔`;
            }
            return `${request.title}: request ${statusText(request.status)}${bookingStatus}${offerStatus}.`;
        });
        if (language === "Roman Urdu") {
            return `Aap ke browser mein mojood records ke mutabiq:\n${lines.join("\n")}\nLatest tafseel ke liye apne dashboard mein request check karein.`;
        }
        return language === "Urdu"
            ? `اس براؤزر میں محفوظ ریکارڈ کے مطابق:\n${lines.join("\n")}\nتازہ تفصیل کے لیے ڈیش بورڈ میں درخواست دیکھیں۔`
            : `From the records saved in this browser:\n${lines.join("\n")}\nCheck the matching request in your dashboard for the latest details.`;
    }

    function analyzeConversation({ messages, responseLanguage, context }, mode) {
        const userText = lastMessage(messages);
        if (!userText) throw new Error("Enter a question first.");
        const language = languageFor(userText, responseLanguage);
        const normalized = classifier.normalize(userText);
        const bookingQuestion = [
            "booking", "quotation", "quote", "offer", "request status",
            "booking status", "meri request", "meri booking", "status kya"
        ].some(term => normalized.includes(term));
        if (mode === "customerBookingHelp" || bookingQuestion) {
            return {
                message: bookingAnswer(context, language),
                needsClarification: false,
                clarificationQuestions: [],
                possibleCauses: [],
                safeNextSteps: [],
                professionalRequired: false
            };
        }

        const analysis = classifier.analyzeComplaint(userText);
        const romanUrdu = language === "Roman Urdu";
        const urdu = language === "Urdu";
        const opening = analysis.category
            ? romanUrdu
                ? `Aap ke alfaaz ki bunyaad par yeh ${analysis.category} ka mumkin masla lagta hai. Yeh rule-based andaza hai, confirmed diagnosis nahi.`
                : urdu
                    ? `آپ کی تفصیل کی بنیاد پر ${analysis.category} کا ممکنہ مسئلہ لگتا ہے۔ یہ ابتدائی اندازہ ہے، حتمی تشخیص نہیں۔`
                    : `Your keywords suggest a ${analysis.category} issue. This is a rule-based estimate, not a confirmed diagnosis.`
            : romanUrdu
                ? "Mujhe maujooda service categories mein wazeh match nahi mila. Thori aur tafseel dein."
                : urdu
                    ? "موجودہ سروس کیٹیگریز میں واضح مطابقت نہیں ملی۔ براہ کرم مزید تفصیل دیں۔"
                    : "I could not confidently match this to an existing service category. Please add a little more detail.";
        const safetyLine = analysis.safetyWarnings.length
            ? ` ${analysis.safetyWarnings.join(" ")}`
            : "";
        const nextStepLine = analysis.safeNextSteps[0] || "";
        return {
            message: `${opening}${safetyLine}${nextStepLine ? ` ${nextStepLine}` : ""}`,
            needsClarification: analysis.needsClarification,
            clarificationQuestions: analysis.clarificationQuestions,
            possibleCauses: analysis.possibleCauses,
            safeNextSteps: analysis.safeNextSteps,
            professionalRequired: analysis.professionalRequired
        };
    }

    function recommendTechnicians({ complaint, candidates }) {
        if (!complaint || !Array.isArray(candidates) || !candidates.length) {
            throw new Error("No real technician offers are available to rank.");
        }
        const hasAmount = value => value !== null && value !== undefined && value !== "" &&
            Number.isFinite(Number(value)) && Number(value) >= 0;
        if (candidates.some(item => !hasAmount(item.total))) {
            throw new Error("A real offer is missing a valid total and cannot be ranked.");
        }
        const requestCategory = String(complaint.category || "").toLowerCase();
        const requestCity = String(complaint.city || "").trim().toLowerCase();
        const requestArea = String(complaint.area || "").trim().toLowerCase();
        const requestedDate = String(complaint.preferredDate || "");
        const requestedTime = String(complaint.preferredTime || "").toLowerCase();
        const lowestTotal = Math.min(...candidates.map(item => Number(item.total)));
        const scored = candidates.map(candidate => {
            const specialtyMatch = String(candidate.specialty || "").toLowerCase() === requestCategory;
            const cityMatch = Boolean(requestCity) && String(candidate.city || "").trim().toLowerCase() === requestCity;
            const areaMatch = Boolean(requestArea) && String(candidate.serviceArea || "").trim().toLowerCase().includes(requestArea);
            const dateMatch = Boolean(requestedDate) && candidate.availableDate === requestedDate;
            const timeMatch = Boolean(requestedTime) &&
                String(candidate.availableTime || "").toLowerCase() === requestedTime;
            const completedJobs = candidate.completedJobs !== null && candidate.completedJobs !== undefined &&
                Number.isFinite(Number(candidate.completedJobs))
                ? Number(candidate.completedJobs)
                : null;
            const total = Number(candidate.total);
            const priceScore = Number.isFinite(total) && Number.isFinite(lowestTotal) && lowestTotal > 0
                ? Math.max(0, 8 - Math.round(((total - lowestTotal) / lowestTotal) * 8))
                : 0;
            let score = (specialtyMatch ? 35 : 0) + (cityMatch ? 20 : 0) +
                (areaMatch ? 12 : candidate.serviceArea ? 4 : 0) +
                (dateMatch ? 12 : candidate.availableDate ? 5 : 0) +
                (timeMatch ? 8 : candidate.availableTime ? 3 : 0) +
                (completedJobs === null ? 0 : Math.min(completedJobs, 5)) + priceScore;
            score = Math.max(0, Math.min(100, score));
            const strengths = [];
            const tradeoffs = [];
            if (specialtyMatch) strengths.push("The technician specialty matches the request category.");
            else tradeoffs.push("The supplied specialty does not exactly match the request category.");
            if (cityMatch) strengths.push("The technician profile city matches the request city.");
            else tradeoffs.push("City compatibility is not confirmed by the supplied profile.");
            if (areaMatch) strengths.push("The quoted service area includes the request neighborhood.");
            else if (!candidate.serviceArea) tradeoffs.push("No quoted service area was supplied.");
            if (dateMatch || timeMatch) strengths.push("The offer matches at least part of the requested visit time.");
            else if (!candidate.availableDate || !candidate.availableTime) tradeoffs.push("Availability details are incomplete.");
            if (completedJobs !== null && completedJobs > 0) strengths.push(`${completedJobs} completed booking${completedJobs === 1 ? "" : "s"} recorded in this browser.`);
            if (completedJobs === null) tradeoffs.push("Completed-job history is unavailable.");
            return {
                candidate,
                fitScore: score,
                strengths,
                tradeoffs,
                reason: "Ranked using only this offer's recorded specialty, location, availability, total, and completed-job count."
            };
        });
        scored.sort((left, right) =>
            right.fitScore - left.fitScore || Number(left.candidate.total) - Number(right.candidate.total));
        return {
            note: "Rule-based relative fit ranking of actual offers only. A score is not a rating or quality guarantee.",
            recommendations: scored.map(item => ({
                quoteId: item.candidate.quoteId,
                fitScore: item.fitScore,
                reason: item.reason,
                strengths: item.strengths,
                tradeoffs: item.tradeoffs
            }))
        };
    }

    function compareQuotes({ complaint, quotations }) {
        if (!Array.isArray(quotations) || quotations.length < 2) {
            throw new Error("At least two real quotations are required for comparison.");
        }
        const hasAmount = value => value !== null && value !== undefined && value !== "" &&
            Number.isFinite(Number(value)) && Number(value) >= 0;
        if (quotations.some(item => !hasAmount(item.total))) {
            throw new Error("One or more quotation totals are missing or invalid.");
        }
        const finiteTotals = quotations.map(item => Number(item.total));
        const minimum = Math.min(...finiteTotals);
        const maximum = Math.max(...finiteTotals);
        const quoteComparisons = quotations.map(quote => {
            const total = Number(quote.total);
            const advantages = [];
            const considerations = [];
            if (total === minimum) advantages.push("Lowest total among the quotations provided.");
            if (quote.estimatedDuration) advantages.push(`Estimated duration supplied: ${quote.estimatedDuration}.`);
            else considerations.push("Estimated duration was not supplied.");
            if (!hasAmount(quote.labor)) considerations.push("Labor amount is not available in the saved quotation.");
            if (!hasAmount(quote.materials)) considerations.push("Material amount is not available in the saved quotation.");
            if (!hasAmount(quote.additionalCharges)) considerations.push("Additional charges are not available in the saved quotation.");
            if (quote.serviceArea) advantages.push(`Service area supplied: ${quote.serviceArea}.`);
            else considerations.push("Service area was not supplied.");
            if (quote.requirements) advantages.push(`Technician requirements: ${quote.requirements}.`);
            else considerations.push("No additional requirements were supplied.");
            if (hasAmount(quote.additionalCharges) && Number(quote.additionalCharges) > 0) {
                considerations.push(`Additional charges are ${Number(quote.additionalCharges)} PKR.`);
            }
            const lineItems = [
                hasAmount(quote.labor) ? `labor ${Number(quote.labor)}` : "",
                hasAmount(quote.materials) ? `materials ${Number(quote.materials)}` : "",
                hasAmount(quote.additionalCharges) ? `additional charges ${Number(quote.additionalCharges)}` : ""
            ].filter(Boolean);
            return {
                quoteId: quote.quoteId,
                summary: `${quote.technicianName} quoted ${total} PKR${lineItems.length ? `; supplied amounts: ${lineItems.join(", ")}.` : "."}`,
                advantages,
                considerations
            };
        });
        const subject = complaint?.title ? ` for "${complaint.title}"` : "";
        return {
            summary: `Compared ${quotations.length} supplied quotations${subject}. Totals range from ${minimum} to ${maximum} PKR. This is a factual comparison, not a recommendation of workmanship.`,
            quoteComparisons,
            questionsToAsk: [
                "Confirm what work and parts are included in each total.",
                "Confirm the visit date, expected duration, and any extra charges before accepting."
            ]
        };
    }

    function maintenance({ category } = {}) {
        const categories = category === "all" || !category
            ? knowledge.categories
            : [category];
        if (categories.some(item => !knowledge.categories.includes(item))) {
            throw new Error("Choose a valid service category for maintenance tips.");
        }
        const suggestions = categories.map(category => {
            const playbook = knowledge.playbooks[category];
            return {
                topic: `${category} upkeep`,
                advice: playbook.maintenance[0],
                reason: `General preventive advice for ${category}; not based on personal service history.`
            };
        });
        return {
            summary: category === "all" || !category
                ? "General preventive maintenance tips across all KAAMSET service categories."
                : `General preventive maintenance tips for ${category}.`,
            suggestions,
            caveat: "These general tips are not based on service records and are not a diagnosis. Follow manufacturer guidance and consult a qualified professional when needed."
        };
    }

    global.KAAMSETResponseEngine = Object.freeze({
        lastMessage,
        languageFor,
        analyzeConversation,
        bookingAnswer,
        recommendTechnicians,
        compareQuotes,
        maintenance,
        statusText
    });
})(window);
