SD.q({
  id: 'free-burgers',
  story: `A stadium gives away scarves before a match. With one table, one box and one person counting, the line goes round the block. So the organisers set up a hundred tables and put the same number of scarves on each. Every ticket says which table you must go to, so you cannot collect twice. A runner carries scarves from a storeroom to any table that runs low. Nobody counts the whole stadium at any moment, and still exactly the planned number goes out.`,
  core: `All requests want to change the <b>same number</b>: how many burgers are left. One number in one row can only be changed by one request at a time. And you must obey two exact rules, never more than 6 million burgers and never two for one person, while most of the traffic comes in the first minute.`,
  clarify: [
    { q: `Must we give away exactly 6 million?`, a: `Never more. A few hundred fewer is acceptable.`, why: `This tells you which side to fail on. When something crashes and you are not sure, do not hand out the burger.` },
    { q: `Must the burgers last the whole hour?`, a: `No. The offer is open for one hour, or until they are gone.`, why: `If they had to last, we would release 100,000 a minute. That is a different design with a flat load.` },
    { q: `How do we know who is one person?`, a: `An account with a verified phone number.`, why: `"One per person" can only be as strong as the identity behind it. The phone number gives us a key that the database can keep unique.` },
    { q: `How many people will try?`, a: `About 10 million, and 20% of them in the first minute.`, why: `It gives the true peak: 33,000 a second. The average of 1,667 a second would make us build something far too small.` },
    { q: `Must the person get the answer immediately?`, a: `Within about 5 seconds. They can watch a spinner.`, why: `This permission allows a queue. Requests can be collected and handled in groups.` },
    { q: `How is the burger collected?`, a: `The app shows a code. A restaurant scans it once, within 30 days.`, why: `Claiming is a huge spike. Collecting is spread over a month. These are two separate, very different loads.` }
  ],
  fr: [`A signed-in person can claim one free burger during the hour.`, `They see one of three answers: you got one, all gone, or please wait.`, `Asking again returns the same answer and the same coupon.`, `A restaurant can check a coupon and use it once.`, `The marketing team can see how many are left.`],
  out: [`Creating accounts and verifying phone numbers`, `Ordering food or choosing a burger type`, `Paying the restaurants back`, `Finding the nearest restaurant (see [[q:nearby-places|nearby places]])`],
  nfr: [
    { k: 'Upper limit', v: 'Never more than 6,000,000 coupons', why: 'Each extra coupon costs real money, and the promise to the restaurants was a fixed number.' },
    { k: 'One per person', v: 'Never two coupons for one account', why: 'If it is possible, somebody will publish how to do it within minutes.' },
    { k: 'Waiting time', v: 'An answer within 5 seconds for 99% of people', why: 'After that people press the button again, and the load doubles.' },
    { k: 'Spike', v: 'Accept 33,000 claims a second for one minute', why: 'The first minute is the whole event. If it fails there, nobody remembers the other 59.' }
  ],
  est: {
    inputs: [
      { k: 'burgers', l: 'Burgers', v: 6e6, min: 1000, max: 1e8 },
      { k: 'secs', l: 'Seconds the offer is open', v: 3600, min: 120, max: 86400, u: 's' },
      { k: 'people', l: 'People who try', v: 1e7, min: 1000, max: 2e8 },
      { k: 'first', l: 'People who come in the first minute', v: 20, min: 1, max: 100, u: '%' },
      { k: 'pools', l: 'Pools the burgers are split into', v: 100, min: 1, max: 2000 }
    ],
    rows: [
      { l: 'Claims per second if spread evenly', f: v => v.burgers / v.secs, n: '6,000,000 divided by 3,600. A comfortable number, and a misleading one.' },
      { l: 'Attempts per second in the first minute', f: v => v.people * v.first / 100 / 60, n: 'This is what you must build for.' },
      { l: 'The first minute compared with the even rate', f: v => v.people * v.first / 100 / 60 / (v.burgers / v.secs), u: 'times', n: 'Averages hide spikes. Always ask how the traffic arrives.' },
      { l: 'Attempts per second for one pool', f: v => v.people * v.first / 100 / 60 / v.pools, n: 'One database row can be changed roughly a few hundred times a second when every change is its own transaction.' },
      { l: 'Burgers in each pool', f: v => v.burgers / v.pools, n: 'If everything is handed out equally at the start.' },
      { l: 'Minutes until all are gone', f: v => { const f = v.people * v.first / 100; return f >= v.burgers ? v.burgers / f : v.people <= v.burgers ? v.secs / 60 : 1 + (v.burgers - f) / ((v.people - f) / (v.secs / 60 - 1)); }, n: 'The first minute, then the remaining people spread evenly over the rest of the hour.' },
      { l: 'Storage for all coupons', f: v => v.burgers * 200, u: 'B', n: 'At about 200 bytes each. Space is not the problem here.' }
    ],
    so: `The even rate is only 1,667 claims a second, but the first minute brings <b>about 33,000 a second, 20 times more</b>. All of it wants to change one number. Split into 100 pools, each pool sees about 333 a second. That is close to the limit of one row if every claim is its own transaction, so we also handle claims in groups. And at this pace the burgers are gone after about half an hour, so "sold out" must be very cheap to answer.`
  },
  api: [
    { sig: `POST /v1/campaigns/burger/claims\nAuthorization: Bearer ...\n-> 202 { "status": "PENDING", "checkAfterMs": 1000 }`, d: `There is no body. The person comes from the login and never from the request, or people would claim for others. Answering 202 means: we have safely stored your request.` },
    { sig: `GET /v1/campaigns/burger/claims/me\n-> 200 { "status": "GRANTED", "coupon": "K7Q2-...", "validUntil": "2027-07-01" }\n-> 200 { "status": "PENDING", "checkAfterMs": 2000 }\n-> 200 { "status": "ALL_GONE" }`, d: `The app asks until it has a final answer. <code>checkAfterMs</code> lets the server slow everybody down when it is busy.` },
    { sig: `GET /v1/campaigns/burger\n-> 200 { "state": "OPEN", "opensAt": "...", "leftAbout": 2100000 }`, d: `The same answer for everybody, so the CDN caches it for a few seconds. When it says <code>ALL_GONE</code>, the app does not send a claim at all.` },
    { sig: `POST /v1/coupons/{code}/redeem\n{ "restaurantId": "r_88", "scanId": "..." }\n-> 200 { "status": "REDEEMED" }`, d: `Called by the till. Returns <code>409</code> if the coupon was used before. The till repeats the same <code>scanId</code> after a lost answer and then gets 200 again.` }
  ],
  data: [
    { t: 'pools', store: 'PostgreSQL, 100 rows spread over 10 servers', cols: [['pool_id', 'int, primary key', 'hash of the account id, modulo 100'], ['remaining', 'int', 'CHECK (remaining >= 0)']], why: `This is the counter, cut into 100 pieces. Each piece lives on the same server as the claims of its people, so one local transaction covers both.` },
    { t: 'claims', store: 'Same server as its pool', cols: [['account_id', 'bigint, primary key', 'This line is the rule "one per person"'], ['pool_id', 'int'], ['coupon_code', 'text, unique', 'Long and random, or it would be guessed'], ['status', 'GRANTED or REDEEMED'], ['granted_at', 'timestamp'], ['redeemed_at, restaurant_id, scan_id', 'null until used']], why: `Because a person always belongs to the same pool, two requests from one person always meet at the same primary key.` },
    { t: 'reserve', store: 'PostgreSQL, one row', cols: [['campaign_id', 'primary key'], ['remaining', 'int', 'Burgers not yet given to any pool']], why: `Pools empty at different speeds. The reserve refills the fast ones, 1,000 at a time, so this row is changed rarely.` },
    { t: 'transfers', store: 'Reserve database and pool database', cols: [['transfer_id', 'uuid, primary key'], ['pool_id', 'int'], ['amount', 'int'], ['applied', 'boolean']], why: `Moves between two databases can break in the middle. The id allows a move to be finished later, and never to be applied twice.` },
    { t: 'results', store: 'Redis', cols: [['account_id', 'key'], ['status, coupon_code', 'value', 'Kept for 2 hours']], why: `Millions of phones ask "am I done?". This copy answers them without touching the claim databases.` }
  ],
  evolve: [
    { n: 'One counter in one row', how: `One transaction: <code>UPDATE ... SET remaining = remaining - 1 WHERE remaining > 0</code>, and insert a claim with the account id as primary key. Correct to the last burger.`, breaks: `Every claim changes the same row, so they wait in line. If each holds the row for 2 ms, the limit is 500 a second. We need 33,000. Connections fill up and the site stops.` },
    { n: 'Split the counter into 100 pools', how: `Each account belongs to one pool, chosen by a hash of its id. A pool has its own row and lives beside the claims of its people. Now 100 rows share the work. This is a sharded counter.`, breaks: `333 a second per pool is still near the limit, and any hiccup lets requests pile up. Also, the pools do not empty at the same speed: some people hear "all gone" while other pools still have burgers.` },
    { n: 'Put a queue in front and work in groups', how: `The API only stores the claim in a [[message-queues|queue]] and answers "pending". Each pool has one worker that takes up to 100 claims and handles them in one transaction. The row is changed once for 100 people.`, breaks: `Much faster, and the spike is absorbed. But the unequal pools are still a problem in the last minutes.` },
    { n: 'Keep a reserve and move burgers around', how: `Start each pool with 50,000 and keep 1 million in a reserve. A pool that gets low takes 1,000 more. Near the end, slow pools give burgers back.`, breaks: `More moving parts, and the last few thousand burgers take longer to place. That is acceptable: nobody is harmed by a few seconds of "please wait" at the very end.` }
  ],
  diagram: {
    nodes: [
      { id: 'phone', l: 'Phone app', kind: 'client', c: 0, r: 1, d: `Sends one claim, then asks for the result. It waits a random moment of up to 2 seconds before sending, which flattens the first second.`, x: `The claim is stored on our side. The person opens the app again and sees the same result.` },
      { id: 'edge', l: 'CDN and\nrate limiter', kind: 'lb', c: 1, r: 1, d: `Serves the campaign page and its state. Lets each account send one claim every few seconds and blocks the rest.`, x: `One location fails and traffic moves to others. When burgers are gone, this layer answers almost everything.` },
      { id: 'api', l: 'Claim API', kind: 'service', c: 2, r: 1, d: `Checks the login, finds the pool for the account, stores the claim in the queue and answers 202.`, x: `It keeps no data, so other copies continue. Start all copies an hour before. Automatic scaling is too slow for a spike that lasts a minute.` },
      { id: 'cache', l: 'Results cache', kind: 'cache', c: 3, r: 0, d: `Keeps the final answer for each account for two hours, so that asking again is cheap.`, x: `Results are read from the claim databases, with a limit on simultaneous queries. People wait a little longer.` },
      { id: 'q', l: 'Claim queue', kind: 'queue', c: 3, r: 1, d: `One partition per pool. It stores the claims on several machines and keeps them in the order of arrival.`, x: `No new claims are accepted, and the app says "try again in a moment". Accepted claims are safe on disk.` },
      { id: 'work', l: 'Pool workers', kind: 'worker', c: 4, r: 1, d: `One worker per pool takes up to 100 claims and grants them in one transaction.`, x: `The queue gives the partition to another worker, which repeats the last group. The primary key makes the repetition harmless.` },
      { id: 'db', l: 'Claims and pools', kind: 'db', c: 4, r: 2, d: `10 servers with 10 pools each. Each holds its pool counters and the claims of the same people.`, x: `People in those 10 pools wait until the standby takes over. The other 90 pools continue.` },
      { id: 'bal', l: 'Reserve keeper', kind: 'worker', c: 3, r: 2, d: `Moves burgers from the reserve to pools that run low, and collects leftovers from slow pools near the end.`, x: `Pools use what they have. Some run dry early and their claims wait. Nothing is given away twice.` },
      { id: 'till', l: 'Restaurant till', kind: 'client', c: 2, r: 3, d: `Scans the code on the phone and asks if it is valid.`, x: `The cashier uses another till. If the network is down, see the failure list for what the restaurant may do.` },
      { id: 'red', l: 'Coupon service', kind: 'service', c: 3, r: 3, d: `Marks a coupon as used, once. It runs for 30 days after the spike is over.`, x: `Other copies answer. It is separate from claiming, so the spike cannot stop the lunch business.` }
    ],
    edges: [['phone', 'edge', 'HTTPS'], ['edge', 'api'], ['api', 'q', 'claim', 1], ['q', 'work', 'up to 100', 1], ['work', 'db', 'grant'], ['work', 'cache', 'result'], ['api', 'cache', 'am I done?'], ['bal', 'db', 'refill'], ['till', 'red', 'scan'], ['red', 'db', 'use once']],
    flows: [
      { n: 'Claim a burger', steps: [['phone', 'edge', 'The person presses the button.'], ['edge', 'api', 'The account has not sent a claim in the last seconds, so the request passes.'], ['api', 'q', 'The API works out pool 42 from the account id and stores the claim in partition 42. Then it answers "pending".'], ['q', 'work', 'The worker of pool 42 takes the next 100 claims.'], ['work', 'db', 'In one transaction it inserts the new claims and lowers the counter by the number it really inserted.'], ['work', 'cache', 'It writes 100 results.'], ['api', 'cache', 'One second later the phone asks again, and the API finds "granted" with the coupon code.']] },
      { n: 'The same person tries twice', steps: [['phone', 'edge', 'A second phone with the same account presses the button.'], ['edge', 'api', 'The request gets through, because it is sent some seconds later.'], ['api', 'q', 'The same account always goes to the same pool, so it lands in the same partition.'], ['q', 'work', 'The worker sees it, perhaps in the same group.'], ['work', 'db', 'The insert finds an existing account id and does nothing. The counter is not lowered.'], ['work', 'cache', 'The result is the coupon that already exists.']] },
      { n: 'A pool runs low', steps: [['bal', 'db', 'The reserve keeper sees that pool 42 has fewer than 2,000 left.'], ['bal', 'db', 'It takes 1,000 out of the reserve first and writes down transfer T9.'], ['bal', 'db', 'Then it adds 1,000 to pool 42, together with the id T9. If T9 was added before, nothing happens.'], ['work', 'db', 'The worker continues to grant claims.']] },
      { n: 'Collect the burger', steps: [['till', 'red', 'The cashier scans the code.'], ['red', 'db', 'The code contains the pool number, so the service knows which server to ask. It changes GRANTED to REDEEMED, only if it is still GRANTED.'], ['till', 'red', 'The till shows a green light. A second scan of the same coupon shows "already used".']] }
    ]
  },
  deep: [
    { t: 'Why one counter is too slow, and what splitting does', h: `<p>A database protects a row by letting one transaction change it at a time. Everyone else waits until that one commits, and a commit has to reach the disk, and often a second machine. Say 2 ms. Then one row allows about 500 changes a second, whatever the size of the server. More processors do not help, because the waiting is for a row.</p><p>If you cut the number into 100 rows, 100 transactions can run at once. Google's documentation for Firestore describes this pattern as a distributed counter: more pieces give more writes per second, and reading the total gets more expensive, because you must add the pieces up. For us that is a good trade. Nobody needs the exact total. "About 2.1 million left", refreshed every few seconds, is enough for the page.</p><p>One difference is important. A like counter only goes up, so you can add a like to any piece. Our counter must not go below zero, so each piece must <b>own</b> its burgers. Pool 42 can give away what it has without asking anyone. The sum can never be too large, because the pieces were cut from 6 million at the start.</p><p>This is a useful idea far beyond burgers: divide the budget first, then let every part spend its share alone.</p>` },
    { t: 'Granting a group in one transaction', h: `<p>The worker takes up to 100 claims. Then it does three things in one transaction: insert the claims, count how many were really new, lower the counter by that number.</p><p>Look at what happens when something is repeated. The worker commits, and then dies before it tells the queue "done". The next worker gets the same 100 claims again. All 100 inserts find an existing account, so zero rows are new and the counter does not move. The results are simply written once more. This is how you live with [[delivery-semantics|at-least-once delivery]]: make the second time do nothing.</p><p>If the pool has 30 burgers left and the group has 80 new people, the condition fails and the transaction rolls back. The worker asks for a refill and tries again. If the reserve is empty as well, it grants the first 30 in order of arrival, and the others go on waiting until the leftovers are collected.</p><p>The gain: a transaction for 100 people takes perhaps 10 ms, so one pool can handle several thousand claims a second. We need 333.</p>`, code: `BEGIN;\nWITH fresh AS (\n  INSERT INTO claims (account_id, pool_id, coupon_code, status)\n  VALUES (901, 42, 'K7Q2...', 'GRANTED'),\n         (902, 42, 'M3XA...', 'GRANTED')      -- up to 100 rows\n  ON CONFLICT (account_id) DO NOTHING         -- already has one\n  RETURNING account_id\n)\nSELECT count(*) FROM fresh;                   -- say the answer is 2\n\nUPDATE pools SET remaining = remaining - 2\n WHERE pool_id = 42 AND remaining >= 2;\n-- 0 rows changed? Not enough left: ROLLBACK and ask for a refill.\nCOMMIT;` },
    { t: 'The last burgers', h: `<p>Pools do not empty together. A hash spreads people well, but not perfectly, and one pool may have more eager people. At the end pool 7 is empty while pool 93 still has 900. Telling the people of pool 7 "all gone" would be wrong.</p><p>So we begin with 50,000 in each pool (5 million) and 1 million in reserve. Moving burgers crosses two databases, so it can break in the middle. The order is what keeps it safe: <b>first take out, then put in</b>. If the process dies in between, 1,000 burgers are missing for a moment, and the transfer record lets us finish the move. The other order could create 1,000 burgers out of nothing.</p><p>At any time this sum must be exactly 6 million: burgers in pools, plus reserve, plus transfers on the way, plus coupons granted. Write that down as a check that runs every minute. Engineers call such a rule an <b>invariant</b>. It finds bugs that no single error message would show.</p><p>When the reserve is empty, the keeper collects leftovers from slow pools and gives them to pools with waiting people. Only when everything is zero does the campaign state change to <code>ALL_GONE</code>. Being strict about the last 0.1% costs effort. If marketing accepts 5,990,000 coupons, skip this step.</p>` },
    { t: 'Surviving the first minute', h: `<p>The database part is now easy. The front door is not. 10 million people with the app open also ask for the page, the state and the result. Some of the tricks cost almost nothing:</p><ul><li><b>Cache what is the same for everyone.</b> The campaign page and its state come from the CDN, also when refreshed a million times.</li><li><b>Spread the click.</b> The app waits a random time of up to 2 seconds before sending. No person notices, and the first-second peak is cut.</li><li><b>Let the server set the pace.</b> Every "pending" answer says when to ask again. Under pressure the server answers "in 5 seconds".</li><li><b>Prepare the machines.</b> Automatic scaling needs minutes to react and the spike lasts one. Start everything before noon and send test traffic to warm the caches.</li><li><b>Refuse early and politely.</b> If the queue cannot accept more, answer 503 with a <code>Retry-After</code> header. An honest "try again in 10 seconds" is better than a page that hangs. See [[backpressure]].</li></ul><p>Once all burgers are gone, 4 million more people will still come. The edge answers them with a cached "all gone" and nothing behind it notices.</p>` },
    { t: 'Using the coupon at the restaurant', h: `<p>6 million coupons over 30 days is 200,000 a day, or perhaps 20 a second at lunch. No cleverness is needed for speed. The question is correctness again: one coupon, one burger.</p><p>Redeeming is a conditional update: change GRANTED to REDEEMED where the code matches <em>and</em> the status is GRANTED. Two tills that scan at the same time reach the same row, and one of them changes nothing.</p><p>What if the till loses the answer? It asks again with the same <code>scanId</code>. The service finds that this very scan redeemed it, and answers "yes" again. Without the scan id, a hungry customer would hear "already used" for a burger they never got.</p><p>The code itself must be impossible to guess. A number such as 4,000,123 invites people to try 4,000,124. Use at least 64 random bits, add the pool number so we know where to look, and sign the whole code, so that even a till without a network can recognise a fake. Screenshots can be shared, but the first scan wins and the others fail.</p>` }
  ],
  decisions: [
    { q: `How do we count down?`, options: [{ n: 'One database row', good: 'Simple and exact.', bad: 'About 500 changes a second. We need far more.' }, { n: 'One Redis counter', good: 'One Redis server can do the 33,000 a second.', bad: 'The count and the claim are in two systems. A crash between them, or a failover that forgets the last changes, breaks the limit.' }, { n: '100 pools beside the claims', good: 'Exact, and one local transaction covers both rules.', bad: 'Needs a reserve to balance the pools.' }], pick: 2, why: `Both hard rules, the limit and one per person, are protected by the same transaction. No crash can separate them.`, flip: `If giving away a few hundred too many were fine, one Redis counter with a claims table behind it would be much less work.` },
    { q: `Answer at once or through a queue?`, options: [{ n: 'At once', good: 'One request, one answer. No polling.', bad: 'The database must survive the highest second. If it slows down, requests pile up and everything fails together.' }, { n: 'Queue, then ask for the result', good: 'The spike waits safely on disk. Claims can be handled in groups.', bad: 'More parts, and the app must ask again.' }], pick: 1, why: `The requirement allows 5 seconds. A queue turns "too many at once" into "a short wait", and grouping makes the workers about a hundred times more efficient.`, flip: `If at most a few hundred people per pool came each second, and load tests were calm, I would answer directly and delete the queue.` },
    { q: `How do we choose the pool for a person?`, options: [{ n: 'Hash of the account id', good: 'The same person always meets the same row. "One per person" needs no global check.', bad: 'You cannot simply send people to a pool that still has burgers.' }, { n: 'Random, or the fullest pool', good: 'Pools empty evenly.', bad: 'One person could claim in two pools. You need a second, global check.' }], pick: 0, why: `It turns a global rule into a local one. Moving burgers between pools is easier than checking people across pools.`, flip: `If there were no limit per person, as with tickets for standing room, choose any pool that has stock.` },
    { q: `Release everything at once, or a slice each minute?`, options: [{ n: 'Everything at once', good: 'Simple rule: first come, first served.', bad: 'A hard spike, and it may be over in half an hour.' }, { n: '100,000 each minute', good: 'A flat load, and people who come later have a chance.', bad: 'Many people hear "try again in the next minute", which creates 60 small spikes.' }], pick: 0, why: `The question gives a fixed number and a fixed hour, and does not ask for an even flow. Our design survives the spike.`, flip: `If the kitchens had to serve the burgers within the same hour, slices would be the better choice for them.` }
  ],
  failures: [
    { if: `A worker dies after its transaction, before it tells the queue.`, then: `The next worker receives the same 100 claims. Every account id already exists, so nothing is granted twice and the counter stays. The people get their result a few seconds late.` },
    { if: `One of the 10 claim databases fails in the first minute.`, then: `One person in ten sees "please wait" until the standby takes over, usually under a minute. Their claims are in the queue in the right order. The standby must be up to date, so each commit waits for it.` },
    { if: `The queue grows faster than the workers can empty it.`, then: `Watch the age of the oldest claim. Above 5 seconds, tell phones to ask less often. Workers cannot simply be added beyond one per pool, so the number of pools must be generous from the start.` },
    { if: `Bots with thousands of accounts join.`, then: `The system stays correct, but the burgers go to the wrong people. Only accounts with a verified phone, created before the campaign was announced, may take part. Limit claims per network address as well, with care: a whole university may share one.` },
    { if: `A restaurant has no internet at lunchtime.`, then: `The code is signed, so the till can check that it is real without asking us. Let it accept codes offline up to a limit and send them later. A few coupons may be used twice. That costs some burgers and saves an angry line.` },
    { if: `The marketing dashboard asks all pools for the exact total every second.`, then: `It reads 100 rows on 10 busy servers, for decoration. Let one job add them up every 5 seconds and write the sum into the cache.` }
  ],
  mistakes: [
    { m: `Designing for 1,667 claims a second.`, fix: `That is the average. Ask how people arrive. An offer that opens at noon has its peak at noon.` },
    { m: `Reading the number left, checking it in code, then writing the new one.`, fix: `Two requests read 1 and both grant. Put the condition into the UPDATE.` },
    { m: `Checking "has this person claimed?" before inserting.`, fix: `A double click passes the check twice. Make the account id the primary key and let the second insert fail.` },
    { m: `Taking the account id from the request body.`, fix: `Then anyone can claim for anyone. Take it from the verified login.` },
    { m: `Adding to the pool first and taking from the reserve second.`, fix: `A crash in between creates burgers from nothing. Take out first, then put in, and record the move.` },
    { m: `Trusting automatic scaling to handle the opening.`, fix: `It reacts after minutes. The date and time are known, so have all machines ready and tested.` }
  ],
  lld: {
    zoom: `We open the <b>Pool workers</b> box. The API only stores claims, and the coupon service is one conditional update. The worker is where both hard rules are kept: never more than the pool holds, never two coupons for one account, and both must survive a crash at any line. It also decides the awkward cases: a group bigger than the stock, a repeated group, the end of the campaign. The queue, the database, the reserve keeper and the results cache stay outside behind interfaces, so the worker is plain Java that a test can drive line by line.`,
    flow: [
      `<code>PoolWorker.run()</code> loops for one pool. It calls <code>ClaimSource.peek(100)</code>, which returns up to 100 claims starting at the first one that was not yet acknowledged. Peek does not remove anything.`,
      `If <code>Reserve.allGone()</code> says the campaign is over, the worker asks <code>PoolRepository.couponsOf</code> who already has a coupon. Those people get their coupon again, everyone else gets "all gone". Then it acknowledges the group.`,
      `Otherwise it builds an ordered map from account to a new code from <code>CouponMinter.mint(pool)</code>, one entry per account even if the same person appears twice in the group.`,
      `It calls <code>PoolRepository.grant(pool, map)</code>. That is the transaction from the deep dive: insert with "do nothing on conflict", count the new rows, lower the counter only if enough is left. The answer is a <code>GrantOutcome</code>: either <code>Granted</code> with the coupon of every account (new or old), or <code>NotEnough</code> with the number still left, and nothing changed.`,
      `On <code>Granted</code>, the worker writes a <code>ClaimResult</code> for each claim to <code>ResultCache</code>, and only then calls <code>ClaimSource.ack(offset)</code>. A crash between the two repeats the group, which changes nothing.`,
      `On <code>NotEnough</code>, it calls <code>Reserve.askRefill(pool)</code>. If the reserve still has burgers, it waits and tries the same group again, so the order of arrival is kept. If the reserve is empty, it grants the first claims that fit into what is left and leaves the rest waiting for collected leftovers.`
    ],
    classes: [
      { n: 'PoolWorker', kind: 'class', is: 'Runnable', role: `One per pool, single-threaded. Holds the order of the steps: peek, mint, grant, write results, acknowledge. Owns no data itself.`, has: ['int pool', 'ClaimSource source', 'PoolRepository repo', 'Reserve reserve', 'CouponMinter minter', 'ResultCache results'], does: ['void run()', 'boolean handle(List<ClaimRequest> group)'] },
      { n: 'ClaimRequest', kind: 'record', role: `One message from the queue. The account comes from the verified login, never from the request body.`, has: ['long offset', 'long accountId', 'int poolId', 'Instant receivedAt'], does: [] },
      { n: 'ClaimResult', kind: 'record', role: `The final answer for one person, as the results cache stores it. "Pending" is never written: it simply means there is no result yet.`, has: ['long accountId', 'Status status  // enum GRANTED, ALL_GONE', 'String coupon  // null when ALL_GONE'], does: ['static ClaimResult granted(long account, String coupon)', 'static ClaimResult allGone(long account)'] },
      { n: 'GrantOutcome', kind: 'interface', role: `A sealed interface with two records, so the compiler forces the worker to handle both answers of the transaction.`, has: ['record Granted(Map<Long, String> coupons)', 'record NotEnough(int remaining)'], does: [] },
      { n: 'ClaimSource', kind: 'interface', role: `The partition of the queue that belongs to this pool. The Kafka adapter seeks back to the last acknowledged offset, so a peeked group comes back until it is acknowledged.`, does: ['List<ClaimRequest> peek(int max, Duration wait)', 'void ack(long offset)'] },
      { n: 'PoolRepository', kind: 'interface', role: `The pool row and the claims of its people, on one PostgreSQL server. <code>grant</code> is one transaction.`, does: ['GrantOutcome grant(int pool, SequencedMap<Long, String> couponByAccount)', 'Map<Long, String> couponsOf(int pool, Collection<Long> accounts)'] },
      { n: 'Reserve', kind: 'interface', role: `What the worker needs from the reserve keeper: a request for more, and two flags that the keeper publishes.`, does: ['void askRefill(int pool)', 'boolean empty()', 'boolean allGone()'] },
      { n: 'CouponMinter', kind: 'interface', role: `Makes a code nobody can guess: 64 random bits from <code>SecureRandom</code>, the pool number, and an HMAC signature so a till can spot a fake offline. The implementation is <code>HmacCouponMinter</code>.`, does: ['String mint(int pool)'] },
      { n: 'ResultCache', kind: 'interface', role: `Writes final answers to Redis for two hours, so millions of "am I done?" questions never reach the database.`, does: ['void putAll(List<ClaimResult> results)'] }
    ],
    patterns: [
      { p: '[[idempotency|Idempotent consumer]]', where: 'PoolWorker.handle and finish', why: `The queue may deliver a group twice. The worker makes the second time harmless instead of trying to prevent it: the account id decides, and the acknowledgement comes last. Keeping the steps in one short method makes it easy to review that no path acknowledges before the database committed.` },
      { p: 'Sealed result type', where: 'GrantOutcome with Granted and NotEnough', why: `"Not enough left" is a normal answer near the end, not an error, so it is a value and not an exception. The <code>switch</code> over a sealed interface will not compile if a third answer is added and forgotten.` },
      { p: 'Repository', where: 'PoolRepository', why: `The SQL from the deep dive lives behind one method. The worker reads like the business rule, and tests use an in-memory pool.` },
      { p: '[[testable-code|Dependency injection]]', where: 'Constructor of PoolWorker', why: `Queue, database, reserve, minter and cache are all passed in. A test can make <code>grant</code> answer <code>NotEnough(30)</code> and check that exactly the first 30 accounts are granted.` }
    ],
    code: { lang: 'Java 21', src: `public final class PoolWorker implements Runnable {
  private static final int GROUP = 100;
  private final int pool;
  private final ClaimSource source;            // this pool's partition: only this worker reads it
  private final PoolRepository repo;
  private final Reserve reserve;
  private final CouponMinter minter;
  private final ResultCache results;

  public PoolWorker(int pool, ClaimSource s, PoolRepository r, Reserve rv, CouponMinter m, ResultCache c) {
    this.pool = pool; this.source = s; this.repo = r; this.reserve = rv; this.minter = m; this.results = c;
  }

  @Override public void run() {
    while (!Thread.currentThread().isInterrupted()) {
      List<ClaimRequest> group = source.peek(GROUP, Duration.ofMillis(50));
      if (!group.isEmpty() && !handle(group)) pause(Duration.ofMillis(200)); // waiting for a refill
    }
  }

  /** Returns false if the group must wait. It will be peeked again, in the same order. */
  boolean handle(List<ClaimRequest> group) {
    if (reserve.allGone()) {                                  // campaign over: answer, never grant
      Map<Long, String> have = repo.couponsOf(pool, group.stream().map(ClaimRequest::accountId).toList());
      results.putAll(group.stream().map(c -> have.containsKey(c.accountId())
          ? ClaimResult.granted(c.accountId(), have.get(c.accountId()))
          : ClaimResult.allGone(c.accountId())).toList());
      source.ack(last(group).offset());
      return true;
    }
    SequencedMap<Long, String> wanted = new LinkedHashMap<>(); // arrival order, one entry per account
    for (ClaimRequest c : group) wanted.computeIfAbsent(c.accountId(), a -> minter.mint(pool));

    return switch (repo.grant(pool, wanted)) {                // insert, count new rows, decrement: one transaction
      case GrantOutcome.Granted(var coupons) -> { finish(group, coupons); yield true; }
      case GrantOutcome.NotEnough(int left) -> {              // rolled back: nothing changed
        reserve.askRefill(pool);
        if (left == 0 || !reserve.empty()) yield false;       // a refill is coming: keep the order
        List<ClaimRequest> head = prefix(group, left);        // last burgers: first come, first served
        SequencedMap<Long, String> part = new LinkedHashMap<>();
        for (ClaimRequest c : head) part.putIfAbsent(c.accountId(), wanted.get(c.accountId()));
        if (repo.grant(pool, part) instanceof GrantOutcome.Granted(var coupons)) {
          finish(head, coupons);                              // the rest waits for leftovers
          yield true;
        }
        yield false;                                          // the keeper took stock back meanwhile
      }
    };
  }

  private void finish(List<ClaimRequest> done, Map<Long, String> coupons) {
    results.putAll(done.stream()
        .map(c -> ClaimResult.granted(c.accountId(), coupons.get(c.accountId()))).toList());
    source.ack(last(done).offset());   // after the commit: a crash before this repeats the group, harmlessly
  }

  /** The longest start of the group that contains at most "accounts" different people. */
  static List<ClaimRequest> prefix(List<ClaimRequest> group, int accounts) {
    Set<Long> seen = new HashSet<>();
    int i = 0;
    for (; i < group.size(); i++)
      if (seen.add(group.get(i).accountId()) && seen.size() > accounts) break;
    return group.subList(0, i);
  }

  private static ClaimRequest last(List<ClaimRequest> l) { return l.get(l.size() - 1); }

  private static void pause(Duration d) {
    try { Thread.sleep(d); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
  }
}

public sealed interface GrantOutcome {
  record Granted(Map<Long, String> coupons) implements GrantOutcome {}  // coupon of every account, new or old
  record NotEnough(int remaining) implements GrantOutcome {}            // nothing was written
}` },
    conc: `<p>Inside one process there is nothing to lock. Each pool has exactly one worker thread, and its fields are <code>final</code> references to thread-safe clients. 100 pools means 100 independent workers, spread over a few machines.</p><p>The real sharing happens in the database. The reserve keeper changes the same pool row as the worker, and during a queue rebalance two workers may briefly hold the same group. Neither is a problem, because the rules are in the data: the primary key on <code>account_id</code> stops a second coupon, and <code>UPDATE ... WHERE remaining &gt;= n</code> with <code>CHECK (remaining &gt;= 0)</code> stops a negative count. The row lock serialises the two writers.</p><p>The order "commit, write results, acknowledge" is what makes [[delivery-semantics|at-least-once]] delivery safe. A worker that dies anywhere in between leaves a group that the next worker repeats, and the repeat finds every account already there.</p>`,
    extend: `<p>The twist "release 100,000 each minute" needs no change in the worker at all: the reserve keeper refills on a timer, and the worker already waits when it hears <code>NotEnough</code>. The twist "a lottery" replaces the worker with a draw job, but <code>CouponMinter</code>, <code>ResultCache</code> and the coupon service stay. A new coupon format is a new <code>CouponMinter</code> (open for extension, closed for modification, from [[solid]]).</p><p>We did <em>not</em> abstract the counting into a "Counter" interface with Redis and SQL versions. The decision on the page is that the counter and the claims must be in one transaction, and an interface would invite someone to split them again.</p>`,
    test: `<p>Unit tests use an in-memory <code>PoolRepository</code> with a stock number and a map of claims, a list-backed <code>ClaimSource</code> that records acknowledgements, and a fake <code>Reserve</code>. One behaviour per test: a group of 100 new people lowers the stock by 100; the same account twice in one group gets one coupon; a repeated group changes nothing and returns the same coupons; with 30 left and an empty reserve, exactly the first 30 people are granted and the offset of the 30th is acknowledged; with a full reserve nothing is acknowledged; after <code>allGone</code> an old winner still gets their coupon.</p><p>A crash test throws from <code>ResultCache.putAll</code> and checks that nothing was acknowledged. An integration test runs <code>grant</code> against real PostgreSQL from 4 threads on one pool and asserts that the stock never goes below zero.</p>`
  },
  twists: [
    { q: `Now marketing says up to 1,000 extra burgers is acceptable, and the system must be ready in one week.`, a: `Go back to Ask. "Never more" was the reason for 100 pools beside the claims, a reserve keeper and grouped transactions. With a margin of 1,000, the pick "100 pools" flips to "one Redis counter", the case that decision's flip named. Redis lowers the counter in one atomic step at 33,000 a second, and a claims table with the account id as primary key still enforces one per person. A crash between the two, or a failover that forgets the last changes, can now give away a few too many, and the margin absorbs it. The pools, the reserve keeper and the pool workers disappear. A queue may stay to protect the claims table. Coupons and redemption do not change.` },
    { q: `Now the burgers must last the whole hour, so 100,000 are released each minute.`, a: `Go back to Ask. The clarify answer "until they are gone" flips, and with it the pick "everything at once". Each minute, the reserve keeper adds 100,000 burgers to the pools, so the reserve becomes the main tool and not only a balancer. The load changes shape. Instead of one spike of 33,000 a second, people who hear "try again next minute" all come back exactly on the minute, which makes 60 smaller spikes. Spread them by giving each "wait" answer a random time to return. "All gone" now has two meanings, "gone for this minute" and "gone for today", and the app must show them differently. Pools, grouped claims and one per person stay.` },
    { q: `Now 100 million people are expected, 10 times more, for the same 6 million burgers.`, a: `Go back to Size. The first minute would bring about 333,000 claims a second, and the burgers would be gone within minutes, so most of the work is saying "no". First come, first served now mostly rewards the fastest phone. A different contract is fairer and far easier to run: a lottery. For the first 15 minutes people only enter, which is one insert per account, written through the queue in groups. Then a job draws 6 million accounts at random and creates their coupons. The counter, the pools and the reserve disappear, and one per person becomes a unique key on the entries. The coupon service and redemption at the restaurant stay as they are.` }
  ],
  pitch: `6 million in an hour sounds like 1,667 a second, but 20% of 10 million people come in the first minute, so I build for 33,000 a second. They all want to change one counter, and one row manages perhaps 500 changes a second. So I split the burgers into 100 pools and choose the pool by a hash of the account id. Counter and claims of a pool sit in the same database, so one transaction enforces both the limit and one per person. Claims go into a queue with a partition per pool, and one worker per pool grants up to 100 at a time, while the phone asks for its result. A reserve refills pools that run low. A repeated message finds an existing account id and does nothing. When all are gone, the edge answers from its cache. Restaurants redeem a coupon with a single conditional update.`,
  asks: [
    { q: `Could one Redis server do all this?`, a: `For the raw speed, yes. 33,000 simple operations a second is within reach. My worry is the crash: the counter goes down in Redis and the claim is written elsewhere, and a failover can forget the last changes. If a small error were allowed, I would choose Redis and save weeks of work.` },
    { q: `Why 100 pools and not 10 or 10,000?`, a: `With 10, each gets 3,300 claims a second in the spike, which leaves little safety. With 10,000, each has only 600 burgers, so many run dry early and the reserve keeper works all the time. 100 gives 333 a second each, and grouping handles many times that.` },
    { q: `Is it fair?`, a: `Nearly. Inside a pool it is strict order of arrival. Between pools, somebody who came a second later may be served earlier. I would also say that the random wait in the app changes the order by up to 2 seconds. If marketing wants to advertise "strictly first come", we need to talk about the cost.` },
    { q: `How do you prove that we did not give away too many?`, a: `In two ways. The pools were cut from 6 million, and no step ever adds burgers without taking them from somewhere. And a check each minute adds pools, reserve, moves on the way and granted coupons. If the sum is not exactly 6 million, it stops the campaign and calls me.` },
    { q: `What would you test before the day?`, a: `I would run the full first minute with simulated users, at twice the expected load, on the real machines. During the test I would kill a worker and a database, and afterwards check the sum and look for accounts with two coupons. Then I would test the "all gone" state, which people forget.` },
    { q: `What if people claim and never collect?`, a: `That will happen often with free things. The coupon ends after 30 days. Marketing may want to give unused burgers away again, and then expired coupons return to the reserve through the same transfer step. I would ask them before building it.` }
  ],
  quiz: [
    { q: `6 million claims in one hour is 1,667 a second. Why is this a poor target for the design?`, o: ['It ignores storage', 'Most of the attempts come in the first minutes', 'It should be counted in claims per day', 'Databases cannot do 1,667 a second'], a: 1, why: `Traffic is uneven. The first minute is about 20 times higher than the even rate, and that is the minute that breaks things.` },
    { q: `Why does splitting the counter help, when buying a bigger server does not?`, o: ['The pieces are smaller numbers', 'Bigger servers are slower', 'Requests no longer wait for the same row', 'It removes the need for transactions'], a: 2, why: `The limit is that one row can be changed by one transaction at a time. More rows means more changes at the same time.` },
    { q: `A group of 100 claims is processed twice. What keeps the counter right?`, o: ['It is lowered only by the number of newly inserted claims', 'The queue never repeats messages', 'The cache remembers the group', 'The reserve adds them back'], a: 0, why: `On the second run all account ids exist, so zero claims are new and the counter is lowered by zero.` },
    { q: `Why is the pool chosen from the account id?`, o: ['To make pools empty evenly', 'To hide the pool from users', 'It is faster than a random number', 'So that repeated claims by one person always meet the same primary key'], a: 3, why: `With a random pool, the second claim could land on another server, where nobody knows about the first.` },
    { q: `The process that moves burgers from the reserve to a pool may crash in the middle. Which order is safe?`, o: ['Add to the pool, then take from the reserve', 'Take from the reserve, then add to the pool', 'Both at the same time from two programs', 'The order does not matter'], a: 1, why: `If it stops after taking, burgers are missing for a moment, and the record lets us finish. The other order could give away burgers that do not exist.` },
    { q: `All burgers are gone, and 4 million more people open the app. What should answer them?`, o: ['The claim databases', 'The pool workers', 'A cached answer at the edge', 'The reserve keeper'], a: 2, why: `The answer is the same for everybody, so it can be cached. Nothing behind the edge needs to work.` }
  ],
  recap: [`Average load is a trap. Ask how the traffic arrives and build for the worst minute.`, `One row changes one transaction at a time. Split it, or handle requests in groups, or both.`, `Divide the budget first. Then each part can spend its share without asking.`, `Choose the shard key so that a global rule becomes a local unique key.`, `A queue turns a spike into a short wait, if the user is allowed to wait.`, `When moving something between two stores, take out first, then put in, and record the move.`, `Write down the sum that must always be true, and check it while the system runs.`],
  sources: [
    { t: 'interviewing.io: Design a free food app (6 million burgers)', u: 'https://interviewing.io/questions/design-a-free-food-app' },
    { t: 'Google Cloud Firestore: Distributed counters', u: 'https://docs.cloud.google.com/firestore/docs/solutions/counters' },
    { t: 'AWS Database Blog: Resource counters with DynamoDB', u: 'https://aws.amazon.com/blogs/database/implement-resource-counters-with-amazon-dynamodb/' },
    { t: 'Shopify Engineering: Inventory reservations during flash sales', u: 'https://shopify.engineering/scaling-inventory-reservations' }
  ]
});
