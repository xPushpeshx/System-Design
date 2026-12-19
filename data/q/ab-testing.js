SD.q({
  id: 'ab-testing',
  story: `A baker has a new recipe and wants to know if it sells better. If she sells the old bread in January and the new one in February, she learns nothing, because February was colder. So she does both at the same time: each customer gets one of the two, decided by something that has nothing to do with bread, such as the last digit of the customer card. The same customer always gets the same bread. After enough customers, she compares. An A/B testing platform does this for every button, price and algorithm in a company.`,
  core: `Building two versions is simple. The hard parts are quiet. Every user must get <b>the same version every time</b>, on every server, without a lookup that slows the page. And at the end there is a number that everyone will believe, so the platform must protect people from <b>wrong conclusions</b>: groups that are not equal, results read too early, and differences that are only luck. A broken test does not crash. It just gives a convincing wrong answer.`,
  clarify: [
    { q: `What will be tested: colours on a page, or also code on the server?`, a: `Both. Website, mobile apps and server code such as ranking.`, why: `We need one decision rule that gives the same result in JavaScript, Java and Swift. So it must be simple and fully specified.` },
    { q: `How many tests run at the same time?`, a: `About 500, from 60 teams.`, why: `If each user could be in only one test, every team would get a tiny share of users. We need tests that overlap without disturbing each other.` },
    { q: `How much delay may a decision add?`, a: `Practically none, under 1 ms.`, why: `It rules out a network call for each decision. The decision must be made inside the application.` },
    { q: `Must a user always see the same version?`, a: `Yes, during the whole test and, if logged in, on all devices.`, why: `A price that changes at each visit confuses people and destroys the measurement.` },
    { q: `How fast must we be able to stop a bad test?`, a: `Within about a minute.`, why: `It limits how long the applications may keep their rules without asking for new ones.` },
    { q: `Who reads the results?`, a: `Product managers who are not trained in statistics.`, why: `Then the platform must not only show numbers. It must refuse to show a winner when the test is broken or too small.` }
  ],
  fr: [`Create a test: versions, share of users, audience, main metric.`, `Tell an application which version a user gets, always the same one.`, `Record who really saw which version.`, `Compare the metrics of the groups and say how sure we are.`, `Stop a test for everyone within a minute.`],
  out: [`Collecting general page statistics (see [[q:web-analytics|web analytics]])`, `A visual editor for changing pages without code`, `Tests that shift users to the better version while running (called bandits)`],
  nfr: [
    { k: 'Decision time', v: 'Under 1 ms, no network call', why: 'A page may ask for 50 decisions. Anything slower would itself change the behaviour that we measure.' },
    { k: 'Consistency', v: 'Same user, same test, same version, everywhere', why: 'If not, the groups mix and the result means nothing.' },
    { k: 'Availability', v: 'Applications work without us', why: 'A test tool must never be the reason that a shop is down.' },
    { k: 'Trust', v: 'Each result passes automatic health checks', why: 'A wrong result is worse than none, because people act on it.' }
  ],
  est: {
    inputs: [
      { k: 'fresh', l: 'New visitors on the tested page per day', v: 1e5, min: 100, max: 1e8 },
      { k: 'share', l: 'Share of visitors in the test', v: 50, min: 1, max: 100, u: '%' },
      { k: 'base', l: 'Share that buys today', v: 5, min: 0.1, max: 60, u: '%' },
      { k: 'lift', l: 'Smallest improvement worth finding', v: 5, min: 0.5, max: 50, u: '%' },
      { k: 'users', l: 'Users of all applications per day', v: 5e7, min: 1e3, max: 2e9 },
      { k: 'dec', l: 'Decisions per user per day', v: 100, min: 1, max: 1000 }
    ],
    rows: [
      { l: 'Difference we want to see, in percentage points', f: v => v.base * v.lift / 100, n: '5% better than 5% is 5.25%. Small differences are normal.' },
      { l: 'Users needed in each group', f: v => { const p = v.base / 100, d = p * v.lift / 100; return 16 * p * (1 - p) / (d * d); }, n: 'Rule of thumb: 16 × p × (1 − p) / difference². Finds a real effect of this size in 8 of 10 cases.' },
      { l: 'Days for two groups', f: v => { const p = v.base / 100, d = p * v.lift / 100; return 2 * 16 * p * (1 - p) / (d * d) / (v.fresh * v.share / 100); }, n: 'Always run at least one full week as well, because Mondays differ from Sundays.' },
      { l: 'Decisions per second, average', f: v => v.users * v.dec / 86400, n: 'If each one were a network call. With local decisions it is zero.' },
      { l: 'Exposure events per second, average', f: v => v.users * 10 / 86400, n: 'Assumes that a user really meets 10 tests a day, and each is reported once.' }
    ],
    so: `To notice that 5% became 5.25%, you need about <b>122,000 users in each group</b>, or five days here. Now move the improvement from 5% to 1%: you need 25 times more, about 3 million per group and four months. So the number of users, not the software, limits what can be tested. On the technical side, 58,000 decisions a second would be a heavy service, but with a small hash in the application they cost nothing.`
  },
  api: [
    { sig: `POST /v1/experiments\n{ "key": "checkout-button", "layer": "checkout", "share": 50,\n  "variants": [ { "name": "old", "weight": 50 }, { "name": "green", "weight": 50 } ],\n  "audience": "country = 'DE'", "metric": "purchase", "guardrails": ["page_speed", "refunds"] }\n-> 201 { "id": "e-88", "needed": 121600, "estimatedDays": 5 }`, d: `The answer says how many users are needed. It is the moment to notice that a test would take four months.` },
    { sig: `GET https://cdn.example/rules/shop-web.json\nIf-None-Match: "v912"\n-> 304 | 200 { "version": 913, "experiments": [ ... ] }`, d: `The rules for all active tests of one application. The library in each application asks every 30 seconds.` },
    { sig: `const v = ab.variant("checkout-button", user);   // "old" | "green"\nab.track("purchase", user, { amount: 39.90 });`, d: `What developers use. <code>variant</code> never waits and never throws an error. If anything is wrong, it returns the old version.` },
    { sig: `GET /v1/experiments/e-88/results\n-> 200 { "health": "ok", "variants": [ ... ],\n         "difference": 0.25, "interval": [0.07, 0.43], "decision": "better" }`, d: `If a health check fails, <code>decision</code> is <code>null</code> and the reason is shown instead.` }
  ],
  data: [
    { t: 'experiments', store: 'PostgreSQL', cols: [['id', 'primary key'], ['key', 'text, unique'], ['layer', 'text', 'Tests in one layer never share users'], ['bucket_from, bucket_to', 'integer', 'Which of the 10,000 buckets of the layer'], ['variants', 'json', 'Names and weights'], ['status', 'draft, running, stopped'], ['version', 'integer']], why: `A few thousand rows. Every change is kept, because "when did we change the share?" explains many strange results.` },
    { t: 'rules file', store: 'JSON on a CDN, copy in each application', cols: [['version', 'integer'], ['experiments', 'list', 'Only running tests of this application']], why: `About 100 KB for a few hundred tests. Small enough to hold in memory and to download again when it changes.` },
    { t: 'exposures', store: 'Event log, then files in object storage', cols: [['experiment_id', 'text'], ['user_id', 'text'], ['variant', 'text'], ['seen_at', 'timestamp', 'The first time counts'], ['rules_version', 'integer']], why: `Who really met the tested thing, and when. All calculations start from this list.` },
    { t: 'metric_events', store: 'Same log and files', cols: [['user_id', 'text'], ['name', 'text', 'purchase, page_speed'], ['value', 'number'], ['at', 'timestamp']], why: `Not connected to any test. So we can ask later how a test changed a metric that nobody thought of at the start.` },
    { t: 'results', store: 'PostgreSQL', cols: [['experiment_id, day, metric, variant', 'primary key'], ['users', 'bigint'], ['sum, sum_of_squares', 'float', 'Enough to calculate average and spread'], ['health', 'json']], why: `Small summaries. The page with the results must not read billions of events.` }
  ],
  evolve: [
    { n: 'Math.random() in the code', how: `<code>if (Math.random() &lt; 0.5) showGreen()</code>. Count purchases for both.`, breaks: `The button changes its colour at every page load. A user who saw both versions and then buys, counts for which one?` },
    { n: 'Save the choice in a database', how: `At the first visit, pick at random and store "user 42: green". Later visits read it.`, breaks: `It is correct. But every page now needs a read for every test, and at 58,000 decisions a second this table becomes one of the busiest in the company.` },
    { n: 'Calculate the choice with a hash', how: `<code>hash("checkout-button:42") % 100</code> always gives the same number for this user and test. Below 50 is green. Nothing to store, and every server agrees.`, breaks: `Each new test needs a code release to start, to change its share and to stop. In an emergency this takes too long.` },
    { n: 'Rules in a file, a library in each application', how: `Tests are created on a website and published as a small file. A library downloads it every 30 seconds and decides locally.`, breaks: `500 tests run at once and meet each other. And teams look at the result every morning and stop at the first good day.` },
    { n: 'Layers, exposure events and guarded statistics', how: `Tests that could disturb each other are kept apart. Only users who really saw the change are counted. The platform checks the groups and shows a winner only at the planned size.`, breaks: `This is a complete platform. Next come methods that need fewer users, and tests where users influence each other, such as in a marketplace.` }
  ],
  diagram: {
    nodes: [
      { id: 'pm', l: 'Product team', kind: 'client', c: 0, r: 0, d: `Creates a test, sees how long it must run, and reads the result.`, x: `Nothing happens. Running tests do not need anybody.` },
      { id: 'svc', l: 'Experiment\nservice', kind: 'service', c: 1, r: 0, d: `Checks new tests, gives them free buckets in their layer and publishes the rules file.`, x: `No test can be started or stopped. All running ones go on. Run two copies, because stopping can be urgent.` },
      { id: 'db', l: 'Experiments\ndatabase', kind: 'db', c: 2, r: 0, d: `All tests with their history of changes.`, x: `Same as above: no changes are possible. Applications do not notice.` },
      { id: 'cdn', l: 'Rules file\non a CDN', kind: 'cache', c: 1, r: 1, d: `One small JSON file per application, served close to every server and phone.`, x: `Applications continue with the copy in their memory. New servers start with a copy that was packed into the release.` },
      { id: 'res', l: 'Results', kind: 'db', c: 2, r: 1, d: `Daily summaries per test, metric and version, with the outcome of the health checks.`, x: `The result page is empty for a while. The job can write the summaries again.` },
      { id: 'stat', l: 'Statistics job', kind: 'worker', c: 3, r: 1, d: `Every hour: are the groups the right size, is anything badly broken? Every night: the full comparison.`, x: `Results are older. More serious: nobody notices a harmful test, so raise an alarm after two missed hours.` },
      { id: 'user', l: 'User', kind: 'client', c: 0, r: 2, d: `Opens the shop. Does not know about the test.`, x: `One user less in the count.` },
      { id: 'app', l: 'Shop with\nour library', kind: 'service', c: 1, r: 2, d: `The library keeps the rules in memory, calculates the version with a hash, and reports what was seen.`, x: `The shop has other copies. Each one calculates the same version for the same user.` },
      { id: 'log', l: 'Event log', kind: 'queue', c: 2, r: 2, d: `Takes exposure events and metric events from all applications.`, x: `The library keeps events in memory for some minutes and then drops them. Both groups lose the same share, so results stay fair but less precise.` },
      { id: 'files', l: 'Event files', kind: 'blob', c: 3, r: 2, d: `All events in object storage, sorted by day. Can be read again with a new question.`, x: `The nightly job waits. The log keeps the events for some days.` }
    ],
    edges: [['pm', 'svc', 'create, stop'], ['svc', 'db', 'save'], ['svc', 'cdn', 'publish'], ['cdn', 'app', 'every 30 s', 1], ['user', 'app', 'open page'], ['app', 'log', 'seen, bought', 1], ['log', 'files', 'store', 1], ['files', 'stat', 'read', 1], ['stat', 'res', 'summaries'], ['svc', 'res', 'show result']],
    flows: [
      { n: 'A user opens the checkout', steps: [['user', 'app', 'User 42 goes to the checkout page.'], ['cdn', 'app', 'The rules are already in memory. They were loaded 12 seconds ago.'], ['app', 'user', 'The library calculates hash(test, 42), gets bucket 3,811 and answers "green". This takes some microseconds.'], ['app', 'log', 'The green button is now on the screen, so it reports: user 42 saw green.'], ['app', 'log', 'Ten minutes later: user 42 bought for 39.90. This event does not mention the test.']] },
      { n: 'Start a test', steps: [['pm', 'svc', 'A product manager describes the test and the smallest improvement that matters.'], ['svc', 'db', 'The service finds free buckets in the layer "checkout" and saves the test.'], ['svc', 'cdn', 'It publishes version 913 of the rules.'], ['cdn', 'app', 'Within 30 seconds all shop servers work with it, first for 1% of users.']] },
      { n: 'Calculate the result', steps: [['log', 'files', 'All events of the day are stored in files.'], ['files', 'stat', 'The job takes the first exposure of each user and adds up what the user did afterwards.'], ['stat', 'res', 'Are the groups the expected size? If yes, it saves averages and spread.'], ['svc', 'res', 'The page shows: 0.25 points better, probably between 0.07 and 0.43.']] },
      { n: 'Stop a harmful test', steps: [['stat', 'res', 'The hourly check finds that errors doubled in the group "green".'], ['svc', 'res', 'The service sees the alarm and calls the team.'], ['pm', 'svc', 'Somebody presses "stop". For serious cases this happens automatically.'], ['svc', 'cdn', 'A new version of the rules goes out without the test.'], ['cdn', 'app', 'After at most a minute everyone sees the old button.']] }
    ]
  },
  deep: [
    { t: 'The same version every time, without storing anything', h: `<p>A <b>hash function</b> turns a text into a number that looks random but is always the same for the same text. That gives us a coin that always lands on the same side for the same user.</p><p>Put the name of the test into the text. Otherwise user 42 would get the same number in every test, and the same people would always be in the group with the new things. The name, or another fixed text used in this way, is called a <b>salt</b>.</p><p>We use 10,000 buckets, so a share can be set in steps of 0.01%. And we use two separate hashes. The first one decides <em>if</em> the user takes part, the second one decides <em>which version</em>. Now we can raise the share from 10% to 50% safely: the test gets buckets 0 to 4,999 in place of 0 to 999. Everyone who was in stays in, with the same version, and new users join.</p><p>What must never change during a test is the split <em>between</em> the versions. Going from 90/10 to 50/50 moves users from one version to the other. It also mixes early and late users in different proportions, which can turn the result around. Start a new test instead.</p><p>Use a quick and well-mixed hash such as MurmurHash3, and write test cases that every library must pass. If the Swift and the Java version disagree for names with an umlaut, some users change groups when they change devices.</p>`, code: `const BUCKETS = 10000;\nconst bucket = (salt, userId) => murmur3(salt + ':' + userId) % BUCKETS;\n\nfunction variant(test, user) {\n  if (!matches(test.audience, user)) return null;      // not in this test\n  const b = bucket(test.layer, user.id);               // 1. in or out?\n  if (b < test.from || b >= test.to) return null;\n  let v = bucket(test.key, user.id);                   // 2. which version?\n  for (const x of test.variants) {                     // weights sum to 100\n    v -= x.weight * BUCKETS / 100;\n    if (v < 0) return x.name;\n  }\n}` },
    { t: 'Many tests at once: layers', h: `<p>With 500 tests, every user is in many of them. Is this a problem? Usually not. If test A splits users by one hash and test B by another, then both groups of A contain the same mix of B. Whatever B does, it does to both sides equally.</p><p>It <em>is</em> a problem when two changes touch the same thing. One test makes the button green, another makes the background green. Users in both see nothing at all. Such tests must not share users.</p><p>The solution is <b>layers</b>, described by Google in 2010:</p><ul><li>Each layer has its own salt and its own 10,000 buckets.</li><li>Tests in the <b>same</b> layer get separate ranges of buckets. A user is in one of them at most.</li><li>Tests in <b>different</b> layers are independent and can use all users.</li></ul><p>A layer is usually a part of the product: checkout, search ranking, home page. A team in the checkout layer may have to wait until buckets are free. That is the price, and it is better than two results that are both wrong.</p><p>One more trap: the leftovers of an old test. People who saw a bad version for two weeks may still be annoyed. Because the second hash uses the name of the new test, they are spread evenly over its new groups.</p>` },
    { t: 'Count those who saw it, not those who could have', h: `<p>The library can calculate a version for all 50 million users. But the green button is on the checkout page, and perhaps 4 in 100 users go there. Who belongs in the comparison?</p><p>Only people who reached the point where the versions differ. The moment when this happens is called an <b>exposure</b>, and it is recorded as an event. If you count everyone, 96% of both groups behave exactly the same, because they never saw anything. The real difference drowns in this noise, and you need many times more users.</p><p>Three rules:</p><ul><li><b>Report when it is used, not when it is calculated.</b> An application that loads all its tests at the start must not report 50 exposures.</li><li><b>Report the old version too.</b> The control group must be recorded at exactly the same point in the code. If only the new version reports, the groups cannot be compared.</li><li><b>Count only what happens afterwards.</b> A purchase one hour before the exposure cannot be a result of it.</li></ul><p>To save traffic, the library remembers what it has reported and sends each pair of user and test once per day. It sends events in groups, in the background. If the log is down, the shop does not notice.</p>` },
    { t: 'Sample ratio mismatch: the alarm you must not ignore', h: `<p>You planned 50/50 and got 50,600 and 49,400 users. Is that luck? It looks close. But the calculation says that with a fair split, a gap this large or larger happens in about 1 of 7,000 tests. Something is broken. This is called a <b>sample ratio mismatch</b>, SRM.</p><p>Why is it so bad, when only a few users are missing? Because they are not missing at random. Say the new version is slow on old phones, and some users leave before the event is sent. The new group has lost its unhappiest people, so its average looks better. <b>The worse the version, the better it looks.</b></p><p>Typical reasons:</p><ul><li>one version crashes or redirects before it reports;</li><li>robots are filtered differently in the two groups;</li><li>the exposure is reported at different points in the code;</li><li>the share was changed in the middle of the test.</li></ul><p>The check is a chi-square test, a few lines of code. Use a strict limit such as 0.001, since it runs for hundreds of tests every day. If it fails, do not show any result. Do not "correct" the numbers. Find the reason, fix it, and start again. Microsoft gives the same advice: do not trust such results until you know the cause.</p>`, code: `// two groups, planned 50/50\nfunction srm(a, b) {\n  const expected = (a + b) / 2;\n  const chi2 = (a - expected) ** 2 / expected\n             + (b - expected) ** 2 / expected;\n  return chi2 > 10.83;          // p < 0.001 with one degree of freedom\n}\nsrm(50600, 49400);              // chi2 = 14.4 -> true, stop and look\nsrm(5060, 4940);                // chi2 = 1.44 -> false, normal luck` },
    { t: 'The peeking problem, and how to read a result', h: `<p>Flip a fair coin a thousand times, and look after every ten. At some moment heads will be clearly ahead. If you stop there and shout "this coin is unfair", you are wrong, though every single number was true.</p><p>Teams do this with tests. They look every morning and stop on the first day that says "95% sure". A single look at a test without any effect gives a false winner in 5% of cases. With many looks it can be over 26%, as Evan Miller calculated in a well-known article. <b>One in four "winners" would be nothing.</b></p><p>Two honest ways out:</p><ul><li><b>Fix the size first.</b> Calculate 122,000 per group, run until then, look once. Harm may be checked every hour, since stopping for harm is not claiming a success.</li><li><b>Sequential tests.</b> Stricter limits that are made for repeated looks. You may stop early when the effect is large, and need somewhat more users otherwise.</li></ul><p><b>Reading it.</b> Old: 6,080 of 121,600 bought, 5.00%. Green: 6,384, or 5.25%. The difference is 0.25 points, and the interval goes from 0.07 to 0.43. Zero is not inside, so green is probably better, but the gain could be small. Say it like this, and not "green is 95% likely to win".</p><p>If you test 20 metrics, one will look good by luck. So name one main metric before the start.</p>`, code: `// conversions and users of both groups -> difference in points\nfunction compare(convA, nA, convB, nB) {\n  const a = convA / nA, b = convB / nB;\n  const error = Math.sqrt(a * (1 - a) / nA + b * (1 - b) / nB);\n  const diff = b - a;\n  return { diff: diff * 100,                       // 0.25\n           low: (diff - 1.96 * error) * 100,       // about 0.07\n           high: (diff + 1.96 * error) * 100 };    // about 0.43\n}\ncompare(6080, 121600, 6384, 121600);` }
  ],
  decisions: [
    { q: `Where is the version decided?`, options: [{ n: 'A central service', good: 'One place, always the newest rules, can use secret data.', bad: 'A network call on every page, and a failure there stops everyone.' }, { n: 'A library with a local rules file', good: 'No waiting and no dependency.', bad: 'Rules are up to 30 seconds old, and you need a library for each language.' }], pick: 1, why: `58,000 calls a second on the critical path of every product is a risk nobody needs to take for a test.`, flip: `For old mobile apps that cannot be updated, or rules that must stay secret, let your own backend run the library and send the result to the app.` },
    { q: `How do we remember the version of a user?`, options: [{ n: 'Calculate it with a hash', good: 'Nothing to store. All servers agree.', bad: 'Changing the split moves users.' }, { n: 'Store each choice', good: 'Stays the same whatever you change.', bad: 'A read per decision, and billions of rows.' }], pick: 0, why: `With fixed splits during a test, the hash already gives the same answer every time.`, flip: `If a change would really hurt, for example with prices or in a medical app, store the choice as well, so that a mistake in the rules cannot move anyone.` },
    { q: `What identifies a "user"?`, options: [{ n: 'A random id on the device', good: 'Works before login.', bad: 'Phone and laptop are two people, and cleared cookies make a new one.' }, { n: 'The account id', good: 'The same on all devices.', bad: 'Does not exist before login.' }], pick: 1, why: `Most tests here are in the logged-in part of the shop, where a change between devices would be noticed.`, flip: `For tests on the start page or the registration, use the device id. Choose one per test and never switch in the middle of it.` }
  ],
  failures: [
    { if: `The CDN with the rules is not reachable.`, then: `All applications continue with their copy in memory. A server that starts now uses the copy that was packed in with the release. Without any copy, <code>variant</code> returns the old version. The shop never stops.` },
    { if: `A test makes the checkout crash for 1% of users.`, then: `New tests begin with 1% of users for some hours. The hourly check compares errors and speed between groups, finds the problem and stops the test automatically. After at most a minute it is gone.` },
    { if: `Exposure events of one version get lost, because the page leaves too early.`, then: `The sizes of the groups no longer match, and the SRM check blocks the result. Send the event before leaving the page, with <code>sendBeacon</code>, and repeat the test.` },
    { if: `A user logs in during the test.`, then: `The device id gave "old", and the account id gives "green". The user sees both. For tests that cross the login, keep the device id for the whole test. Or leave out users who saw both, and check that this share is small and equal.` },
    { if: `Servers have different versions of the rules for 30 seconds after a change.`, then: `A user may get the new button on one page and the old one on the next. This is harmless when a test starts or stops. Each exposure has the rules version, so the job can leave out this minute.` }
  ],
  mistakes: [
    { m: `Using a random number at each page load.`, fix: `The user then jumps between versions. Use a hash of test and user, which needs no memory.` },
    { m: `Hashing only the user id.`, fix: `Then the same people are in the "new" group of all tests. Add the name of the test as a salt.` },
    { m: `Looking every day and stopping at the first green number.`, fix: `Decide the number of users before the start, or use a method made for repeated looks.` },
    { m: `Ignoring a small difference in group size.`, fix: `With many users, even 50.6% against 49.4% is a sign of a bug. Check it automatically and block the result.` },
    { m: `Counting all users and not only those who saw the change.`, fix: `Record an exposure at the point where the versions differ, in both groups.` },
    { m: `Measuring only the metric you want to improve.`, fix: `Add guard metrics such as speed, errors and refunds. A pushy button can raise purchases and double the returns.` }
  ],
  lld: {
    zoom: `We open the <b>library inside the shop</b> (the box "Shop with our library"). It is the part that runs 58,000 times a second, inside other teams' code, and it must never slow them down or break them. It holds the rules in memory, makes the two hash decisions, and reports exposures. The CDN, the event log and the HTTP details stay outside behind two small interfaces, <code>RulesSource</code> and <code>ExposureSink</code>. The experiment service and the statistics job are ordinary back-office code and are less interesting here.`,
    flow: [
      `At start-up the shop builds an <code>ExperimentClient</code> with the copy of the rules packed into the release, then calls <code>start()</code>, which runs <code>refresh()</code> every 30 seconds.`,
      `<code>refresh()</code> asks <code>RulesSource.fetchIfNewer(version)</code>. The HTTP version sends <code>If-None-Match</code>, so usually the answer is "nothing new". A new file becomes a new immutable <code>RulesSnapshot</code>, which replaces the old one in a single step.`,
      `The checkout page calls <code>client.variant("checkout-button", user)</code>. The client reads the current snapshot once and finds the <code>Experiment</code> by its key. A stopped or unknown test returns <code>DEFAULT</code>, and the page shows its old code.`,
      `The experiment's audience rule checks the user, for example "country is DE". Then <code>Bucketer.bucket(layer, userId)</code> decides if the user takes part, and <code>Bucketer.bucket(key, userId)</code> with <code>Experiment.pick</code> decides the version.`,
      `If the user takes part, the client records an <code>Exposure</code>, but only the first time today for this user and test. It hands it to <code>ExposureSink.offer</code>, which only puts it in a memory buffer and returns at once.`,
      `A background thread in the sink sends buffered exposures to the event log in groups. If the log is down, the buffer fills and the oldest events are dropped. The page never waits.`
    ],
    classes: [
      { n: 'ExperimentClient', kind: 'class', role: `The only class application developers see. It decides a version and reports exposures. Its promise: it never blocks and never throws.`, has: ['AtomicReference<RulesSnapshot> rules', 'RulesSource source', 'ExposureSink sink', 'Clock clock', 'Set<String> reportedToday', 'volatile LocalDate day'], does: ['String variant(String key, User user)', 'void refresh()', 'void start(ScheduledExecutorService timer)'] },
      { n: 'RulesSnapshot', kind: 'record', role: `One version of the rules file, parsed and frozen. Because it never changes, many threads can read it without locks.`, has: ['int version', 'Map<String, Experiment> byKey'] },
      { n: 'Experiment', kind: 'record', role: `One running test: its layer, its range of buckets, its versions and its audience.`, has: ['String key', 'String layer', 'int from, to  // buckets of the layer', 'List<Variant> variants', 'String control', 'Predicate<User> audience'], does: ['Variant pick(int bucket)'] },
      { n: 'Variant', kind: 'record', role: `A version and its weight, such as green at 50.`, has: ['String name', 'int weight  // all weights sum to 100'] },
      { n: 'User', kind: 'record', role: `What the application knows about the person: the id that is hashed, and attributes for audience rules.`, has: ['String id', 'Map<String, String> attributes'] },
      { n: 'Bucketer', kind: 'class', role: `Turns a salt and a user id into one of 10,000 buckets. It must give exactly the same number as the JavaScript and Swift libraries, so it is tiny and has shared test cases.`, does: ['static int bucket(String salt, String userId)'] },
      { n: 'RulesSource', kind: 'interface', role: `Gets the rules file. The real one is an HTTP client with ETags against the CDN. Tests use a fake that returns prepared snapshots.`, does: ['Optional<RulesSnapshot> fetchIfNewer(int knownVersion) throws IOException'] },
      { n: 'ExposureSink', kind: 'interface', role: `Takes exposure events. The real one is a bounded buffer with a background sender that drops events when full, so it can never hold up a page.`, does: ['void offer(Exposure e)  // never blocks'] },
      { n: 'Exposure', kind: 'record', role: `"User 42 saw green in checkout-button with rules version 913 at 10:02." The input of all statistics.`, has: ['String experiment', 'String userId', 'String variant', 'int rulesVersion', 'Instant seenAt'] }
    ],
    patterns: [
      { p: 'Immutable snapshot (copy on write)', where: 'RulesSnapshot inside an AtomicReference', why: `A refresh builds a complete new snapshot and swaps one reference. A page that is halfway through a decision keeps reading the old one, so it can never see half of version 912 and half of 913. This is why no lock is needed on the hot path.` },
      { p: '[[structural-patterns|Adapter]]', where: 'RulesSource and ExposureSink', why: `The CDN, the HTTP library and the event log each have their own API. Small adapters turn them into the two calls the client needs. For the twist "the rules must stay secret", the backend uses the same client with a different <code>RulesSource</code>.` },
      { p: 'Null Object / safe default', where: '<code>DEFAULT</code> returned by variant()', why: `Instead of an exception, a missing test or a broken rule gives the safe answer "use your old code". This turns the requirement "applications work without us" into one line of code that every path ends in.` },
      { p: '[[testable-code|Dependency injection]]', where: 'Constructor of ExperimentClient', why: `The source, the sink and the <code>Clock</code> come in from outside. Tests can freeze the day and check that an exposure is reported once per day.` }
    ],
    code: { lang: 'Java 21', src: `public final class ExperimentClient {
  public static final String DEFAULT = "default";          // "show your old code"
  private final AtomicReference<RulesSnapshot> rules;
  private final RulesSource source;
  private final ExposureSink sink;
  private final Clock clock;
  private final Set<String> reportedToday = ConcurrentHashMap.newKeySet();
  private volatile LocalDate day;

  public ExperimentClient(RulesSnapshot bundled, RulesSource source, ExposureSink sink, Clock clock) {
    this.rules = new AtomicReference<>(bundled);             // copy packed into the release
    this.source = source; this.sink = sink; this.clock = clock;
    this.day = LocalDate.now(clock);
  }

  public void start(ScheduledExecutorService timer) {
    timer.scheduleWithFixedDelay(this::refresh, 0, 30, TimeUnit.SECONDS);
  }

  /** Never blocks, never throws. */
  public String variant(String key, User user) {
    try {
      RulesSnapshot snap = rules.get();                      // read once: one version for this call
      Experiment e = snap.byKey().get(key);
      if (e == null) return DEFAULT;                         // stopped or unknown test
      if (!e.audience().test(user)) return e.control();      // not in the audience, not exposed
      int b = Bucketer.bucket(e.layer(), user.id());         // hash 1: does the user take part?
      if (b < e.from() || b >= e.to()) return e.control();
      String v = e.pick(Bucketer.bucket(e.key(), user.id())).name(); // hash 2: which version?
      expose(e.key(), user.id(), v, snap.version());
      return v;
    } catch (RuntimeException ex) {                          // a bad rule must not break the page
      return DEFAULT;
    }
  }

  private void expose(String key, String userId, String v, int version) {
    LocalDate today = LocalDate.now(clock);
    if (!today.equals(day)) { reportedToday.clear(); day = today; } // a rare double report is fine
    if (reportedToday.add(key + "|" + userId))               // add() is atomic: one thread wins
      sink.offer(new Exposure(key, userId, v, version, clock.instant()));
  }

  public void refresh() {
    try {
      int known = rules.get().version();
      source.fetchIfNewer(known)
            .filter(s -> s.version() > known)                // never go back to older rules
            .ifPresent(rules::set);                          // swap the whole snapshot at once
    } catch (Exception ex) {
      // keep the last good rules; the next try is in 30 seconds
    }
  }
}

public record RulesSnapshot(int version, Map<String, Experiment> byKey) {
  public RulesSnapshot { byKey = Map.copyOf(byKey); }        // frozen: safe to share
}

public record Experiment(String key, String layer, int from, int to,
                         List<Variant> variants, String control, Predicate<User> audience) {
  public Variant pick(int bucket) {                          // weights 50/50 -> buckets 0-4999, 5000-9999
    int left = bucket;
    for (Variant v : variants) {
      left -= v.weight() * Bucketer.BUCKETS / 100;
      if (left < 0) return v;
    }
    return variants.get(variants.size() - 1);                // only if weights were rounded down
  }
}

public final class Bucketer {
  public static final int BUCKETS = 10_000;
  private static final HashFunction MURMUR = Hashing.murmur3_32_fixed();   // Guava
  public static int bucket(String salt, String userId) {
    int h = MURMUR.hashString(salt + ":" + userId, StandardCharsets.UTF_8).asInt();
    return Integer.remainderUnsigned(h, BUCKETS);            // unsigned, like the JS library
  }
}` },
    conc: `<p>Hundreds of request threads call <code>variant</code> at once, and one timer thread calls <code>refresh</code>. The rules are shared, so they are made <b>immutable</b>: a <code>RulesSnapshot</code> and everything in it never change after construction. The timer builds a new one and publishes it with <code>AtomicReference.set</code>, which makes the whole object visible to all threads. Each call reads the reference once, so it works with one consistent version even if a swap happens a microsecond later.</p><p>The other shared state is the set of exposures already reported. <code>ConcurrentHashMap.newKeySet().add</code> is atomic: if two threads report user 42 at the same moment, only one gets <code>true</code>. The daily reset is deliberately not locked: in the worst case one exposure is sent twice around midnight, and the statistics job keeps only the first one anyway. No lock is ever held while doing input or output. See [[thread-safety]].</p>`,
    extend: `<p>The client depends on two interfaces, so changing the outside world means writing one new class (open for extension, closed for modification, from [[solid]]). For the twist "rules must stay secret", the backend runs the same <code>ExperimentClient</code> and the apps get a thin client that asks the backend once per session. For the privacy twist, a <code>ConsentCheckingSink</code> wraps the real sink and drops events of users who did not agree: a [[structural-patterns|Decorator]], with no change to the decision code.</p><p>What we did not abstract: the hash. It is a fixed function on purpose, because a second implementation would split users differently in different languages. Audience rules are a plain <code>Predicate</code>, not a class hierarchy, until the rule language really grows.</p>`,
    test: `<p>Unit tests use a fake <code>RulesSource</code>, a list as the <code>ExposureSink</code> and a fixed <code>Clock</code>. One behaviour each: the same user gets the same version 1,000 times; a user outside the bucket range gets the control and no exposure; the second call on the same day sends no second exposure, the first call the next day does; a rule that throws returns <code>DEFAULT</code>; an older rules version is ignored; a failing source keeps the old rules.</p><p>The most valuable test is the <b>shared test vector file</b>: a list of salt, user id and expected bucket, including names with umlauts, that the Java, JavaScript and Swift libraries must all pass. A statistical test checks that 100,000 random ids split close to 50/50. A concurrency test runs <code>variant</code> from 16 threads while another thread swaps snapshots, and checks that nothing throws.</p>`
  },
  twists: [
    { q: `Now the rules must stay secret, because competitors read the rules file to see which prices we are testing.`, a: `Go back to Contract. The pick "a library with a local rules file" flips for every app a stranger can inspect, such as the website and the mobile apps. The public rules file on the CDN disappears for them. Our own backend runs the same library and sends each app only its answers, such as "checkout-button: green". That is a network call, so the app asks once per session for all its tests and keeps the answers, and the under 1 ms goal holds only after that first call. Server code such as ranking keeps the local file, because nobody outside can read it. The hash, the layers, the exposure events and the statistics stay exactly the same.` },
    { q: `Now product managers want a first result one hour after a test starts, not the next morning.`, a: `Go back to Ask, then Go deep. The nightly statistics job becomes a [[batch-stream|streaming]] job that reads the event log and updates the groups every few minutes. The bigger change is statistical: looking every hour is exactly the peeking problem, so the fixed-size test must flip to a sequential method that stays honest however often you look, at the price of needing somewhat more users. One hour brings only about 2,000 users per group, so for most tests the honest answer is still "too early". The real gain is the SRM and error checks: a broken split or a harmful version shows after an hour instead of a day. The hash, the rules file and the exposure events stay.` },
    { q: `Now a privacy law says users must agree before they are tracked, and may ask for their data to be deleted within 30 days.`, a: `Go back to Scope. Users who did not agree may still get a version, because the hash stores nothing, but their exposures and purchases must not be recorded. So the library checks consent before it sends an exposure event. Groups get smaller and tests take longer. If a version changes who agrees, the SRM check fires, which is correct. Deletion is the hard part, because event files in object storage are written once and never edited. Rewriting them every week is expensive. Cheaper: put a random id in the events and keep the link to the account in one small table, then delete that row. Finished results hold no personal data and may stay. The decision path does not change.` }
  ],
  pitch: `The decision has to be instant and the same everywhere, so I calculate it and do not store it. A hash of the test name and the user id gives one of 10,000 buckets, and the rules say which bucket gets which version. The rules are a small file on a CDN. A library in each application loads it every 30 seconds and decides in memory, so no page waits for us, and the shop runs even if we are down. Tests that could disturb each other share a layer and get different users. When a user really sees the change, the library reports an exposure. A nightly job joins exposures with later purchases and compares the groups. Before it shows a winner, it checks that the groups have the right size and that the planned number of users is reached. A bad test can be stopped within a minute.`,
  asks: [
    { q: `Why not call a central service for each decision?`, a: `It would be on the path of every page in the company. Each call costs some milliseconds, and an outage would hit all products at once. The rules are small and change rarely, so it is better to bring the rules to the application.` },
    { q: `How do you raise a test from 10% to 50% without moving users?`, a: `Taking part and the version are two separate hashes. I only extend the range of buckets that take part. Everyone who was in stays in with the same version. What I do not change is the split between the versions.` },
    { q: `What if two teams test on the same page?`, a: `If the changes are independent, they are in different layers and I let them overlap. Each one is spread evenly over the other. If they could break each other, they share a layer and get different users. Then both need more time.` },
    { q: `The test shows no difference. What does that mean?`, a: `Only that we did not find one. I would look at the interval. If it goes from minus 0.1 to plus 0.1, there is nothing interesting. If it goes from minus 2 to plus 2, we had too few users and know nothing. These are very different messages.` },
    { q: `How do you get results with fewer users?`, a: `Count only exposed users, that is the first big gain. Then use what we know from before: if someone bought a lot last month, subtract that, so there is less noise. This is known as CUPED. And test bolder changes, since a large effect needs far fewer users.` },
    { q: `When does an A/B test not work?`, a: `When users influence each other. In a marketplace, if half the buyers get a discount, they take goods from the others, and the control group looks worse than it is. Then I would split by city or by week. It also does not work with 200 visitors a day.` },
    { q: `How does this relate to feature flags?`, a: `It is the same machine: rules, a hash, a local decision. A flag releases something slowly, and a test adds exposure events and statistics. I would build one library for both, so every careful release can become a test.` }
  ],
  quiz: [
    { q: `Why is the test name part of the text that is hashed?`, o: ['To make the hash faster to calculate', 'So that groups differ between tests', 'So that no two users get the same hash', 'To hide the user id in the event log'], a: 1, why: `Without it, every test would split the users in exactly the same way, and the effects of all tests would be mixed.` },
    { q: `You planned 50/50. After a week you have 52,000 and 48,000 users. What do you do?`, o: ['Show the result, averages do not depend on size', 'Remove 4,000 users from the larger group', 'Run one more week', 'Distrust the result and look for the cause'], a: 3, why: `A gap like this is not luck with so many users. Some of them are missing for a reason, and this reason can distort the averages.` },
    { q: `A team looks every morning and stops at "95% sure". What is wrong?`, o: ['Luck gets many chances to win', '95% is too strict for a small change', 'They should look in the evening, after the peak', 'Nothing, it saves time and users'], a: 0, why: `The 5% risk of a false winner is for a single look. Each extra look is another chance for luck.` },
    { q: `The rules file cannot be downloaded. What should the library do?`, o: ['Show an error so that somebody notices', 'Give everyone the new version', 'Use the last copy it has', 'Wait and try again until it is back'], a: 2, why: `A test is never more important than the shop. The last known rules are fine, and the old version is the safe choice.` },
    { q: `The tested button is on the checkout page. When is the exposure recorded?`, o: ['When the app starts and loads the rules', 'When the button is shown', 'When the user buys something', 'When the new button is shown, but not for the old one'], a: 1, why: `Users who never reach the page only add noise. Both groups must be recorded at the same point, or they cannot be compared.` },
    { q: `You want to find an improvement that is half as large. How many users do you need?`, o: ['About the same number', 'Twice as many', 'Four times as many', 'One and a half times as many'], a: 2, why: `The difference is squared in the formula. Half the difference needs four times the users. This is why tiny improvements are so expensive to prove.` }
  ],
  recap: [`If you can calculate a decision from fixed inputs, you do not need to store it or ask for it.`, `Bring small rules to the application and not every question to a service.`, `Add a salt to a hash when independent decisions use the same id.`, `Record what really happened, at the moment it happened, in both groups.`, `A system that gives advice needs checks that can say "I do not know".`, `Decide how you will judge before you see the numbers.`, `A helper tool must fail in such a way that the main product does not notice.`],
  sources: [
    { t: 'Google paper: Overlapping Experiment Infrastructure', u: 'https://research.google/pubs/overlapping-experiment-infrastructure-more-better-faster-experimentation/' },
    { t: 'Microsoft: Diagnosing sample ratio mismatch in A/B testing', u: 'https://www.microsoft.com/en-us/research/articles/diagnosing-sample-ratio-mismatch-in-a-b-testing/' },
    { t: 'Evan Miller: How Not To Run an A/B Test', u: 'https://www.evanmiller.org/how-not-to-run-an-ab-test.html' },
    { t: 'Amplitude docs: How randomization works', u: 'https://amplitude.com/docs/feature-experiment/under-the-hood/experiment-randomization' },
    { t: 'Optimizely: Feature Experimentation FAQs', u: 'https://support.optimizely.com/hc/en-us/articles/38936054583053-Feature-Experimentation-FAQs' }
  ]
});
