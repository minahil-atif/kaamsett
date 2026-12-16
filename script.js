"use strict";

const KAAMSET = {
    categories: [
        "Electrician",
        "Plumber",
        "AC Repair",
        "Carpenter",
        "Painter",
        "Appliance Repair"
    ],
    timeSlots: ["morning", "afternoon", "evening"],
    storageKey: "kaamset.demo.v1",
    sessionKey: "kaamset.demo.session"
};

const AppState = {
    currentUser: null,
    currentPage: "dashboard",
    complaints: [],
    quotations: [],
    bookings: [],
    lastComplaintAnalysis: null,
    lastTechnicianQuoteDraft: null,
    customerAIConversation: [],
    technicianAIConversation: [],
    customerAIBusy: false,
    technicianAIBusy: false
};

window.KAAMSETGetCurrentRole = () => AppState.currentUser?.role || null;
window.KAAMSETGetCurrentUserId = () => AppState.currentUser?.id || null;

function getElement(id) {
    return document.getElementById(id);
}

function getValue(id) {
    return getElement(id)?.value ?? "";
}

function setText(id, value) {
    const element = getElement(id);
    if (element) element.textContent = String(value ?? "");
}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

function getToday() {
    const date = new Date();
    const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return localDate.toISOString().slice(0, 10);
}

function formatDate(value) {
    if (!value) return "Not specified";
    const date = new Date(`${value}T00:00:00`);
    return Number.isNaN(date.getTime())
        ? escapeHTML(value)
        : date.toLocaleDateString("en-PK", { day: "numeric", month: "short", year: "numeric" });
}

function formatCurrency(value) {
    const amount = Number(value);
    return `PKR ${Number.isFinite(amount) ? amount.toLocaleString("en-PK") : "0"}`;
}

function getStatusClass(status) {
    return String(status || "pending").toLowerCase().replace(/[^a-z0-9_-]/g, "-");
}

function getStatusLabel(status) {
    return String(status || "pending").replace(/_/g, " ")
        .replace(/\b\w/g, letter => letter.toUpperCase());
}

function showToast(message, type = "success") {
    const container = getElement("toastContainer");
    if (!container) return;
    const toast = document.createElement("div");
    toast.className = `toast ${type === "error" ? "toast-error" : ""}`;
    toast.textContent = message;
    container.appendChild(toast);
    window.setTimeout(() => toast.remove(), 4500);
}

function makeId() {
    if (window.crypto?.randomUUID) return window.crypto.randomUUID();
    return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function readStore() {
    try {
        const stored = window.localStorage.getItem(KAAMSET.storageKey);
        if (!stored) return { accounts: [], complaints: [], quotations: [], bookings: [], notifications: [] };
        const parsed = JSON.parse(stored);
        if (!parsed || typeof parsed !== "object") throw new Error("Stored browser data is invalid.");
        return {
            accounts: Array.isArray(parsed.accounts) ? parsed.accounts : [],
            complaints: Array.isArray(parsed.complaints) ? parsed.complaints : [],
            quotations: Array.isArray(parsed.quotations) ? parsed.quotations : [],
            bookings: Array.isArray(parsed.bookings) ? parsed.bookings : [],
            notifications: Array.isArray(parsed.notifications) ? parsed.notifications : []
        };
    } catch (error) {
        throw new Error(`Could not read this browser's saved data: ${error.message}`);
    }
}

function writeStore(data) {
    try {
        window.localStorage.setItem(KAAMSET.storageKey, JSON.stringify(data));
    } catch (error) {
        throw new Error(`Could not save service data in this browser: ${error.message}`);
    }
}

function readSessionId() {
    try {
        return window.sessionStorage.getItem(KAAMSET.sessionKey);
    } catch (error) {
        throw new Error(`Could not restore the browser sign-in: ${error.message}`);
    }
}

function writeSessionId(id) {
    try {
        if (id) window.sessionStorage.setItem(KAAMSET.sessionKey, id);
        else window.sessionStorage.removeItem(KAAMSET.sessionKey);
    } catch (error) {
        throw new Error(`Could not save the browser sign-in: ${error.message}`);
    }
}

async function hashPassword(password, salt) {
    if (!window.crypto?.subtle || !window.TextEncoder) {
        throw new Error("Secure password hashing is unavailable in this browser. Open this site through localhost and try again.");
    }
    const bytes = new TextEncoder().encode(`${salt}:${password}`);
    const digest = await window.crypto.subtle.digest("SHA-256", bytes);
    return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

function setAuthFeedback(formName, message = "", type = "error") {
    const feedback = getElement(`${formName}Feedback`);
    if (!feedback) return;
    feedback.textContent = message;
    feedback.classList.toggle("success", type === "success");
    feedback.hidden = !message;
}

function showAuthView(view) {
    const showLogin = view === "login";
    const loginPanel = getElement("loginPanel");
    const signupPanel = getElement("signupPanel");
    const loginButton = getElement("showLoginBtn");
    const signupButton = getElement("showSignupBtn");
    if (loginPanel) loginPanel.hidden = !showLogin;
    if (signupPanel) signupPanel.hidden = showLogin;
    if (loginButton) {
        loginButton.classList.toggle("active", showLogin);
        loginButton.setAttribute("aria-selected", String(showLogin));
    }
    if (signupButton) {
        signupButton.classList.toggle("active", !showLogin);
        signupButton.setAttribute("aria-selected", String(!showLogin));
    }
    setAuthFeedback("login");
    setAuthFeedback("signup");
}

const NotificationManager = {
    knownIds: new Set(),

    add(data, recipientId, message, requestId) {
        data.notifications.push({
            id: makeId(),
            recipient_id: recipientId,
            request_id: requestId,
            message,
            created_at: new Date().toISOString(),
            read_at: null
        });
    },

    getForCurrentUser() {
        if (!AppState.currentUser) return [];
        return readStore().notifications
            .filter(notification => notification.recipient_id === AppState.currentUser.id)
            .sort((left, right) => right.created_at.localeCompare(left.created_at));
    },

    render() {
        const list = getElement("notificationsList");
        const count = getElement("notificationCount");
        if (!list || !count) return;
        const notifications = this.getForCurrentUser();
        const unreadCount = notifications.filter(notification => !notification.read_at).length;
        count.textContent = String(unreadCount);
        count.hidden = unreadCount === 0;
        if (!notifications.length) {
            list.innerHTML = `<p class="empty-state">No notifications yet.</p>`;
            return;
        }
        list.innerHTML = notifications.map(notification => `
            <button type="button"
                    class="notification-item${notification.read_at ? "" : " unread"}"
                    data-mark-notification="${escapeHTML(notification.id)}">
                <strong>${escapeHTML(notification.message)}</strong>
                <small>${new Date(notification.created_at).toLocaleString()}</small>
            </button>
        `).join("");
    },

    markRead(notificationId) {
        const data = readStore();
        const notification = data.notifications.find(item =>
            item.id === notificationId && item.recipient_id === AppState.currentUser?.id);
        if (!notification || notification.read_at) return;
        notification.read_at = new Date().toISOString();
        writeStore(data);
        this.render();
    },

    markAllRead() {
        if (!AppState.currentUser) return;
        const data = readStore();
        const now = new Date().toISOString();
        data.notifications
            .filter(notification => notification.recipient_id === AppState.currentUser.id && !notification.read_at)
            .forEach(notification => { notification.read_at = now; });
        writeStore(data);
        this.render();
    },

    announceUnread() {
        const notifications = this.getForCurrentUser();
        this.knownIds = new Set(notifications.map(notification => notification.id));
        const unread = notifications.filter(notification => !notification.read_at);
        if (unread.length) {
            showToast(unread.length === 1
                ? unread[0].message
                : `You have ${unread.length} new notifications. Open Notifications to review them.`);
        }
    },

    announceNew() {
        const notifications = this.getForCurrentUser();
        const unread = notifications.filter(notification =>
            !notification.read_at && !this.knownIds.has(notification.id));
        this.knownIds = new Set(notifications.map(notification => notification.id));
        if (unread.length) showToast(unread[0].message);
    }
};

const AuthManager = {
    async signup({ name, email, password, city, role, specialty }) {
        const normalizedEmail = email.trim().toLowerCase();
        if (!name.trim() || !normalizedEmail || !password || !city.trim()) {
            throw new Error("Please complete all required account fields.");
        }
        if (password.length < 8) throw new Error("Password must contain at least 8 characters.");
        if (!["customer", "technician"].includes(role)) throw new Error("Choose a valid account type.");
        if (role === "technician" && !KAAMSET.categories.includes(specialty)) {
            throw new Error("Choose your service specialty.");
        }

        const data = readStore();
        if (data.accounts.some(account => account.email === normalizedEmail)) {
            throw new Error("An account with this email already exists. Sign in instead.");
        }

        const salt = makeId();
        const account = {
            id: makeId(),
            fullName: name.trim(),
            email: normalizedEmail,
            passwordSalt: salt,
            passwordHash: await hashPassword(password, salt),
            city: city.trim(),
            role,
            specialty: role === "technician" ? specialty : ""
        };
        data.accounts.push(account);
        if (account.role === "technician") {
            data.complaints
                .filter(request => request.status === "open" &&
                    request.category === account.specialty &&
                    request.city.toLowerCase() === account.city.toLowerCase())
                .forEach(request => NotificationManager.add(
                    data,
                    account.id,
                    `Open matching request in ${request.city}: ${request.title}`,
                    request.id
                ));
        }
        writeStore(data);
        writeSessionId(account.id);
        this.setCurrentUser(account);
    },

    async login({ email, password }) {
        const normalizedEmail = email.trim().toLowerCase();
        if (!normalizedEmail || !password) throw new Error("Enter your email and password.");
        const data = readStore();
        const account = data.accounts.find(item => item.email === normalizedEmail);
        if (!account || await hashPassword(password, account.passwordSalt) !== account.passwordHash) {
            throw new Error("The email or password does not match an account in this browser.");
        }
        writeSessionId(account.id);
        this.setCurrentUser(account);
    },

    init() {
        const sessionId = readSessionId();
        const account = readStore().accounts.find(item => item.id === sessionId);
        if (account) this.setCurrentUser(account);
        else {
            writeSessionId("");
            this.updateUI();
        }
    },

    setCurrentUser(account) {
        if (AppState.currentUser?.id !== account.id) {
            AppState.customerAIConversation = [];
            AppState.technicianAIConversation = [];
            AppState.lastTechnicianQuoteDraft = null;
            resetAIWorkspace();
        }
        AppState.currentUser = {
            id: account.id,
            fullName: account.fullName,
            email: account.email,
            city: account.city,
            role: account.role,
            specialty: account.specialty || ""
        };
        this.updateUI();
    },

    updateTechnicianSpecialty(specialty) {
        if (AppState.currentUser?.role !== "technician") {
            throw new Error("Only technician accounts can change this specialty.");
        }
        if (!KAAMSET.categories.includes(specialty)) throw new Error("Choose a valid service specialty.");
        const data = readStore();
        const account = data.accounts.find(item => item.id === AppState.currentUser.id);
        if (!account) throw new Error("The technician account was not found in this browser.");
        account.specialty = specialty;
        writeStore(data);
        this.setCurrentUser(account);
        showToast("Your service specialty has been updated.");
        refreshWorkspace();
    },

    logout() {
        writeSessionId("");
        AppState.currentUser = null;
        AppState.customerAIConversation = [];
        AppState.technicianAIConversation = [];
        AppState.lastTechnicianQuoteDraft = null;
        resetAIWorkspace();
        this.updateUI();
        showAuthView("login");
        NavigationManager.navigate("dashboard");
        refreshWorkspace();
    },

    updateUI() {
        const user = AppState.currentUser;
        const status = getElement("authStatus");
        const authMember = getElement("authMember");
        const logoutButton = getElement("logoutBtn");
        const specialty = getElement("technicianSpecialty");
        if (status) {
            status.textContent = user
                ? `Signed in as ${user.fullName} (${user.role}).`
                : "Sign in or create an account to continue.";
        }
        if (authMember) authMember.hidden = !user;
        if (logoutButton) logoutButton.hidden = !user;
        setText("memberName", user?.fullName || "");
        setText("memberGreeting", user
            ? user.role === "technician" ? `${user.specialty} · ${user.city}` : "Customer account"
            : "");
        if (specialty && user?.role === "technician") specialty.value = user.specialty;
        const complaintCity = getElement("complaintCity");
        if (complaintCity && user?.role === "customer" && !complaintCity.value) {
            complaintCity.value = user.city;
        }

        document.querySelectorAll("[data-guest-only]")
            .forEach(element => { element.hidden = Boolean(user); });
        document.querySelectorAll("[data-auth-required]")
            .forEach(element => { element.hidden = !user; });
        document.querySelectorAll("[data-customer-only]")
            .forEach(element => { element.hidden = user?.role !== "customer"; });
        document.querySelectorAll("[data-technician-only]")
            .forEach(element => { element.hidden = user?.role !== "technician"; });
        document.querySelectorAll("[data-guest-or-technician]")
            .forEach(element => { element.hidden = user?.role === "customer"; });
    }
};

const NavigationManager = {
    init() {
        document.querySelectorAll("[data-page]").forEach(button => {
            button.addEventListener("click", () => this.navigate(button.dataset.page));
        });
    },

    navigate(page) {
        const target = getElement(`${page}-page`);
        if (!target) {
            console.error("Page not found:", page);
            return;
        }
        const user = AppState.currentUser;
        if (target.hasAttribute("data-auth-required") && !user) {
            showToast("Create an account or sign in to continue.", "error");
            return;
        }
        if (target.hasAttribute("data-customer-only") && user?.role !== "customer") {
            showToast("This page is available to customer accounts.", "error");
            return;
        }
        if (target.hasAttribute("data-technician-only") && user?.role !== "technician") {
            showToast("This page is available to technician accounts.", "error");
            return;
        }

        AppState.currentPage = page;
        document.querySelectorAll(".page-section").forEach(section => {
            section.classList.remove("active");
            section.classList.add("hidden");
        });
        target.classList.remove("hidden");
        target.classList.add("active");
        document.querySelectorAll(".nav-item[data-page]").forEach(button => {
            button.classList.toggle("active", button.dataset.page === page);
        });
        const headings = {
            dashboard: "Dashboard",
            "customer-ai": "AI Customer Assistant",
            "technician-ai": "AI Technician Copilot",
            classifier: "My Complaints",
            matching: "Offers for Your Requests",
            booking: "Quotations & Booking"
        };
        setText("pageHeading", headings[page] || "KAAMSET");
        if (page === "booking") populateServiceSelects();
        window.scrollTo({ top: 0, behavior: "smooth" });
    }
};

const BrowserStore = {
    loadWorkspace() {
        const user = AppState.currentUser;
        if (!user) {
            AppState.complaints = [];
            AppState.quotations = [];
            AppState.bookings = [];
            return;
        }
        const data = readStore();
        if (user.role === "customer") {
            AppState.complaints = data.complaints.filter(item => item.customer_id === user.id);
            const requestIds = new Set(AppState.complaints.map(item => item.id));
            AppState.quotations = data.quotations.filter(item => requestIds.has(item.request_id));
            AppState.bookings = data.bookings.filter(item => item.customer_id === user.id);
            return;
        }

        const ownQuotes = data.quotations.filter(item => item.technician_id === user.id);
        const quoteRequestIds = new Set(ownQuotes.map(item => item.request_id));
        AppState.complaints = data.complaints.filter(item =>
            (item.status === "open" &&
                item.category === user.specialty &&
                item.city.toLowerCase() === user.city.toLowerCase()) ||
            quoteRequestIds.has(item.id)
        );
        AppState.quotations = ownQuotes;
        AppState.bookings = data.bookings.filter(item => item.technician_id === user.id);
    },

    saveCollection(name, records) {
        const data = readStore();
        data[name] = records;
        writeStore(data);
    }
};

const ComplaintManager = {
    create(formData, analysis = null) {
        const user = AppState.currentUser;
        if (user?.role !== "customer") throw new Error("Sign in with a customer account to submit a complaint.");
        const requiredValues = [
            formData.description, formData.category, formData.city, formData.neighborhood,
            formData.address, formData.date, formData.timeSlot
        ];
        if (requiredValues.some(value => !String(value || "").trim())) {
            throw new Error("Please complete all complaint fields.");
        }
        if (!KAAMSET.categories.includes(formData.category)) throw new Error("Choose a valid service category.");
        if (formData.date < getToday()) throw new Error("Please select today or a future date.");

        const validatedAnalysis = analysis?.sourceDescription === formData.description.trim()
            ? analysis.result
            : null;
        const request = {
            id: makeId(),
            customer_id: user.id,
            title: formData.title.trim() || validatedAnalysis?.title ||
                formData.description.trim().slice(0, 100),
            description: formData.description.trim(),
            category: formData.category,
            ai_predicted_category: validatedAnalysis?.category || null,
            ai_confidence_score: null,
            ai_urgency_level: validatedAnalysis?.urgency || "unassessed",
            ai_analysis: validatedAnalysis ? {
                engine: validatedAnalysis.engine || "rule-based-local",
                categorySource: validatedAnalysis.categorySource,
                safetyWarnings: validatedAnalysis.safetyWarnings,
                language: validatedAnalysis.language,
                problem: validatedAnalysis.problem,
                summary: validatedAnalysis.summary,
                needsClarification: validatedAnalysis.needsClarification,
                clarificationQuestions: validatedAnalysis.clarificationQuestions,
                possibleCauses: validatedAnalysis.possibleCauses,
                safeNextSteps: validatedAnalysis.safeNextSteps,
                professionalRequired: validatedAnalysis.professionalRequired
            } : null,
            city: formData.city.trim(),
            neighborhood_area: formData.neighborhood.trim(),
            exact_address: formData.address.trim(),
            preferred_date: formData.date,
            preferred_time_slot: formData.timeSlot,
            status: "open",
            created_at: new Date().toISOString()
        };
        const data = readStore();
        data.complaints.push(request);
        data.accounts
            .filter(account => account.role === "technician" &&
                account.specialty === request.category &&
                account.city.toLowerCase() === request.city.toLowerCase())
            .forEach(account => NotificationManager.add(
                data,
                account.id,
                `New ${request.category} request in ${request.city}: ${request.title}`,
                request.id
            ));
        writeStore(data);
        showToast("Your request is now visible to matching technicians in this browser.");
        refreshWorkspace();
        this.showClassification(request);
    },

    showClassification(request) {
        const result = getElement("classificationResult");
        if (!result) return;
        result.hidden = false;
        if (!request.ai_analysis) {
            result.innerHTML = `
                <div class="result-card">
                    <h3>Request saved</h3>
                    <p><strong>Selected category:</strong> ${escapeHTML(request.category)}</p>
                    <p>Rule-based complaint analysis was not run for this request.</p>
                </div>`;
            return;
        }
        const analysis = request.ai_analysis;
        result.innerHTML = `
            <div class="result-card">
                <h3>${analysis.engine === "rule-based-local" ? "Rule-based complaint analysis" : "Saved complaint review"}</h3>
                <p><strong>Suggested category:</strong> ${escapeHTML(request.ai_predicted_category || "not classified")}</p>
                <p><strong>Urgency:</strong> ${escapeHTML(request.ai_urgency_level)}</p>
                <p><strong>Problem understood:</strong> ${escapeHTML(analysis.problem)}</p>
                <p>${escapeHTML(analysis.summary)}</p>
                ${analysis.clarificationQuestions.length
                    ? `<h4>Questions to clarify</h4><ul>${analysis.clarificationQuestions.map(item => `<li>${escapeHTML(item)}</li>`).join("")}</ul>`
                    : ""}
                ${Array.isArray(analysis.safetyWarnings) && analysis.safetyWarnings.length
                    ? `<h4>Safety alerts</h4><ul>${analysis.safetyWarnings.map(item => `<li>${escapeHTML(item)}</li>`).join("")}</ul>`
                    : ""}
                ${analysis.possibleCauses?.length
                    ? `<h4>Possible causes (not confirmed)</h4><ul>${analysis.possibleCauses.map(item => `<li>${escapeHTML(item)}</li>`).join("")}</ul>`
                    : ""}
                ${analysis.safeNextSteps.length
                    ? `<h4>Safe next steps</h4><ul>${analysis.safeNextSteps.map(item => `<li>${escapeHTML(item)}</li>`).join("")}</ul>`
                    : ""}
                <p><strong>Professional assistance:</strong> ${analysis.professionalRequired ? "Recommended" : "Not identified as necessary from the supplied details"}</p>
                <small>${analysis.engine === "rule-based-local"
                    ? "This uses built-in keywords and rules; it is not generative AI or a confirmed diagnosis."
                    : "The source of this saved review is not recorded; verify it independently."}</small>
            </div>`;
    }
};

const TechnicianManager = {
    getMatchingRequests() {
        const user = AppState.currentUser;
        return AppState.complaints.filter(request =>
            request.status === "open" &&
            request.category === user?.specialty &&
            request.city.toLowerCase() === user?.city.toLowerCase());
    },

    getDashboardRequests() {
        const user = AppState.currentUser;
        const acceptedRequestIds = new Set(AppState.quotations
            .filter(quote => quote.offer_status === "accepted")
            .map(quote => quote.request_id));
        return AppState.complaints.filter(request =>
            (request.status === "open" &&
                request.category === user?.specialty &&
                request.city.toLowerCase() === user?.city.toLowerCase()) ||
            (request.status === "in_progress" && acceptedRequestIds.has(request.id))
        );
    },

    renderRequests() {
        const list = getElement("technicianRequestsList");
        if (!list) return;
        const user = AppState.currentUser;
        if (!user?.specialty) {
            list.innerHTML = `<p class="empty-state">Choose your service specialty to see matching requests.</p>`;
            return;
        }
        const requests = this.getMatchingRequests();
        if (!requests.length) {
            list.innerHTML = `<p class="empty-state">No open ${escapeHTML(user.specialty)} requests in ${escapeHTML(user.city)} right now.</p>`;
            return;
        }
        list.innerHTML = requests.map(request => {
            const quote = AppState.quotations.find(item => item.request_id === request.id);
            return `
                <article class="complaint-card technician-request-card">
                    <div class="technician-request-summary">
                        <h3>${escapeHTML(request.title)}</h3>
                        <p>${escapeHTML(request.description)}</p>
                        <div class="card-details">
                            <span>Category: ${escapeHTML(request.category)}</span>
                            <span>City: ${escapeHTML(request.city)}</span>
                            <span>Area: ${escapeHTML(request.neighborhood_area)}</span>
                            <span>Date: ${formatDate(request.preferred_date)}</span>
                            <span>Preferred time: ${escapeHTML(request.preferred_time_slot)}</span>
                            <span>Urgency: ${escapeHTML(request.ai_urgency_level)}</span>
                        </div>
                    </div>
                    ${quote ? `<p>Your offer: ${formatCurrency(quote.total)} · ${escapeHTML(getStatusLabel(quote.offer_status))}</p>` : ""}
                    <form class="offer-form" data-technician-quote-form data-request-id="${escapeHTML(request.id)}">
                        <div class="offer-form-grid">
                            <div class="form-group"><label>Labor price (PKR)<input name="labor" type="number" min="0" max="9999999999.99" step="0.01" value="${quote ? escapeHTML(quote.labor) : ""}" required></label></div>
                            <div class="form-group"><label>Materials price (PKR)<input name="material" type="number" min="0" max="9999999999.99" step="0.01" value="${quote ? escapeHTML(quote.material) : "0"}" required></label></div>
                            <div class="form-group"><label>Additional service charges (PKR)<input name="additionalCharges" type="number" min="0" max="9999999999.99" step="0.01" value="${quote ? escapeHTML(quote.additional_charges || 0) : "0"}" required></label></div>
                            <div class="form-group"><label>Estimated duration<input name="estimatedDuration" type="text" maxlength="100" value="${quote ? escapeHTML(quote.estimated_duration || "") : ""}" placeholder="e.g. 2–3 hours"></label></div>
                            <div class="form-group"><label>Available date<input name="availableDate" type="date" min="${getToday()}" value="${quote ? escapeHTML(quote.available_date) : ""}" required></label></div>
                            <div class="form-group"><label>Available time<select name="availableTime" required>
                                <option value="">Select a time slot</option>
                                ${KAAMSET.timeSlots.map(slot => `<option value="${slot}" ${quote?.available_time === slot ? "selected" : ""}>${getStatusLabel(slot)}</option>`).join("")}
                            </select></label></div>
                            <div class="form-group"><label>Service area<input name="serviceArea" maxlength="100" value="${quote ? escapeHTML(quote.service_area) : escapeHTML(request.neighborhood_area)}" required></label></div>
                            <div class="form-group"><label>Requirements<textarea name="requirements" rows="2" maxlength="500" required>${quote ? escapeHTML(quote.requirements) : ""}</textarea></label></div>
                            <div class="form-group offer-form-wide"><label>Message (optional)<textarea name="message" rows="2" maxlength="500">${quote ? escapeHTML(quote.message || "") : ""}</textarea></label></div>
                        </div>
                        <button type="submit" class="primary-btn">${quote ? "Update offer" : "Send offer"}</button>
                    </form>
                </article>`;
        }).join("");
    },

    renderCustomerOffers() {
        const container = getElement("techniciansList");
        if (!container) return;
        const search = getValue("technicianSearch").trim().toLowerCase();
        const category = getValue("technicianCategory");
        const offers = AppState.quotations.filter(quote => {
            const request = AppState.complaints.find(item => item.id === quote.request_id);
            const account = readStore().accounts.find(item => item.id === quote.technician_id);
            return request && account &&
                (!category || category === "All Categories" || request.category === category) &&
                [account.fullName, account.city, account.specialty, quote.service_area]
                    .some(value => String(value || "").toLowerCase().includes(search));
        });
        if (!offers.length) {
            container.innerHTML = `<p class="empty-state">No technicians have responded to your requests yet. Their details appear here only after they send an offer.</p>`;
            return;
        }
        container.innerHTML = offers.map(quote => {
            const account = readStore().accounts.find(item => item.id === quote.technician_id);
            const request = AppState.complaints.find(item => item.id === quote.request_id);
            return `
                <article class="technician-card">
                    <div class="card-header">
                        <h3>${escapeHTML(account.fullName)}</h3>
                        <span class="status-badge">${escapeHTML(getStatusLabel(quote.offer_status))}</span>
                    </div>
                    <p>${escapeHTML(account.specialty)} · ${escapeHTML(account.city)}</p>
                    <div class="card-details">
                        <span>For: ${escapeHTML(request.title)}</span>
                        <span>Labor: ${formatCurrency(quote.labor)}</span>
                        <span>Materials: ${formatCurrency(quote.material)}</span>
                        ${quote.additional_charges ? `<span>Additional charges: ${formatCurrency(quote.additional_charges)}</span>` : ""}
                        <span>Total: ${formatCurrency(quote.total)}</span>
                        ${quote.estimated_duration ? `<span>Estimated duration: ${escapeHTML(quote.estimated_duration)}</span>` : ""}
                        <span>Available: ${formatDate(quote.available_date)} · ${escapeHTML(getStatusLabel(quote.available_time))}</span>
                        <span>Service area: ${escapeHTML(quote.service_area)}</span>
                        <span>Requirements: ${escapeHTML(quote.requirements)}</span>
                    </div>
                    ${quote.message ? `<p>${escapeHTML(quote.message)}</p>` : ""}
                    ${quote.offer_status === "offered" && request.status === "open" ? `
                        <button type="button" class="primary-btn offer-accept-btn" data-accept-quote="${escapeHTML(quote.id)}">Accept this offer</button>
                    ` : ""}
                </article>`;
        }).join("");
    },

    renderTechnicianQuotes() {
        const list = getElement("technicianQuotesList");
        if (!list) return;
        const quotes = AppState.quotations;
        if (!quotes.length) {
            list.innerHTML = `<p class="empty-state">Offers you send and their status will appear here.</p>`;
            return;
        }
        list.innerHTML = quotes.map(quote => {
            const request = AppState.complaints.find(item => item.id === quote.request_id);
            return `<article class="technician-offer-card">
                <div class="offer-card-heading"><div><h5>${escapeHTML(request?.title || "Customer request")}</h5>
                <p>${escapeHTML(request?.city || "")}</p></div>
                <span class="offer-status status-${getStatusClass(quote.offer_status)}">${escapeHTML(getStatusLabel(quote.offer_status))}</span></div>
                <div class="offer-details">
                    <span><strong>Total</strong>${formatCurrency(quote.total)}</span>
                    <span><strong>Labor</strong>${formatCurrency(quote.labor)}</span>
                    <span><strong>Materials</strong>${formatCurrency(quote.material)}</span>
                    ${quote.additional_charges ? `<span><strong>Additional charges</strong>${formatCurrency(quote.additional_charges)}</span>` : ""}
                    ${quote.estimated_duration ? `<span><strong>Estimated duration</strong>${escapeHTML(quote.estimated_duration)}</span>` : ""}
                    <span><strong>Available</strong>${formatDate(quote.available_date)} · ${escapeHTML(getStatusLabel(quote.available_time))}</span>
                    <span><strong>Service area</strong>${escapeHTML(quote.service_area)}</span>
                    <span><strong>Requirements</strong>${escapeHTML(quote.requirements)}</span>
                </div>
                ${request && request.status !== "open" ? `<p>Service address: ${escapeHTML(request.exact_address)}</p>` : ""}
            </article>`;
        }).join("");
    }
};

const QuotationManager = {
    createOffer(requestId, formData) {
        const user = AppState.currentUser;
        if (user?.role !== "technician") throw new Error("Only technician accounts can send offers.");
        const request = TechnicianManager.getMatchingRequests().find(item => item.id === requestId);
        if (!request) throw new Error("This request is not open for your category and city.");

        const labor = Number(formData.labor);
        const material = Number(formData.material);
        const additionalCharges = Number(formData.additionalCharges || 0);
        const estimatedDuration = String(formData.estimatedDuration || "").trim();
        const serviceArea = String(formData.serviceArea || "").trim();
        const requirements = String(formData.requirements || "").trim();
        const message = String(formData.message || "").trim();
        if (String(formData.labor).trim() === "" || String(formData.material).trim() === "" ||
            !Number.isFinite(labor) || !Number.isFinite(material) || !Number.isFinite(additionalCharges) ||
            labor < 0 || material < 0 || additionalCharges < 0 ||
            labor > 9999999999.99 || material > 9999999999.99 || additionalCharges > 9999999999.99) {
            throw new Error("Enter valid labor, material, and additional service charges.");
        }
        if ([labor, material, additionalCharges].some(value => Math.round(value * 100) / 100 !== value)) {
            throw new Error("Prices can have at most two decimal places.");
        }
        if (!formData.availableDate || formData.availableDate < getToday() ||
            !KAAMSET.timeSlots.includes(formData.availableTime) ||
            !serviceArea || serviceArea.length > 100 ||
            !requirements || requirements.length > 500 || message.length > 500 ||
            estimatedDuration.length > 100) {
            throw new Error("Enter valid availability, service area, and requirements.");
        }

        const data = readStore();
        const storedRequest = data.complaints.find(item =>
            item.id === requestId &&
            item.status === "open" &&
            item.category === user.specialty &&
            item.city.toLowerCase() === user.city.toLowerCase());
        if (!storedRequest) throw new Error("This request is no longer open for your category and city.");
        const existing = data.quotations.find(item =>
            item.request_id === requestId && item.technician_id === user.id);
        if (existing && existing.offer_status !== "offered") {
            throw new Error("This request has already been resolved.");
        }
        const details = {
            labor,
            material,
            additional_charges: additionalCharges,
            estimated_duration: estimatedDuration,
            total: Math.round((labor + material + additionalCharges) * 100) / 100,
            offer_status: "offered",
            available_date: formData.availableDate,
            available_time: formData.availableTime,
            service_area: serviceArea,
            requirements,
            message,
            updated_at: new Date().toISOString()
        };
        if (existing) Object.assign(existing, details);
        else data.quotations.push({
            id: makeId(),
            request_id: requestId,
            technician_id: user.id,
            created_at: new Date().toISOString(),
            ...details
        });
        const customer = data.accounts.find(account => account.id === storedRequest.customer_id);
        if (customer) {
            NotificationManager.add(
                data,
                customer.id,
                `${user.fullName} sent an offer for your request: ${storedRequest.title}`,
                storedRequest.id
            );
        }
        writeStore(data);
        showToast("Your offer is available to the customer.");
        refreshWorkspace();
    },

    accept(quoteId) {
        const user = AppState.currentUser;
        if (user?.role !== "customer") throw new Error("Only customers can accept an offer.");
        const data = readStore();
        const quote = data.quotations.find(item => item.id === quoteId);
        const request = data.complaints.find(item =>
            item.id === quote?.request_id && item.customer_id === user.id);
        if (!quote || !request) throw new Error("This offer does not belong to your request.");
        if (quote.offer_status !== "offered" || request.status !== "open") {
            throw new Error("This offer is no longer available.");
        }
        data.quotations.filter(item => item.request_id === request.id && item.offer_status === "offered")
            .forEach(item => { item.offer_status = item.id === quote.id ? "accepted" : "not_selected"; });
        request.status = "in_progress";
        const technician = data.accounts.find(account => account.id === quote.technician_id);
        if (technician) {
            NotificationManager.add(
                data,
                technician.id,
                `${user.fullName} accepted your offer for: ${request.title}`,
                request.id
            );
        }
        writeStore(data);
        showToast("Offer accepted. You can now request a booking.");
        refreshWorkspace();
    }
};

const BookingManager = {
    create(formData) {
        const user = AppState.currentUser;
        if (user?.role !== "customer") throw new Error("Only customers can create bookings.");
        if (!formData.complaintId || !formData.quoteId || !formData.date) {
            throw new Error("Complete all booking fields.");
        }
        if (formData.date < getToday()) throw new Error("Choose today or a future date.");
        const data = readStore();
        const request = data.complaints.find(item =>
            item.id === formData.complaintId && item.customer_id === user.id);
        const quote = data.quotations.find(item =>
            item.id === formData.quoteId &&
            item.request_id === formData.complaintId &&
            item.offer_status === "accepted");
        if (!request || !quote) throw new Error("Accept an offer for this request before booking.");
        if (data.bookings.some(booking => booking.request_id === request.id)) {
            throw new Error("A booking already exists for this request.");
        }
        data.bookings.push({
            id: makeId(),
            request_id: request.id,
            customer_id: user.id,
            technician_id: quote.technician_id,
            scheduled_date: formData.date,
            status: "pending",
            created_at: new Date().toISOString()
        });
        const technician = data.accounts.find(account => account.id === quote.technician_id);
        if (technician) {
            NotificationManager.add(
                data,
                technician.id,
                `${user.fullName} requested a booking for: ${request.title}`,
                request.id
            );
        }
        writeStore(data);
        showToast("Booking request sent to the technician.");
        refreshWorkspace();
    },

    updateStatus(bookingId, status) {
        if (AppState.currentUser?.role !== "technician") {
            throw new Error("Only technicians can update booking status.");
        }
        const data = readStore();
        const booking = data.bookings.find(item =>
            item.id === bookingId && item.technician_id === AppState.currentUser.id);
        if (!booking) throw new Error("This booking was not found for your technician account.");
        if (!((booking.status === "pending" && status === "confirmed") ||
            (booking.status === "confirmed" && status === "completed"))) {
            throw new Error("This booking cannot transition to that status.");
        }
        booking.status = status;
        const customer = data.accounts.find(account => account.id === booking.customer_id);
        const request = data.complaints.find(item => item.id === booking.request_id);
        if (customer) {
            NotificationManager.add(
                data,
                customer.id,
                `${AppState.currentUser.fullName} ${status} your booking for: ${request?.title || "your service request"}`,
                booking.request_id
            );
        }
        writeStore(data);
        showToast(`Booking marked ${getStatusLabel(status).toLowerCase()}.`);
        refreshWorkspace();
    }
};

const ComplaintRenderer = {
    render() {
        const list = getElement("complaintsList");
        if (!list) return;
        if (!AppState.complaints.length) {
            list.innerHTML = `<p class="empty-state">No complaints submitted yet. Use the form above to add your first request.</p>`;
            return;
        }
        list.innerHTML = AppState.complaints.map(complaint => `
            <article class="complaint-card customer-complaint-card">
                <div class="card-header">
                    <h3>${escapeHTML(complaint.title)}</h3>
                    <span class="status-badge status-${getStatusClass(complaint.status)}">${escapeHTML(getStatusLabel(complaint.status))}</span>
                </div>
                <p>${escapeHTML(complaint.description)}</p>
                <div class="card-details">
                    <span>Category: ${escapeHTML(complaint.category)}</span>
                    ${complaint.ai_predicted_category
                        ? `<span>Suggested category: ${escapeHTML(complaint.ai_predicted_category)}</span>`
                        : `<span>Category suggestion: not available</span>`}
                    ${complaint.ai_urgency_level !== "unassessed"
                        ? `<span>Recorded urgency: ${escapeHTML(complaint.ai_urgency_level)}</span>`
                        : ""}
                    <span>City: ${escapeHTML(complaint.city)}</span>
                    <span>Area: ${escapeHTML(complaint.neighborhood_area)}</span>
                    <span>Date: ${formatDate(complaint.preferred_date)}</span>
                    <span>Time: ${escapeHTML(getStatusLabel(complaint.preferred_time_slot))}</span>
                    ${complaint.status !== "open" ? `<span>Address: ${escapeHTML(complaint.exact_address)}</span>` : ""}
                </div>
                ${this.renderCustomerOffers(complaint)}
            </article>
        `).join("");
    },

    renderCustomerOffers(complaint) {
        const quotes = AppState.quotations.filter(quote => quote.request_id === complaint.id);
        if (!quotes.length) {
            return `<section class="complaint-offers"><h4>Technician offers</h4><p class="offer-waiting">Waiting for a matching technician to respond.</p></section>`;
        }
        return `
            <section class="complaint-offers">
                <h4>Technician offers <span>${quotes.length}</span></h4>
                <div class="offer-list">
                    ${quotes.map(quote => {
                        const technician = readStore().accounts.find(account => account.id === quote.technician_id);
                        return `
                            <article class="offer-card">
                                <div class="offer-card-heading">
                                    <div><h5>${escapeHTML(technician?.fullName || "Technician")}</h5>
                                        <p>${escapeHTML(technician?.specialty || "")} · ${escapeHTML(technician?.city || "")}</p>
                                    </div>
                                    <span class="offer-status status-${getStatusClass(quote.offer_status)}">${escapeHTML(getStatusLabel(quote.offer_status))}</span>
                                </div>
                                <div class="offer-details">
                                    <span><strong>Labor</strong>${formatCurrency(quote.labor)}</span>
                                    <span><strong>Materials</strong>${formatCurrency(quote.material)}</span>
                                    ${quote.additional_charges ? `<span><strong>Additional charges</strong>${formatCurrency(quote.additional_charges)}</span>` : ""}
                                    <span><strong>Total</strong>${formatCurrency(quote.total)}</span>
                                    ${quote.estimated_duration ? `<span><strong>Estimated duration</strong>${escapeHTML(quote.estimated_duration)}</span>` : ""}
                                    <span><strong>Available</strong>${formatDate(quote.available_date)} · ${escapeHTML(getStatusLabel(quote.available_time))}</span>
                                    <span><strong>Service area</strong>${escapeHTML(quote.service_area)}</span>
                                    <span><strong>Requirements</strong>${escapeHTML(quote.requirements)}</span>
                                </div>
                                ${quote.message ? `<p>${escapeHTML(quote.message)}</p>` : ""}
                                ${quote.offer_status === "offered" && complaint.status === "open" ? `
                                    <button type="button" class="primary-btn offer-accept-btn" data-accept-quote="${escapeHTML(quote.id)}">Accept this offer</button>
                                ` : ""}
                            </article>`;
                    }).join("")}
                </div>
            </section>`;
    }
};

function renderDashboard() {
    const user = AppState.currentUser;
    const activeRequests = user?.role === "technician"
        ? TechnicianManager.getDashboardRequests()
        : AppState.complaints;
    setText("dashboardActivityHeading", user?.role === "technician"
        ? "Recent Matching Requests"
        : "Recent Complaints");
    const completedRequestIds = new Set(AppState.bookings
        .filter(booking => booking.status === "completed")
        .map(booking => booking.request_id));
    setText("totalComplaints", activeRequests.length);
    setText("totalComplaintsHelp", user?.role === "technician"
        ? "Matching requests and accepted jobs"
        : "All submitted requests");
    setText("pendingComplaintsLabel", user?.role === "technician"
        ? "PENDING PROJECTS"
        : "PENDING REQUESTS");
    setText("pendingComplaintsHelp", user?.role === "technician"
        ? "Open requests and jobs not completed"
        : "Awaiting service");
    setText("pendingComplaints", activeRequests.filter(item =>
        ["open", "in_progress"].includes(item.status) &&
        !completedRequestIds.has(item.id)).length);
    setText("totalBookings", AppState.bookings.length);
    setText("completedBookings", AppState.bookings.filter(item => item.status === "completed").length);

    const list = getElement("dashboardComplaintsList");
    if (!list) return;
    if (!user) {
        list.innerHTML = `<p class="empty-state">Sign in to view your service activity.</p>`;
        return;
    }
    if (user.role === "technician") {
        const matches = TechnicianManager.getDashboardRequests();
        list.innerHTML = matches.length
            ? matches.slice(0, 5).map(request => `<div class="list-item">
                <div class="list-item-header"><strong>${escapeHTML(request.title)}</strong>
                <span class="status-badge">${escapeHTML(getStatusLabel(request.status))}</span></div>
                <p>Category: ${escapeHTML(request.category)}</p>
                <p>${escapeHTML(request.city)} · ${escapeHTML(request.neighborhood_area)}</p>
            </div>`).join("")
            : `<p class="empty-state">Matching customer requests appear here when available.</p>`;
        return;
    }
    if (!activeRequests.length) {
        list.innerHTML = `<p class="empty-state">No complaints submitted yet.</p>`;
        return;
    }
    list.innerHTML = activeRequests.slice(0, 5).map(request => `
        <div class="list-item">
            <div class="list-item-header"><strong>${escapeHTML(request.title)}</strong>
                <span class="status-badge status-${getStatusClass(request.status)}">${escapeHTML(getStatusLabel(request.status))}</span>
            </div>
            <p>Category: ${escapeHTML(request.category)}</p><p>City: ${escapeHTML(request.city)}</p>
            <small>${formatDate(request.created_at.slice(0, 10))}</small>
        </div>`).join("");
}

function renderQuotations() {
    const container = getElement("quotationsList");
    if (!container) return;
    const quotes = AppState.quotations;
    if (!quotes.length) {
        container.innerHTML = `<p class="empty-state">No offers yet.</p>`;
        return;
    }
    container.innerHTML = quotes.map(quote => {
        const request = AppState.complaints.find(item => item.id === quote.request_id);
        const account = readStore().accounts.find(item => item.id === quote.technician_id);
        return `<div class="list-item">
            <div class="list-item-header"><strong>${escapeHTML(account?.fullName || "Technician offer")}</strong>
                <span class="status-badge">${escapeHTML(getStatusLabel(quote.offer_status))}</span></div>
            <p>Request: ${escapeHTML(request?.title || "Service request")}</p>
            <p>Labor: ${formatCurrency(quote.labor)} · Materials: ${formatCurrency(quote.material)} · Additional charges: ${formatCurrency(quote.additional_charges || 0)} · Total: ${formatCurrency(quote.total)}</p>
            ${quote.estimated_duration ? `<p>Estimated duration: ${escapeHTML(quote.estimated_duration)}</p>` : ""}
            <p>Available ${formatDate(quote.available_date)} (${escapeHTML(getStatusLabel(quote.available_time))})</p>
            <p>Service area: ${escapeHTML(quote.service_area)} · Requirements: ${escapeHTML(quote.requirements)}</p>
        </div>`;
    }).join("");
}

function renderBookings() {
    const container = getElement("bookingsList");
    if (!container) return;
    const bookings = AppState.bookings;
    if (!bookings.length) {
        container.innerHTML = `<p class="empty-state">No bookings yet.</p>`;
        return;
    }
    const data = readStore();
    container.innerHTML = bookings.map(booking => {
        const request = data.complaints.find(item => item.id === booking.request_id);
        const technician = data.accounts.find(item => item.id === booking.technician_id);
        const customer = data.accounts.find(item => item.id === booking.customer_id);
        return `<div class="list-item">
            <div class="list-item-header"><strong>${escapeHTML(request?.title || "Service booking")}</strong>
                <span class="status-badge">${escapeHTML(getStatusLabel(booking.status))}</span></div>
            <p>${AppState.currentUser?.role === "technician"
                ? `Customer: ${escapeHTML(customer?.fullName || "Customer")}`
                : `Technician: ${escapeHTML(technician?.fullName || "Technician")}`}</p>
            <p>Date: ${formatDate(booking.scheduled_date)}</p>
            ${AppState.currentUser?.role === "technician" && booking.status === "pending"
                ? `<button type="button" class="primary-btn" data-booking-status="${escapeHTML(booking.id)}" data-next-status="confirmed">Confirm booking</button>`
                : ""}
            ${AppState.currentUser?.role === "technician" && booking.status === "confirmed"
                ? `<button type="button" class="primary-btn" data-booking-status="${escapeHTML(booking.id)}" data-next-status="completed">Mark completed</button>`
                : ""}
        </div>`;
    }).join("");
}

function fillSelect(select, placeholder, options) {
    if (!select || select.tagName !== "SELECT") return;
    const currentValue = select.value;
    select.innerHTML = `<option value="">${escapeHTML(placeholder)}</option>` +
        options.map(option => `<option value="${escapeHTML(option.value)}">${escapeHTML(option.label)}</option>`).join("");
    if (options.some(option => option.value === currentValue)) select.value = currentValue;
}

function populateServiceSelects() {
    const user = AppState.currentUser;
    const quoteSelect = getElement("quoteComplaintId");
    const bookingRequestSelect = getElement("bookingComplaintId");
    const bookingQuoteSelect = getElement("bookingTechnicianId");
    if (!user) {
        fillSelect(quoteSelect, "Select a matching open request", []);
        fillSelect(bookingRequestSelect, "Select a request with an accepted offer", []);
        fillSelect(bookingQuoteSelect, "Select accepted offer", []);
        return;
    }
    const technicianRequests = TechnicianManager.getMatchingRequests();
    fillSelect(quoteSelect, "Select a matching open request",
        user.role === "technician"
            ? technicianRequests.map(request => ({ value: request.id, label: request.title }))
            : []);

    const customerRequests = AppState.complaints.filter(request => request.customer_id === user.id);
    const bookedIds = new Set(AppState.bookings.map(booking => booking.request_id));
    const acceptedQuotes = user.role === "customer"
        ? AppState.quotations.filter(quote => quote.offer_status === "accepted" &&
            !bookedIds.has(quote.request_id))
        : [];
    const acceptedRequestIds = new Set(acceptedQuotes.map(quote => quote.request_id));
    const bookableRequests = customerRequests.filter(request => acceptedRequestIds.has(request.id));
    fillSelect(bookingRequestSelect, "Select a request with an accepted offer",
        bookableRequests.map(request => ({ value: request.id, label: request.title })));
    const selectedRequest = getValue("bookingComplaintId");
    fillSelect(bookingQuoteSelect, "Select accepted offer",
        acceptedQuotes.filter(quote => quote.request_id === selectedRequest).map(quote => {
            const account = readStore().accounts.find(item => item.id === quote.technician_id);
            return {
                value: quote.id,
                label: `${account?.fullName || "Technician"} · ${formatCurrency(quote.total)}`
            };
        }));
}

function populateAIRequestSelects() {
    const customer = AppState.currentUser?.role === "customer";
    const customerOptions = customer
        ? AppState.complaints.map(request => ({ value: request.id, label: request.title }))
        : [];
    fillSelect(getElement("customerAiRecommendationRequest"), "Select a request", customerOptions);
    fillSelect(getElement("customerAiQuoteRequest"), "Select a request", customerOptions);

    const assigned = getTechnicianAssignedRequests();
    const assignedOptions = assigned.map(request => ({ value: request.id, label: request.title }));
    fillSelect(getElement("technicianAiJobSelect"), "Select an assigned job", assignedOptions);
    fillSelect(getElement("technicianAiMessageJob"), "Select an assigned job", assignedOptions);
    fillSelect(getElement("technicianAiChatJob"), "No specific job", assignedOptions);
    const openRequests = AppState.currentUser?.role === "technician"
        ? TechnicianManager.getMatchingRequests()
        : [];
    fillSelect(getElement("technicianAiQuoteRequest"), "Select a matching open request",
        openRequests.map(request => ({ value: request.id, label: request.title })));
}

function getTechnicianAssignedRequests() {
    const user = AppState.currentUser;
    if (user?.role !== "technician") return [];
    const acceptedIds = new Set(AppState.quotations
        .filter(quote => quote.technician_id === user.id && quote.offer_status === "accepted")
        .map(quote => quote.request_id));
    AppState.bookings
        .filter(booking => booking.technician_id === user.id)
        .forEach(booking => acceptedIds.add(booking.request_id));
    return AppState.complaints.filter(request => acceptedIds.has(request.id));
}

function getTechnicianWorkRecords() {
    const user = AppState.currentUser;
    if (user?.role !== "technician") return [];
    const records = [];
    getTechnicianAssignedRequests().forEach(request => {
        const booking = AppState.bookings.find(item =>
            item.technician_id === user.id && item.request_id === request.id);
        records.push({
            recordId: booking?.id || request.id,
            kind: "job",
            title: request.title,
            category: request.category,
            status: booking?.status || "accepted offer",
            urgency: request.ai_urgency_level || "unassessed",
            relevantDate: booking?.scheduled_date || request.preferred_date || ""
        });
    });
    AppState.quotations
        .filter(quote => quote.technician_id === user.id && quote.offer_status === "offered")
        .forEach(quote => {
            const request = AppState.complaints.find(item => item.id === quote.request_id);
            if (!request) return;
            records.push({
                recordId: quote.id,
                kind: "quotation",
                title: request.title,
                category: request.category,
                status: "pending",
                urgency: request.ai_urgency_level || "unassessed",
                relevantDate: quote.available_date || ""
            });
        });
    return records;
}

function getTechnicianJobContext(request) {
    const user = AppState.currentUser;
    if (user?.role !== "technician" ||
        !getTechnicianAssignedRequests().some(item => item.id === request?.id)) {
        throw new Error("This job is not assigned to your technician account.");
    }
    const booking = AppState.bookings.find(item =>
        item.technician_id === user.id && item.request_id === request.id);
    return {
        requestId: request.id,
        title: request.title,
        description: request.description,
        category: request.category,
        city: request.city,
        area: request.neighborhood_area,
        status: request.status,
        urgency: request.ai_urgency_level || "unassessed",
        preferredDate: request.preferred_date || "",
        preferredTime: request.preferred_time_slot || "",
        bookingStatus: booking?.status || "",
        scheduledDate: booking?.scheduled_date || ""
    };
}

function setAIFeedback(id, message, type = "error") {
    const feedback = getElement(id);
    if (!feedback) return;
    feedback.textContent = message;
    feedback.classList.toggle("success", type === "success");
    feedback.classList.toggle("has-error", Boolean(message) && type !== "success");
    feedback.hidden = !message;
}

function clearAIResult(container) {
    if (!container) return;
    container.replaceChildren();
    container.hidden = false;
    container.classList.remove("has-error", "success");
}

function setAIResultMessage(container, message, isError = false) {
    clearAIResult(container);
    if (!container) return;
    const notice = document.createElement("p");
    notice.className = isError ? "ai-result-error" : "empty-state";
    notice.textContent = message;
    container.appendChild(notice);
}

function resetAIWorkspace() {
    AppState.lastComplaintAnalysis = null;
    const defaultMessages = {
        customerAiAnalysisResult: "Your local rule-based complaint analysis will appear here.",
        customerAiRecommendationResult: "Actual submitted offers will be ranked after you select a request.",
        customerAiQuoteResult: "Your actual quotations will be compared here.",
        customerAiMaintenanceResult: "Choose a service category to see general preventive maintenance tips.",
        technicianAiJobAnalysisResult: "Select an assigned job to review its reported symptoms.",
        technicianAiDiagnosticsResult: "Safe inspection priorities will appear after analysis.",
        technicianAiQuoteResult: "The local assistant uses only the prices and duration you enter.",
        technicianAiMessageResult: "Your message draft will appear here.",
        technicianAiWorkloadResult: "Your available work records will be summarized here.",
        technicianAiKnowledgeResult: "Ask a trade question to receive safe educational guidance.",
        classificationResult: "Run a local, rule-based complaint analysis."
    };
    Object.entries(defaultMessages).forEach(([id, message]) => {
        setAIResultMessage(getElement(id), message);
    });
    [
        "customerAiAnalysisForm",
        "customerAiRecommendationForm",
        "customerAiQuoteForm",
        "technicianAiQuoteForm",
        "technicianAiMessageForm",
        "technicianAiKnowledgeForm"
    ].forEach(id => getElement(id)?.reset());
    renderAIConversation(
        "customerAIConversation",
        "customerAiChatMessages",
        "Welcome. Ask about a repair issue, quotation, or booking. For immediate danger, contact local emergency services."
    );
    renderAIConversation(
        "technicianAIConversation",
        "technicianAiChatMessages",
        "Welcome to Technician Copilot. Choose a job context if relevant, then ask a question."
    );
}

function addAIText(parent, tagName, text) {
    const element = document.createElement(tagName);
    element.textContent = text;
    parent.appendChild(element);
    return element;
}

function addAIList(parent, heading, values) {
    if (!values?.length) return;
    addAIText(parent, "h4", heading);
    const list = document.createElement("ul");
    values.forEach(value => addAIText(list, "li", value));
    parent.appendChild(list);
}

function startAIResult(container, heading) {
    clearAIResult(container);
    const card = document.createElement("article");
    card.className = "ai-result-card";
    addAIText(card, "h3", heading);
    container?.appendChild(card);
    return card;
}

function renderComplaintAnalysis(container, analysis) {
    const card = startAIResult(container, analysis.title);
    addAIText(card, "p", `Language: ${analysis.language}`);
    const categoryLabel = analysis.category || "Not classified; choose a category";
    const categoryMatchLabel = analysis.categorySource === "user-selected"
        ? "selected by you"
        : analysis.category
            ? `${analysis.matchStrength} local keyword match`
            : "no confident keyword match";
    addAIText(card, "p", `Suggested category: ${categoryLabel} (${categoryMatchLabel}) · Urgency: ${analysis.urgency}`);
    addAIText(card, "p", analysis.problem);
    addAIText(card, "p", analysis.summary);
    addAIList(card, "Safety alerts", analysis.safetyWarnings);
    addAIList(card, "Possible causes (not a diagnosis)", analysis.possibleCauses);
    addAIList(card, "Questions to clarify", analysis.clarificationQuestions);
    addAIList(card, "Safe next steps", analysis.safeNextSteps);
    addAIText(card, "p", analysis.professionalRequired
        ? "Professional assistance is recommended."
        : "No predefined urgent phrase matched; this does not rule out danger.");
    if (analysis.needsClarification) addAIText(card, "p", "More information would improve this assessment.");
    addAIText(card, "small", "This is a local keyword-based assessment, not a confirmed diagnosis or emergency advice.");
}

function renderAILocalStatus(id, label) {
    const status = getElement(id);
    if (!status) return;
    status.textContent = `${label} uses built-in rules and local browser data only. It makes no external API calls.`;
    status.classList.add("is-local");
}

function renderAIConversation(conversationKey, containerId, emptyMessage) {
    const messages = getElement(containerId);
    if (!messages) return;
    messages.replaceChildren();
    const conversation = AppState[conversationKey];
    if (!conversation.length) {
        addAIText(messages, "p", emptyMessage);
        messages.lastElementChild.className = "empty-state";
        return;
    }
    conversation.forEach(message => {
        const bubble = document.createElement("article");
        bubble.className = `ai-message ai-message-${message.role}`;
        addAIText(bubble, "strong", message.role === "user" ? "You" : message.agentName);
        addAIText(bubble, "p", message.content);
        if (message.role === "assistant" && message.result) {
            addAIList(bubble, "Possible causes (not a diagnosis)", message.result.possibleCauses);
            addAIList(bubble, "Questions to clarify", message.result.clarificationQuestions);
            addAIList(bubble, "Safe next steps", message.result.safeNextSteps);
            if (message.result.professionalRequired) {
                addAIText(bubble, "small", "A qualified professional should assess this issue.");
            }
        }
        messages.appendChild(bubble);
    });
    messages.scrollTop = messages.scrollHeight;
}

function getAIComplaintContext(request) {
    return {
        requestId: request.id,
        title: request.title,
        description: request.description || "",
        category: request.category || "",
        city: request.city || "",
        area: request.neighborhood_area || "",
        preferredDate: request.preferred_date || "",
        preferredTime: request.preferred_time_slot || ""
    };
}

function getCustomerAIContext() {
    const user = AppState.currentUser;
    if (user?.role !== "customer") throw new Error("Customer records are only available to customer accounts.");
    const data = readStore();
    const requestIds = new Set(AppState.complaints.map(request => request.id));
    return {
        requests: AppState.complaints.slice(0, 15).map(request => ({
            requestId: request.id,
            title: request.title,
            category: request.category,
            city: request.city,
            status: request.status,
            urgency: request.ai_urgency_level || "unassessed"
        })),
        quotations: AppState.quotations
            .filter(quote => requestIds.has(quote.request_id))
            .slice(0, 20)
            .map(quote => ({
                quoteId: quote.id,
                requestId: quote.request_id,
                technicianName: data.accounts.find(account => account.id === quote.technician_id)?.fullName || "Technician",
                total: Number(quote.total),
                offerStatus: quote.offer_status,
                availableDate: quote.available_date,
                availableTime: quote.available_time
            })),
        bookings: AppState.bookings.slice(0, 20).map(booking => ({
            bookingId: booking.id,
            requestId: booking.request_id,
            title: AppState.complaints.find(request => request.id === booking.request_id)?.title || "Service booking",
            status: booking.status,
            scheduledDate: booking.scheduled_date || "",
            technicianName: data.accounts.find(account => account.id === booking.technician_id)?.fullName || ""
        }))
    };
}

function renderAIRecommendations(container, response, candidates) {
    const card = startAIResult(container, "Technician recommendations");
    addAIText(card, "p", response.note);
    response.recommendations.forEach(recommendation => {
        const candidate = candidates.find(item => item.quoteId === recommendation.quoteId);
        if (!candidate) return;
        const section = document.createElement("section");
        section.className = "ai-recommendation";
        addAIText(section, "h4", `${candidate.technicianName} · ${candidate.specialty}`);
        addAIText(section, "p", recommendation.reason);
        addAIText(section, "p", `Relative fit: ${recommendation.fitScore}/100 · Quoted total: ${formatCurrency(candidate.total)}`);
        addAIText(section, "p", `Available: ${formatDate(candidate.availableDate)} · ${getStatusLabel(candidate.availableTime)} · ${candidate.serviceArea}`);
        addAIList(section, "Strengths from supplied data", recommendation.strengths);
        addAIList(section, "Trade-offs / missing details", recommendation.tradeoffs);
        card.appendChild(section);
    });
    addAIText(card, "small", "This is a rule-based relative fit ranking of real offers, not a quality guarantee. Ratings are not available in the current app data.");
}

function renderAIQuoteComparison(container, response, quotations) {
    const card = startAIResult(container, "Quotation comparison");
    addAIText(card, "p", response.summary);
    const showAmount = value => value !== null && value !== undefined && Number.isFinite(Number(value))
        ? formatCurrency(Number(value))
        : "Not supplied";
    response.quoteComparisons.forEach(comparison => {
        const quote = quotations.find(item => item.quoteId === comparison.quoteId);
        if (!quote) return;
        const section = document.createElement("section");
        section.className = "ai-recommendation";
        addAIText(section, "h4", `${quote.technicianName} · ${formatCurrency(quote.total)}`);
        addAIText(section, "p", comparison.summary);
        addAIText(section, "p",
            `Labor: ${showAmount(quote.labor)} · Materials: ${showAmount(quote.materials)} · Additional charges: ${showAmount(quote.additionalCharges)}`);
        if (quote.estimatedDuration) addAIText(section, "p", `Estimated duration: ${quote.estimatedDuration}`);
        addAIText(section, "p", `Available: ${formatDate(quote.availableDate)} · ${getStatusLabel(quote.availableTime)} · Area: ${quote.serviceArea}`);
        addAIList(section, "Advantages in this offer", comparison.advantages);
        addAIList(section, "Considerations", comparison.considerations);
        card.appendChild(section);
    });
    addAIList(card, "Questions to ask", response.questionsToAsk);
    addAIText(card, "small", "No market averages or ratings are inferred. Duration is shown only when the technician supplied it.");
}

function renderAIMaintenance(container, response) {
    const card = startAIResult(container, "Preventive maintenance tips");
    addAIText(card, "p", response.summary);
    response.suggestions.forEach(suggestion => {
        const section = document.createElement("section");
        section.className = "ai-recommendation";
        addAIText(section, "h4", suggestion.topic);
        addAIText(section, "p", suggestion.advice);
        addAIText(section, "small", suggestion.reason);
        card.appendChild(section);
    });
    addAIText(card, "p", response.caveat);
}

function renderTechnicianJobAnalysis(container, result, heading) {
    const card = startAIResult(container, heading);
    addAIText(card, "p", result.summary);
    addAIList(card, "Customer-reported symptoms", result.reportedSymptoms);
    addAIList(card, "Information still needed", result.missingInformation);
    addAIList(card, "Questions to ask the customer", result.questionsToAsk);
    addAIList(card, "Possible causes (not confirmed)", result.possibleCauses);
    addAIList(card, "Safe inspection priorities", result.safeInspectionPriorities);
    if (result.specialistRequired) {
        addAIText(card, "p", "Specialist assistance may be needed.");
    }
}

function renderTechnicianQuoteDraft(container, draft, amounts) {
    const card = startAIResult(container, draft.title);
    addAIText(card, "p", draft.serviceDescription);
    const list = document.createElement("ul");
    addAIText(list, "li", `Labor: ${formatCurrency(amounts.labor)}`);
    addAIText(list, "li", `Materials: ${formatCurrency(amounts.materials)}`);
    addAIText(list, "li", `Additional service charges: ${formatCurrency(amounts.additionalCharges)}`);
    addAIText(list, "li", `Total (calculated by KAAMSET): ${formatCurrency(
        Math.round((amounts.labor + amounts.materials + amounts.additionalCharges) * 100) / 100
    )}`);
    addAIText(list, "li", `Estimated duration (provided by technician): ${amounts.duration}`);
    card.appendChild(list);
    addAIText(card, "h4", "Customer message");
    addAIText(card, "p", draft.customerMessage);
    addAIText(card, "small", "Prices and duration above are your inputs; the local assistant does not set them.");
}

function renderTechnicianMessage(container, draft) {
    const card = startAIResult(container, draft.subject);
    addAIText(card, "p", draft.message);
    const copyButton = document.createElement("button");
    copyButton.type = "button";
    copyButton.className = "secondary-btn";
    copyButton.dataset.copyAiMessage = "technicianAiMessageResult";
    copyButton.textContent = "Copy message";
    card.appendChild(copyButton);
}

function renderTechnicianWorkload(container, result, jobs) {
    const card = startAIResult(container, "Workload summary");
    addAIText(card, "p", result.summary);
    result.priorities.forEach(item => {
        const job = jobs.find(record => record.recordId === item.recordId);
        if (!job) return;
        const section = document.createElement("section");
        section.className = "ai-recommendation";
        addAIText(section, "h4", `${job.kind === "quotation" ? "Pending quotation" : "Assigned job"}: ${job.title}`);
        addAIText(section, "p", `Priority: ${item.priority.toUpperCase()} · Status: ${getStatusLabel(job.status)}`);
        addAIText(section, "p", item.reason);
        card.appendChild(section);
    });
}

function renderTechnicianKnowledge(container, result) {
    const card = startAIResult(container, "Technician trade guidance");
    addAIText(card, "p", result.answer);
    addAIList(card, "Safety and uncertainty cautions", result.cautions);
    if (result.professionalRequired) addAIText(card, "p", "Follow qualified professional procedures for this task.");
    addAIText(card, "small", "Educational information only; follow professional training and applicable safety standards.");
}

function refreshWorkspace() {
    try {
        BrowserStore.loadWorkspace();
        NotificationManager.render();
        ComplaintRenderer.render();
        TechnicianManager.renderRequests();
        TechnicianManager.renderCustomerOffers();
        TechnicianManager.renderTechnicianQuotes();
        renderQuotations();
        renderBookings();
        renderDashboard();
        populateServiceSelects();
        populateAIRequestSelects();
    } catch (error) {
        console.error("Could not load service data:", error);
        showToast(error.message || "Could not load service data.", "error");
    }
}

function initializeEvents() {
    const quoteAvailableDate = getElement("quoteAvailableDate");
    const bookingDate = getElement("bookingDate");
    if (quoteAvailableDate) quoteAvailableDate.min = getToday();
    if (bookingDate) bookingDate.min = getToday();
    const roleSelect = getElement("signupRole");
    const specialtyGroup = getElement("signupSpecialtyGroup");
    const specialtySelect = getElement("signupSpecialty");
    const updateSignupSpecialty = () => {
        const isTechnician = roleSelect?.value === "technician";
        if (specialtyGroup) specialtyGroup.hidden = !isTechnician;
        if (specialtySelect) specialtySelect.required = Boolean(isTechnician);
    };
    roleSelect?.addEventListener("change", updateSignupSpecialty);
    updateSignupSpecialty();

    getElement("showLoginBtn")?.addEventListener("click", () => showAuthView("login"));
    getElement("showSignupBtn")?.addEventListener("click", () => showAuthView("signup"));
    getElement("signupForm")?.addEventListener("submit", async event => {
        event.preventDefault();
        const form = event.currentTarget;
        const button = form.querySelector('[type="submit"]');
        button.disabled = true;
        setAuthFeedback("signup");
        try {
            await AuthManager.signup({
                name: getValue("signupName"),
                email: getValue("signupEmail"),
                password: getValue("signupPassword"),
                city: getValue("signupCity"),
                role: getValue("signupRole"),
                specialty: getValue("signupSpecialty")
            });
            form.reset();
            updateSignupSpecialty();
            refreshWorkspace();
            NavigationManager.navigate(AppState.currentUser.role === "customer" ? "classifier" : "dashboard");
            NotificationManager.announceUnread();
            showToast("Account created.");
        } catch (error) {
            setAuthFeedback("signup", error.message || "Could not create the account.");
        } finally {
            button.disabled = false;
        }
    });

    getElement("notificationToggle")?.addEventListener("click", () => {
        const panel = getElement("notificationsPanel");
        const toggle = getElement("notificationToggle");
        if (!panel || !toggle) return;
        panel.hidden = !panel.hidden;
        toggle.setAttribute("aria-expanded", String(!panel.hidden));
    });

    getElement("notificationsList")?.addEventListener("click", event => {
        const notification = event.target.closest("[data-mark-notification]");
        if (notification) NotificationManager.markRead(notification.dataset.markNotification);
    });

    getElement("markAllNotificationsRead")?.addEventListener("click", () => {
        NotificationManager.markAllRead();
    });

    getElement("loginForm")?.addEventListener("submit", async event => {
        event.preventDefault();
        const form = event.currentTarget;
        const button = form.querySelector('[type="submit"]');
        button.disabled = true;
        setAuthFeedback("login");
        try {
            await AuthManager.login({
                email: getValue("loginEmail"),
                password: getValue("loginPassword")
            });
            form.reset();
            refreshWorkspace();
            NavigationManager.navigate(AppState.currentUser.role === "customer" ? "classifier" : "dashboard");
            NotificationManager.announceUnread();
            showToast("Signed in.");
        } catch (error) {
            setAuthFeedback("login", error.message || "Could not sign in.");
        } finally {
            button.disabled = false;
        }
    });

    getElement("logoutBtn")?.addEventListener("click", () => {
        try {
            AuthManager.logout();
            showToast("You have been signed out.");
        } catch (error) {
            showToast(error.message || "Unable to sign out.", "error");
        }
    });

    getElement("technicianSpecialtyForm")?.addEventListener("submit", event => {
        event.preventDefault();
        try {
            AuthManager.updateTechnicianSpecialty(getValue("technicianSpecialty"));
        } catch (error) {
            showToast(error.message || "Could not update specialty.", "error");
        }
    });

    getElement("complaintForm")?.addEventListener("submit", event => {
        event.preventDefault();
        const form = event.currentTarget;
        const button = form.querySelector('[type="submit"]');
        button.disabled = true;
        try {
            ComplaintManager.create({
                title: getValue("complaintTitle"),
                description: getValue("complaintDescription"),
                category: getValue("complaintCategory"),
                city: getValue("complaintCity"),
                neighborhood: getValue("complaintNeighborhood"),
                address: getValue("complaintAddress"),
                date: getValue("complaintDate"),
                timeSlot: getValue("complaintTimeSlot")
            }, AppState.lastComplaintAnalysis);
            AppState.lastComplaintAnalysis = null;
            form.reset();
            if (AppState.currentUser) getElement("complaintCity").value = AppState.currentUser.city;
        } catch (error) {
            showToast(error.message || "Could not submit the request.", "error");
        } finally {
            button.disabled = false;
        }
    });

    getElement("technicianRequestsList")?.addEventListener("submit", event => {
        const form = event.target.closest("[data-technician-quote-form]");
        if (!form) return;
        event.preventDefault();
        const button = form.querySelector('[type="submit"]');
        button.disabled = true;
        const formData = new FormData(form);
        try {
            QuotationManager.createOffer(form.dataset.requestId, {
                labor: formData.get("labor"),
                material: formData.get("material"),
                additionalCharges: formData.get("additionalCharges"),
                estimatedDuration: formData.get("estimatedDuration"),
                availableDate: formData.get("availableDate"),
                availableTime: formData.get("availableTime"),
                serviceArea: formData.get("serviceArea"),
                requirements: formData.get("requirements"),
                message: formData.get("message")
            });
        } catch (error) {
            showToast(error.message || "Could not send this offer.", "error");
        } finally {
            button.disabled = false;
        }
    });

    document.addEventListener("click", event => {
        const acceptButton = event.target.closest("[data-accept-quote]");
        if (acceptButton) {
            acceptButton.disabled = true;
            try {
                QuotationManager.accept(acceptButton.dataset.acceptQuote);
            } catch (error) {
                showToast(error.message || "Could not accept this offer.", "error");
                acceptButton.disabled = false;
            }
            return;
        }
        const statusButton = event.target.closest("[data-booking-status]");
        if (statusButton) {
            statusButton.disabled = true;
            try {
                BookingManager.updateStatus(statusButton.dataset.bookingStatus, statusButton.dataset.nextStatus);
            } catch (error) {
                showToast(error.message || "Could not update this booking.", "error");
                statusButton.disabled = false;
            }
        }
    });

    getElement("quotationForm")?.addEventListener("submit", event => {
        event.preventDefault();
        const form = event.currentTarget;
        const button = form.querySelector('[type="submit"]');
        button.disabled = true;
        try {
            QuotationManager.createOffer(getValue("quoteComplaintId"), {
                labor: getValue("quoteLabor"),
                material: getValue("quoteMaterial"),
                additionalCharges: getValue("quoteAdditionalCharges"),
                estimatedDuration: getValue("quoteEstimatedDuration"),
                availableDate: getValue("quoteAvailableDate"),
                availableTime: getValue("quoteAvailableTime"),
                serviceArea: getValue("quoteServiceArea"),
                requirements: getValue("quoteRequirements"),
                message: getValue("quoteMessage")
            });
            form.reset();
            setText("quotationTotal", "PKR 0");
        } catch (error) {
            showToast(error.message || "Could not send the offer.", "error");
        } finally {
            button.disabled = false;
        }
    });

    const updateQuotationTotal = () => {
        const labor = Math.round((Number(getValue("quoteLabor")) || 0) * 100);
        const material = Math.round((Number(getValue("quoteMaterial")) || 0) * 100);
        const additional = Math.round((Number(getValue("quoteAdditionalCharges")) || 0) * 100);
        setText("quotationTotal", formatCurrency((labor + material + additional) / 100));
    };
    getElement("quoteLabor")?.addEventListener("input", updateQuotationTotal);
    getElement("quoteMaterial")?.addEventListener("input", updateQuotationTotal);
    getElement("quoteAdditionalCharges")?.addEventListener("input", updateQuotationTotal);
    getElement("quoteComplaintId")?.addEventListener("change", () => {
        const request = AppState.complaints.find(item => item.id === getValue("quoteComplaintId"));
        const serviceArea = getElement("quoteServiceArea");
        if (serviceArea && request && !serviceArea.value) {
            serviceArea.value = request.neighborhood_area || request.city;
        }
    });

    getElement("bookingComplaintId")?.addEventListener("change", populateServiceSelects);
    getElement("bookingForm")?.addEventListener("submit", event => {
        event.preventDefault();
        const form = event.currentTarget;
        const button = form.querySelector('[type="submit"]');
        button.disabled = true;
        try {
            BookingManager.create({
                complaintId: getValue("bookingComplaintId"),
                quoteId: getValue("bookingTechnicianId"),
                date: getValue("bookingDate")
            });
            form.reset();
        } catch (error) {
            showToast(error.message || "Could not create the booking.", "error");
        } finally {
            button.disabled = false;
        }
    });

    const filterOffers = () => TechnicianManager.renderCustomerOffers();
    getElement("technicianSearch")?.addEventListener("input", filterOffers);
    getElement("technicianCategory")?.addEventListener("change", filterOffers);

    const analyzeComplaint = async (description, selectedCategory, resultElement) => {
        const analysis = await window.KAAMSETCustomerAgent.analyzeComplaint({
            description: description.trim(),
            selectedCategory
        });
        AppState.lastComplaintAnalysis = { sourceDescription: description.trim(), result: analysis };
        renderComplaintAnalysis(resultElement, analysis);
        return analysis;
    };

    getElement("customerAiAnalysisForm")?.addEventListener("submit", async event => {
        event.preventDefault();
        const form = event.currentTarget;
        const button = form.querySelector('[type="submit"]');
        const description = getValue("customerAiComplaintText").trim();
        button.disabled = true;
        AppState.lastComplaintAnalysis = null;
        const useButton = getElement("useCustomerAiAnalysisBtn");
        if (useButton) useButton.hidden = true;
        setAIResultMessage(getElement("customerAiAnalysisResult"), "Checking local complaint and safety rules…");
        setAIFeedback("customerAiAnalysisFeedback", "");
        try {
            await analyzeComplaint(description, getValue("customerAiComplaintCategory"), getElement("customerAiAnalysisResult"));
            if (useButton) useButton.hidden = false;
        } catch (error) {
            setAIResultMessage(
                getElement("customerAiAnalysisResult"),
                error.message || "Could not analyze this complaint.",
                true
            );
            setAIFeedback("customerAiAnalysisFeedback", error.message || "Could not analyze this complaint.");
        } finally {
            button.disabled = false;
        }
    });

    const invalidateStandaloneAnalysis = () => {
        if (!AppState.lastComplaintAnalysis) return;
        AppState.lastComplaintAnalysis = null;
        const useButton = getElement("useCustomerAiAnalysisBtn");
        if (useButton) useButton.hidden = true;
        setAIResultMessage(getElement("customerAiAnalysisResult"), "The description changed. Run the local analysis again before using it in a request.");
    };
    getElement("customerAiComplaintText")?.addEventListener("input", invalidateStandaloneAnalysis);
    getElement("customerAiComplaintCategory")?.addEventListener("change", invalidateStandaloneAnalysis);

    getElement("useCustomerAiAnalysisBtn")?.addEventListener("click", () => {
        const analysis = AppState.lastComplaintAnalysis;
        if (!analysis) return;
        getElement("complaintDescription").value = analysis.sourceDescription;
        getElement("complaintTitle").value = analysis.result.title;
        getElement("complaintCategory").value = analysis.result.category;
        AppState.lastComplaintAnalysis = analysis;
        NavigationManager.navigate("classifier");
        showToast("The local analysis was copied into the service request. Review the details before submitting.");
    });

    getElement("analyzeComplaintBtn")?.addEventListener("click", async event => {
        const button = event.currentTarget;
        const description = getValue("complaintDescription").trim();
        if (!description) {
            setAIFeedback("complaintAiFeedback", "Describe the issue before running the local analysis.");
            return;
        }
        button.disabled = true;
        setAIResultMessage(getElement("classificationResult"), "Checking local complaint and safety rules…");
        setAIFeedback("complaintAiFeedback", "");
        try {
            await analyzeComplaint(
                description,
                getValue("complaintCategory"),
                getElement("classificationResult")
            );
            getElement("classificationResult").hidden = false;
            if (!getValue("complaintTitle").trim()) {
                getElement("complaintTitle").value = AppState.lastComplaintAnalysis.result.title;
            }
            setAIFeedback("complaintAiFeedback", "Rule-based analysis complete. Review the result before submitting.", "success");
        } catch (error) {
            setAIResultMessage(
                getElement("classificationResult"),
                error.message || "Could not analyze this complaint.",
                true
            );
            setAIFeedback("complaintAiFeedback", error.message || "Could not analyze this complaint.");
        } finally {
            button.disabled = false;
        }
    });

    const invalidateComplaintAnalysis = () => {
        if (!AppState.lastComplaintAnalysis) return;
        AppState.lastComplaintAnalysis = null;
        const result = getElement("classificationResult");
        if (result) {
            result.replaceChildren();
            const notice = document.createElement("p");
            notice.className = "empty-state";
            notice.textContent = "The complaint changed. Run the local analysis again to update its assessment.";
            result.appendChild(notice);
        }
        setAIFeedback("complaintAiFeedback", "The complaint changed. Run the local analysis again to update its assessment.");
    };
    getElement("complaintDescription")?.addEventListener("input", invalidateComplaintAnalysis);
    getElement("complaintCategory")?.addEventListener("change", invalidateComplaintAnalysis);

    getElement("customerAiRecommendationForm")?.addEventListener("submit", async event => {
        event.preventDefault();
        const button = event.currentTarget.querySelector('[type="submit"]');
        const container = getElement("customerAiRecommendationResult");
        button.disabled = true;
        setAIResultMessage(container, "Ranking actual offers with local rules…");
        try {
            const request = AppState.complaints.find(item => item.id === getValue("customerAiRecommendationRequest"));
            if (!request) throw new Error("Select one of your service requests.");
            const data = readStore();
            const quotations = AppState.quotations.filter(quote =>
                quote.request_id === request.id && quote.offer_status === "offered" && request.status === "open");
            const candidates = quotations.map(quote => {
                const technician = data.accounts.find(account =>
                    account.id === quote.technician_id && account.role === "technician");
                if (!technician) return null;
                return {
                    quoteId: quote.id,
                    technicianName: technician.fullName,
                    specialty: technician.specialty,
                    city: technician.city,
                    serviceArea: quote.service_area,
                    total: Number(quote.total),
                    offerStatus: quote.offer_status,
                    availableDate: quote.available_date,
                    availableTime: quote.available_time,
                    completedJobs: data.bookings.filter(booking =>
                        booking.technician_id === technician.id && booking.status === "completed").length,
                    requirements: quote.requirements || "",
                    message: quote.message || ""
                };
            }).filter(Boolean);
            if (!candidates.length) {
                throw new Error("There are no current technician offers for this request to rank. Recommendations will not invent technicians.");
            }
            const payload = {
                complaint: getAIComplaintContext(request),
                candidates
            };
            const result = await window.KAAMSETCustomerAgent.recommendTechnicians(payload);
            renderAIRecommendations(container, result, candidates);
        } catch (error) {
            setAIResultMessage(container, error.message || "Could not recommend technicians.", true);
        } finally {
            button.disabled = false;
        }
    });

    getElement("customerAiQuoteForm")?.addEventListener("submit", async event => {
        event.preventDefault();
        const button = event.currentTarget.querySelector('[type="submit"]');
        const container = getElement("customerAiQuoteResult");
        button.disabled = true;
        setAIResultMessage(container, "Comparing actual quotations locally…");
        try {
            const request = AppState.complaints.find(item => item.id === getValue("customerAiQuoteRequest"));
            if (!request) throw new Error("Select one of your service requests.");
            const data = readStore();
            const quotations = AppState.quotations
                .filter(quote => quote.request_id === request.id &&
                    ["offered", "accepted"].includes(quote.offer_status))
                .map(quote => {
                    const technician = data.accounts.find(account => account.id === quote.technician_id);
                    if (!technician) return null;
                    return {
                        quoteId: quote.id,
                        technicianName: technician.fullName,
                        specialty: technician.specialty,
                        total: Number(quote.total),
                        labor: quote.labor === null || quote.labor === undefined || quote.labor === ""
                            ? null : Number(quote.labor),
                        materials: quote.material === null || quote.material === undefined || quote.material === ""
                            ? null : Number(quote.material),
                        additionalCharges: quote.additional_charges === null ||
                            quote.additional_charges === undefined || quote.additional_charges === ""
                            ? null : Number(quote.additional_charges),
                        estimatedDuration: quote.estimated_duration || "",
                        availableDate: quote.available_date,
                        availableTime: quote.available_time,
                        serviceArea: quote.service_area,
                        requirements: quote.requirements || "",
                        message: quote.message || ""
                    };
                }).filter(Boolean);
            if (quotations.length < 2) {
                throw new Error("At least two actual technician offers are needed for a comparison.");
            }
            const payload = { complaint: getAIComplaintContext(request), quotations };
            const result = await window.KAAMSETCustomerAgent.compareQuotes(payload);
            renderAIQuoteComparison(container, result, quotations);
        } catch (error) {
            setAIResultMessage(container, error.message || "Could not compare quotations.", true);
        } finally {
            button.disabled = false;
        }
    });

    getElement("customerAiMaintenanceCategory")?.addEventListener("change", event => {
        const category = event.currentTarget.value;
        const container = getElement("customerAiMaintenanceResult");
        if (!category) {
            setAIResultMessage(container, "Choose a category to see general preventive maintenance tips.");
            return;
        }
        try {
            const result = window.KAAMSETCustomerAgent.maintenance({ category });
            renderAIMaintenance(container, result);
        } catch (error) {
            setAIResultMessage(container, error.message || "Could not load maintenance tips.", true);
        }
    });

    getElement("customerAiChatForm")?.addEventListener("submit", async event => {
        event.preventDefault();
        if (AppState.customerAIBusy) return;
        const input = getElement("customerAiChatInput");
        const text = input.value.trim();
        if (!text) return;
        const mode = getValue("customerAiChatMode");
        const submitButton = getElement("sendCustomerAiChatBtn");
        const typing = getElement("customerAiTypingIndicator");
        AppState.customerAIBusy = true;
        AppState.customerAIConversation.push({ role: "user", content: text });
        input.value = "";
        renderAIConversation(
            "customerAIConversation",
            "customerAiChatMessages",
            "Welcome. Ask about a repair issue, quotation, or booking. For immediate danger, contact local emergency services."
        );
        typing.hidden = false;
        submitButton.disabled = true;
        try {
            const payload = {
                messages: AppState.customerAIConversation.slice(-11).map(message => ({
                    role: message.role,
                    content: message.content
                })),
                responseLanguage: getValue("customerAiResponseLanguage"),
                context: getCustomerAIContext()
            };
            const agentMethod = mode === "customerTroubleshoot"
                ? "troubleshoot"
                : mode === "customerBookingHelp" ? "bookingHelp" : "chat";
            const result = await window.KAAMSETCustomerAgent[agentMethod](payload);
            AppState.customerAIConversation.push({
                role: "assistant",
                agentName: "KAAMSET Customer Intelligence Assistant",
                content: result.message,
                result
            });
            renderAIConversation(
                "customerAIConversation",
                "customerAiChatMessages",
                "Welcome. Ask about a repair issue, quotation, or booking. For immediate danger, contact local emergency services."
            );
        } catch (error) {
            const errorMessage = document.createElement("p");
            errorMessage.className = "ai-message ai-message-error";
            errorMessage.textContent = error.message || "Could not prepare local guidance.";
            getElement("customerAiChatMessages").appendChild(errorMessage);
            getElement("customerAiChatMessages").scrollTop = getElement("customerAiChatMessages").scrollHeight;
        } finally {
            AppState.customerAIBusy = false;
            typing.hidden = true;
            submitButton.disabled = false;
            input.focus();
        }
    });

    document.querySelectorAll("[data-customer-ai-suggestion]").forEach(suggestion => {
        suggestion.addEventListener("click", () => {
            getElement("customerAiChatInput").value = suggestion.dataset.customerAiSuggestion;
            getElement("customerAiChatInput").focus();
        });
    });

    getElement("clearCustomerAiChatBtn")?.addEventListener("click", () => {
        if (AppState.customerAIBusy) return;
        AppState.customerAIConversation = [];
        renderAIConversation(
            "customerAIConversation",
            "customerAiChatMessages",
            "Welcome. Ask about a repair issue, quotation, or booking. For immediate danger, contact local emergency services."
        );
    });

    getElement("technicianAiAnalyzeJobBtn")?.addEventListener("click", async event => {
        const button = event.currentTarget;
        const container = getElement("technicianAiJobAnalysisResult");
        button.disabled = true;
        setAIResultMessage(container, "Analyzing the selected assigned job…");
        try {
            const request = AppState.complaints.find(item => item.id === getValue("technicianAiJobSelect"));
            if (!request) throw new Error("Select an assigned job.");
            const result = await window.KAAMSETTechnicianAgent.analyzeJob({
                job: getTechnicianJobContext(request)
            });
            renderTechnicianJobAnalysis(container, result, "Reported problem analysis");
        } catch (error) {
            setAIResultMessage(container, error.message || "Could not analyze this job.", true);
        } finally {
            button.disabled = false;
        }
    });

    getElement("technicianAiDiagnosticsBtn")?.addEventListener("click", async event => {
        const button = event.currentTarget;
        const container = getElement("technicianAiDiagnosticsResult");
        button.disabled = true;
        setAIResultMessage(container, "Preparing safe diagnostic considerations…");
        try {
            const request = AppState.complaints.find(item => item.id === getValue("technicianAiJobSelect"));
            if (!request) throw new Error("Select an assigned job.");
            const result = await window.KAAMSETTechnicianAgent.diagnostics({
                job: getTechnicianJobContext(request)
            });
            renderTechnicianJobAnalysis(container, result, "Diagnostic considerations");
        } catch (error) {
            setAIResultMessage(container, error.message || "Could not prepare diagnostic guidance.", true);
        } finally {
            button.disabled = false;
        }
    });

    const updateTechnicianAiQuoteTotal = () => {
        const labor = Number(getValue("technicianAiQuoteLabor")) || 0;
        const materials = Number(getValue("technicianAiQuoteMaterials")) || 0;
        const additional = Number(getValue("technicianAiQuoteAdditional")) || 0;
        const total = Math.round((labor + materials + additional) * 100) / 100;
        setText("technicianAiQuoteTotal", `Calculated total: ${formatCurrency(total)}`);
    };
    ["technicianAiQuoteLabor", "technicianAiQuoteMaterials", "technicianAiQuoteAdditional"]
        .forEach(id => getElement(id)?.addEventListener("input", updateTechnicianAiQuoteTotal));

    getElement("technicianAiQuoteForm")?.addEventListener("submit", async event => {
        event.preventDefault();
        const button = event.currentTarget.querySelector('[type="submit"]');
        const container = getElement("technicianAiQuoteResult");
        button.disabled = true;
        const applyButton = getElement("applyTechnicianAiQuoteBtn");
        if (applyButton) applyButton.hidden = true;
        AppState.lastTechnicianQuoteDraft = null;
        setAIResultMessage(container, "Drafting quotation wording from your inputs…");
        try {
            const request = TechnicianManager.getMatchingRequests()
                .find(item => item.id === getValue("technicianAiQuoteRequest"));
            if (!request) throw new Error("Select a matching open service request.");
            const amounts = {
                labor: Number(getValue("technicianAiQuoteLabor")),
                materials: Number(getValue("technicianAiQuoteMaterials")),
                additionalCharges: Number(getValue("technicianAiQuoteAdditional") || 0),
                duration: getValue("technicianAiQuoteDuration").trim()
            };
            if (Object.values(amounts).slice(0, 3).some(value => !Number.isFinite(value) || value < 0) ||
                !amounts.duration) {
                throw new Error("Enter valid technician-provided amounts and an estimated duration.");
            }
            const result = await window.KAAMSETTechnicianAgent.draftQuotation({
                job: {
                    ...getAIComplaintContext(request),
                    status: request.status,
                    urgency: request.ai_urgency_level || "unassessed"
                },
                ...amounts
            });
            AppState.lastTechnicianQuoteDraft = { requestId: request.id, amounts, result };
            renderTechnicianQuoteDraft(container, result, amounts);
            if (applyButton) applyButton.hidden = false;
        } catch (error) {
            setAIResultMessage(container, error.message || "Could not draft this quotation.", true);
        } finally {
            button.disabled = false;
        }
    });

    getElement("applyTechnicianAiQuoteBtn")?.addEventListener("click", () => {
        const draft = AppState.lastTechnicianQuoteDraft;
        if (!draft || !TechnicianManager.getMatchingRequests().some(item => item.id === draft.requestId)) {
            showToast("This request is no longer open for an offer.", "error");
            return;
        }
        getElement("quoteComplaintId").value = draft.requestId;
        getElement("quoteLabor").value = String(draft.amounts.labor);
        getElement("quoteMaterial").value = String(draft.amounts.materials);
        getElement("quoteAdditionalCharges").value = String(draft.amounts.additionalCharges);
        getElement("quoteEstimatedDuration").value = draft.amounts.duration;
        getElement("quoteRequirements").value = draft.result.serviceDescription;
        getElement("quoteMessage").value = draft.result.customerMessage;
        const request = AppState.complaints.find(item => item.id === draft.requestId);
        if (request) getElement("quoteServiceArea").value = request.neighborhood_area || request.city;
        updateQuotationTotal();
        NavigationManager.navigate("booking");
        showToast("Rule-based wording and your entered figures were copied to the quotation form. Review before sending.");
    });

    getElement("technicianAiMessageForm")?.addEventListener("submit", async event => {
        event.preventDefault();
        const button = event.currentTarget.querySelector('[type="submit"]');
        const container = getElement("technicianAiMessageResult");
        button.disabled = true;
        setAIResultMessage(container, "Drafting customer communication…");
        try {
            const request = getTechnicianAssignedRequests()
                .find(item => item.id === getValue("technicianAiMessageJob"));
            if (!request) throw new Error("Select a job assigned to your technician account.");
            const job = getTechnicianJobContext(request);
            const purpose = getValue("technicianAiMessagePurpose");
            if (purpose === "booking_confirmation" && job.bookingStatus !== "confirmed") {
                throw new Error("A booking-confirmation message requires a booking already marked confirmed.");
            }
            if (purpose === "arrival_notice" && job.bookingStatus !== "confirmed") {
                throw new Error("An arrival notice requires a confirmed booking.");
            }
            if (purpose === "job_completion" && job.bookingStatus !== "completed") {
                throw new Error("A completion message requires a booking marked completed.");
            }
            if (purpose === "quotation_explanation" &&
                !AppState.quotations.some(quote => quote.request_id === request.id)) {
                throw new Error("There is no quotation in your technician account to explain for this job.");
            }
            const result = await window.KAAMSETTechnicianAgent.draftMessage({
                purpose,
                language: getValue("technicianAiMessageLanguage"),
                job,
                context: getValue("technicianAiMessageContext")
            });
            renderTechnicianMessage(container, result);
        } catch (error) {
            setAIResultMessage(container, error.message || "Could not draft this message.", true);
        } finally {
            button.disabled = false;
        }
    });

    getElement("technicianAiWorkloadBtn")?.addEventListener("click", async event => {
        const button = event.currentTarget;
        const container = getElement("technicianAiWorkloadResult");
        button.disabled = true;
        setAIResultMessage(container, "Reviewing assigned jobs and pending quotations…");
        try {
            if (AppState.currentUser?.role !== "technician") {
                throw new Error("Workload intelligence is available only to technician accounts.");
            }
            const records = getTechnicianWorkRecords();
            if (!records.length) throw new Error("No assigned jobs or pending quotations are available in this browser.");
            const result = await window.KAAMSETTechnicianAgent.workload({ jobs: records });
            renderTechnicianWorkload(container, result, records);
        } catch (error) {
            setAIResultMessage(container, error.message || "Could not summarize workload.", true);
        } finally {
            button.disabled = false;
        }
    });

    getElement("technicianAiKnowledgeForm")?.addEventListener("submit", async event => {
        event.preventDefault();
        const button = event.currentTarget.querySelector('[type="submit"]');
        const container = getElement("technicianAiKnowledgeResult");
        button.disabled = true;
        setAIResultMessage(container, "Checking the local trade knowledge base…");
        try {
            const user = AppState.currentUser;
            if (user?.role !== "technician" || !KAAMSET.categories.includes(user.specialty)) {
                throw new Error("A valid technician specialty is required.");
            }
            const result = await window.KAAMSETTechnicianAgent.knowledge({
                specialty: user.specialty,
                question: getValue("technicianAiKnowledgeQuestion").trim()
            });
            renderTechnicianKnowledge(container, result);
        } catch (error) {
            setAIResultMessage(container, error.message || "Could not answer this trade question.", true);
        } finally {
            button.disabled = false;
        }
    });

    getElement("technicianAiChatForm")?.addEventListener("submit", async event => {
        event.preventDefault();
        if (AppState.technicianAIBusy) return;
        const user = AppState.currentUser;
        if (user?.role !== "technician") {
            showToast("Technician Copilot is only available to technicians.", "error");
            return;
        }
        const input = getElement("technicianAiChatInput");
        const text = input.value.trim();
        if (!text) return;
        const submitButton = getElement("sendTechnicianAiChatBtn");
        const typing = getElement("technicianAiTypingIndicator");
        AppState.technicianAIBusy = true;
        AppState.technicianAIConversation.push({ role: "user", content: text });
        input.value = "";
        renderAIConversation(
            "technicianAIConversation",
            "technicianAiChatMessages",
            "Welcome to Technician Copilot. Choose a job context if relevant, then ask a question."
        );
        typing.hidden = false;
        submitButton.disabled = true;
        try {
            const selectedRequest = getTechnicianAssignedRequests()
                .find(item => item.id === getValue("technicianAiChatJob"));
            const payload = {
                messages: AppState.technicianAIConversation.slice(-11).map(message => ({
                    role: message.role,
                    content: message.content
                })),
                responseLanguage: getValue("technicianAiChatLanguage"),
                specialty: user.specialty,
                job: selectedRequest ? getTechnicianJobContext(selectedRequest) : null,
                jobs: getTechnicianWorkRecords()
            };
            const result = await window.KAAMSETTechnicianAgent.chat(payload);
            AppState.technicianAIConversation.push({
                role: "assistant",
                agentName: "KAAMSET Technician Copilot",
                content: result.message,
                result
            });
            renderAIConversation(
                "technicianAIConversation",
                "technicianAiChatMessages",
                "Welcome to Technician Copilot. Choose a job context if relevant, then ask a question."
            );
        } catch (error) {
            const errorMessage = document.createElement("p");
            errorMessage.className = "ai-message ai-message-error";
            errorMessage.textContent = error.message || "Could not prepare technician guidance.";
            getElement("technicianAiChatMessages").appendChild(errorMessage);
            getElement("technicianAiChatMessages").scrollTop = getElement("technicianAiChatMessages").scrollHeight;
        } finally {
            AppState.technicianAIBusy = false;
            typing.hidden = true;
            submitButton.disabled = false;
            input.focus();
        }
    });

    document.querySelectorAll("[data-technician-ai-suggestion]").forEach(suggestion => {
        suggestion.addEventListener("click", () => {
            getElement("technicianAiChatInput").value = suggestion.dataset.technicianAiSuggestion;
            getElement("technicianAiChatInput").focus();
        });
    });

    getElement("clearTechnicianAiChatBtn")?.addEventListener("click", () => {
        if (AppState.technicianAIBusy) return;
        AppState.technicianAIConversation = [];
        renderAIConversation(
            "technicianAIConversation",
            "technicianAiChatMessages",
            "Welcome to Technician Copilot. Choose a job context if relevant, then ask a question."
        );
    });

    document.addEventListener("click", async event => {
        const copyButton = event.target.closest("[data-copy-ai-message]");
        if (!copyButton) return;
        const message = getElement(copyButton.dataset.copyAiMessage)?.querySelector("p")?.textContent;
        if (!message) return;
        try {
            if (!navigator.clipboard?.writeText) throw new Error("Clipboard access is unavailable in this browser.");
            await navigator.clipboard.writeText(message);
            showToast("Message copied.");
        } catch (error) {
            showToast(error.message || "Could not copy the message.", "error");
        }
    });
}

function initializeApp() {
    NavigationManager.init();
    initializeEvents();
    renderAILocalStatus("customerAILocalStatus", "Customer Assistant");
    renderAILocalStatus("technicianAILocalStatus", "Technician Copilot");
    renderAIConversation(
        "customerAIConversation",
        "customerAiChatMessages",
        "Welcome. Ask about a repair issue, quotation, or booking. For immediate danger, contact local emergency services."
    );
    renderAIConversation(
        "technicianAIConversation",
        "technicianAiChatMessages",
        "Welcome to Technician Copilot. Choose a job context if relevant, then ask a question."
    );
    ["complaintDate", "bookingDate", "quoteAvailableDate"].forEach(id => {
        const field = getElement(id);
        if (field) field.min = getToday();
    });
    try {
        AuthManager.init();
        refreshWorkspace();
        if (AppState.currentUser) {
            NotificationManager.announceUnread();
            NavigationManager.navigate(AppState.currentUser.role === "customer" ? "classifier" : "dashboard");
            if (AppState.currentUser.role === "customer") {
                const city = getElement("complaintCity");
                if (city && !city.value) city.value = AppState.currentUser.city;
            }
        }
    } catch (error) {
        console.error("Portal initialization failed:", error);
        showToast(error.message || "Could not start the portal.", "error");
    }
    window.addEventListener("storage", event => {
        if (event.key !== KAAMSET.storageKey || !AppState.currentUser) return;
        refreshWorkspace();
        NotificationManager.announceNew();
    });
}

document.addEventListener("DOMContentLoaded", initializeApp);
