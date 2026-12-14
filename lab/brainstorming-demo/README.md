# Brainstorming Effectiveness in the GenAI Era

[Welcome](https://www.stouras.com/lab/brainstorming-demo/) · [Instructions](https://www.stouras.com/lab/brainstorming-demo/demo.html#instructions) · [Task](https://www.stouras.com/lab/brainstorming-demo/demo.html#task) · [Full study](https://www.stouras.com/lab/brainstorming-demo/demo.html#study)

This public companion illustrates the 37°C colour-changing fabric task. The [website repository](https://github.com/konstantinosStouras/konstantinosStouras.github.io/tree/master/lab/brainstorming-demo) maintains it in `lab/brainstorming-demo`, alongside the published experiment. Jekyll generates the shorter /brainstorming-demo/ redirect from short-link.html. Only the two entry pages and hashed assets are needed at runtime.

## Study and simulation

* The four conditions cross private individual assistance on/off with shared group assistance on/off. A study session assigned one condition. The walkthrough demonstrates both assistants. All paths follow individual writing (10 minutes), selection (3), team ideation (15) and voting (5). There are no practice rounds, separate quizzes, point balances or usage charges.
* The welcome asks for three ideas. The workspace allows five and carries up to three. Automatic selections use the original stable hash with repeatable idea keys. The group brief asks for at most two new ideas per member. The original form does not enforce that limit.
* Groups normally form in join order. Here p1, p2 and p3 are constant display roles. Direct jumps use synthetic ideas. Teammates supply scripted messages, ideas and ballots. The last simulated vote arrives with the visitor’s first vote or submission. Unanimity is encouraged. The warning clears on any overlap. Despite the warning about randomness, the server sorts by count and resolves ties by first occurrence in member-key and ballot order. The on-screen leader badges use creation time for ties and can differ.
* Responses use local templates, never a model. Keep progress compares access to the same prompts across the four conditions. It cannot infer how assistance would change creativity. The original top-five prize (€50 per team member) depends on external evaluation. There is no computed quality score, ranking against invented teams or payment.
* The full path replaces consent, registration and matching with explanations. The survey supports fictional responses or skipping. Everything lives in memory. No authentication, generated visitor identity, storage, analytics, online fonts, provider SDK or network writes are included. Both entry points deny connections and form submissions through CSP.

## Maintenance

Edit `_src` only. It is omitted by Jekyll. The React views, tour, survey, CSS, stage timers and carry-forward logic were adapted from ideasearchlab-source at fd56202. See pages/, components/, data/ and utils/carryForward.js. The in-memory adapter, deterministic examples, assistant and tally are in utils/db.js. runtime.jsx supplies local roles and configuration access. main.jsx sets study parameters and routes. Controls.jsx implements the task-only inspections and comparison.

From this directory serve the checked-in build with `python -m http.server 8080 --bind 127.0.0.1` and open http://127.0.0.1:8080/. With Node 22 and Chrome installed, run `cd _src`, `npm ci`, `npm run build` and `npm test`. The tests use a temporary loopback server and write screenshots to ignored _artifacts. Set DEMO_URL to the public directory URL including its trailing slash to repeat against Pages.

Commit the sources, lockfile, generated HTML and referenced assets together. Keep the prior release’s hashed assets for cached pages. Publish this directory on the website’s master branch and verify the Pages build and all four links. The original experiment is an independent submodule. Its instructor link is maintained in ideasearchlab-source/src/pages/Admin.jsx. Do not copy its production bundle here.

For future protocol changes compare the current participant views, Admin defaults and functions/groupLifecycle.js with these copies. Port only the relevant rules, update fixtures and tests, then retest offline and on Pages. Never import production service modules or session exports.
