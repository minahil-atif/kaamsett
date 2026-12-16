(function (global) {
    "use strict";

    const knowledge = global.KAAMSETKnowledgeBase;
    const classifier = global.KAAMSETClassifier;
    const responseEngine = global.KAAMSETResponseEngine;

    function requireTechnician() {
        if (global.KAAMSETGetCurrentRole?.() !== "technician") {
            throw new Error("Technician Copilot is only available to technician accounts.");
        }
    }

    function requireJob(job) {
        if (!job || !job.requestId) throw new Error("Select an assigned job first.");
    }

    function analyzeJobRecord(job) {
        requireJob(job);
        const category = knowledge.categories.includes(job.category) ? job.category : null;
        const playbook = category ? knowledge.playbooks[category] : null;
        const complaint = String(job.description || "").trim();
        const analysis = classifier.analyzeComplaint(complaint, category || "");
        const symptoms = complaint
            .split(/[.!?;\n]+/)
            .map(part => part.trim())
            .filter(part => part.length > 3)
            .slice(0, 5);
        const missingInformation = [];
        if (complaint.split(/\s+/).filter(Boolean).length < 8) {
            missingInformation.push("The customer description is brief; confirm the exact symptom and when it began.");
        }
        if (!job.preferredDate) missingInformation.push("A preferred visit date was not supplied.");
        if (!job.preferredTime) missingInformation.push("A preferred visit time was not supplied.");
        if (!job.area) missingInformation.push("The neighborhood area is not available in the job summary.");
        if (!missingInformation.length) {
            missingInformation.push("Ask whether the symptom has changed and whether any safety concern is present.");
        }
        const questions = playbook
            ? playbook.questions.slice(0, 2)
            : ["What exact symptom is visible, and when did it start?", "Is there any immediate safety concern?"];
        const safePriorities = analysis.safetyWarnings.length
            ? analysis.safetyWarnings.concat(["Stop work and follow your trade's emergency and isolation procedures."])
            : playbook
                ? playbook.checklist
                : ["Confirm the issue from customer-reported details; do not assume a diagnosis.", "Use qualified procedures and follow applicable safety standards."];
        const summary = `${job.title || "Assigned service request"} (${category || "category not confirmed"}): ${complaint || "No detailed complaint description was supplied."} This summarizes reported information only.`;
        return {
            summary,
            reportedSymptoms: symptoms.length ? symptoms : ["No detailed symptom text was supplied."],
            missingInformation,
            questionsToAsk: questions,
            possibleCauses: analysis.possibleCauses,
            safeInspectionPriorities: safePriorities,
            specialistRequired: analysis.urgent || !category
        };
    }

    function draftQuotation({ job, labor, materials, additionalCharges = 0, duration }) {
        requireTechnician();
        if (!job || !knowledge.categories.includes(job.category)) {
            throw new Error("A matching request with a valid service category is required.");
        }
        const rawAmounts = [labor, materials, additionalCharges];
        if (rawAmounts.slice(0, 2).some(value => value === null || value === undefined || value === "")) {
            throw new Error("Enter labor and material amounts yourself.");
        }
        const amounts = rawAmounts.map(Number);
        if (amounts.some(value => !Number.isFinite(value) || value < 0)) {
            throw new Error("Quotation amounts must be valid non-negative numbers entered by you.");
        }
        const estimatedDuration = String(duration || "").trim();
        if (!estimatedDuration) throw new Error("Enter the estimated duration yourself.");
        const reported = String(job.description || "").trim();
        return {
            title: `${job.category} service quotation`,
            serviceDescription: reported
                ? `Initial assessment of the reported issue: ${reported}. Confirm the final work scope and any additional parts with the customer before proceeding.`
                : `Initial ${job.category.toLowerCase()} assessment. Confirm the issue, work scope, and any parts with the customer before proceeding.`,
            customerMessage: `This quotation is based on the details currently provided for your ${job.category.toLowerCase()} request. Please review the itemized amounts and estimated duration shown, and confirm the proposed scope before work begins. Any change will be discussed with you first.`
        };
    }

    function draftMessage({ purpose, language, job, context = "" }) {
        requireTechnician();
        requireJob(job);
        const supportedPurposes = [
            "booking_confirmation",
            "information_request",
            "arrival_notice",
            "job_completion",
            "quotation_explanation"
        ];
        if (!supportedPurposes.includes(purpose)) throw new Error("Choose a supported customer-message purpose.");
        if (!["English", "Roman Urdu"].includes(language)) throw new Error("Choose a supported message language.");
        const romanUrdu = language === "Roman Urdu";
        const details = String(context || "").trim();
        const english = {
            booking_confirmation: {
                subject: "Service booking confirmed",
                message: "Your service booking is confirmed. I will follow the scheduled details shown in KAAMSET. Please let me know if access arrangements have changed."
            },
            information_request: {
                subject: "A few details about your service request",
                message: "To understand the reported issue better, could you share when it started and what symptoms you notice? Please do not attempt any unsafe repair."
            },
            arrival_notice: {
                subject: "Update about your scheduled service",
                message: "I am preparing for the scheduled service visit. Please check the booking details in KAAMSET and let me know if access arrangements have changed."
            },
            job_completion: {
                subject: "Service visit update",
                message: "The service visit is marked complete in KAAMSET. Please review the recorded work details and let me know if you have any follow-up questions."
            },
            quotation_explanation: {
                subject: "About your service quotation",
                message: "Please review the itemized quotation in KAAMSET. I can clarify the proposed scope, listed costs, and estimated duration before you decide."
            }
        };
        const romanUrduTemplates = {
            booking_confirmation: {
                subject: "Service booking confirm ho gayi",
                message: "Aap ki service booking confirm hai. Main KAAMSET mein diye gaye schedule ke mutabiq aaunga. Agar access arrangement mein koi tabdeeli ho to bata dein."
            },
            information_request: {
                subject: "Service request ke bare mein kuch maloomat",
                message: "Masla behtar samajhne ke liye batayein yeh kab shuru hua aur kya symptoms hain? Koi unsafe repair karne ki koshish na karein."
            },
            arrival_notice: {
                subject: "Scheduled service visit ka update",
                message: "Main scheduled service visit ki tayari kar raha hoon. KAAMSET mein booking details check kar lein aur access arrangement badla ho to bata dein."
            },
            job_completion: {
                subject: "Service visit ka update",
                message: "KAAMSET mein service visit complete mark ki gayi hai. Recorded work details dekh lein aur follow-up sawal ho to mujhe batayein."
            },
            quotation_explanation: {
                subject: "Aap ki service quotation ke bare mein",
                message: "KAAMSET mein itemized quotation dekh lein. Faisla karne se pehle main proposed scope, costs aur estimated duration samjha sakta hoon."
            }
        };
        const draft = (romanUrdu ? romanUrduTemplates : english)[purpose];
        if (!draft) throw new Error("Choose a supported customer-message purpose.");
        return {
            subject: draft.subject,
            message: details ? `${draft.message} ${details}` : draft.message
        };
    }

    function workload({ jobs }) {
        requireTechnician();
        if (!Array.isArray(jobs) || !jobs.length) throw new Error("No assigned jobs or pending quotations are available.");
        const priorities = jobs.map(job => {
            const urgency = String(job.urgency || "").toLowerCase();
            const status = String(job.status || "").toLowerCase();
            let priority = "unknown";
            let reason = "The available record does not include enough urgency or status information to prioritize confidently.";
            if (urgency === "high") {
                priority = "high";
                reason = "The request contains a high-urgency marker in the available record; review it promptly and verify the situation.";
            } else if (["pending", "open", "accepted offer", "confirmed", "in_progress"].includes(status)) {
                priority = "medium";
                reason = `The record is ${status.replace(/_/g, " ")}${urgency === "medium" ? " and marked medium urgency" : ""}; confirm its current status and schedule.`;
            } else if (status === "completed" || status === "cancelled") {
                priority = "low";
                reason = `The record is marked ${status}; no active work priority is inferred.`;
            }
            return { recordId: job.recordId, priority, reason };
        }).sort((left, right) => {
            const order = { high: 0, medium: 1, unknown: 2, low: 3 };
            return order[left.priority] - order[right.priority];
        });
        const highCount = priorities.filter(item => item.priority === "high").length;
        const pendingCount = jobs.filter(job => String(job.kind) === "quotation").length;
        return {
            summary: `Reviewed ${jobs.length} actual work record${jobs.length === 1 ? "" : "s"}: ${highCount} high-priority item${highCount === 1 ? "" : "s"} by recorded urgency and ${pendingCount} pending quotation${pendingCount === 1 ? "" : "s"}. Confirm each record's current status before scheduling.`,
            priorities
        };
    }

    function knowledgeAnswer({ specialty, question }) {
        requireTechnician();
        if (!knowledge.categories.includes(specialty)) throw new Error("Choose a valid technician specialty.");
        const normalized = classifier.normalize(question);
        const danger = knowledge.safetyRules.find(rule =>
            rule.terms.some(term => normalized.includes(classifier.normalize(term))));
        const language = classifier.detectLanguage(question);
        const romanUrdu = language.startsWith("Roman Urdu");
        const urdu = language === "Urdu";
        const playbook = knowledge.playbooks[specialty];
        const cautions = [
            "This is general educational information, not a diagnosis or substitute for training, manufacturer instructions, or local safety procedures."
        ];
        if (danger) cautions.unshift(danger.warning);
        if (specialty === "Electrician") cautions.push("Do not work on live circuits or open electrical panels without the required qualifications and safe isolation procedures.");
        if (specialty === "Plumber") cautions.push("Treat water near electrical systems as a hazard and keep clear.");
        if (specialty === "AC Repair" || specialty === "Appliance Repair") cautions.push("Do not open energized equipment or handle refrigerants.");
        const checklist = (urdu
            ? playbook.stepsUrdu
            : romanUrdu ? playbook.stepsRomanUrdu : playbook.checklist)
            .slice(0, 3)
            .join(" ");
        return {
            answer: normalized
                ? `${checklist} ${romanUrdu
                    ? "Kisi khaas job ke liye procedure chunne se pehle symptoms aur equipment ki tafseel confirm karein."
                    : urdu
                        ? "کسی مخصوص کام کے لیے طریقہ منتخب کرنے سے پہلے علامات اور سامان کی تفصیل کی تصدیق کریں۔"
                        : "For a specific job, verify its symptoms and equipment details before selecting a procedure."}`
                : `${specialty} work: confirm the reported symptom, equipment details, and safe work conditions first. ${checklist}`,
            cautions,
            professionalRequired: Boolean(danger) || ["Electrician", "AC Repair", "Appliance Repair"].includes(specialty)
        };
    }

    function chat({ messages, responseLanguage, specialty, job, jobs }) {
        requireTechnician();
        const question = global.KAAMSETResponseEngine.lastMessage(messages);
        if (!question) throw new Error("Enter a work question first.");
        const normalizedQuestion = classifier.normalize(question);
        const asksWorkload = ["prioritize", "priority", "workload", "my jobs", "pending quotations"]
            .some(term => normalizedQuestion.includes(term));
        if (asksWorkload) {
            const records = Array.isArray(jobs) ? jobs : [];
            if (!records.length) {
                return {
                    message: "There are no assigned jobs or pending quotations in the available records.",
                    needsClarification: false,
                    clarificationQuestions: [],
                    possibleCauses: [],
                    safeNextSteps: [],
                    professionalRequired: false
                };
            }
            const summary = workload({ jobs: records });
            const rows = summary.priorities.slice(0, 5).map(item => {
                const record = records.find(entry => entry.recordId === item.recordId);
                return `${item.priority.toUpperCase()}: ${record?.title || "Work item"} — ${record?.status || "status unknown"}. ${item.reason}`;
            });
            const prefix = responseEngine.languageFor(question, responseLanguage) === "Roman Urdu"
                ? "Aap ke browser ke actual work records:\n"
                : "Priorities from the actual records in this browser:\n";
            return {
                message: `${summary.summary}\n${prefix}${rows.join("\n")}`,
                needsClarification: false,
                clarificationQuestions: [],
                possibleCauses: [],
                safeNextSteps: [],
                professionalRequired: false
            };
        }
        const answer = knowledgeAnswer({ specialty, question });
        const jobAnalysis = job ? analyzeJobRecord(job) : null;
        const language = responseEngine.languageFor(question, responseLanguage);
        const romanUrdu = language === "Roman Urdu";
        const urdu = language === "Urdu";
        const message = jobAnalysis
            ? `${romanUrdu ? "Selected job ka summary" : urdu ? "منتخب کام کا خلاصہ" : "Selected job summary"}: ${jobAnalysis.summary} ${answer.answer}`
            : answer.answer;
        return {
            message,
            needsClarification: Boolean(jobAnalysis?.missingInformation.length),
            clarificationQuestions: jobAnalysis?.questionsToAsk || [],
            possibleCauses: jobAnalysis?.possibleCauses || [],
            safeNextSteps: jobAnalysis?.safeInspectionPriorities || [],
            professionalRequired: answer.professionalRequired || Boolean(jobAnalysis?.specialistRequired)
        };
    }

    global.KAAMSETTechnicianAgent = Object.freeze({
        analyzeJob: ({ job }) => {
            requireTechnician();
            requireJob(job);
            return analyzeJobRecord(job);
        },
        diagnostics: ({ job }) => {
            requireTechnician();
            requireJob(job);
            return analyzeJobRecord(job);
        },
        draftQuotation,
        draftMessage,
        workload,
        knowledge: knowledgeAnswer,
        chat
    });
})(window);
