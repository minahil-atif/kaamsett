(function (global) {
    "use strict";

    function requireCustomer() {
        if (global.KAAMSETGetCurrentRole?.() !== "customer") {
            throw new Error("The customer assistant is only available to customer accounts.");
        }
    }

    function analyzeComplaint(payload) {
        requireCustomer();
        const analysis = global.KAAMSETClassifier.analyzeComplaint(
            String(payload?.description || "").trim(),
            payload?.selectedCategory || ""
        );
        return {
            ...analysis,
            engine: "rule-based-local"
        };
    }

    function respond(payload, mode) {
        requireCustomer();
        return global.KAAMSETResponseEngine.analyzeConversation(payload, mode);
    }

    global.KAAMSETCustomerAgent = Object.freeze({
        analyzeComplaint,
        chat: payload => respond(payload, "customerChat"),
        troubleshoot: payload => respond(payload, "customerTroubleshoot"),
        bookingHelp: payload => respond(payload, "customerBookingHelp"),
        recommendTechnicians: payload => {
            requireCustomer();
            return global.KAAMSETResponseEngine.recommendTechnicians(payload);
        },
        compareQuotes: payload => {
            requireCustomer();
            return global.KAAMSETResponseEngine.compareQuotes(payload);
        },
        maintenance: payload => {
            requireCustomer();
            return global.KAAMSETResponseEngine.maintenance(payload);
        }
    });
})(window);
