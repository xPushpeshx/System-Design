SD.q({
  id: 'weather-app',
  story: `A hundred tourists stand in a hotel lobby, and each wants to know if it will rain. They could all ring the weather office one after the other. Instead, the receptionist calls once each half hour and writes the answer on a board. Everybody reads the board. If the line to the weather office is dead, the board still shows the last answer, with the time it was written. Our app is that receptionist.`,
  core: `We do not make the forecast. We <b>buy it from somebody else</b>, who is slow, costs money for each call, and sometimes fails. So the work is this: ask as rarely as possible, answer millions of people from memory, and still show something useful when the provider is down.`,
  clarify: [
    { q: `Do we calculate the weather ourselves?`, a: `No. We call an outside provider through its API.`, why: `Then the most important part of our design is something that we do not control. We have to plan for its failures from the start.` },
    { q: `How fresh must a forecast be?`, a: `30 minutes old is fine. After 6 hours it is too old to show without a clear warning.`, why: `This one number decides nearly everything. It allows us to answer thousands of people with one call to the provider.` },
    { q: `How exact must the place be?`, a: `About 10 km is enough.`, why: `Two people in the same part of town may get the same answer. If each metre had its own forecast, no answer could be used twice.` },
    { q: `What does the provider allow?`, a: `100 calls a second, and each call costs money.`, why: `A hard limit. If we ever send one call per user request, we break the contract and the budget.` },
    { q: `Do we warn people about storms?`, a: `Yes, but that is a separate feature with its own rules.`, why: `A forecast may be half an hour old. A storm warning may not. Different needs should not share the same cache time.` }
  ],
  fr: [`Show the current weather, the next 24 hours and the next 7 days for a place.`, `Find the place by the phone's position or by name.`, `Save favourite places.`, `Show when the data was last updated.`],
  out: [`Our own weather models`, `Maps with moving clouds (these are image files, which a [[dns-cdn|CDN]] handles well)`, `Weather of past years`, `How push messages are delivered (see [[q:notification-system|notification system]])`],
  nfr: [
    { k: 'Speed', v: 'Under 200 ms for 99% of requests', why: 'People open the app for three seconds while putting on their shoes.' },
    { k: 'Availability', v: '99.9%, even if the provider has less', why: 'About 9 hours a year. We can be better than our provider only because we keep old answers.' },
    { k: 'Freshness', v: 'Normally under 30 minutes old, and always with the time shown', why: 'An old forecast is useful. An old forecast that looks new is a lie.' },
    { k: 'Cost', v: 'Under 3 million provider calls a day', why: 'Calls are our largest bill. This is a goal like any other, so it gets a number.' }
  ],
  est: {
    inputs: [
      { k: 'users', l: 'People using the app per day', v: 1e7, min: 100, max: 5e8 },
      { k: 'opens', l: 'Times each person opens it per day', v: 4, min: 1, max: 30 },
      { k: 'cells', l: 'Areas of about 10 km that people ask for', v: 50000, min: 10, max: 2e6 },
      { k: 'ttl', l: 'Minutes that we keep an answer', v: 30, min: 1, max: 360 },
      { k: 'size', l: 'Size of one forecast', v: 10000, min: 500, max: 200000, u: 'B' }
    ],
    rows: [
      { l: 'Requests per second, average', f: v => v.users * v.opens / 86400, n: 'A day has 86,400 seconds.' },
      { l: 'Requests per second, in the morning peak', f: v => v.users * v.opens / 86400 * 5, n: 'Many people look at the same time, before they leave the house. So we take five times the average.' },
      { l: 'Provider calls per day without a cache', f: v => v.users * v.opens, n: 'One call for each time the app is opened.' },
      { l: 'Provider calls per day with a cache, at most', f: v => Math.min(v.cells * 1440 / v.ttl, v.users * v.opens), n: 'Each area is fetched at most once per period. The number of users is not in this formula.' },
      { l: 'Provider calls per second with a cache', f: v => Math.min(v.cells * 1440 / v.ttl, v.users * v.opens) / 86400, n: 'Compare with the limit of 100 a second.' },
      { l: 'Memory for all forecasts', f: v => v.cells * v.size, u: 'B', n: 'One copy for each area.' }
    ],
    so: `Without a cache, we would make 40 million calls a day. With one, at most 2.4 million, about 28 a second. All forecasts together need only 500 MB, so they fit in the memory of one small server. <b>The best part: the number of calls depends on areas and minutes, and not on users.</b> Move the slider for users to 100 million and the calls stay the same.`
  },
  api: [
    { sig: `GET /v1/forecast?cell=48.1,11.6\n-> 200\nCache-Control: public, max-age=300, stale-if-error=21600\n{ "cell": "48.1,11.6", "updatedAt": "2026-12-17T07:30:00Z", "stale": false,\n  "now": { "tempC": 3, "rain": 0.1 }, "hours": [...], "days": [...] }`, d: `The app rounds the position <em>before</em> it asks. So thousands of people send exactly the same address, and the CDN can answer. It also means that we never learn where somebody is exactly.` },
    { sig: `GET /v1/places?q=mun\n-> 200 [{ "name": "Munich, Germany", "cell": "48.1,11.6" }, ...]`, d: `Finds a place by name. This is our own list, so it works without the provider.` },
    { sig: `GET /v1/alerts?cell=48.1,11.6\n-> 200 { "alerts": [{ "type": "STORM", "until": "2026-12-17T18:00:00Z" }] }`, d: `Warnings have their own address, because they are kept for only one minute. If we cannot get them, we say "warnings not available" and never "no warnings".` },
    { sig: `PUT /v1/me/favourites\n{ "cells": ["48.1,11.6", "52.5,13.4"] }\n-> 204`, d: `The saved places of a user. The only part of the system that belongs to one person.` }
  ],
  data: [
    { t: 'forecast:{cell}', store: 'Redis (memory)', cols: [['cell', 'string, the key', 'For example 48.1,11.6'], ['body', 'json', 'In our own format, not in the one of the provider'], ['fetched_at', 'timestamp', 'When we got it'], ['fresh_until', 'timestamp', 'fetched_at plus about 30 minutes'], ['(expiry in Redis)', '6 hours', 'Only then does it really disappear']], why: `There are <b>two</b> times. After "fresh until", we try to get a new one. But we keep the old one for 6 hours, so that we have something to show if that fails.` },
    { t: 'places', store: 'PostgreSQL', cols: [['place_id', 'bigint, primary key'], ['name', 'text', 'Indexed by its first letters'], ['cell', 'text'], ['timezone', 'text', 'To show "today" correctly']], why: `A list of cities that changes a few times a year.` },
    { t: 'favourites', store: 'PostgreSQL', cols: [['user_id, cell', 'composite primary key'], ['position', 'int', 'Order on the screen']], why: `Small and important to the user. It also tells us which areas are popular, so we can fetch those early.` }
  ],
  evolve: [
    { n: 'The app calls the provider directly', how: `The phone sends its position to the provider and shows the answer. You can build this in a weekend.`, breaks: `The secret key is inside the app, so anybody can take it out and use it at your cost. And 40 million calls a day are expensive.` },
    { n: 'Our own server in between', how: `The app asks our server, and the server asks the provider. The key stays secret, and we can change the provider without a new version of the app.`, breaks: `Still one call for each request. At 8 in the morning we need 2,300 calls a second, and the limit is 100.` },
    { n: 'Keep answers for each area', how: `Round the position to an area of about 10 km. Keep the answer for 30 minutes. The next person from this area gets it from memory.`, breaks: `When the provider is down, answers disappear after 30 minutes and the app is empty. And when a popular area runs out, hundreds of requests ask the provider in the same second.` },
    { n: 'Keep old answers and protect the provider', how: `Keep each answer for 6 hours, but try to renew it after 30 minutes. Allow only one renewal per area at a time. If the provider fails often, stop calling it for a while (a <b>circuit breaker</b>) and show the old answer with its time.`, breaks: `For most apps this is enough. Next would be a second provider, and storm warnings on their own path.` }
  ],
  diagram: {
    nodes: [
      { id: 'app', l: 'Phone app', kind: 'client', c: 0, r: 1, d: `Rounds its position to an area, asks for that area, and keeps the last answer on the phone.`, x: `One person is affected. Without a network, the app shows the last forecast with its time.` },
      { id: 'cdn', l: 'CDN', kind: 'cache', c: 1, r: 1, d: `Servers all over the world that keep our answers for five minutes. They answer most requests near the user.`, x: `Requests go directly to our service. It must be able to carry the morning peak, so test this.` },
      { id: 'svc', l: 'Weather service', kind: 'service', c: 2, r: 1, d: `Looks into Redis. If the answer is fresh, it returns it. If it is old, it returns it and asks for a new one in the background.`, x: `It keeps nothing itself, so another copy takes over. We run at least two.` },
      { id: 'redis', l: 'Forecast cache', kind: 'cache', c: 2, r: 0, d: `The forecast for each area, about 500 MB in total. Fresh for 30 minutes, kept for 6 hours.`, x: `All answers are gone and must be fetched again: 50,000 calls at 100 a second take more than 8 minutes. So we keep a second copy of Redis.` },
      { id: 'places', l: 'Places and\nfavourites', kind: 'db', c: 2, r: 2.3, d: `Names of cities with their area, and the saved places of each user.`, x: `Searching by name fails. The forecast for the current position still works.` },
      { id: 'fetch', l: 'Fetcher', kind: 'service', c: 3, r: 1, d: `The only part that talks to providers. It makes sure that each area is fetched once, keeps to the limit, and contains the circuit breaker.`, x: `No new data arrives. Users see forecasts that get older, for up to 6 hours. That is time to repair it.` },
      { id: 'ref', l: 'Early refresher', kind: 'worker', c: 3, r: 2.3, d: `Every minute, looks for popular areas that will soon be too old, and asks for new data before any user has to wait.`, x: `Everything still works. A few users see data that is some minutes older.` },
      { id: 'a', l: 'Main provider', kind: 'external', c: 4, r: 0.4, d: `The company that sells us forecasts. We do not control its speed, its failures or its format.`, x: `The breaker opens and we show saved answers. After some minutes, we ask the second provider for popular areas.` },
      { id: 'b', l: 'Second provider', kind: 'external', c: 4, r: 1.6, d: `A spare with a smaller contract. It gives slightly different numbers, so we use it only when needed.`, x: `Nothing happens as long as the main one works. Test it every day, or it will fail when you need it.` }
    ],
    edges: [['app', 'cdn', 'HTTPS'], ['cdn', 'svc', 'miss'], ['svc', 'redis', 'look up'], ['svc', 'places', 'search'], ['svc', 'fetch', 'please renew', 1], ['fetch', 'redis', 'save'], ['ref', 'fetch', 'popular areas', 1], ['fetch', 'a', 'call'], ['fetch', 'b', 'if A is down']],
    flows: [
      { n: 'The normal case', steps: [['app', 'cdn', 'The app rounds its position to 48.1,11.6 and asks for this area.'], ['cdn', 'svc', 'The CDN has no answer for this area younger than five minutes. It asks our service.'], ['svc', 'redis', 'The forecast in Redis is 12 minutes old. That is fresh.'], ['cdn', 'app', 'The answer goes back and the CDN keeps it. The next person in this area does not reach us at all.']] },
      { n: 'The answer is a little old', steps: [['cdn', 'svc', 'A request for a small town arrives.'], ['svc', 'redis', 'The forecast is 41 minutes old: usable, but no longer fresh.'], ['svc', 'cdn', 'The service returns it at once. The user does not wait.'], ['svc', 'fetch', 'In the background, it asks for a new one.'], ['fetch', 'a', 'The fetcher makes one call, even if fifty requests ask for this area.'], ['fetch', 'redis', 'The new forecast is saved. The next person gets it.']] },
      { n: 'The provider is down', steps: [['fetch', 'a', 'Calls take too long or return errors. After 20 failures, the circuit breaker opens.'], ['cdn', 'svc', 'People continue to ask for the weather.'], ['svc', 'redis', 'The last answer is two hours old. It is still there, because we keep it for 6 hours.'], ['svc', 'cdn', 'It is returned with "stale": true, and the app shows "updated 2 hours ago".'], ['fetch', 'b', 'For popular areas, the fetcher now asks the second provider.'], ['fetch', 'a', 'Every 30 seconds, one single call tests if the main provider is back.']] }
    ]
  },
  deep: [
    { t: 'Why we round the position', h: `<p>A phone reports something like 48.13743, 11.57549. That is exact to about a metre. If we use this as the key of our cache, nobody else ever has the same key, and the cache is useless.</p><p>So we round to one decimal: 48.1, 11.6. One step of 0.1 degrees is about 11 km from north to south. From east to west it depends on where you are: about 11 km at the equator, and only about 5.5 km in Helsinki, because the circles around the earth get smaller. For us this does not matter.</p><p>Now everyone in the area shares one key. This is the most important trick in this design: <b>make many questions into the same question</b>.</p><p>It fits the data, too. Weather models calculate in areas, not in points. The public API of the US weather service, for example, works with squares of 2.5 km.</p><p>There are limits. In the mountains, the valley and the peak can be in one area and differ by 10 degrees. Smaller areas help, but cost more calls: half the width means four times as many areas. For places with large differences in height, you can correct the temperature with the height of the place.</p><p>If you want areas of equal size, look at [[geo-index|geospatial indexes]]. For this app, rounding is enough.</p>`, code: `function cellOf(lat, lon) {\n  const round = x => (Math.round(x * 10) / 10 + 0).toFixed(1);   // + 0 turns -0 into 0\n  return round(lat) + ',' + round(lon);\n}\ncellOf(48.13743, 11.57549);   // "48.1,11.6"\ncellOf(48.12001, 11.61000);   // "48.1,11.6"  the same key` },
    { t: 'Two ages: fresh and usable', h: `<p>A simple cache knows two states: the answer is there, or it is gone. With a provider that can fail, we need three:</p><table><thead><tr><th>Age</th><th>What we do</th></tr></thead><tbody><tr><td>under 30 minutes</td><td>Return it.</td></tr><tr><td>30 minutes to 6 hours</td><td>Return it, and get a new one in the background.</td></tr><tr><td>over 6 hours, or missing</td><td>The user has to wait for the provider, for 2 seconds at most. If that fails, show an honest message.</td></tr></tbody></table><p>The second line is called <b>stale-while-revalidate</b>: old answer now, new answer for the next person. It has two good effects. Nobody waits for the slow provider. And if the provider fails, nothing changes for the user, except that the data gets older.</p><p>HTTP has the same idea built in. The header <code>stale-if-error=21600</code> tells a CDN that it may use an old answer for 6 hours if our own service does not answer.</p><p>Do not let all answers get old at the same time. If you fill the cache at 8:00 with 50,000 answers for exactly 30 minutes, they all run out at 8:30. Add a random part: 30 minutes plus or minus 5. This is called <b>jitter</b>.</p><p>And always show the time. A user who reads "updated 2 hours ago" can judge for themselves. See [[cache-invalidation]].</p>` },
    { t: 'One call for many requests', h: `<p>At 7:30 in Munich, the forecast becomes old. In the same second, 300 people ask for it. If each request sees "old" and calls the provider, we make 300 equal calls. This is called a <b>stampede</b>.</p><p>The solution is called <b>request coalescing</b>: the first one goes, the others use its result. Inside one server, a small table is enough. It remembers which calls are on the way, as the code shows.</p><p>With several fetchers, each has its own table, so five servers make up to five calls instead of 300. That is often good enough. If you want exactly one, use Redis: <code>SET lock:48.1,11.6 x NX PX 10000</code> succeeds only for the first. It expires after 10 seconds, so a crashed server does not block the area for ever. The others do not wait for the lock. They already returned the old answer.</p><p>Note the line with <code>finally</code>. If you forget it, a failed call stays in the table and the area is never fetched again. Such mistakes are found at night, by somebody else.</p>`, code: `const onTheWay = new Map();           // cell -> promise of the running call\n\nfunction fetchOnce(cell) {\n  if (onTheWay.has(cell)) return onTheWay.get(cell);   // join the running call\n  const call = provider.get(cell)\n    .then(f => cache.save(cell, f))\n    .finally(() => onTheWay.delete(cell));             // after success AND failure\n  onTheWay.set(cell, call);\n  return call;\n}` },
    { t: 'The circuit breaker', h: `<p>Suppose the provider does not fail at once, but hangs. Each call waits for our time limit of 2 seconds. A hanging provider is worse than a dead one, because our own server fills up with waiting calls until it can do nothing else.</p><p>A <b>circuit breaker</b> is a small object around the call, named after the fuse in your house. It has three states:</p><ul><li><b>Closed</b>: the normal state. Calls go through, and it counts failures.</li><li><b>Open</b>: more than half of the last 20 calls failed. For 30 seconds, no call is made at all. Each request gets "not available" immediately, and we use the saved answer.</li><li><b>Half open</b>: after 30 seconds, one single call may try. If it works, close. If not, open for another 30 seconds.</li></ul><p>It helps both sides. We lose no time with calls that will fail anyway. And the provider, which is perhaps just restarting, is not hit by our full load.</p><p>You need a time limit as well. Many HTTP libraries wait very long by default, some without any end. And a breaker only makes sense if you know what to do when it is open. Here we do: show the saved answer. See [[circuit-breaker]] and [[retries]].</p>` }
  ],
  decisions: [
    { q: `How large is one area?`, options: [{ n: '0.01 degrees, about 1 km', good: 'More exact.', bad: 'A hundred times more areas, so far more calls and rarely a shared answer.' }, { n: '0.1 degrees, about 10 km', good: 'People in one town share one answer.', bad: 'Not exact in mountains and at the coast.' }, { n: '1 degree, about 100 km', good: 'Hardly any calls.', bad: 'Munich gets the weather of the Alps.' }], pick: 1, why: `It fits the question "do I need an umbrella?" and keeps us far below the limit of the provider.`, flip: `For an app for skiers or sailors, 1 km can be the reason why people pay. Then buy more calls.` },
    { q: `Who waits when an answer is old?`, options: [{ n: 'The user waits for new data', good: 'Always fresh.', bad: 'Slow, and an error when the provider is down.' }, { n: 'The user gets the old answer, and we renew it in the background', good: 'Always quick. Survives a failure.', bad: 'One person sees data that is older than 30 minutes.' }], pick: 1, why: `A forecast that is 35 minutes old is nearly the same as a new one. Nobody is harmed, and everybody is faster.`, flip: `For storm warnings or stock prices, old data can do harm. Then wait for new data, or say clearly that there is none.` },
    { q: `Do we fetch on request, or everything in advance?`, options: [{ n: 'Only when someone asks', good: 'No calls for places that nobody looks at.', bad: 'The first person in a remote village waits.' }, { n: 'All areas, all the time', good: 'Nobody ever waits.', bad: 'The whole world has over 6 million areas of this size. We would pay for oceans.' }, { n: 'On request, and popular areas in advance', good: 'Nearly everyone is quick, and the calls stay few.', bad: 'One more small program.' }], pick: 2, why: `A few thousand areas bring most of the traffic. Renewing those early is cheap.`, flip: `If the provider offers one large file with the whole world each hour, take that. Then there are no single calls at all.` }
  ],
  failures: [
    { if: `The provider is down for an hour.`, then: `The breaker opens. People see forecasts that are up to an hour and a half old, with the time. Very few notice. Only places that nobody asked for in the last 6 hours show "not available at the moment".` },
    { if: `The provider answers, but after 20 seconds.`, then: `We stop waiting after 2 seconds and count it as a failure. The breaker opens as if it were down. Without a time limit, all our connections would hang.` },
    { if: `Redis restarts and is empty.`, then: `Every area is missing. 50,000 calls at 100 a second need more than 8 minutes. The CDN helps for five minutes. After that, fetch popular areas first. Better: run Redis with a second copy, so that this hardly ever happens.` },
    { if: `The provider changes its format, and the temperature is now in Fahrenheit.`, then: `Every answer is technically correct and completely wrong. So check values before saving: between -90 and +60 degrees, and not 30 degrees away from the last one. If many fail, keep the old data and alert a person.` },
    { if: `A storm is coming, and ten times more people open the app.`, then: `The number of areas stays the same, so the provider sees no difference. The CDN takes nearly all of the extra requests. This is the moment when the design pays off.` }
  ],
  mistakes: [
    { m: `Putting the provider's secret key into the phone app.`, fix: `Anybody can unpack an app. Keys belong on your server. See [[encryption]].` },
    { m: `Using the exact position as the cache key.`, fix: `Then every key is unique and the cache never helps. Round first.` },
    { m: `Deleting an answer as soon as it is 30 minutes old.`, fix: `That is exactly when you may need it. Keep it longer, and store separately when it stops being fresh.` },
    { m: `Calling the provider without a time limit.`, fix: `Set one, about 2 seconds. A slow partner must not make you slow too.` },
    { m: `Retrying immediately and without end when a call fails.`, fix: `You hit a provider that is already down, and may pay for each attempt. Try once more at most, then let the breaker decide.` },
    { m: `Showing old data as if it were new.`, fix: `Write "updated 2 hours ago". Honest old data is useful.` }
  ],
  lld: {
    zoom: `We open the <b>Fetcher</b> box. The weather service only reads Redis and compares two times, which is a few lines. The fetcher is where every promise to the provider is kept: one call per area at a time, no more than 100 calls a second, a 2-second limit, the circuit breaker, the switch to the second provider, and the check that catches Fahrenheit by surprise. The providers, Redis and the call budget stay outside, behind interfaces, so the breaker's three states can be tested with a fake clock.`,
    flow: [
      `The weather service sees a 41-minute-old answer, returns it to the user, and calls <code>Fetcher.refresh(cell, popular)</code> without waiting.`,
      `The fetcher puts a new, empty future into its <code>inFlight</code> map for that <code>Cell</code>. If another request already put one there, it just returns that one: fifty requests, one call.`,
      `On a worker thread, <code>fetchNow</code> first asks <code>CallBudget.tryAcquire()</code> (are we under 100 calls a second?), then <code>CircuitBreaker.allowRequest()</code> (is the main provider believed to be healthy?).`,
      `If both say yes, it calls the main <code>ForecastProvider</code>. The adapter stops waiting after 2 seconds. The result is reported to the breaker with <code>onSuccess</code> or <code>onFailure</code>.`,
      `If there is still no forecast and the area is popular, it asks the spare provider. Otherwise it gives up, and the user keeps seeing the old answer with its time.`,
      `<code>ForecastValidator.check</code> compares the new forecast with the last one. If it passes, <code>ForecastCache.save</code> stores it as fresh for 30 minutes plus or minus up to 5, and the future is removed from <code>inFlight</code> before it completes.`
    ],
    classes: [
      { n: 'Fetcher', kind: 'class', role: `The only door to the providers. It merges equal requests, chooses a provider and saves the result. It never answers a user directly.`, has: ['ConcurrentHashMap<Cell, CompletableFuture<Forecast>> inFlight', 'ForecastProvider main', 'ForecastProvider spare', 'CircuitBreaker breaker', 'CallBudget budget', 'ForecastValidator validator', 'ForecastCache cache', 'Executor pool', 'RandomGenerator random'], does: ['CompletableFuture<Forecast> refresh(Cell cell, boolean popular)'] },
      { n: 'Cell', kind: 'record', role: `An area of about 10 km, stored as whole tenths of a degree (481, 116), so two equal areas are always equal keys and the "-0.0" problem cannot happen.`, has: ['int latTenths', 'int lonTenths'], does: ['static Cell of(double lat, double lon)', 'String key()  // "48.1,11.6"'] },
      { n: 'Forecast', kind: 'record', role: `One forecast in <em>our</em> format, whichever provider it came from. Immutable, so the cache and many threads can share it.`, has: ['Cell cell', 'Instant fetchedAt', 'String source', 'double nowTempC', 'String body'] },
      { n: 'ForecastProvider', kind: 'interface', role: `"Give me the forecast for this area." One adapter per company translates its format and units, and enforces the 2-second limit.`, does: ['Forecast fetch(Cell cell)  // throws ProviderException'] },
      { n: 'CircuitBreaker', kind: 'class', role: `Remembers the last 20 results of the main provider and stops calling it for 30 seconds when more than half failed. Then lets exactly one trial call through.`, has: ['BreakerState state', 'boolean[] failed', 'int next, recorded, failures', 'long openedAt', 'long openNanos', 'LongSupplier nanoTime'], does: ['synchronized boolean allowRequest()', 'synchronized void onSuccess()', 'synchronized void onFailure()'] },
      { n: 'BreakerState', kind: 'enum', role: `The three states from the deep dive: calls pass, calls are refused at once, or one trial call may go.`, has: ['CLOSED', 'OPEN', 'HALF_OPEN'] },
      { n: 'CallBudget', kind: 'interface', role: `The contract limit of 100 calls a second, shared by all fetcher copies, for example a token bucket in Redis. See [[rate-limiting]].`, does: ['boolean tryAcquire()'] },
      { n: 'ForecastValidator', kind: 'class', role: `Refuses values that cannot be true: below -90 or above +60 degrees, or a jump of more than 30 degrees from the last forecast.`, does: ['void check(Forecast next, Optional<Forecast> last)  // throws InvalidForecastException'] },
      { n: 'ForecastCache', kind: 'interface', role: `Redis. Saves the forecast with its own "fresh until" time and a hard expiry of 6 hours.`, does: ['Optional<Forecast> get(Cell cell)', 'void save(Forecast f, Duration freshFor)'] }
    ],
    patterns: [
      { p: '[[state-machines|State]]', where: 'CircuitBreaker with BreakerState', why: `The breaker behaves differently in each state, and the moves between them (20 calls, 30 seconds, one trial) are the whole point. One small class owns all of that, so the fetcher only asks "may I?" and reports "it worked" or "it failed".` },
      { p: '[[structural-patterns|Adapter]]', where: 'ForecastProvider, one per company', why: `The two providers have different formats and give slightly different numbers. Each adapter converts to our <code>Forecast</code>, so switching to the spare, or to a third company, changes no other class.` },
      { p: 'Single flight (request coalescing)', where: 'inFlight map in Fetcher', why: `The stampede from the deep dive, written in Java: the first request creates the future, every later one joins it. See [[cache-invalidation]].` }
    ],
    code: { lang: 'Java 21', src: `public final class Fetcher {
  private final ConcurrentHashMap<Cell, CompletableFuture<Forecast>> inFlight = new ConcurrentHashMap<>();
  private final ForecastProvider main, spare;
  private final CircuitBreaker breaker;
  private final CallBudget budget;
  private final ForecastValidator validator;
  private final ForecastCache cache;
  private final Executor pool;
  private final RandomGenerator random;

  public Fetcher(ForecastProvider main, ForecastProvider spare, CircuitBreaker breaker, CallBudget budget,
                 ForecastValidator validator, ForecastCache cache, Executor pool, RandomGenerator random) {
    this.main = main; this.spare = spare; this.breaker = breaker; this.budget = budget;
    this.validator = validator; this.cache = cache; this.pool = pool; this.random = random;
  }

  public CompletableFuture<Forecast> refresh(Cell cell, boolean popular) {
    CompletableFuture<Forecast> mine = new CompletableFuture<>();
    CompletableFuture<Forecast> running = inFlight.putIfAbsent(cell, mine);
    if (running != null) return running;              // join the call already on its way
    pool.execute(() -> {
      Forecast f = null; RuntimeException error = null;
      try { f = fetchNow(cell, popular); }
      catch (RuntimeException e) { error = e; }
      finally { inFlight.remove(cell, mine); }        // remove BEFORE completing, after success AND failure
      if (error == null) mine.complete(f); else mine.completeExceptionally(error);
    });
    return mine;
  }

  private Forecast fetchNow(Cell cell, boolean popular) {
    Optional<Forecast> last = cache.get(cell);
    Forecast fresh = null;
    if (budget.tryAcquire() && breaker.allowRequest()) {   // budget first: never leave a trial call unreported
      try {
        fresh = main.fetch(cell);                     // the adapter stops waiting after 2 s
        breaker.onSuccess();
      } catch (RuntimeException e) {
        breaker.onFailure();
      }
    }
    if (fresh == null && popular) fresh = spare.fetch(cell);   // throws if the spare fails too
    if (fresh == null) throw new ProviderException("no provider for " + cell.key());
    validator.check(fresh, last);                     // nonsense values: keep the old answer
    cache.save(fresh, Duration.ofSeconds(1800 + random.nextInt(-300, 301)));  // 30 min, +-5: jitter
    return fresh;
  }
}

public final class CircuitBreaker {
  private static final int WINDOW = 20;
  private final boolean[] failed = new boolean[WINDOW];   // ring of the last 20 results
  private final long openNanos;
  private final LongSupplier nanoTime;
  private int next, recorded, failures;
  private BreakerState state = BreakerState.CLOSED;
  private long openedAt;

  public CircuitBreaker(Duration open, LongSupplier nanoTime) { this.openNanos = open.toNanos(); this.nanoTime = nanoTime; }

  public synchronized boolean allowRequest() {
    return switch (state) {
      case CLOSED -> true;
      case HALF_OPEN -> false;                        // the one trial call is still out
      case OPEN -> {
        if (nanoTime.getAsLong() - openedAt < openNanos) yield false;
        state = BreakerState.HALF_OPEN;               // 30 s passed: let exactly one call try
        yield true;
      }
    };
  }

  public synchronized void onSuccess() {
    if (state == BreakerState.HALF_OPEN) { state = BreakerState.CLOSED; next = recorded = failures = 0; }
    else record(false);
  }

  public synchronized void onFailure() {
    if (state == BreakerState.HALF_OPEN) { open(); return; }   // trial failed: another 30 s
    record(true);
    if (recorded == WINDOW && failures * 2 > WINDOW) open();   // more than half of the last 20
  }

  private void record(boolean fail) {
    if (recorded == WINDOW) { if (failed[next]) failures--; } else recorded++;
    failed[next] = fail;
    if (fail) failures++;
    next = (next + 1) % WINDOW;
  }

  private void open() { state = BreakerState.OPEN; openedAt = nanoTime.getAsLong(); }
}` },
    conc: `<p>Many threads ask for refreshes at once. The <code>inFlight</code> map is a <code>ConcurrentHashMap</code>, and <code>putIfAbsent</code> is atomic, so exactly one thread per area wins and starts the call. The order of the last lines matters: the entry is removed <em>before</em> the future completes. The other way round, a request arriving in between would join a finished call and never trigger a new one. <code>remove(cell, mine)</code> removes only our own entry, never a newer one.</p><p>The breaker has several fields that must change together, so every method is <code>synchronized</code>. The lock is held for nanoseconds and never during a network call. The provider call happens outside it, and only the report goes back in.</p><p>Between fetcher copies nothing is shared in memory: each has its own breaker and map, which is the "five servers, five calls" the page accepts. The 100-a-second limit is shared through <code>CallBudget</code> in Redis.</p>`,
    extend: `<p>The tight-budget twist wants popular areas renewed every 30 minutes and quiet ones every few hours. That is a rule about <em>when</em> to call <code>refresh</code>, so it belongs to the early refresher and the weather service; the fetcher does not change. A third provider is one more adapter. This is the Open/Closed idea from [[solid]].</p><p>If the main provider starts offering one large file for the whole region each hour, write a <code>BulkImporter</code> that saves many cells at once through the same <code>ForecastCache</code> and validator.</p><p>We did not make the breaker's numbers (20 calls, half, 30 seconds) configurable per provider, and we did not write our own retry loop. Retrying a failed call immediately is what the page warns against; the breaker and the next request already act as the retry.</p>`,
    test: `<p>Breaker tests use an <code>AtomicLong</code> as the clock. One behaviour each: 10 failures out of 20 keep it closed, 11 open it; while open, <code>allowRequest</code> is false; after 30 seconds exactly one call is allowed and a second is refused; a successful trial closes it; a failed trial opens it for another 30 seconds.</p><p>Fetcher tests use fake providers and a map as the cache. Fifty <code>refresh</code> calls for one cell, with a provider that blocks on a latch, cause one provider call. A provider that throws leaves <code>inFlight</code> empty, so the next refresh tries again. An open breaker plus a popular area uses the spare; a quiet area does not. A forecast of 95 degrees is not saved. A fixed-seed random proves the saved freshness lies between 25 and 35 minutes.</p>`
  },
  twists: [
    { q: `Now the app is for skiers and sailors, and forecasts must be for areas of about 1 km.`, a: `Go back to <b>Size</b>. This is the flip of "How large is one area?". A hundred times more areas means about 5 million, and with 30 minutes of freshness that is about 240 million calls a day, roughly 2,800 a second. The contract allows 100. Memory grows to about 50 GB, which is still fine. So the calls are the problem, and two answers appear. Buy far more calls, or take the flip of "Do we fetch on request, or everything in advance?": buy the provider's large file of the whole region each hour and cut it into areas ourselves. Then no single calls remain. The two ages, the CDN and the circuit breaker stay the same.` },
    { q: `Now the provider raises its price, and the budget allows only 300,000 calls a day.`, a: `Go back to <b>Size</b>. With 50,000 areas, 300,000 calls a day means each area can be renewed only six times a day, about every 4 hours. One fixed cache time for everybody no longer fits. So give the early refresher a budget instead of a rule. It renews the few thousand popular areas every 30 minutes, and the rest only when someone asks and the answer is older than a few hours. People in quiet villages see older forecasts, always with the time shown. The goal "under 30 minutes old" becomes a promise for most users, not for every area. Rounding, the two ages, the CDN and the breaker stay the same.` },
    { q: `Now a watch face must show the forecast without asking, updated for 10 million watches.`, a: `Go back to <b>Contract</b> and <b>Draw</b>. The access pattern turns around: we push, the device no longer asks. A new part appears, a push sender that reads favourites by area. All watches in one area get the same message, so we build it once per area, not once per watch. To keep the push volume sane, we push only when the forecast changes in a way a person would notice, such as rain starting or a change of a few degrees. Watches that miss a push ask in the normal way when they wake. The provider sees no difference, because calls still depend on areas, not on devices. Redis, the fetcher and the breaker stay the same. See [[q:notification-system|notifications]].` }
  ],
  pitch: `We do not make forecasts, we buy them, so the design is about asking rarely and surviving when the provider fails. The app rounds its position to an area of about 10 km, so thousands of people ask the same question. A CDN and Redis answer nearly all of them. An answer is fresh for 30 minutes, but we keep it for 6 hours. If it is old, the user still gets it at once, and we fetch a new one in the background, only once per area. So the number of calls depends on areas and not on users: at most 2.4 million a day instead of 40 million. Around the provider we have a time limit and a circuit breaker. If it goes down, people see a forecast with "updated 2 hours ago". Storm warnings take a separate path, because they must never be old.`,
  asks: [
    { q: `Why do you need both a CDN and Redis?`, a: `They do different jobs. The CDN is close to the user and takes most of the load. Redis is our own memory: it keeps answers for 6 hours and tells us how old they are. For a small app I would start with Redis alone.` },
    { q: `What if 10 million people become 100 million?`, a: `The calls to the provider stay the same, because they depend on the number of areas. The CDN answers most of the extra requests. I would add a few copies of our service. That is why I like this design.` },
    { q: `How do you handle storm warnings?`, a: `Separately. A small program asks for warnings every minute, because there are few of them. It finds the people with favourites in the area and sends a push message. A warning has an end time and is never shown after it. If we cannot get warnings, the app says so.` },
    { q: `Do the numbers jump when you switch to the second provider?`, a: `Yes, a little. 12 degrees can become 14. So I switch a whole area at once and stay there for some time, instead of going back and forth. And both are converted into our own format, so the app does not notice the change.` },
    { q: `How do you know that it works well?`, a: `I look at three numbers: the age of the data that users see, the share of requests answered from the cache, and the calls to the provider per minute. The age is the best one. If it rises, something is wrong, even if there are no errors.` },
    { q: `What would you build in the first week?`, a: `One server, one table in memory, rounding, two ages and a time limit. That is perhaps 200 lines, and it already survives a failure of the provider. CDN, Redis and the second provider come when there are users who need them.` }
  ],
  quiz: [
    { q: `The number of users doubles. How do the calls to the provider change?`, o: ['They double', 'They become four times as many', 'They stay about the same', 'They fall by half'], a: 2, why: `Each area is fetched at most once per half hour, no matter how many people ask for it.` },
    { q: `Why do we round the position before we look into the cache?`, o: ['So that many people share the same key', 'To save battery', 'Because GPS is not exact', 'Because the provider demands whole numbers'], a: 0, why: `A cache only helps if a question is asked again. Rounding makes different questions equal.` },
    { q: `The provider is down and our answer is two hours old. What do we show?`, o: ['An error message', 'Nothing', 'The old forecast, as if it were new', 'The old forecast, with its time'], a: 3, why: `It is still useful, and with the time the user can judge it. Hiding the age would be dishonest.` },
    { q: `What does an open circuit breaker do?`, o: ['It sends calls to the provider faster', 'It makes no calls for a while, and answers "not available" at once', 'It restarts the provider', 'It deletes the cache'], a: 1, why: `Calls that will fail anyway cost time. Without them, we stay quick and the provider can recover.` },
    { q: `50,000 answers were stored at 8:00, all for exactly 30 minutes. What happens at 8:30?`, o: ['All become old at once, and many calls start together', 'Nothing special', 'Redis is full', 'The CDN stops'], a: 0, why: `They run out in the same second. A random part in the time spreads the renewals.` }
  ],
  recap: [`If you depend on somebody else's service, plan its failure first.`, `Make many questions into the same question, and one answer serves thousands.`, `Ask how old the data may be. That number is often worth more than any technology.`, `Keep data longer than it is fresh. Old and honest is better than empty.`, `Put a time limit on every call that leaves your system.`, `Data with different needs, such as forecasts and warnings, should take different paths.`],
  sources: [
    { t: 'US National Weather Service: API with a grid of 2.5 km', u: 'https://www.weather.gov/documentation/services-web-api' },
    { t: 'RFC 5861: stale-while-revalidate and stale-if-error', u: 'https://www.rfc-editor.org/rfc/rfc5861.html' },
    { t: 'Microsoft: Circuit Breaker pattern', u: 'https://learn.microsoft.com/en-us/azure/architecture/patterns/circuit-breaker' },
    { t: 'Amazon Builders\' Library: Caching challenges and strategies', u: 'https://aws.amazon.com/builders-library/caching-challenges-and-strategies/' },
    { t: 'Martin Fowler: CircuitBreaker', u: 'https://martinfowler.com/bliki/CircuitBreaker.html' }
  ]
});
