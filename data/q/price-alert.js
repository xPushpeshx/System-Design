SD.q({
  id: 'price-alert',
  story: `A shoe shop has 10,000 customers who said "call me when these boots cost less than 80". One way is to phone each of them every morning and ask: "Is 95 low enough for you?" The clever shopkeeper keeps a box of cards for each pair of boots, sorted by the wished price. When the boots drop from 95 to 78, she opens that one box, takes out all cards of 78 and higher, calls those people, and throws the cards away. All other cards in the shop stay untouched. This sorted box is the whole idea.`,
  core: `The beginner's question is "for each alert, has the price dropped far enough?". With 50 million alerts that is an endless amount of useless work. The trick is to <b>turn the question round</b>: "this one price has changed, so which alerts does it touch?". After that, the hard part is the word <em>once</em>: one notification for each alert, although messages repeat and prices jump up and down around the target.`,
  clarify: [
    { q: `Prices of what: products in shops, or shares and coins?`, a: `Products in an online shop. We also discuss what changes for fast markets.`, why: `A product changes its price a few times a day. A coin changes many times a second. The idea stays the same, but the place where the alerts are kept changes.` },
    { q: `Do the prices come to us, or must we collect them?`, a: `Our own price service publishes each change.`, why: `Reading prices from other websites is a project of its own, close to the [[q:web-crawler|web crawler]].` },
    { q: `Does an alert fire once, or every time?`, a: `Once. The user can choose "tell me again", and then it must first go clearly above the target again.`, why: `Without this rule, a price that moves between 79.90 and 80.10 sends a message every few minutes.` },
    { q: `How quickly must the user know?`, a: `Within one minute.`, why: `Enough for a queue, and too short for a job that scans all alerts every hour.` },
    { q: `What is worse: a missed alert or a double one?`, a: `A missed one. But a double one is also not acceptable.`, why: `So we deliver at least once, and filter repeats. We also need a safety net that finds forgotten alerts.` },
    { q: `How many alerts can one product have?`, a: `10 on average, and up to 300,000 for a new game console.`, why: `The average is harmless. One price change of the console creates 300,000 messages at once, and that shapes the sending part.` }
  ],
  fr: [`A user sets an alert: this product, at or below this price.`, `When the price reaches the target, the user gets one notification.`, `If the price is already low enough, the user hears it immediately.`, `The user can list, change and delete alerts.`, `An optional repeat: the alert becomes active again after the price has gone up.`],
  out: [`Collecting prices from other shops`, `Alerts such as "10% below the average of the month"`, `How push messages and emails are sent (see [[q:notification-system|notification system]])`, `Drawing the price history`],
  nfr: [
    { k: 'Delay', v: '99% of notifications leave within 60 seconds of the price change', why: 'A good price may last an hour, and stock may run out sooner.' },
    { k: 'Completeness', v: 'No alert is forgotten', why: 'The user trusts us and has stopped looking. If we miss it, they never come back.' },
    { k: 'No repeats', v: 'One notification per alert', why: 'Two messages about the same thing are the quickest way to have notifications switched off.' },
    { k: 'Truth', v: 'The price in the message comes from a real, recent change', why: 'A message about a price that was wrong or is long gone makes people angry.' }
  ],
  est: {
    inputs: [
      { k: 'alerts', l: 'Active alerts', v: 5e7, min: 1000, max: 5e9 },
      { k: 'items', l: 'Products', v: 5e6, min: 100, max: 5e8 },
      { k: 'ch', l: 'Price changes per day', v: 2e7, min: 1000, max: 1e11 },
      { k: 'peak', l: 'Peak compared with average', v: 10, min: 1, max: 100, u: 'times' },
      { k: 'fire', l: 'Alerts that fire each day', v: 0.5, min: 0.01, max: 20, u: '%' },
      { k: 'hot', l: 'Alerts on the most wanted product', v: 300000, min: 10, max: 10000000 }
    ],
    rows: [
      { l: 'Price changes per second, average', f: v => v.ch / 86400, n: 'Each one causes one lookup.' },
      { l: 'Price changes per second, at peak', f: v => v.ch / 86400 * v.peak, n: 'Shops change many prices together, for example at midnight or when a sale starts.' },
      { l: 'Alerts checked per second if we scan all every minute', f: v => v.alerts / 60, n: 'This is the naive design. Nearly every check says "no".' },
      { l: 'Alerts per product, average', f: v => v.alerts / v.items, n: 'A single lookup touches a handful of rows.' },
      { l: 'Notifications per day', f: v => v.alerts * v.fire / 100, n: 'The useful work. Compare it with the scan above.' },
      { l: 'Size of all alerts with their index', f: v => v.alerts * 200, u: 'B', n: 'At about 200 bytes each. It fits in the memory of one server.' },
      { l: 'Seconds to send the most wanted product, at 10,000 per second', f: v => v.hot / 10000, u: 's', n: 'If one price change touches everybody who waits for it.' }
    ],
    so: `A scan every minute would check about 833,000 alerts a second, to find about <b>3 that fire</b> (250,000 a day). Turned round, the work is about 231 small lookups a second, or 2,300 at peak, and one database with the right index does it. The remaining problem is the crowd behind a single product: 300,000 messages take 30 seconds even at 10,000 a second.`
  },
  api: [
    { sig: `POST /v1/alerts\n{ "productId": "p_81", "targetCents": 8000, "currency": "EUR", "repeat": false }\n-> 201 { "id": "al_5", "state": "ARMED", "currentCents": 9500 }`, d: `Creates an alert. The answer contains the current price. If it is already low enough, the state is <code>FIRED</code> at once and the app shows it.` },
    { sig: `GET /v1/alerts?state=ARMED\n-> 200 { "alerts": [ { "id": "al_5", "productId": "p_81", "targetCents": 8000 } ] }`, d: `The list of the user.` },
    { sig: `PATCH /v1/alerts/{id}\n{ "targetCents": 7500 }\n-> 200 { "state": "ARMED" }`, d: `Changes the target and arms the alert again, so that it can fire for the new target.` },
    { sig: `DELETE /v1/alerts/{id}\n-> 204`, d: `Deletes the alert. A message that is already on its way may still arrive. The sender checks once more just before sending, which makes this rare.` },
    { sig: `Event on the stream "price-changes"   (key: productId)\n{ "productId": "p_81", "version": 412, "oldCents": 9500, "newCents": 7800, "at": "..." }`, d: `What the price service publishes. The version goes up with each change of a product, so we can recognise old messages. Prices are whole cents.` }
  ],
  data: [
    { t: 'alerts', store: 'PostgreSQL, sharded by product when needed', cols: [['id', 'bigint, primary key'], ['user_id', 'bigint, indexed', 'For the list of the user'], ['product_id', 'bigint'], ['target_cents', 'bigint'], ['state', 'ARMED, FIRED or OFF'], ['rearm_cents', 'bigint, null', 'Only for repeating alerts: above this price it is armed again'], ['fire_count', 'int', 'Part of the id of each notification']], why: `One index does the whole job: <code>(product_id, target_cents)</code>, only for rows with the state ARMED. It is the sorted box of cards.` },
    { t: 'product_prices', store: 'PostgreSQL (price service)', cols: [['product_id', 'bigint, primary key'], ['price_cents', 'bigint'], ['version', 'bigint', 'Plus 1 for each change'], ['changed_at', 'timestamp']], why: `The truth about the current price. New alerts and the safety sweep look here.` },
    { t: 'matcher_progress', store: 'Same database as alerts', cols: [['product_id', 'bigint, primary key'], ['last_version', 'bigint', 'The newest change already handled']], why: `If version 411 arrives after 412, we skip it. Otherwise an old low price could fire alerts although the price has gone up again.` },
    { t: 'notification_outbox', store: 'Same database as alerts', cols: [['id', 'text, primary key', 'alert id plus fire_count, for example al_5:1'], ['user_id, product_id, price_cents', 'content of the message'], ['sent_at', 'timestamp, null']], why: `Written in the same transaction that sets the alert to FIRED. So "fired, but nobody was told" cannot happen. See [[outbox]].` }
  ],
  evolve: [
    { n: 'A job that checks all alerts', how: `Every minute, a job reads all alerts, gets the price of each product, and compares.`, breaks: `With 1,000 alerts this is perfect, and you should do exactly this. With 50 million it means 833,000 checks a second, nearly all for nothing, and one run takes longer than a minute.` },
    { n: 'Start from the price change', how: `The price service publishes each change. For each one we ask the database: which armed alerts for this product have a target at or above the new price? An index answers in about a millisecond.`, breaks: `The program sends the notification and then marks the alert as fired. If it crashes in between, the next run sends again. If it marks first and then crashes, nobody is told.` },
    { n: 'Fire once', how: `In one transaction: change the state from ARMED to FIRED and write the message into the outbox. A separate sender delivers it, with an id that stays the same for repeats.`, breaks: `The game console drops in price. 300,000 alerts fire in one transaction, which runs for a long time, and the sender is busy for 30 seconds. Everybody else waits behind it.` },
    { n: 'Small groups and a fair queue', how: `Fire at most 1,000 alerts in one transaction, then the next 1,000. Very large groups go into a separate lane of the notification queue.`, breaks: `Two silent problems are left: an event that never arrived, and an alert created in the same moment as the price change.` },
    { n: 'A safety sweep', how: `Once an hour a quiet job compares all armed alerts with the current prices, product by product. What it finds is fired in the normal way, and counted.`, breaks: `It is the naive scan again, but slow, cheap, and only a net. If it finds more than a handful, there is a bug in the main path.` }
  ],
  diagram: {
    nodes: [
      { id: 'src', l: 'Shops and\nprice feeds', kind: 'external', c: 0, r: 1, d: `Send new prices: people in the shop system, partners, or automatic pricing.`, x: `Prices stay as they were. No change means no alert, which is correct.` },
      { id: 'price', l: 'Price service', kind: 'service', c: 1, r: 1, d: `Saves the new price with a higher version number and publishes the change, through an outbox.`, x: `Price changes wait. No alert is lost, only late.` },
      { id: 'pdb', l: 'Current prices', kind: 'db', c: 1, r: 0, d: `One row for each product with the price that is valid now.`, x: `A standby takes over. New alerts cannot be checked against the current price until then.` },
      { id: 'st', l: 'Price changes', kind: 'queue', c: 2, r: 1, d: `A stream split into parts by product id, so that the changes of one product stay in order.`, x: `Changes wait in the outbox of the price service. The stream itself is copied to several machines.` },
      { id: 'match', l: 'Matcher', kind: 'worker', c: 3, r: 1, d: `For each change, finds the alerts that it touches and fires them in groups of 1,000.`, x: `Another copy continues at the last saved position. Alerts that had fired are no longer ARMED, so they do not fire again.` },
      { id: 'adb', l: 'Alerts', kind: 'db', c: 3, r: 2, d: `All alerts, sorted by product and target through an index, and the outbox of messages.`, x: `No alert fires until the standby takes over. The changes wait in the stream, so the delay grows but nothing is missed.` },
      { id: 'user', l: 'User', kind: 'client', c: 0, r: 3, d: `Sets alerts in the app and receives the push message or the email.`, x: `A phone that is switched off gets the push message later. The app also shows fired alerts in a list.` },
      { id: 'api', l: 'Alert API', kind: 'service', c: 1, r: 2, d: `Creates, changes and deletes alerts. After saving a new one it checks the current price.`, x: `Users cannot set alerts for a moment. Existing ones continue to work.` },
      { id: 'nq', l: 'Notification\nqueue', kind: 'queue', c: 4, r: 2, d: `Holds messages to send. One lane for normal alerts and one for very large groups.`, x: `Messages wait in the outbox table.` },
      { id: 'send', l: 'Notification\nsystem', kind: 'worker', c: 4, r: 3, d: `Chooses push or email, respects quiet hours, and drops a message whose id it has already sent.`, x: `Messages wait. If they wait too long, it checks the price again before sending.` },
      { id: 'sweep', l: 'Safety sweep', kind: 'worker', c: 4, r: 1, d: `Goes slowly through all products once an hour and looks for armed alerts that should have fired.`, x: `Nothing happens today. But missed alerts are no longer found, so alert when a run is skipped.` }
    ],
    edges: [['src', 'price', 'new price'], ['price', 'pdb', 'save'], ['price', 'st', 'outbox', 1], ['st', 'match', 'in order', 1], ['match', 'adb', 'find, fire'], ['sweep', 'adb', 'missed any?'], ['api', 'price', 'price now?'], ['user', 'api', 'set alert'], ['api', 'adb', 'save alert'], ['adb', 'nq', 'outbox', 1], ['nq', 'send', '', 1], ['send', 'user', 'push, email', 1]],
    flows: [
      { n: 'A price drops', steps: [['src', 'price', 'The boots now cost 78.00 and no longer 95.00.'], ['price', 'pdb', 'The price service saves 7800 with version 412.'], ['price', 'st', 'The change is published.'], ['st', 'match', 'The matcher that is responsible for this product receives it.'], ['match', 'adb', 'It asks for armed alerts of this product with a target of 7800 or more. There are three.'], ['match', 'adb', 'In one transaction, the three become FIRED and three messages are written into the outbox.'], ['adb', 'nq', 'The messages go into the queue.'], ['nq', 'send', 'The notification system takes them.'], ['send', 'user', 'The phone shows: "Boots: now 78.00".']] },
      { n: 'Set an alert', steps: [['user', 'api', 'The user wants to know when the boots cost 80.00 or less.'], ['api', 'adb', 'First the alert is saved as ARMED.'], ['api', 'price', 'Only then does the API ask for the current price.'], ['api', 'adb', 'If the price is already at or below the target, the API fires the alert with the same conditional step that the matcher uses.'], ['user', 'api', 'The user sees the alert and the current price.']] },
      { n: 'The safety net', steps: [['sweep', 'adb', 'For each product the sweep asks: is any alert still ARMED although its target is at or above the current price?'], ['sweep', 'adb', 'It finds one, created in the second of a price change. It fires it with the normal transaction.'], ['adb', 'nq', 'The message leaves as usual, a little late.'], ['nq', 'send', 'A counter called "found by sweep" goes up by one. Somebody looks at this number every week.']] }
    ]
  },
  deep: [
    { t: 'Turn the question round', h: `<p>An alert is a saved search. Normally the data is stored and the questions come in. Here the <b>questions are stored and the data comes in</b>. So build the index over the questions.</p><p>Take the alerts of one product, sorted by target: 60, 75, 78, 80, 90. The price falls to 78. Who is touched? Everybody whose target is 78 or higher: 78, 80, 90. They are neighbours in the sorted list. The database jumps to the first one and reads on, without looking at 60 and 75. It also never sees the alerts of the other 5 million products.</p><p>A database index on <code>(product_id, target_cents)</code> is exactly this sorted list. Because of the condition <code>WHERE state = 'ARMED'</code> it contains only active alerts. See [[indexing]].</p><p>Look at the rule we used: "target at or above the new price", and not "target between the old and the new price". Both give the same result when all goes well. But if a message is lost, the second rule misses these people for ever. The first one finds them at the next change. A rule that looks at the <em>state</em> repairs itself, and a rule that looks at the <em>difference</em> does not.</p>`, code: `CREATE INDEX armed_alerts ON alerts (product_id, target_cents)\n WHERE state = 'ARMED';\n\n-- price of product 81 is now 7800: fire the next 1,000\nBEGIN;\nWITH due AS (\n  SELECT id FROM alerts\n   WHERE product_id = 81 AND state = 'ARMED' AND target_cents >= 7800\n   ORDER BY target_cents DESC LIMIT 1000\n   FOR UPDATE SKIP LOCKED\n), fired AS (\n  UPDATE alerts a SET state = 'FIRED', fire_count = fire_count + 1\n    FROM due WHERE a.id = due.id\n  RETURNING a.id, a.user_id, a.fire_count\n)\nINSERT INTO notification_outbox (id, user_id, product_id, price_cents)\nSELECT id || ':' || fire_count, user_id, 81, 7800 FROM fired;\nCOMMIT;\n-- repeat until no rows are left` },
    { t: 'Exactly one message', h: `<p>There are three places where one alert could become two messages. Each needs its own answer.</p><ul><li><b>The matcher reads the same change twice</b>, for example after a restart. The first time, the alerts became FIRED. The second time they are no longer ARMED, so the search finds nothing.</li><li><b>Two programs fire the same alert</b>: the matcher and the API, or the matcher and the sweep. Both change the state only if it is ARMED. One of them changes the row, the other changes none.</li><li><b>The sender crashes after sending</b> and before it has noted this. It will send again. The message id, <code>al_5:1</code>, is the same. Our notification system remembers ids and drops the second. Between us and the phone company a very small gap remains, and nobody can close it completely. See [[delivery-semantics]].</li></ul><p>And no message at all? State and outbox are written in one transaction. Either both are there or neither. If neither, the matcher has not saved its position in the stream, and reads the same change again.</p><p>Notice the pattern: <em>at least once</em> everywhere, plus a small check at each step that makes the repetition harmless. Together this feels like exactly once. See [[idempotency]].</p>` },
    { t: 'A price that shakes around the target', h: `<p>The target is 80.00. In an hour the price goes 80.10, 79.90, 80.20, 79.95, 80.05, 79.80. With a simple rule, a repeating alert would send three messages about nothing.</p><p>Your heating has the same problem and solves it with two limits. It switches on at 19 degrees and off at 21. Between them it changes nothing. This is called <b>hysteresis</b>: the way back needs a different limit. Monitoring tools use the same trick to stop alarms that switch on and off all the time, and call it a recovery threshold.</p><p>For us: the alert fires at 80.00. It is armed again only when the price has risen to 84.00, which is 5% above. In the example nothing more happens after the first message. If the boots later cost 95 and then fall to 79, the user hears about it again, and that is useful.</p><p>The search for "which alerts must be armed again?" is the mirror of the first one: for this product, all rows in state FIRED with <code>rearm_cents</code> at or below the new price. A second small index answers it.</p><p>How wide should the gap be? A few percent for products. For shares, take the usual movement of a day. You can also add a pause, such as "at most one message a day for each alert". It is simple and users understand it.</p>` },
    { t: 'The alert that is created at the wrong moment', h: `<p>The user sets a target of 80. In the same second the price falls from 95 to 78. Follow the steps in this order:</p><ol><li>The API reads the current price: 95. "Not yet low enough."</li><li>The matcher handles the change to 78 and searches for alerts. Ours does not exist yet.</li><li>The API saves the alert as ARMED.</li></ol><p>The price is 78, the alert says 80, and nobody will look at it until the next change, perhaps in three weeks. No error appears anywhere.</p><p>The cure costs nothing: <b>save first, then read the price.</b> Now go through all possible orders. If the new price was saved before our reading, we see 78 and fire the alert ourselves. If it is saved after our reading, then the change is published after our alert was stored, so the matcher finds it. There is no gap. If both see it, the conditional change of state lets only one win.</p><p>One condition is easy to miss: the API must read the price from the main database. A [[replication|replica]] may be a second old, or a cache a minute old, and then the gap is back.</p><p>The hourly sweep is there for everything that we did not think of.</p>` },
    { t: 'What changes for shares and coins', h: `<p>A busy share changes its price many times a second. With 10,000 instruments and 100,000 changes a second, a database query for each change is too much. The idea stays and moves into memory.</p><p>Give each instrument to one worker. It keeps two sorted lists: alerts for "falls to" and alerts for "rises to". Now only two numbers matter: the <b>highest</b> target among the "falls to" alerts and the <b>lowest</b> among the "rises to" alerts. As long as the price stays between them, nothing can fire. That check is two comparisons, so nearly all changes are finished in well under a microsecond. Only when one of these limits is crossed do we touch the list and the database.</p><p>Redis sorted sets offer the same structure as a service, if you do not want to write it yourself: one sorted set for each instrument, with the target as the score.</p><p>Two more differences. First, do not skip changes to save work: if the price touches 80 for one second, the user expects the alert, so look at the lowest price of each interval and not only the last. Second, decide whether the alert means "the last trade" or "the price at which I can buy". Those are different numbers, and traders will notice. See [[q:stock-prices|live stock prices]].</p>` }
  ],
  decisions: [
    { q: `What starts the work?`, options: [{ n: 'A clock: scan all alerts regularly', good: 'Ten lines of code. Never misses anything for long.', bad: 'The work grows with the number of alerts, even when no price changes.' }, { n: 'The price change', good: 'Work only where something happened. Quick.', bad: 'Needs a reliable stream of changes, and a net for lost ones.' }], pick: 1, why: `231 lookups a second replace 833,000 checks. We keep the scan as an hourly safety net.`, flip: `With fewer than about 100,000 alerts, or if "once a day" is fast enough, use the scan. It is easier to understand and to operate.` },
    { q: `Where do we search for alerts?`, options: [{ n: 'An index in the database', good: 'Search and "mark as fired" in one transaction. Nothing to keep equal.', bad: 'About a millisecond for each change. Enough for thousands a second.' }, { n: 'Sorted sets in Redis', good: 'Very fast and simple range search.', bad: 'A second copy that can differ from the database.' }, { n: 'In the memory of the workers', good: 'Fastest. Most changes need two comparisons.', bad: 'Must be loaded again after a restart. More code.' }], pick: 0, why: `2,300 changes a second at peak is easy for an indexed table, and one transaction makes "fire once" simple.`, flip: `For market prices with 100,000 changes a second, choose the memory of the workers, with the database as the truth behind it.` },
    { q: `May an alert fire again?`, options: [{ n: 'Only once, then it is finished', good: 'No surprises. Very easy to explain.', bad: 'The user must set it again after missing a sale.' }, { n: 'Again, after the price has clearly gone up', good: 'Set it once and forget it.', bad: 'Needs a second limit and an explanation in the app.' }], pick: 0, why: `For a product most people buy once. The repeat is an option for those who want it, and the same code supports both.`, flip: `For shares, where people watch the same limit for months, repeating with a gap is the better default.` },
    { q: `How do we divide the work between matchers?`, options: [{ n: 'By product', good: 'Changes of one product stay in order. Its alerts are together on one shard.', bad: 'A very popular product keeps one matcher busy.' }, { n: 'By user', good: 'The list of a user is in one place.', bad: 'Each price change must ask every shard.' }], pick: 0, why: `The price change is the most frequent question, so it should be answered in one place. The list of a user is asked rarely and can use a second index.`, flip: `If one product had many millions of alerts, I would split that product alone into several parts by user id, and each part handles the change.` }
  ],
  failures: [
    { if: `Somebody types 7.80 in place of 780.00 for a television.`, then: `Thousands of people get a happy message and then an angry one. Hold back drops of more than, say, 70% until the shop confirms them or ten minutes have passed. The notification system also checks the price again before sending.` },
    { if: `The matcher is down for 20 minutes.`, then: `Changes wait in the stream. After the restart it works through them in order. If a product changed three times, only its newest version matters, so it can skip the older ones. Alerts are late, not lost.` },
    { if: `The price falls and goes up again before the message leaves.`, then: `The price was really low, but the user will be disappointed. If the message is older than a few minutes, check the current price. If it is above the target, arm the alert again and send nothing.` },
    { if: `300,000 alerts fire for one product.`, then: `They are fired in groups of 1,000, highest targets first, and sent through the lane for large groups in about 30 seconds. Other alerts use the normal lane. Our shop must also be ready: thousands of people will open the same page in the same minute.` },
    { if: `Two changes of the same product arrive in the wrong order.`, then: `Version 411 comes after 412. The matcher compares with the last handled version and skips the old one. Without the version, an old low price could fire alerts although the product is expensive again.` },
    { if: `A user creates 100,000 alerts with a script.`, then: `Limit the number of active alerts for each account, for example to 200. It also makes the size of the table predictable. See [[rate-limiting]].` }
  ],
  mistakes: [
    { m: `Looping over all alerts and asking for the price of each product.`, fix: `Start from the product whose price changed. Then the work depends on changes and not on the number of alerts.` },
    { m: `Sending the message first and marking the alert afterwards.`, fix: `A crash in between sends it twice. Change the state and write the message in one transaction, then send.` },
    { m: `Checking the price first and saving the alert second.`, fix: `A price change in between is missed, without any error. Save first, then read the current price from the main database.` },
    { m: `Comparing prices as floating-point numbers.`, fix: `79.99 may be stored as 79.98999. Use whole cents and compare integers. Compare only prices in the same currency.` },
    { m: `An index on target price without the product.`, fix: `It would find everyone who wants to pay more than 78 for anything. The product must be the first column, then the target.` },
    { m: `Forgetting people who do not need the alert any more.`, fix: `Let alerts end after, say, a year, with a friendly question before. Otherwise the table only ever grows.` }
  ],
  lld: {
    zoom: `We open the <b>Matcher</b> box, plus the small piece of the <b>Alert API</b> that shares its rule, because together they hold every subtle decision on this page: skip old versions, hold a suspicious drop, re-arm with a gap, fire in groups of 1,000, choose a lane, and save progress last. The SQL from the deep dive lives behind an <code>AlertStore</code> interface; here we design the Java around it. The stream, the price database and the notification system stay outside. The safety sweep reuses the same <code>fireBatch</code> method, so it needs no code of its own here.`,
    flow: [
      `The stream consumer for one partition calls <code>Matcher.handle(event)</code> with a <code>PriceChanged</code>: product 81, version 412, from 9500 to 7800 cents.`,
      `<code>AlertStore.lastVersion(81)</code> returns 411, so the event is new. If it had returned 412 or more, the matcher would stop at once: an old message must never fire alerts.`,
      `<code>SuspiciousDropRule.shouldHold</code> checks for a drop of more than 70%. Such an event goes to <code>RetryScheduler.later</code> for 10 minutes; if the shop corrects the typo meanwhile, the correction has a higher version and the held event becomes stale.`,
      `<code>AlertStore.rearm</code> turns FIRED repeating alerts back to ARMED where the price has risen to their re-arm limit. This runs before firing and can never fire anything itself.`,
      `<code>AlertStore.fireBatch</code> fires up to 1,000 armed alerts with a target at or above 7800, highest targets first, in one short transaction with their outbox rows. It loops while a batch comes back full. The first batch uses the NORMAL lane, later ones the BULK lane.`,
      `Only after all batches, <code>saveVersion(81, 412)</code> records progress. A crash before that line makes the event run again, and the second run finds nothing armed.`,
      `<b>New alert:</b> <code>AlertService.create</code> saves the alert first, then reads the current price from the main database with <code>PriceReader</code>. If it is already low enough, <code>fireOne</code> uses the same "only if ARMED" step as the matcher, so whoever comes second changes nothing.`
    ],
    classes: [
      { n: 'Matcher', kind: 'class', role: `Turns one price change into fired alerts, in the safe order. One consumer per stream partition calls it, so a product is never handled by two threads.`, has: ['AlertStore store', 'SuspiciousDropRule dropRule', 'RetryScheduler retry'], does: ['void handle(PriceChanged e)'] },
      { n: 'AlertService', kind: 'class', role: `The part of the Alert API with a race in it: creating an alert. Save first, then check the price.`, has: ['AlertStore store', 'PriceReader prices', 'LongSupplier ids'], does: ['Alert create(long userId, long productId, long targetCents, boolean repeat)'] },
      { n: 'PriceChanged', kind: 'record', role: `One event from the stream. Prices are whole cents; the version rises by one per change of a product.`, has: ['long productId', 'long version', 'long oldCents', 'long newCents', 'Instant at', 'int holds'], does: ['PriceChanged heldOnce()'] },
      { n: 'Alert', kind: 'record', role: `One saved question. Knows how to compute its own re-arm limit, 5% above the target, in integer cents.`, has: ['long id, userId, productId', 'long targetCents', 'AlertState state', 'Long rearmCents  (null if it fires only once)', 'int fireCount'], does: ['static Alert armed(long id, long userId, long productId, long targetCents, boolean repeat)'] },
      { n: 'AlertState, Lane', kind: 'enum', role: `The life of an alert, and the two lanes of the notification queue.`, has: ['ARMED, FIRED, OFF', 'NORMAL, BULK'] },
      { n: 'SuspiciousDropRule', kind: 'class', role: `One business rule, kept apart so it can be tuned or switched off: hold a drop of more than 70% once.`, has: ['int maxDropPercent'], does: ['boolean shouldHold(PriceChanged e)'] },
      { n: 'AlertStore', kind: 'interface', role: `The alerts database. Each method is one transaction, and the firing methods change a row only while it is ARMED.`, does: ['long lastVersion(long productId)', 'void saveVersion(long productId, long version)  // only ever raises it', 'int rearm(long productId, long priceCents)', 'int fireBatch(long productId, long priceCents, int limit, Lane lane)', 'Alert insert(Alert a)', 'boolean fireOne(long alertId, long priceCents)'] },
      { n: 'PriceReader', kind: 'interface', role: `Reads the current price from the main price database, never a replica or cache, or the gap from the deep dive comes back.`, has: ['record CurrentPrice(long cents, long version)'], does: ['CurrentPrice current(long productId)'] },
      { n: 'RetryScheduler', kind: 'interface', role: `Puts an event back on a delay queue. The matcher does not care how the delay is built.`, does: ['void later(PriceChanged e, Duration delay)'] }
    ],
    patterns: [
      { p: 'Idempotent consumer', where: 'Matcher.handle with lastVersion, conditional firing and saveVersion last', why: `The stream delivers at least once. Three small checks make a repeat harmless: an old version is skipped, an alert that is no longer ARMED cannot fire, and progress is saved only after the work. See [[idempotency]].` },
      { p: '[[state-machines|State machine]]', where: 'AlertState, changed only by AlertStore', why: `ARMED to FIRED, and back only through <code>rearm</code>. Every writer (matcher, API, sweep) uses the same conditional step, so two of them can never both fire one alert.` },
      { p: '[[behavioural-patterns|Strategy]], in small', where: 'SuspiciousDropRule', why: `"Hold big drops" is a product decision that will change (by category, by shop). It lives in one class with one method, so it can be replaced without touching the matcher.` },
      { p: '[[testable-code|Dependency injection]]', where: 'Constructors of Matcher and AlertService', why: `Tests run the whole matching logic against an in-memory store, and can make <code>saveVersion</code> throw to simulate a crash at the worst moment.` }
    ],
    code: { lang: 'Java 21', src: `public record PriceChanged(long productId, long version, long oldCents, long newCents, Instant at, int holds) {
  PriceChanged heldOnce() { return new PriceChanged(productId, version, oldCents, newCents, at, holds + 1); }
}

public record Alert(long id, long userId, long productId, long targetCents,
                    AlertState state, Long rearmCents, int fireCount) {
  static Alert armed(long id, long userId, long productId, long targetCents, boolean repeat) {
    Long rearm = repeat ? Math.ceilDiv(targetCents * 105, 100) : null;  // 8000 -> 8400, integers only
    return new Alert(id, userId, productId, targetCents, AlertState.ARMED, rearm, 0);
  }
}

public final class SuspiciousDropRule {
  private final int maxDropPercent;                                // for example 70
  public SuspiciousDropRule(int maxDropPercent) { this.maxDropPercent = maxDropPercent; }

  boolean shouldHold(PriceChanged e) {                             // 78000 -> 780 is probably a typo
    return e.holds() == 0 && e.oldCents() > 0
        && (e.oldCents() - e.newCents()) * 100 > e.oldCents() * maxDropPercent;
  }
}

public final class Matcher {
  static final int BATCH = 1_000;
  private final AlertStore store;
  private final SuspiciousDropRule dropRule;
  private final RetryScheduler retry;

  public Matcher(AlertStore store, SuspiciousDropRule dropRule, RetryScheduler retry) {
    this.store = store; this.dropRule = dropRule; this.retry = retry;
  }

  public void handle(PriceChanged e) {
    if (e.version() <= store.lastVersion(e.productId())) return;  // old or repeated: newer price already handled
    if (dropRule.shouldHold(e)) {
      retry.later(e.heldOnce(), Duration.ofMinutes(10));          // a correction gets a higher version
      return;                                                     // and makes this one stale
    }
    store.rearm(e.productId(), e.newCents());                     // FIRED with rearm_cents <= price -> ARMED
    int fired;
    int batch = 0;
    do {                                                          // each batch: one short transaction
      Lane lane = batch++ == 0 ? Lane.NORMAL : Lane.BULK;         // a crowd cannot block everyone else
      fired = store.fireBatch(e.productId(), e.newCents(), BATCH, lane);
    } while (fired == BATCH);
    store.saveVersion(e.productId(), e.version());                // last: a crash before this repeats harmlessly
  }
}

public final class AlertService {
  private final AlertStore store;
  private final PriceReader prices;
  private final LongSupplier ids;

  public AlertService(AlertStore store, PriceReader prices, LongSupplier ids) {
    this.store = store; this.prices = prices; this.ids = ids;
  }

  public Alert create(long userId, long productId, long targetCents, boolean repeat) {
    if (targetCents <= 0) throw new IllegalArgumentException("target must be positive");
    Alert saved = store.insert(Alert.armed(ids.getAsLong(), userId, productId, targetCents, repeat)); // 1. save
    PriceReader.CurrentPrice now = prices.current(productId);    // 2. then read, from the main database
    if (now.cents() <= targetCents && store.fireOne(saved.id(), now.cents()))  // same "only if ARMED" step
      return new Alert(saved.id(), userId, productId, targetCents, AlertState.FIRED, saved.rearmCents(), 1);
    return saved;                                                 // the matcher will see the next change
  }
}` },
    conc: `<p>The stream is split by product, and each partition has one consumer thread, so <code>handle</code> never runs twice at once for the same product. That is why reading <code>lastVersion</code> and later saving the version needs no Java lock. During a rebalance two consumers may briefly own the same partition; <code>saveVersion</code> only ever raises the value (<code>GREATEST</code> in SQL), so the newest one wins.</p><p>Across processes, three writers can touch the same alert: the matcher, <code>AlertService.create</code> and the sweep. All of them fire through the same conditional update, <code>WHERE state = 'ARMED'</code>, and <code>fireBatch</code> locks rows with <code>FOR UPDATE SKIP LOCKED</code>, so two writers never wait on each other and never fire one row twice. Batches of 1,000 keep each transaction short, so a 300,000-alert product does not hold locks for 30 seconds.</p><p>Both service classes have only <code>final</code> fields and are safe to share.</p>`,
    extend: `<p>The likely changes each land in one class. A second kind of alert, "rises to", is a mirror query in <code>AlertStore</code> and one more call in <code>handle</code>. A different hold rule per category replaces <code>SuspiciousDropRule</code>. The third twist (a feed without versions) changes only the start of <code>handle</code>: ignore the event's price, read <code>PriceReader.current</code>, and use that. That is the Single Responsibility idea from [[solid]]: deciding <em>which</em> price to trust is separate from deciding <em>which alerts</em> it touches.</p><p>What we did not abstract: the batch size and the lanes. They are constants and an enum, because nobody has asked for a different policy, and the second twist (moving to in-memory matching) would replace this loop anyway.</p>`,
    test: `<p>Use an in-memory <code>AlertStore</code> that keeps the same rules, a recording <code>RetryScheduler</code>, and a fake <code>PriceReader</code>. One behaviour per test: a drop to 7800 fires targets 7800, 8000 and 9000 but not 7500; the same event twice fires nothing the second time; version 411 after 412 fires nothing; a drop from 78000 to 780 is held once and fires when it comes back; 2,500 matching alerts give batches of 1,000, 1,000 and 500, with only the first in the NORMAL lane; a repeating alert re-arms at 8400 and not at 8300.</p><p>For the creation race, run <code>create</code> while the matcher handles a drop to the same price, in both orders, and assert exactly one outbox row. Make <code>saveVersion</code> throw once, run the event again, and assert no new outbox rows.</p>`
  },
  twists: [
    { q: `Now the prices come from other shops' websites, and nobody sends us change events.`, a: `Go back to <b>Scope</b>, where collecting prices was left out. A crawler now decides how fresh we are, and "within one minute" for 5 million products is not possible. So crawl by value: products with many armed alerts, such as the console, every minute, quiet ones once a day. The crawler compares each price with the last one and publishes a change to the same stream, so the matcher, the index and the outbox stay unchanged. "Truth" gets harder: a page can show a wrong price for a moment, so a drop of more than 30% is read a second time before alerts fire. See [[q:web-crawler|web crawler]].` },
    { q: `Now there are 5 billion alerts and 2 billion price changes a day, 100 times more.`, a: `Go back to <b>Size</b>. Peak becomes about 230,000 changes a second, and the alerts with their index about 1 TB. One database is no longer enough, so shard alerts by product, with one matcher group per shard reading its part of the stream. At this rate the decision "Where do we search for alerts?" moves towards the memory of the workers: each keeps the highest "falls to" target per product, so most changes end with one comparison, and the database is touched only when an alert really fires. The hourly sweep becomes a daily one per shard. Fire-once transactions and the outbox stay.` },
    { q: `Now a partner's price feed has no version numbers and often delivers changes out of order.`, a: `Go back to <b>Break it</b>. The matcher can no longer skip old messages by version, so an old low price could fire alerts after the price went up again. The fix is to stop trusting the content of the event. Treat each event only as a hint: "product 81 changed". The matcher then reads the current price from the main price database and searches with that. Two events in the wrong order now both lead to the same, correct price. <code>matcher_progress</code> disappears. The price service must still save in the right order, so it keeps the newest time it has seen from the partner. The index and fire-once stay.` }
  ],
  pitch: `The key is to turn the question round. I do not check 50 million alerts against prices. When one price changes, I look up the alerts it touches. They are in a table with an index on product and target price, only for armed alerts, so it is one short range search: all targets at or above the new price. Changes arrive in a stream split by product, about 230 a second. In one transaction the matcher turns alerts from armed to fired and writes messages into an outbox, in groups of 1,000. Because the state must be armed, a repeated change fires nothing. Repeating alerts are armed again only when the price has risen clearly above the target, so a shaking price stays quiet. New alerts are saved first and then compared with the current price. An hourly sweep catches anything missed. The worst case is one popular product with 300,000 alerts.`,
  asks: [
    { q: `Why not put everything in Redis sorted sets?`, a: `It works well: one sorted set for each product, with the target as the score. But then I must keep Redis and the database equal, and firing an alert touches both. At 2,300 changes a second at peak, an indexed table is fast enough and gives me one transaction. I would move to Redis or memory for market prices.` },
    { q: `How do you support "10% cheaper than today"?`, a: `When the alert is created I calculate the target: the current price times 0.9, rounded to cents. After that it is a normal alert. "10% below the average of the last 30 days" is harder, because the target moves. I would calculate the average once a day and update those targets in a job.` },
    { q: `What if the stream loses a message?`, a: `Two things help. I search for all armed alerts at or above the new price, so the next change of that product also finds the forgotten ones. And the hourly sweep compares everything with the current prices. I count what the sweep finds. If the number grows, I look for the bug.` },
    { q: `How would you handle many currencies?`, a: `An alert has a currency and is compared only with the price in that currency. If the shop has one price per country, I treat product and country as the key. I would not convert prices with the exchange rate, because then alerts would fire when the rate moves although the shop changed nothing.` },
    { q: `How do you shard this?`, a: `By product id, so each change goes to one shard. I would wait, though: 50 million alerts with indexes are about 10 GB. The list of a user's alerts then needs all shards or a second table by user. I would choose the second table, filled from events.` },
    { q: `Who gets the message first when 300,000 people wait?`, a: `Somebody must be first, and 30 seconds can matter if stock is small. I send the highest targets first, because these people wanted it most. Order of creation would also be fair. I would ask the product team, and write the rule down for users. If stock is tiny, I would connect it to a waiting list.` }
  ],
  quiz: [
    { q: `A price falls from 95 to 78. Which armed alerts of this product should fire?`, o: ['Those with a target below 78', 'Those with a target of 78 or more', 'Those with a target of exactly 78', 'All alerts of the product'], a: 1, why: `"At or below 80" is true at 78, so targets of 78 and above have been reached.` },
    { q: `Why is starting from the price change so much cheaper than a regular scan?`, o: ['Prices are smaller than alerts', 'The database is faster in the evening', 'Streams need no storage', 'Work is done only for products that really changed'], a: 3, why: `The scan looks at 50 million alerts, and nearly all of them belong to products whose price did not move.` },
    { q: `The matcher handles the same price change twice. Why does the user get one message?`, o: ['After the first time, the alert is no longer ARMED', 'The stream removes repeats', 'The phone hides repeats', 'The second change has a new price'], a: 0, why: `The search and the update look only at armed alerts. The second run finds none.` },
    { q: `A repeating alert at 80.00 is armed again only above 84.00. What does this prevent?`, o: ['Alerts for expensive products', 'Missed alerts', 'Many messages when the price moves slightly around 80.00', 'Alerts at night'], a: 2, why: `The gap between the two limits is called hysteresis. Small movements inside it change nothing.` },
    { q: `Why save a new alert before reading the current price?`, o: ['Saving is slower', 'A price change between the two steps would otherwise be missed', 'The price needs the alert id', 'To show the alert sooner'], a: 1, why: `With "read, then save" there is a moment in which the matcher cannot see the alert and the API has an old price.` },
    { q: `In which order should the index columns be?`, o: ['target, then product', 'state, then user', 'product, then target', 'user, then product'], a: 2, why: `First jump to the one product that changed, then read its targets in sorted order.` }
  ],
  recap: [`When questions are stored and data arrives, build the index over the questions.`, `Let the amount of work depend on what changed, not on how much you have stored.`, `A rule about the current state repairs itself after a lost message. A rule about the difference does not.`, `Change the state and write the message in one transaction, then send.`, `Use two limits when a value shakes around one.`, `Save first, then check. It closes the gap between two processes.`, `Keep a slow, simple check as a safety net, and count what it finds.`],
  sources: [
    { t: 'Hello Interview: Design a price tracking service (CamelCamelCamel)', u: 'https://www.hellointerview.com/learn/system-design/problem-breakdowns/camelcamelcamel' },
    { t: 'TechInterview.org: Price alert system, low-level design', u: 'https://www.techinterview.org/post/3233467686/lld-price-alert/' },
    { t: 'Redis documentation: Sorted sets', u: 'https://redis.io/docs/latest/develop/data-types/sorted-sets/' },
    { t: 'PostgreSQL documentation: Partial indexes', u: 'https://www.postgresql.org/docs/current/indexes-partial.html' },
    { t: 'Datadog documentation: Recovery thresholds (hysteresis)', u: 'https://docs.datadoghq.com/monitors/guide/recovery-thresholds' }
  ]
});
