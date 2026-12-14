# Brainstorming Effectiveness in the GenAI Era

[Welcome](https://www.stouras.com/lab/brainstorming-demo/) · [Instructions](https://www.stouras.com/lab/brainstorming-demo/demo.html#instructions) · [Task](https://www.stouras.com/lab/brainstorming-demo/demo.html#task) · [Full study](https://www.stouras.com/lab/brainstorming-demo/demo.html#study)

This public companion illustrates the 37°C colour-changing fabric task. The [website repository](https://github.com/konstantinosStouras/konstantinosStouras.github.io/tree/master/lab/brainstorming-demo) maintains it in `lab/brainstorming-demo`, alongside the published experiment. Jekyll generates the shorter /brainstorming-demo/ redirect from short-link.html. Pages serves the two entry pages and hashed assets. Only explicit assistant sends need the separate live gateway.

## Study and simulation

* The four conditions cross private individual assistance on/off with shared group assistance on/off. A study session assigned one condition. The walkthrough demonstrates both assistants. All paths follow individual writing (10 minutes), selection (3), team ideation (15) and voting (5). There are no practice rounds, separate quizzes, point balances or participant usage charges.
* The welcome asks for three ideas. The workspace allows five and carries up to three. Automatic selections use the original stable hash with repeatable idea keys. The group brief asks for at most two new ideas per member. The original form does not enforce that limit.
* Groups normally form in join order. Here p1, p2 and p3 are constant display roles. Direct jumps use synthetic ideas. Teammates supply scripted messages, ideas and ballots. The last simulated vote arrives with the visitor’s first vote or submission. Unanimity is encouraged. The warning clears on any overlap. Despite the warning about randomness, the server sorts by count and resolves ties by first occurrence in member-key and ballot order. The on-screen leader badges use creation time for ties and can differ.
* Private and shared assistants use live Claude Sonnet 4.6 in separate threads. Replies vary across attempts. Keep progress compares access to the same prompts across the four conditions. It cannot infer how assistance would change creativity. The original top-five prize (€50 per team member) depends on external evaluation. There is no computed quality score, ranking against invented teams or payment.
* The full path replaces consent, registration and matching with explanations. The survey supports fictional responses or skipping. The demo keeps decisions, messages and survey answers in browser memory until a restart or refresh. No participant accounts, browser storage, tracking or study records are created. The task page’s connection policy allows only the demo AI endpoint. Both entry points block form submission.

## Live assistant

Sending shares only the phase and recent assistant thread through brainstormingDemoAI in the lab project with Anthropic. Idea forms, team chat, votes and survey fields stay local unless a visitor copies them into a prompt. Avoid sensitive information. The gateway writes no transcripts. Normal hosting logs and provider processing still apply.

The original sendAIMessage callable requires study membership and records exchanges. The demo uses a separate HTTPS function in europe-west1 with the same server-side Claude credential and system prompt from the lab AI settings. It adds the 37°C task and phase, calls Anthropic Messages with claude-sonnet-4-6 at temperature 1 and allows 1,000 output tokens. Changes to the lab key or prompt affect both services. The demo pins the model and generation settings. It never queries sessions or participants.

Public use incurs lab API charges. The client sends up to 2,000 characters per prompt and trims to complete prior exchanges within a 20-message window and 12,000 bytes of text. _service/api/policy.js limits all visitors together to six requests per UTC minute and 50 per UTC day. A private Cloud Storage object (usage in ideasearchlab-brainstorming-demo-quota) holds only aggregate counters in metadata. Failed upstream requests also consume reservations. Origin checks restrict browser access to the site, but cannot authenticate callers. If unavailable, the UI retains the draft and allows manual retry. Changing treatments never replays requests.

## Maintenance

Edit `_src` for the frontend and `_service` for the gateway. Jekyll skips both. The React views, tour, survey, CSS, stage timers and carry-forward logic were adapted from ideasearchlab-source at fd56202. See pages/, components/, data/ and utils/carryForward.js. The in-memory adapter, deterministic examples, assistant and tally are in utils/db.js. runtime.jsx supplies local roles and configuration access. main.jsx sets study parameters and routes. Controls.jsx implements the task-only inspections and comparison.

From this directory serve the checked-in build with `python -m http.server 8080 --bind 127.0.0.1` and open http://127.0.0.1:8080/. With Node 22 and Chrome installed, run `cd _src`, `npm ci`, `npm run build` and `npm test`. The tests use a temporary loopback server and write screenshots to ignored _artifacts. Tests intercept AI requests with fixtures to avoid charges. The live gateway rejects localhost origins. Set DEMO_URL to the public directory URL including its trailing slash to repeat against Pages.

To update the gateway, use Node 22 and an authorized Firebase CLI account. Run `cd _service/api`, `npm ci`, `npm test`, then `cd ..` and `firebase deploy --only functions:brainstorming-demo:brainstormingDemoAI --project ideasearchlab`. Verify with a short synthetic prompt on the public task page. Keep credentials server-side. To suspend public spending, disable only this function or set its daily limit to zero and redeploy.

Commit the sources, lockfile, generated HTML and referenced assets together. Keep the prior release’s hashed assets for cached pages. Publish this directory on the website’s master branch and verify the Pages build and all four links. The original experiment is an independent submodule. Its instructor link is maintained in ideasearchlab-source/src/pages/Admin.jsx. Do not copy its production bundle here.

For future protocol changes compare the current participant views, Admin defaults and functions/groupLifecycle.js with these copies. Port only the relevant rules, update fixtures and tests, then retest offline and on Pages. Never import production service modules or session exports.
