SD.q({
  id: 'ads-system',
  story: `Think of an auction house that sells one seat in the front row, again and again, all evening. For each seat an assistant calls only the bidders who care about this kind of show. They bid, the best offer wins, and the winner pays just a little more than the second-best offer. A clerk writes down each sale, makes sure that nobody spends more than the money they brought, and checks that the same sale is not written twice. At the end of the night the bills must match the book. An ads system holds such an auction every time you scroll, about 50,000 times a second.`,
  core: `Two systems with opposite characters share one name. <b>Choosing</b> an ad must be done in about 100 ms, and a small mistake does not matter, because the next chance comes a second later. <b>Counting</b> what was shown and clicked is about money: one event counted twice is a wrong invoice. The bridge between them is the budget, which the fast side must respect although the slow side knows the real number only later.`,
  clarify: [
    { q: `Where do the ads appear?`, a: `In the feed of our own social app, about one after every ten posts.`, why: `We control the page and know the user. If we sold space on foreign websites, we would also need a market between companies.` },
    { q: `What does the advertiser pay for?`, a: `For each click. They set the highest price per click and a budget per day.`, why: `Then a shown ad that nobody clicks earns us nothing. So we must predict the chance of a click, not just look at the bid.` },
    { q: `How can they choose their audience?`, a: `Country, age group, language and interests.`, why: `This is a filter that must run over 2 million ads within a few milliseconds. It needs an index.` },
    { q: `How exact must the budget be?`, a: `Never charge more than the budget. Showing a few ads for free is acceptable.`, why: `It tells us who pays for our delay: we do. So we want to keep the overrun small, but it does not have to be zero.` },
    { q: `How fast do advertisers see results?`, a: `Within a few minutes in the dashboard. The invoice comes monthly and must be exact.`, why: `Two numbers with different quality. A quick stream for the dashboard and budget, and a careful batch job for the money.` },
    { q: `What if the ads system is slow or down?`, a: `The feed appears without ads.`, why: `We lose money but no users. The feed must never wait for us longer than the time limit.` }
  ],
  fr: [`Let advertisers create campaigns with audience, bid and daily budget.`, `For each free place in a feed, choose the best ad in an auction.`, `Spread a budget over the day and stop when it is used up.`, `Count impressions and clicks, each one once.`, `Report results and create correct invoices.`],
  out: [`Building the feed itself (see [[q:social-feed|news feed]])`, `Collecting the payment (see [[q:payment-gateway|payment gateway]])`, `Auctions between companies for space on other websites`, `Checking the content of ads by people`],
  nfr: [
    { k: 'Speed', v: 'Ad chosen in under 100 ms for 99% of requests', why: 'The feed loads in parallel and will not wait. An ad that comes late is not shown and earns nothing.' },
    { k: 'Money', v: 'No double charge, invoice equals recorded events', why: 'Advertisers check the numbers. One wrong bill costs more trust than a hundred missed ads.' },
    { k: 'Budget', v: 'Overrun under about 2%, and not charged', why: 'A small overrun cannot be avoided when many servers spend at once. We pay for it.' },
    { k: 'Availability', v: '99.95% for showing, no lost click events', why: 'A missed auction is gone. A lost click is work we did for free.' }
  ],
  est: {
    inputs: [
      { k: 'users', l: 'People per day', v: 2e8, min: 1e5, max: 3e9 },
      { k: 'slots', l: 'Ads shown per person per day', v: 20, min: 1, max: 200 },
      { k: 'ctr', l: 'Share of ads that are clicked', v: 1, min: 0.01, max: 20, u: '%' },
      { k: 'price', l: 'Average price per click', v: 0.4, min: 0.01, max: 50, u: 'USD' },
      { k: 'cand', l: 'Ads scored per auction', v: 300, min: 5, max: 5000 }
    ],
    rows: [
      { l: 'Auctions per second, average', f: v => v.users * v.slots / 86400, n: 'One auction for each ad shown.' },
      { l: 'Auctions per second, at peak', f: v => v.users * v.slots / 86400 * 3, n: 'Three times the average.' },
      { l: 'Ads scored per second, at peak', f: v => v.users * v.slots / 86400 * 3 * v.cand, n: 'This decides the number of servers. So filter hard before you score.' },
      { l: 'Clicks per day', f: v => v.users * v.slots * v.ctr / 100, n: 'Far fewer than impressions, but each one is worth money.' },
      { l: 'Income per day', f: v => v.users * v.slots * v.ctr / 100 * v.price, u: 'USD', n: 'Clicks times price.' },
      { l: 'Cost of counting 0.1% of clicks wrong, per day', f: v => v.users * v.slots * v.ctr / 100 * v.price * 0.001, u: 'USD', n: 'This is why counting gets so much care.' },
      { l: 'Event data per day', f: v => v.users * v.slots * (1 + v.ctr / 100) * 200, u: 'B', n: '200 bytes for each impression and each click. Easy for a log and object storage.' }
    ],
    so: `About 46,000 auctions a second, 139,000 at peak, and 42 million scores a second. That side needs many servers that keep everything in memory. The other side has only about 460 clicks a second, but they are worth 16 million dollars a day, and an error of 0.1% is 16,000 dollars. <b>So make the first path fast and forgiving, and the second one slow and exact.</b>`
  },
  api: [
    { sig: `POST /v1/campaigns\n{ "name": "Spring shoes", "maxBidPerClick": 0.60, "dailyBudget": 100,\n  "audience": { "country": ["DE"], "age": ["25-34"], "interest": ["running"] },\n  "ad": { "title": "...", "image": "...", "url": "https://shoes.example" } }\n-> 201 { "campaignId": "c-17", "status": "in_review" }`, d: `For advertisers. Nothing is shown before the review is done. Money is stored as whole cents inside, never as a decimal number with rounding errors.` },
    { sig: `POST /internal/ads/select\n{ "userId": 42, "slots": 2, "context": { "app": "feed" } }\n-> 200 { "ads": [ { "adId": "a-9", "title": "...", "token": "eyJ..." } ] }`, d: `Called by the feed service with a limit of 100 ms. The <code>token</code> is signed and contains the impression id, the campaign and the price. An empty list is a normal answer.` },
    { sig: `POST /v1/ads/impression { "token": "eyJ..." }   -> 204\nGET  /v1/ads/click?token=eyJ...\n-> 302 Location: https://shoes.example`, d: `The app reports an impression when the ad was really visible. A click goes through us first, so we can record it, and then to the shop.` }
  ],
  data: [
    { t: 'campaigns', store: 'PostgreSQL', cols: [['campaign_id', 'primary key'], ['advertiser_id', 'bigint'], ['max_bid_cents', 'integer'], ['daily_budget_cents', 'bigint'], ['audience', 'json'], ['status', 'text', 'in_review, active, paused'], ['version', 'integer']], why: `Two million rows that people edit. We need transactions and a history of changes, not extreme speed.` },
    { t: 'targeting index', store: 'Memory of every ad server', cols: [['attribute', 'key', 'Example: country:DE'], ['ads', 'sorted list of ad ids'], ['needed', 'number per ad', 'How many conditions the ad has']], why: `An [[inverted-index|inverted index]]: from a property of the user to the ads that ask for it. 2 million ads of about 1 KB are 2 GB, so each server can hold all of them.` },
    { t: 'user_ad_facts', store: 'Redis', cols: [['user_id', 'key'], ['age_group, country, interests', 'values'], ['seen:{campaign}', 'counter, 24 h', 'To avoid showing the same ad ten times']], why: `One quick read per auction.` },
    { t: 'ad_events', store: 'Event log, then files in object storage', cols: [['impression_id', 'uuid', 'Together with type: the key against double counting'], ['type', 'impression or click'], ['campaign_id', 'bigint'], ['price_cents', 'integer', 'Fixed in the auction, taken from the signed token'], ['event_time', 'timestamp'], ['ip, device', 'text', 'For fraud checks, deleted after 90 days']], why: `The evidence. Every invoice can be calculated again from these lines.` },
    { t: 'ledger', store: 'PostgreSQL', cols: [['campaign_id, hour, run_type', 'primary key'], ['valid_clicks', 'integer'], ['amount_cents', 'bigint'], ['job_version', 'text']], why: `What we charge. Corrections are added as new lines, and old lines are never changed, as in any bookkeeping.` }
  ],
  evolve: [
    { n: 'Choose with a SQL query', how: `<code>SELECT * FROM campaigns WHERE country = 'DE' AND status = 'active' ORDER BY bid DESC LIMIT 1</code>. Count clicks with an update on the same table.`, breaks: `Good enough for a small forum with 50 advertisers. At 46,000 auctions a second the database dies. And the highest bid wins even if nobody ever clicks on it.` },
    { n: 'Ads in memory, with an index on the audience', how: `Each ad server keeps all active ads and lists from property to ads. It finds the matching ones in a few milliseconds without any database.`, breaks: `The highest bid still wins. A dull ad with a bid of 1.00 and no clicks earns less than a good one at 0.60.` },
    { n: 'An auction on expected value', how: `A model predicts the chance of a click. Rank by bid times chance. The winner pays what was needed to beat the second.`, breaks: `A campaign with 100 dollars spends everything before 8 in the morning. And 200 servers do not know what the others have spent.` },
    { n: 'Count in a stream and steer the budget', how: `Events go to a log. A stream job adds up spending per campaign every few seconds, and a pacing service tells the ad servers how often each campaign may take part.`, breaks: `A repeated click is charged twice, a robot clicks all day, and the dashboard shows a different number than the invoice.` },
    { n: 'Signed tokens, deduplication and a separate billing job', how: `Each event carries a signed impression id and counts once. The invoice comes from a careful batch job over all events, after the fraud check.`, breaks: `This is a complete ads system. Next comes paying for a purchase and not for a click, where the result is known days later.` }
  ],
  diagram: {
    nodes: [
      { id: 'adv', l: 'Advertiser', kind: 'client', c: 0, r: 0, d: `Creates campaigns and looks at the results in a dashboard.`, x: `One customer is affected. The running campaigns continue.` },
      { id: 'camp', l: 'Campaigns', kind: 'db', c: 1, r: 0, d: `The campaign service with its PostgreSQL database: audience, bid, budget, review status.`, x: `Nobody can create or change campaigns. Ad servers keep showing the ads they know, for hours if needed.` },
      { id: 'build', l: 'Index builder', kind: 'worker', c: 2, r: 0, d: `Turns active campaigns into a compact index. Sends small changes every few seconds and a full file every hour.`, x: `New campaigns do not start, and paused ones keep running. The second is worse, so raise an alarm after two minutes.` },
      { id: 'app', l: 'Feed app', kind: 'client', c: 0, r: 1, d: `Shows posts and ads. Reports when an ad was really visible, and opens the click link. The feed service between app and ads is not drawn.`, x: `One user is affected. Nothing for you to do.` },
      { id: 'ads', l: 'Ad servers', kind: 'service', c: 1, r: 1, d: `Find matching ads, predict clicks, hold the auction and sign the result. All ads are in their memory.`, x: `Other servers take over. If all are too slow, the feed appears without ads.` },
      { id: 'pace', l: 'Pacing service', kind: 'service', c: 2, r: 1, d: `Compares what each campaign has spent with what it should have spent by now, and sets how often it may take part.`, x: `Ad servers keep the last values for five minutes. Then campaigns that are near their limit are stopped, to be safe.` },
      { id: 'track', l: 'Event tracker', kind: 'service', c: 0, r: 2, d: `Checks the signature of each impression and click, writes it to the log, and sends the user on to the shop.`, x: `Clicks fail for the user, and we lose income. Run it in several regions, with as little logic as possible.` },
      { id: 'prof', l: 'User facts\nand counters', kind: 'cache', c: 1, r: 2, d: `Age group, country, interests, and how often this user has seen each campaign today.`, x: `Show only ads that need no user facts, such as those for a whole country. Less income, but not zero.` },
      { id: 'count', l: 'Stream counter', kind: 'worker', c: 2, r: 2, d: `Removes repeated events and adds up the spending per campaign every few seconds. For the dashboard and pacing, not for invoices.`, x: `Pacing works with old numbers, so slow down all campaigns a little. It catches up from the log.` },
      { id: 'log', l: 'Event log', kind: 'queue', c: 1, r: 3, d: `Every impression and click, with three copies. Files go to object storage and stay for 90 days.`, x: `No events, no money. The tracker keeps them on its own disk for some minutes. This is the part to protect most.` },
      { id: 'bill', l: 'Billing job', kind: 'worker', c: 2, r: 3, d: `Every hour it reads all events, removes repeats and fraud, and limits the sum to the budget.`, x: `Run it again. The same events give the same result, so the invoice is late but right.` },
      { id: 'ledger', l: 'Ledger', kind: 'db', c: 3, r: 3, d: `One line per campaign and hour with the amount to pay. Corrections are new lines.`, x: `A standby takes over. Nothing is lost, because the billing job can write the lines again.` }
    ],
    edges: [['adv', 'camp', 'create'], ['camp', 'build', 'changes', 1], ['build', 'ads', 'index', 1], ['build', 'pace', 'budgets', 1], ['app', 'ads', 'free place'], ['ads', 'prof', 'who is it?'], ['pace', 'ads', 'take part?', 1], ['app', 'track', 'seen, click'], ['track', 'log', 'event'], ['log', 'count', 'seconds', 1], ['count', 'pace', 'spent', 1], ['count', 'prof', 'seen count', 1], ['log', 'bill', 'all events', 1], ['bill', 'ledger', 'amount']],
    flows: [
      { n: 'Show an ad', steps: [['app', 'ads', 'The feed has a free place and asks for an ad. The clock starts: 100 ms.'], ['ads', 'prof', 'Who is this? 25 to 34, Germany, likes running. Has seen campaign c-17 once today.'], ['pace', 'ads', 'The share for each campaign is already in memory: c-17 may join 40% of its auctions.'], ['ads', 'app', 'Of 2 million ads 3,000 match, 300 are scored, one wins. It goes back with a signed token.'], ['app', 'track', 'The ad is visible for a second, so the app reports an impression.']] },
      { n: 'Count a click', steps: [['app', 'track', 'The user taps the ad. The link leads to us first.'], ['track', 'log', 'The signature is right. The event is safely in the log before we answer.'], ['track', 'app', 'The browser is sent on to the shop with a 302.'], ['log', 'count', 'The stream counter checks the impression id. It is the first click, so it adds 0.50 dollars.'], ['count', 'pace', 'A few seconds later pacing knows about it.']] },
      { n: 'Keep to the budget', steps: [['count', 'pace', 'At noon, c-17 has spent 60 of 100 dollars.'], ['build', 'pace', 'Its budget is known, and by noon usually 45% of the day\'s traffic has passed. It is too fast.'], ['pace', 'ads', 'Over the next few minutes the share goes down from 40% to 30%, in small steps.'], ['ads', 'app', 'The campaign now joins fewer auctions, and other ads get a chance.']] },
      { n: 'Create the invoice', steps: [['log', 'bill', 'One hour after the end of each hour, the job reads all its events.'], ['bill', 'ledger', 'It removes repeats and robots, stops at the budget and writes one line per campaign.'], ['log', 'bill', 'At the end of the month it runs once more over all days and writes corrections for fraud that was found late.']] }
    ]
  },
  deep: [
    { t: 'The auction, with numbers', h: `<p>Advertisers bid per click, but we give away a <em>place</em>, and only some places lead to a click. So compare what a place is worth: bid times the chance of a click.</p><table><thead><tr><th>Ad</th><th>Bid per click</th><th>Chance of click</th><th>Value of 1,000 places</th></tr></thead><tbody><tr><td>A</td><td>0.60</td><td>1.0%</td><td><b>6.00</b></td></tr><tr><td>B</td><td>1.00</td><td>0.5%</td><td>5.00</td></tr><tr><td>C</td><td>0.40</td><td>1.0%</td><td>4.00</td></tr></tbody></table><p>A wins, although B bids more. Good for us, and good for users, who see an ad that people like.</p><p><b>What does A pay?</b> In a second-price auction, just enough to beat the second. B is worth 5.00 per 1,000 places. A expects 10 clicks per 1,000 places. So the price is 5.00 / 10 = <b>0.50 per click</b>, and not 0.60.</p><p>Why not charge the full bid? Then every advertiser would try to guess the others and change bids all day. If you pay the lowest price that still wins, you can simply bid what a click is worth to you. This is strictly true for a single place, and a good approximation for several.</p><p>Two additions in practice. A <b>minimum price</b>, for auctions with only one bidder. And a quality factor that lowers the score of ads that people hide, since an annoying ad costs us users. Meta says that its auction combines bid, estimated action rate and ad quality.</p>`, code: `// ads: [{ id, bid, pClick }]   money in dollars per click\nfunction auction(ads, minPrice) {\n  const ranked = ads\n    .filter(a => a.bid >= minPrice)\n    .map(a => ({ ...a, value: a.bid * a.pClick }))\n    .sort((x, y) => y.value - x.value);\n  if (!ranked.length) return null;               // show no ad\n  const [first, second] = ranked;\n  const toBeat = second ? second.value / first.pClick : 0;\n  return { id: first.id, pricePerClick: Math.max(minPrice, toBeat) };\n}\n// A, B, C from the table: A wins and pays 0.005 / 0.01 = 0.50` },
    { t: 'Finding the matching ads: an index turned around', h: `<p>In web search, you have a few words and look for pages. Here you have a user with a few properties and look for ads that ask for them. The same tool works: a list of ads for every property.</p><p>The difference is that <em>all</em> conditions of an ad must be true. Say ad 1 wants Germany and 25 to 34. Ad 2 wants Germany and running. Ad 3 wants only Germany. The lists are: <code>country:DE</code> → 1, 2, 3. <code>age:25-34</code> → 1. <code>interest:running</code> → 2.</p><p>A user from Germany, 40 years old, who likes running, has the properties DE, 35-44 and running. Walk through these lists and count how often each ad appears. Ad 1 appears once and needs 2, so no. Ad 2 appears twice and needs 2, so yes. Ad 3 appears once and needs 1, so yes.</p><p>Be careful with "interest is running <em>or</em> cycling". That is one condition, so it may count only once, even if the user likes both.</p><p>After this come cheap filters: is the campaign paused by pacing, has the user seen it three times today, is the ad allowed for this age? Then a quick score picks 300, and only these go to the expensive click model. It is the same funnel as in [[q:recommendations|recommendations]].</p>`, code: `// index: Map("country:DE" -> [adId...]); need: Map(adId -> conditions)\n// userProps is grouped: [["country:DE"], ["age:35-44"], ["interest:running", "interest:cycling"]]\nfunction matching(userProps, index, need) {\n  const hits = new Map();\n  for (const group of userProps) {\n    const inGroup = new Set();               // an "or" counts only once\n    for (const p of group)\n      for (const ad of index.get(p) || []) inGroup.add(ad);\n    for (const ad of inGroup) hits.set(ad, (hits.get(ad) || 0) + 1);\n  }\n  return [...hits].filter(([ad, n]) => n === need.get(ad)).map(([ad]) => ad);\n}` },
    { t: 'Budget pacing: spending evenly, and stopping in time', h: `<p>Without control, a campaign with 100 dollars wins every auction after midnight and is finished at 8 in the morning. The advertiser wanted customers in the evening too. Pacing spreads the money.</p><p>We know how traffic usually runs through the day, for example 45% of it before noon. So at noon, a campaign should have used about 45 dollars. If it has used 60, lower its <b>share</b>, the chance that it joins an auction. If it has used 30, raise it. Change the share by about 10% each minute. Small steps avoid jumping up and down. The bid stays as it is. LinkedIn and others have described this method, which is called throttling.</p><p><b>Stopping is harder.</b> 200 servers each show an ad of this campaign 10 times a second. News of the spending takes 10 seconds. In that time they show it 20,000 times. With 1% clicks at 0.50 dollars, that is 100 dollars too much, the whole budget again. And a user may click an hour after the ad was shown.</p><p>So do not wait for the clicks. Each impression has an expected cost: 1% × 0.50 = 0.005 dollars. Count it at once as reserved, and correct it when the click comes or after some hours. Slow down when spent plus reserved gets close to the limit. Small budgets get a small share from the start. What still goes over is our cost: the billing job stops at 100 dollars.</p>` },
    { t: 'One click, one charge', h: `<p>A click can reach us twice for innocent reasons: a double tap, a browser that repeats a request, a worker that crashes and reads the log again. And it can be false on purpose. The defence has four layers.</p><ol><li><b>A signed token.</b> The ad server creates an impression id and signs it together with campaign, price and time. Without our secret key nobody can invent a click or change the price. The token is valid for some hours.</li><li><b>Write first, then redirect.</b> The tracker waits until the log has stored the event. This costs a few milliseconds. If it answered first and then crashed, the click would be lost.</li><li><b>A key for each event.</b> The impression id plus "click" counts once. The log is split by impression id, so repeats reach the same worker. It remembers the ids of the last 24 hours, which is longer than the life of a token.</li><li><b>Sums with a name.</b> The worker sends "worker 5, campaign c-17, minute 12:05, total 14 clicks" and not "plus 14". If it is sent again, it replaces the same line.</li></ol><p>Uber described a similar design for its ads: counts per minute in Flink, results that become visible only together with a saved state, and a unique id on each result so that later systems can recognise repeats. "Exactly once" is always built like this: delivery may repeat, and the <em>effect</em> happens once. See [[delivery-semantics]].</p>` },
    { t: 'Why the invoice has its own calculation', h: `<p>The stream counter is quick and almost right. Almost is not enough for an invoice. Events come late, for example from a phone in a tunnel. Fraud is often visible only after a day, when you see the whole pattern. And any bug in the stream would go straight into the bills.</p><p>So the hourly billing job reads the raw events again, with stricter rules, and writes to the ledger. A second run at the end of the month adds corrections. The dashboard shows stream numbers for today, with the note "preliminary", and ledger numbers for the past.</p><p>Then compare the two. If the stream says 10,000 clicks and the billing job says 9,950, that is normal. If it says 8,000, stop and ask a person before any invoice goes out. This comparison is called <b>reconciliation</b>. It finds bugs that no test finds.</p><p><b>Fraud.</b> Who gains from false clicks? A competitor who wants to empty your budget, or a page owner who is paid per click. Signs are: many clicks from one address, clicks within 100 ms after the ad appeared, accounts with a click rate of 40%. Remove such clicks from the bill. Show the advertiser how many were removed, as Google does. And give credit for those found after the invoice.</p>` }
  ],
  decisions: [
    { q: `How do we rank the ads?`, options: [{ n: 'Highest bid', good: 'Easy to explain.', bad: 'Boring ads with high bids win and earn nothing.' }, { n: 'Bid times chance of a click', good: 'Best income per place, and better ads for users.', bad: 'Needs a model, and its errors cost money.' }], pick: 1, why: `We are paid per click, but what we sell is the place. Only the product of both shows what a place brings.`, flip: `If advertisers pay for each impression, the click does not matter for income, and the bid alone is the value.` },
    { q: `What does the winner pay?`, options: [{ n: 'Their own bid (first price)', good: 'Simple and transparent.', bad: 'Everyone guesses the others, and bids change all the time.' }, { n: 'What is needed to beat the second', good: 'Bidding your true value is a good strategy.', bad: 'Harder to explain. Advertisers must trust our calculation.' }], pick: 1, why: `We run the auction alone and can explain it to our advertisers. Stable bids also make pacing easier.`, flip: `When several companies run auctions one after another for the same place, nobody can check the second price. Then first price is more honest.` },
    { q: `Where is the budget checked?`, options: [{ n: 'One central counter before each ad', good: 'No overrun from impressions.', bad: '139,000 checks a second on the critical path, and one part that can stop all ads.' }, { n: 'In each ad server, with regular updates', good: 'No waiting in the auction, and it works when the counter is down.', bad: 'A small overrun.' }], pick: 1, why: `Clicks come later anyway, so even a central counter could not be exact. A small overrun at our cost is cheaper.`, flip: `For very expensive ads, such as one at 5,000 dollars on the front page, reserve centrally, as with a [[q:ticket-booking|ticket]].` },
    { q: `Which numbers go on the invoice?`, options: [{ n: 'The stream counter', good: 'One calculation and no waiting.', bad: 'Late events, fraud and bugs end up in the bill.' }, { n: 'A separate batch job over raw events', good: 'Can be repeated, checked and corrected.', bad: 'A second calculation to maintain.' }], pick: 1, why: `The invoice has time until the end of the month. Use this time to be right.`, flip: `If customers pay in advance and the balance must drop at once, the stream has to be the book. Then build it with much more care.` }
  ],
  failures: [
    { if: `The stream counter stops for ten minutes.`, then: `Pacing does not know what was spent. After two minutes it lowers all shares and uses the expected cost of each impression as an estimate. Campaigns close to the limit stop. Billing is not affected, because it reads the log.` },
    { if: `A worker crashes after it wrote a sum and before it saved its position.`, then: `The same events are counted again after the restart. Because the result is "total for minute 12:05" with a fixed key, the second write replaces the first.` },
    { if: `The click model returns nonsense, such as 90% for every ad.`, then: `The order is then by bid only, and prices are wrong. Compare predicted clicks with real ones for each hour. If they differ by more than 20%, go back to the last model, and let billing check the affected hours.` },
    { if: `An advertiser pauses a campaign because of a wrong price in the ad.`, then: `This must be quick. The change goes out as a small update within seconds. A server that has had no update for two minutes stops all ads whose campaign changed recently, or takes itself out of service.` },
    { if: `A robot clicks on ads of one campaign all night.`, then: `A limit per user and address catches the simple case at once, so pacing does not count these clicks. The billing job finds the rest. The budget that was used up by false clicks is given back for the next day.` }
  ],
  mistakes: [
    { m: `Designing only the auction and forgetting the counting.`, fix: `Half of this problem is money. Say how an event is counted once, and where the invoice comes from.` },
    { m: `Asking a central database for the budget in every auction.`, fix: `Keep shares in memory and update them every few seconds. Accept a small overrun and say who pays for it.` },
    { m: `Taking the price or the campaign id from the click link without checking.`, fix: `The link is in the hands of the user. Sign everything you want to believe later.` },
    { m: `Counting an impression when the ad is sent.`, fix: `The user may never scroll that far. Count when it is visible. A common rule is half of the ad for one second.` },
    { m: `Using decimal numbers (float) for money.`, fix: `0.1 + 0.2 is not exactly 0.3 there. Store whole cents, or smaller units when a price per click needs it.` },
    { m: `Letting the feed wait for the ads.`, fix: `Ask in parallel with a limit of 100 ms. When it is over, show the feed without an ad.` }
  ],
  lld: {
    zoom: `We open the <b>Ad servers</b> box. It runs 139,000 auctions a second at peak, inside a 100 ms limit, and it is where the targeting index, pacing, the click model and the price rule meet. The counting side (tracker, stream counter, billing) is simpler code with harder guarantees, and is covered in the deep dives. Here, Redis, the model server and the pacing feed stay outside behind interfaces, and the index arrives from the index builder as a ready, read-only object.`,
    flow: [
      `The feed service calls <code>AdSelectionService.select(userId, slots)</code>. The first thing it does is ask <code>UserFactsStore.lookup(userId)</code>, and it waits at most 15 ms. If Redis is slow, it goes on with <code>UserFacts.unknown()</code>, which matches only ads for a whole country or language.`,
      `It takes the current <code>AdIndex</code> once, and calls <code>matching(user)</code>. Of 2 million ads, about 3,000 have all their conditions true.`,
      `Cheap filters run next: <code>PacingTable.mayJoin(campaignId)</code> throws a weighted coin with the campaign's share, and the frequency cap drops campaigns the user has seen three times today.`,
      `A cheap score (bid times the ad's past click rate) keeps the best 300. Only these go to <code>ClickModel.predict</code>, in one batched call.`,
      `The <code>Auction</code> strategy, here <code>SecondPriceAuction</code>, ranks by bid times predicted click chance and sets each winner's price per click in micro-dollars.`,
      `For each winner, <code>TokenSigner.sign</code> creates a token with a new impression id, the campaign, the price and the time. The list of <code>ServedAd</code> goes back to the feed. An empty list is a normal answer.`
    ],
    classes: [
      { n: 'AdSelectionService', kind: 'class', role: `The auction pipeline from request to signed answer. It owns the order of the steps and the time limits, and nothing else.`, has: ['AtomicReference<AdIndex> index', 'UserFactsStore facts', 'PacingTable pacing', 'ClickModel model', 'Auction auction', 'TokenSigner signer', 'Clock clock', 'record ServedAd(String adId, String title, String token)'], does: ['List<ServedAd> select(long userId, int slots)', 'void swapIndex(AdIndex fresh)'] },
      { n: 'Ad', kind: 'record', role: `One ad as the index builder delivered it. Money is a <code>long</code> in micro-dollars, so 0.50 dollars is 500,000 and no rounding error appears.`, has: ['String adId', 'String campaignId', 'String title', 'long maxBidMicros', 'double pastCtr'], does: ['double priorValue()  // maxBid × pastCtr, the cheap score'] },
      { n: 'UserFactsStore', kind: 'interface', role: `Reads what we may use about the user from Redis: property groups for matching, and how often each campaign was seen today. Asynchronous, so the caller chooses how long to wait.`, has: ['record UserFacts(List<Set<String>> propertyGroups, Map<String, Integer> seenToday)'], does: ['CompletableFuture<UserFacts> lookup(long userId)', 'static UserFacts UserFacts.unknown()  // no facts: country-wide ads only'] },
      { n: 'TokenSigner', kind: 'class', role: `Signs impression id, campaign, price and time with HMAC-SHA256, so the tracker can later trust what comes back from the user's device.`, has: ['SecretKeySpec key'], does: ['String sign(UUID impressionId, String campaignId, long priceMicros, Instant at)'] },
      { n: 'AdIndex', kind: 'class', role: `The inverted index from the deep dive, built once and never changed. A new one replaces it every few seconds.`, has: ['Map<String, int[]> adsByProperty', 'Ad[] ads', 'int[] conditionsNeeded'], does: ['List<Ad> matching(UserFacts user)'] },
      { n: 'PacingTable', kind: 'class', role: `Holds the share of auctions each campaign may join, as last sent by the pacing service, and becomes careful when that news gets old.`, has: ['volatile Snapshot current  // record Snapshot(Map<String, Double> share, Set<String> nearLimit, Instant at)', 'Clock clock'], does: ['void update(Map<String, Double> share, Set<String> nearLimit)', 'boolean mayJoin(String campaignId)'] },
      { n: 'ClickModel', kind: 'interface', role: `Predicts the chance of a click for each ad, in one call for the whole shortlist. Behind it is a model server or an in-process model.`, does: ['double[] predict(UserFacts user, List<Ad> ads)'] },
      { n: 'Auction', kind: 'interface', role: `The rule that turns scored candidates into winners and prices. The service does not know which rule it is.`, has: ['record Candidate(Ad ad, double pClick)  // value() = maxBidMicros × pClick', 'record Win(Ad ad, long priceMicros)'], does: ['List<Win> run(List<Candidate> candidates, int slots)'] },
      { n: 'SecondPriceAuction', kind: 'class', is: 'Auction', role: `Ranks by bid times click chance. Each winner pays just enough per click to beat the next one, never more than its bid and never less than the minimum price.`, has: ['long reserveMicros'], does: ['List<Win> run(List<Candidate> candidates, int slots)'] }
    ],
    patterns: [
      { p: '[[behavioural-patterns|Strategy]]', where: 'Auction, with SecondPriceAuction', why: `The decision "what does the winner pay?" has a flip to first price. That becomes a <code>FirstPriceAuction</code> passed in at start-up. The twist with guaranteed impressions also lands here: a wrapper strategy that places the guaranteed campaign first while it is behind its hourly target.` },
      { p: 'Pipeline (filter chain)', where: 'select(): match, pace, cap, shortlist, predict, auction', why: `Each step makes the list smaller before the next, more expensive step. The order is the performance design: the model only sees 300 of 2 million ads.` },
      { p: 'Immutable snapshot', where: 'AdIndex and PacingTable.Snapshot', why: `Both are built elsewhere and replaced whole. An auction that started with the old index finishes with it, so it never sees an ad half added. No auction thread ever takes a lock.` },
      { p: '[[testable-code|Dependency injection]]', where: 'Constructor of AdSelectionService', why: `Tests pass a fixed click model and a fake facts store that times out, which is how you prove the "no facts" path works.` }
    ],
    code: { lang: 'Java 21', src: `public final class AdSelectionService {
  public record ServedAd(String adId, String title, String token) {}
  private static final long FACTS_WAIT_MS = 15;
  private static final int SHORTLIST = 300, MAX_SEEN_TODAY = 3;
  private final AtomicReference<AdIndex> index;
  private final UserFactsStore facts;
  private final PacingTable pacing;
  private final ClickModel model;
  private final Auction auction;
  private final TokenSigner signer;
  private final Clock clock;
  // constructor sets all fields

  public void swapIndex(AdIndex fresh) { index.set(fresh); }   // from the index builder feed

  public List<ServedAd> select(long userId, int slots) {
    UserFacts found;
    try {
      found = facts.lookup(userId).get(FACTS_WAIT_MS, TimeUnit.MILLISECONDS);
    } catch (TimeoutException | ExecutionException e) {
      found = UserFacts.unknown();                     // fewer ads, but never a slow feed
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      return List.of();
    }
    final UserFacts user = found;
    AdIndex idx = index.get();                         // one snapshot for the whole auction

    List<Ad> shortlist = idx.matching(user).stream()   // 2 million -> about 3,000
        .filter(ad -> pacing.mayJoin(ad.campaignId()))
        .filter(ad -> user.seenToday().getOrDefault(ad.campaignId(), 0) < MAX_SEEN_TODAY)
        .sorted(Comparator.comparingDouble(Ad::priorValue).reversed())
        .limit(SHORTLIST)                              // only 300 reach the expensive model
        .toList();
    if (shortlist.isEmpty()) return List.of();

    double[] p = model.predict(user, shortlist);       // one batched call
    List<Auction.Candidate> candidates = new ArrayList<>(shortlist.size());
    for (int i = 0; i < shortlist.size(); i++)
      candidates.add(new Auction.Candidate(shortlist.get(i), p[i]));

    Instant now = clock.instant();
    List<ServedAd> out = new ArrayList<>();
    for (Auction.Win w : auction.run(candidates, slots)) {
      String token = signer.sign(UUID.randomUUID(), w.ad().campaignId(), w.priceMicros(), now);
      out.add(new ServedAd(w.ad().adId(), w.ad().title(), token));
    }
    return out;
  }
}

public final class SecondPriceAuction implements Auction {
  private final long reserveMicros;                    // minimum price per click
  public SecondPriceAuction(long reserveMicros) { this.reserveMicros = reserveMicros; }

  @Override public List<Win> run(List<Candidate> candidates, int slots) {
    List<Candidate> ranked = candidates.stream()
        .filter(c -> c.ad().maxBidMicros() >= reserveMicros && c.pClick() > 0)
        .sorted(Comparator.comparingDouble(Candidate::value).reversed())
        .toList();
    List<Win> wins = new ArrayList<>();
    Set<String> campaigns = new HashSet<>();
    for (int i = 0; i < ranked.size() && wins.size() < slots; i++) {
      Candidate c = ranked.get(i);
      if (!campaigns.add(c.ad().campaignId())) continue;      // one place per campaign
      double next = i + 1 < ranked.size() ? ranked.get(i + 1).value() : 0;
      long toBeat = Math.round(next / c.pClick());             // A: 5000 / 0.01 = 500,000 = 0.50 USD
      long price = Math.min(c.ad().maxBidMicros(), Math.max(reserveMicros, toBeat));
      wins.add(new Win(c.ad(), price));
    }
    return wins;
  }
}

public final class PacingTable {
  private record Snapshot(Map<String, Double> share, Set<String> nearLimit, Instant at) {}
  private static final Duration STALE = Duration.ofMinutes(5);
  private final Clock clock;
  private volatile Snapshot current;                   // replaced whole, never edited
  public PacingTable(Clock clock) { this.clock = clock; current = new Snapshot(Map.of(), Set.of(), clock.instant()); }

  public void update(Map<String, Double> share, Set<String> nearLimit) {
    current = new Snapshot(Map.copyOf(share), Set.copyOf(nearLimit), clock.instant());
  }

  public boolean mayJoin(String campaignId) {
    Snapshot s = current;                              // read the volatile once
    boolean stale = Duration.between(s.at(), clock.instant()).compareTo(STALE) > 0;
    if (stale && s.nearLimit().contains(campaignId)) return false;   // old news: be safe
    double share = s.share().getOrDefault(campaignId, 0.0);          // unknown: wait for pacing
    return ThreadLocalRandom.current().nextDouble() < share;
  }
}` },
    conc: `<p>About 100 auction threads per server run <code>select</code> at once. Almost everything they touch is <b>read-only</b>: the <code>AdIndex</code>, each <code>Ad</code> record and the pacing <code>Snapshot</code> never change after they are built. Updates create a new object and publish it with one write, through an <code>AtomicReference</code> or a <code>volatile</code> field, so readers always see either the whole old version or the whole new one. Each method reads that reference once into a local variable, so one auction cannot mix two versions.</p><p>The coin for pacing uses <code>ThreadLocalRandom</code>, because a shared <code>Random</code> would make all threads fight over one seed. <code>TokenSigner</code> creates a <code>Mac</code> per call (or keeps one per thread), since <code>javax.crypto.Mac</code> is not thread-safe.</p><p>What is <em>not</em> solved in this box: the budget across 200 servers. That is the pacing service's job, and the overrun it allows is a business decision. Counting each click once is done by the log and the billing job.</p>`,
    extend: `<p>Each step has one reason to change, the Single Responsibility idea from [[solid]]. A new targeting rule changes the index builder and <code>AdIndex</code>. A new model changes the <code>ClickModel</code> implementation. A new price rule is a new <code>Auction</code>, and <code>AdSelectionService</code> does not change (open for extension, closed for modification). For the privacy twist, only <code>UserFacts</code> and the index keys change; the auction and signing are untouched.</p><p>What we did not abstract: the order of the pipeline. It is written plainly in <code>select</code>, not built from configurable filter objects, because the order is a performance decision that should be visible in one place. Add a filter interface only when product teams really need to plug in their own filters.</p>`,
    test: `<p>Unit tests for <code>SecondPriceAuction</code> use the table from the deep dive: A, B and C give A as the winner at exactly 500,000 micros. Further cases: one bidder pays the minimum price; a price never exceeds the bid; two ads of one campaign take only one place.</p><p>For <code>AdSelectionService</code>, use fakes: a facts store whose future never finishes (the auction must still answer, with country-wide ads only), a click model that returns fixed numbers, and a recording signer. Check that a campaign with share 0 never wins and that the model receives at most 300 ads.</p><p><code>PacingTable</code> gets a test with a movable <code>Clock</code>: after five minutes without an update, near-limit campaigns stop. A load test replays a recorded hour of requests and checks the 99th percentile stays under 100 ms while the index is swapped every few seconds.</p>`
  },
  twists: [
    { q: `Now small advertisers pay in advance, and their balance must drop within seconds of each click and never go below zero.`, a: `Go back to Ask, then Contract. The pick "a separate batch job over raw events" can no longer be the book, because the customer watches the balance move. This is exactly the case that decision's flip named. For prepaid campaigns the stream counter becomes the ledger, so it needs the care of a payment system: each click id applied once with [[idempotency]], every change written as an entry, and a daily comparison with the batch job. The budget check tightens too. The pacing service gives each ad server a small slice of the balance, like quota blocks in [[q:api-gateway|an API gateway]], and a server stops when its slice is spent. Whatever still goes over, we pay. The auction and the index stay the same.` },
    { q: `Now a privacy law forbids targeting by personal interests or age. Only country, language and the topic of the surrounding posts may be used.`, a: `Go back to Scope. The "user facts and counters" store shrinks to a counter of how often each person saw each ad, which we may still keep. The targeting index changes its keys from user properties to post topics, and the feed must now send the topics of nearby posts with each free place. The click model loses its strongest inputs, so its predictions get flatter and income per place drops, perhaps a lot. Advertisers will change their bids, so pacing needs some days to settle. The auction rule, the signed tokens, deduplication and the billing job do not change at all. That is a good sign: money and targeting were kept apart from the start.` },
    { q: `Now a large brand buys 10 million guaranteed impressions this week at a fixed price, with a refund for every one we miss.`, a: `Go back to Ask. Until now a budget was a ceiling: stop at the limit, and showing less is fine. A guarantee is a floor. Pacing must now also push: plan how many impressions the campaign needs each hour and raise its share when it falls behind. In the auction, a guaranteed campaign is served before the bidding ones up to its hourly target, which lowers income from everyone else. A new part appears: a forecast of how many impressions each audience really has, so sales never promise more than exists. Exact impression counting matters even more now, because the refund depends on it. The index, click prediction for the other places and billing stay.` }
  ],
  pitch: `The system has two halves. The fast half chooses an ad. Every ad server keeps all active ads in memory, with an index from user properties to ads. It finds the ones that match, predicts the chance of a click for about 300, and ranks by bid times that chance. The winner pays just enough to beat the second. If this takes over 100 milliseconds, the feed goes out without an ad. The exact half counts. Each ad carries a signed token with an impression id. Impressions and clicks go into a replicated log, and each id counts once. A stream adds up spending within seconds and steers how often a campaign takes part, so that its budget lasts all day. Invoices come from a separate hourly job over the raw events, after fraud checks. A small overrun is possible, and we pay for it, not the customer.`,
  asks: [
    { q: `How far can a campaign go over its budget?`, a: `It depends on how many servers show it and how late the numbers are. With expected costs reserved at once, and an update every few seconds, I would aim for under 2%. Small budgets are the risky ones, so they start with a small share. Whatever goes over, we do not charge.` },
    { q: `How do you make sure that a click is charged only once?`, a: `Every impression has an id, and "this id was clicked" can be true only once. Repeats land on the same worker and are dropped. The billing job does the same check again over all events, so even an error in the stream does not reach the invoice.` },
    { q: `What if the prediction of clicks is wrong for a new ad?`, a: `For a new ad I start with the average of similar ads: same advertiser, same topic. And I let it take part a bit more often at first, to learn. After a few thousand impressions its own numbers count. It is the same cold start as in recommendations.` },
    { q: `Why can the ad servers keep all ads in memory?`, a: `Because it is only about 2 GB for 2 million ads. Then a request needs just one call over the network, for the user's facts. If it grew to 100 times that, I would split by country, since an ad for Japan never competes in Brazil.` },
    { q: `How would you handle payment per purchase?`, a: `The shop tells us about the purchase, perhaps three days later. We connect it to the last click of this user within, say, seven days. Budget control gets harder, because the cost is known so late. I would pace on predicted purchases and correct later.` },
    { q: `What about privacy?`, a: `Only facts that the user has allowed, and only in our own app. Advertisers choose an audience, but they never see who is in it, and very small audiences are refused. Some topics, such as health, cannot be used at all. And there are ads without user facts for people who say no.` },
    { q: `How do you test a change in the auction?`, a: `It is tricky, because test and control group share the same budgets. If the new version spends more, the old one gets less money and looks worse. So I would split the budgets too, half for each group. See [[q:ab-testing|A/B testing]].` }
  ],
  quiz: [
    { q: `Ad X bids 2.00 with a 0.2% chance of a click. Ad Y bids 0.50 with 1%. Who should win?`, o: ['X, because its bid is four times higher', 'Y, its place is worth more', 'Neither, because both are worth the same', 'It depends on who has more budget left'], a: 1, why: `1,000 places bring 4.00 with X and 5.00 with Y. Compare the value of the place, not the bid.` },
    { q: `In the same auction, what does Y pay per click in a second-price auction?`, o: ['0.50', '2.00', '0.45', '0.40'], a: 3, why: `X is worth 4.00 per 1,000 places. Y gets 10 clicks per 1,000 places. So 4.00 / 10 = 0.40 is enough to win.` },
    { q: `Why does each impression get a signed token?`, o: ['So that nobody can invent clicks', 'To make the link shorter than the full address', 'To hide the ad from other users', 'To load the image from a closer server'], a: 0, why: `Everything in the link passes through the user's device. The signature shows that it is really from us and unchanged.` },
    { q: `Why can a campaign spend a little more than its budget?`, o: ['The auction picks its winner at random', 'Advertisers change their bids during the day', 'Clicks arrive after the decision', 'The ledger rounds each click up'], a: 2, why: `When the news "budget is used" arrives, more ads are already on screens. Some of them will still be clicked.` },
    { q: `The dashboard says 10,000 clicks, the invoice 9,940. What is the most likely reason?`, o: ['A bug in the database lost some clicks', 'The billing job removed robots', 'The log dropped events at peak time', 'The invoice is from another month'], a: 1, why: `The quick number is preliminary. The billing job has more time and stricter rules. A small difference is expected, and a large one is an alarm.` },
    { q: `The ad service needs 300 ms today. What should the feed do?`, o: ['Wait, because the ads pay the bills', 'Show an error in place of the ad', 'Go on without an ad', 'Show the ad that another user got'], a: 2, why: `A slow feed drives people away, and that costs more than one missed ad. The time limit protects the more important product.` }
  ],
  recap: [`Separate the path that must be fast from the path that must be right, and connect them with a log.`, `When many servers spend from one pot, you get an overrun. Make it small and decide who pays for it.`, `Give each event an id at its birth, sign it, and count each id once.`, `Send totals with a fixed name, not additions. Then repeating is harmless.`, `Keep quick numbers for steering and exact numbers for invoices, and compare the two every day.`, `Rank by expected value: what it brings times how likely it is.`, `An optional part, even one that earns money, gets a time limit.`],
  sources: [
    { t: 'Uber: Real-time exactly-once ad event processing', u: 'https://www.uber.com/en-US/blog/real-time-exactly-once-ad-event-processing/' },
    { t: 'Hello Interview: Design an ad click aggregator', u: 'https://www.hellointerview.com/learn/system-design/problem-breakdowns/ad-click-aggregator' },
    { t: 'DoorDash paper: Preventing overdelivery via daily budget pacing', u: 'https://arxiv.org/html/2509.07929v1' },
    { t: 'Google Ads help: Actual cost-per-click', u: 'https://support.google.com/google-ads/answer/6297' },
    { t: 'Google Ads help: About invalid traffic', u: 'https://support.google.com/google-ads/answer/11182074' }
  ]
});
