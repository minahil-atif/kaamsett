import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { test } from "node:test";

const engineDirectory = join(dirname(fileURLToPath(import.meta.url)), "..");
const scripts = [
    "knowledgeBase.js",
    "classifier.js",
    "responseEngine.js",
    "customerEngine.js",
    "technicianEngine.js"
];

function createEngines(role) {
    let activeRole = role;
    const window = { KAAMSETGetCurrentRole: () => activeRole };
    const context = vm.createContext({ window });
    scripts.forEach(file => {
        vm.runInContext(readFileSync(join(engineDirectory, file), "utf8"), context, { filename: file });
    });
    return {
        window,
        setRole(nextRole) {
            activeRole = nextRole;
        }
    };
}

test("classifies common English, Roman Urdu, and Urdu complaints", () => {
    const { window } = createEngines("customer");
    const classifier = window.KAAMSETClassifier;
    const examples = [
        ["My AC is running but not cooling.", "AC Repair", "English"],
        ["Mera kitchen ka water pipe leak ho raha hai.", "Plumber", "Roman Urdu / mixed English"],
        ["Fan ki speed bohat slow hai.", "Electrician", "Roman Urdu / mixed English"],
        ["My washing machine is making unusual noise.", "Appliance Repair", "English"],
        ["میرے کمرے کا دروازہ ٹھیک سے بند نہیں ہوتا", "Carpenter", "Urdu"],
        ["دیوار کا پینٹ اکھڑ رہا ہے", "Painter", "Urdu"],
        ["میرا اے سی ٹھنڈی ہوا نہیں دے رہا", "AC Repair", "Urdu"],
        ["باورچی خانے کے سنک کے نیچے پانی رس رہا ہے", "Plumber", "Urdu"],
        ["بجلی کا پنکھا نہیں چل رہا", "Electrician", "Urdu"],
        ["میری واشنگ مشین آواز کر رہی ہے", "Appliance Repair", "Urdu"]
    ];

    examples.forEach(([description, category, language]) => {
        const analysis = classifier.analyzeComplaint(description);
        assert.equal(analysis.category, category, description);
        assert.equal(analysis.language, language, description);
    });

    const shortComplaint = classifier.analyzeComplaint("AC not cooling");
    assert.equal(shortComplaint.needsClarification, true);
    assert.ok(shortComplaint.clarificationQuestions.length);
    assert.ok(shortComplaint.safeNextSteps.length);
});

test("flags urgent safety complaints and keeps unknown categories unclassified", () => {
    const { window } = createEngines("customer");
    const gas = window.KAAMSETClassifier.analyzeComplaint("Mere chulhe se gas ki smell aa rahi hai.");
    const urduGas = window.KAAMSETClassifier.analyzeComplaint("چولہے کے پاس گیس کی بو آ رہی ہے");
    const electricalHazard = window.KAAMSETClassifier.analyzeComplaint("There is smoke and sparking by the socket.");
    const unknown = window.KAAMSETClassifier.analyzeComplaint("Something is wrong.");

    for (const analysis of [gas, urduGas, electricalHazard]) {
        assert.equal(analysis.urgency, "high");
        assert.equal(analysis.professionalRequired, true);
        assert.ok(analysis.safetyWarnings.length);
        assert.ok(analysis.safeNextSteps.length);
    }
    assert.match(urduGas.safetyWarnings[0], /گیس/);
    assert.equal(unknown.category, null);
    assert.equal(unknown.needsClarification, true);
});

test("customer complaint analysis, chat, matching, quote comparison and maintenance are local", () => {
    const { window } = createEngines("customer");
    const agent = window.KAAMSETCustomerAgent;
    const analysis = agent.analyzeComplaint({
        description: "My washing machine is making unusual noise."
    });
    const romanUrduChat = agent.chat({
        messages: [{ role: "user", content: "Mera AC thanda nahi kar raha." }],
        responseLanguage: "auto",
        context: {}
    });
    const bookingChat = agent.bookingHelp({
        messages: [{ role: "user", content: "What is my booking status?" }],
        responseLanguage: "English",
        context: {
            requests: [{ requestId: "request-1", title: "AC repair", status: "open" }],
            bookings: [{ bookingId: "booking-1", requestId: "request-1", status: "confirmed" }],
            quotations: []
        }
    });
    const matches = agent.recommendTechnicians({
        complaint: { category: "Plumber", city: "Lahore", area: "Model Town" },
        candidates: [{
            quoteId: "quote-real",
            technicianName: "Actual Tech",
            specialty: "Plumber",
            city: "Lahore",
            serviceArea: "Model Town",
            total: 2500,
            completedJobs: 1
        }]
    });
    const quotes = agent.compareQuotes({
        complaint: { title: "Repair" },
        quotations: [
            { quoteId: "q1", technicianName: "Tech A", total: 2000, labor: 1000, materials: 1000 },
            { quoteId: "q2", technicianName: "Tech B", total: 2500, labor: 1500, materials: 1000 }
        ]
    });
    const maintenance = agent.maintenance({ category: "Plumber" });
    const allMaintenance = agent.maintenance({ category: "all" });

    assert.equal(analysis.engine, "rule-based-local");
    assert.equal(analysis.category, "Appliance Repair");
    assert.match(romanUrduChat.message, /Roman Urdu|Aap ke alfaaz/);
    assert.match(bookingChat.message, /booking confirmed/);
    assert.equal(matches.recommendations[0].quoteId, "quote-real");
    assert.match(quotes.summary, /2000 to 2500 PKR/);
    assert.match(maintenance.summary, /for Plumber/);
    assert.equal(maintenance.suggestions[0].topic, "Plumber upkeep");
    assert.match(maintenance.suggestions[0].advice, /visible connections/);
    assert.equal("relatedRequestId" in maintenance.suggestions[0], false);
    assert.equal(allMaintenance.suggestions.length, 6);
    assert.match(allMaintenance.summary, /all KAAMSET service categories/);
    assert.equal(allMaintenance.suggestions.some(item => "relatedRequestId" in item), false);
    assert.throws(
        () => agent.maintenance({ category: "Unlisted service" }),
        /Choose a valid service category/
    );

    window.KAAMSETGetCurrentRole = () => "technician";
    assert.throws(
        () => agent.analyzeComplaint({ description: "pipe leak" }),
        /only available to customer accounts/
    );
});

test("technician job guidance, quotation math, messages, knowledge, and workload are local", () => {
    const { window, setRole } = createEngines("technician");
    const job = {
        requestId: "assigned-1",
        title: "Kitchen pipe leak",
        description: "Water is leaking under the kitchen sink since this morning.",
        category: "Plumber",
        city: "Lahore",
        area: "Model Town",
        preferredDate: "2026-12-20",
        preferredTime: "morning",
        urgency: "medium",
        status: "confirmed"
    };
    const agent = window.KAAMSETTechnicianAgent;
    const analysis = agent.analyzeJob({ job });
    const diagnostics = agent.diagnostics({ job });
    const quote = agent.draftQuotation({
        job,
        labor: 1200,
        materials: 500,
        additionalCharges: 100,
        duration: "2 hours"
    });
    const message = agent.draftMessage({
        purpose: "information_request",
        language: "Roman Urdu",
        job
    });
    const workload = agent.workload({
        jobs: [
            { recordId: "job-1", kind: "job", status: "confirmed", urgency: "high" },
            { recordId: "quote-1", kind: "quotation", status: "pending", urgency: "low" }
        ]
    });
    const knowledge = agent.knowledge({
        specialty: "Plumber",
        question: "Pani leak ho raha hai, kya check karoon?"
    });
    const chat = agent.chat({
        messages: [{ role: "user", content: "Help me prioritize my jobs." }],
        responseLanguage: "English",
        specialty: "Plumber",
        job: null,
        jobs: [{ recordId: "job-chat", kind: "job", title: "Actual pipe repair", status: "confirmed", urgency: "high" }]
    });
    const urduKnowledge = agent.knowledge({
        specialty: "Plumber",
        question: "پانی کے رساؤ کے بارے میں کیا پوچھوں؟"
    });

    assert.match(analysis.summary, /reported information only/);
    assert.ok(analysis.questionsToAsk.length);
    assert.ok(diagnostics.safeInspectionPriorities.length);
    assert.equal(quote.title, "Plumber service quotation");
    assert.ok(!quote.customerMessage.includes("1700"));
    assert.match(message.message, /Masla behtar samajhne/i);
    assert.equal(workload.priorities[0].recordId, "job-1");
    assert.equal(workload.priorities[0].priority, "high");
    assert.match(knowledge.answer, /pani/i);
    assert.ok(knowledge.cautions.some(item => /water near electrical/i.test(item)));
    assert.match(chat.message, /Actual pipe repair/);
    assert.match(urduKnowledge.answer, /پانی/);

    setRole("customer");
    assert.throws(
        () => agent.knowledge({ specialty: "Plumber", question: "leak" }),
        /only available to technician accounts/
    );
    assert.throws(
        () => agent.knowledge({ specialty: "Plumber", question: "leak" }),
        /only available to technician accounts/
    );
});

test("quotation drafts require technician-entered figures", () => {
    const { window } = createEngines("technician");
    const job = {
        requestId: "job-1",
        title: "Outlet issue",
        description: "One outlet does not work.",
        category: "Electrician",
        status: "open"
    };
    assert.throws(
        () => window.KAAMSETTechnicianAgent.draftQuotation({
            job,
            labor: "",
            materials: 100,
            duration: "1 hour"
        }),
        /Enter labor and material amounts yourself/
    );
    assert.throws(
        () => window.KAAMSETTechnicianAgent.draftQuotation({
            job,
            labor: 100,
            materials: 50,
            duration: ""
        }),
        /estimated duration yourself/
    );
});
