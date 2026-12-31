---
published: false
---
# Brainstorming Effectiveness in the GenAI Era

[Public demo](https://stouras.com/brainstorming-demo)

This public companion illustrates the 37°C colour-changing fabric task. The [website repository](https://github.com/konstantinosStouras/konstantinosStouras.github.io/tree/master/lab/brainstorming-demo) maintains it in `lab/brainstorming-demo`, alongside the published experiment. The anonymous Firebase Hosting site is the main app. The public Stouras page reads it on each page load and adds the author block only to the welcome page. The two sites use the same content, scripts, styles and original lightbulb favicon. Only explicit assistant sends need the separate live AI gateway.

## Study and simulation

* The four conditions cross private individual assistance on/off with shared group assistance on/off. A study session assigned one condition. The full walkthrough defaults to both assistants. Choose any of the four conditions on the welcome screen. The choice stays fixed from the tour through the survey. All paths follow individual writing (13 minutes), selection (2), team ideation (13) and voting (2). There are no practice rounds, separate quizzes, point balances or participant usage charges.
* Both task briefs open in full. Hiding a brief leaves just the toggle. The saved brief evaluates novelty, usefulness and overall quality. The welcome asks for three ideas. The workspace allows five and carries up to three. Automatic selections use the original stable hash with repeatable idea keys. The group brief asks for at most two new ideas per member. The original form does not enforce that limit.
* Groups normally form in join order. Here p1, p2 and p3 are constant display roles. Direct jumps use synthetic ideas. Teammates supply scripted messages, ideas and ballots. The last simulated vote arrives with the visitor’s first vote or submission. Unanimity is encouraged. The warning clears on any overlap. Despite the warning about randomness, the server sorts by count and resolves ties by first occurrence in member-key and ballot order. The on-screen leader badges use creation time for ties and can differ.
* Private and shared assistants use live Claude Sonnet 4.6 in separate threads. Replies vary across attempts. Keep progress compares access to the same prompts across the four conditions. It cannot infer how assistance would change creativity. The original top-five prize (€50 per team member) depends on external evaluation. There is no computed quality score, ranking against invented teams or payment.
* The full path simulates consent, optional background fields and matching. The survey supports fictional responses or skipping. The demo keeps decisions, messages and survey answers in browser memory until a restart or refresh. No participant accounts, browser storage, tracking or study records are created. The task page’s connection policy restricts requests to the demo host. Both entry points block form submission.

## Live assistant

Both views use the same /api/assistant route on the host that serves the application scripts. Hosting forwards this path to the existing regional function without redirecting the browser. The hosting timeout is 60 seconds. Keep the review address out of public documentation.

Sending shares only the phase and recent assistant thread through brainstormingDemoAI in the lab project with Anthropic. Idea forms, team chat, votes and survey fields stay local unless a visitor copies them into a prompt. Avoid sensitive information. The gateway writes no transcripts. Normal hosting logs and provider processing still apply.

The original sendAIMessage callable requires study membership and records exchanges. The demo uses a separate HTTPS function in europe-west1 with the same server-side Claude credential and system prompt from the lab AI settings. It adds the 37°C task and phase, calls Anthropic Messages with claude-sonnet-4-6 at temperature 1 and allows 1,000 output tokens. Changes to the lab key or prompt affect both services. The demo pins the model and generation settings. It never queries sessions or participants.

Public use incurs lab API charges. The client sends up to 2,000 characters per prompt and trims to complete prior exchanges within a 20-message window and 12,000 bytes of text. _service/api/policy.js limits all visitors together to six requests per UTC minute and 50 per UTC day. A private Cloud Storage object (usage) holds only aggregate counters in metadata. Failed upstream requests also consume reservations. Origin checks restrict browser access to the site, but cannot authenticate callers. If unavailable, the UI retains the draft and allows manual retry. Changing treatments never replays requests.

## Maintenance

Edit `_src` for the frontend and `_service` for the gateway. Jekyll skips both. The React views, tour, survey, CSS, stage timers and carry-forward logic were adapted from ideasearchlab-source at fd56202. See pages/, components/, data/ and utils/carryForward.js. The in-memory adapter, deterministic examples, assistant and tally are in utils/db.js. runtime.jsx supplies local roles and configuration access. data/study.js holds the study parameters, data/defaultContent.js the saved participant wording, and main.jsx the routes. Controls.jsx implements the task-only inspections and comparison.

With Node 22 and Chrome installed, run `cd _src`, `npm ci`, `npm run build` and `npm test`. The tests use a temporary loopback server and write screenshots to ignored _artifacts. Tests intercept AI requests with fixtures to avoid charges. The live gateway rejects localhost origins. Local tests serve the main build from `_artifacts/main`. Set DEMO_URL to a live directory URL including its trailing slash to repeat against either deployment.

To update the gateway, use Node 22 and an authorized Firebase CLI account. Use a trusted checkout of [ideasearchlab-source](https://github.com/konstantinosStouras/ideasearchlab-source) and run `node _service/package-gateway.mjs <lab-source-path> --check` from the demo folder. Replace `--check` with `--deploy` to publish only brainstormingDemoAI. The temporary package uses the lab’s existing Firebase project declaration and predeploy guard, pins the demo codebase and function, and omits the study functions, rules and hosting. It leaves the lab checkout untouched. Verify with a short synthetic prompt on the public task page. Keep credentials server-side. To suspend public spending, disable only this function or set its daily limit to zero and redeploy.

### Publish one main version

Change the study title once in `_src/title.js`. The build uses it for the heading, browser title and task screens. Change the subtitle, button order and links in `_src/index.html`. Use only public, review-safe resource URLs in that file. Keep author details in the template in `short-link.html` on the website. Do not copy them into the main build.

Run `npm run build` and `npm test` in `_src`. From the demo folder, run `node _service/publish-site.mjs <lab-source-path> --deploy`. Only the anonymous build is uploaded. This checks the build for identifying text and sets no-index headers. CORS allows browsers to read these static files. The AI gateway has its own origin checks. From `_src`, run `node parity.mjs` to check the live sites. The optional `--example` flag simulates main-only edits to the title and welcome links inside the test browser. `--local` previews changes to the Stouras wrapper.

Jekyll publishes `short-link.html` and `view.js` at /brainstorming-demo/. They request fresh main HTML on load and reuse the hashed assets, adapting internal navigation to the same public path. No second demo release is needed. The public page requires JavaScript and availability of the main site. To change only the public author block, publish the website template on the website’s master branch. Do not check in a second static build. The experiment’s two admin links are maintained in ideasearchlab-source/src/pages/Admin.jsx.

For future protocol changes compare the current participant views, saved participant instructions and stage timings (which override the built-in defaults) and functions/groupLifecycle.js with these copies. Port only the relevant rules, update fixtures and tests, then retest offline and on Pages. Never import production service modules or session exports.
