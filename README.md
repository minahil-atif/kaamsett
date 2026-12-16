# KAAMSET AI

KAAMSET is a browser-only home-services preview. Accounts, requests, offers, and bookings are saved in the current browser and are not shared across browsers or devices. The Supabase SQL drafts remain unused and are not required to run the site or assistants.

## Run locally

Open the project with VS Code Live Server or another local HTTP server. Use `http://localhost` or `http://127.0.0.1` rather than `file://` so browser-local sign-in can use Web Crypto. Create a customer account and a technician account in the same browser to walk through the workflow.

1. A customer submits a repair request with category, city, area, and preferred time.
2. A technician with the same category and city sees the matching open request and receives an in-app notification.
3. The technician sends an offer with price, availability, service area, and requirements; the customer receives an in-app notification.
4. The customer can view the technician's details and accept the offer after it has been submitted. The technician is notified when the customer accepts.
5. The customer creates a booking; the technician is notified and can confirm it. The customer is notified when the technician updates the booking.

Notifications are in-app only. If the site is open in another tab on the same browser origin, local storage updates refresh the page and show a toast; there is no email, SMS, or operating-system push service.

The site stores a salted password hash in local browser storage for its mock sign-in. This is not production authentication or secure user storage. Use a throwaway password and do not enter sensitive personal data. Clearing this browser's site data removes the accounts and records. Sign-in sessions are kept per tab.

## Local rule-based assistants

Both KAAMSET assistants work offline and make no external API calls:

- The Customer Assistant classifies common English, Urdu, and Roman Urdu household complaints, detects predefined urgency and safety phrases, asks follow-up questions, and gives basic guidance.
- Technician Copilot summarizes selected jobs, provides trade-specific checklists, validates technician-entered quotation figures, calculates totals, drafts local message templates, and summarizes actual browser work records.
- Technician recommendations, quotation comparisons, and maintenance suggestions use actual records available in this browser; missing data is not invented.

The logic is in `ai/knowledgeBase.js`, `ai/classifier.js`, `ai/responseEngine.js`, `ai/customerEngine.js`, and `ai/technicianEngine.js`. Guidance is informational, not a confirmed diagnosis or emergency advice. Do not attempt hazardous repairs; follow qualified training and safety procedures.

## Supabase files

The files in `supabase/` are retained as unused SQL drafts from the earlier backend version. The browser-only site does not load or execute them. No Supabase URL, API key, or client library is needed to run it.

## Tests

```powershell
node --test ai\test\engines.test.mjs
```

## Publish the static site on GitHub Pages

The workflow in `.github/workflows/pages.yml` publishes `index.html`, `style.css`, `script.js`, the browser-side `ai/*.js` modules, and `assets/kaamset-ai-logo.png`.

1. Push the site files and `.github/workflows/pages.yml` to the `main` branch of a GitHub repository.
2. In **Settings → Pages**, choose **GitHub Actions** as the deployment source.
3. Wait for **Publish KAAMSET on GitHub Pages** to complete, then use the URL shown in **Settings → Pages**.
