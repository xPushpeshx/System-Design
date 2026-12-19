SD.q({
  id: 'stock-prices',
  story: `Think of the scoreboard in a sports hall. The referee counts every point, carefully and in order. The board shows only the current score. If you look away for a minute and then look back, you do not need to see the points you missed: one glance tells you everything. A price screen is that scoreboard. The server must count <b>every</b> trade, and the viewer needs only the <b>latest</b> number.`,
  core: `A popular share can trade hundreds of times a second. No eye can read that, and a phone on a train cannot even receive it. Meanwhile millions of people watch the same few names. The skill is to <b>lose updates on purpose</b> on the way to the screen, without ever losing one in the history, and without ever showing an old price as if it were new.`,
  clarify: [
    { q: `Is this for looking, or for automatic trading?`, a: `For people looking at a screen. No trading decisions by machines.`, why: `It is the most important question. For people, two updates a second are plenty. For trading machines, microseconds count and the whole design would be different hardware.` },
    { q: `How old may a price be?`, a: `Under 1 second for paying users. Free users see prices from 15 minutes ago.`, why: `Exchanges charge much more for real-time data than for delayed data. So the delay is a licence rule, and we must be able to prove who saw what.` },
    { q: `Which markets?`, a: `About 50,000 shares and funds on exchanges in America, Europe and Asia.`, why: `Several time zones, currencies and holiday calendars. It also means that at any hour some market is open, so there is no night for maintenance.` },
    { q: `Last price only, or the full list of buy and sell orders?`, a: `Last price, day high, day low, volume and change. No order book.`, why: `Each update can then replace the one before. An order book is built from small changes, so missing one breaks everything after it.` },
    { q: `How many shares does one person watch?`, a: `About 10 on the screen at once.`, why: `It decides how many messages leave our servers. We should send only what is visible.` },
    { q: `Do we show charts?`, a: `Yes, from one day to ten years.`, why: `Charts need history, prepared in fixed time steps. Nobody should read a billion trades to draw a line of 300 points.` }
  ],
  fr: [`Show live prices for the shares on the screen.`, `Show the day's high, low, volume and change since yesterday's close.`, `Show charts for different periods.`, `Show clearly if a market is closed, a share is halted, or the data is delayed.`],
  out: [`Buying and selling shares`, `Alerts at a target price (see [[q:price-alert|price alerts]])`, `The full order book`, `News and company reports`],
  nfr: [
    { k: 'Delay', v: 'Under 1 second from the exchange to the screen, for 99% of updates', why: 'People compare with other apps. A price that is always 5 seconds behind feels broken.' },
    { k: 'Never a wrong "now"', v: 'A price older than expected is marked as old within 5 seconds', why: 'An old price that looks fresh is worse than no price, because somebody may act on it.' },
    { k: 'Order', v: 'A price never goes back to an older value', why: 'Messages can overtake each other on the way. The screen must not jump backwards in time.' },
    { k: 'Complete history', v: 'Every trade counts in high, low, volume and charts', why: 'We drop updates only for the screen, never for the record.' },
    { k: 'Availability', v: '99.95% during market hours', why: 'The busiest minute is the moment of bad news. That is when people look, and when systems fall over.' }
  ],
  est: {
    inputs: [
      { k: 'ticks', l: 'Trades per second from all exchanges, at peak', v: 500000, min: 1000, max: 1e7 },
      { k: 'users', l: 'People watching at the same time', v: 2e6, min: 1000, max: 5e7 },
      { k: 'watch', l: 'Shares on one screen', v: 10, min: 1, max: 100 },
      { k: 'rate', l: 'Updates per share per second on the screen', v: 2, min: 1, max: 50 },
      { k: 'symbols', l: 'Shares that we follow', v: 50000, min: 100, max: 1e6 },
      { k: 'bytes', l: 'Bytes per price update', v: 40, min: 10, max: 400, u: 'B' }
    ],
    rows: [
      { l: 'Price updates leaving per second, upper bound', f: v => v.users * v.watch * v.rate, n: 'As if each share on each screen changed all the time. Quiet shares send far less.' },
      { l: 'Outgoing data per second', f: v => v.users * v.watch * v.rate * v.bytes, u: 'B', n: 'Multiply by 8 for bits. This is spread over all gateways.' },
      { l: 'Network messages per second, if we group them', f: v => v.users * v.rate, n: 'One message with all changed prices for a screen, and not one message per price.' },
      { l: 'Gateways at 50,000 connections each', f: v => Math.ceil(v.users / 50000), u: 'servers', n: 'Add at least a third more, so that the others can carry the load when some fail.' },
      { l: 'Updates each gateway must receive per second, at most', f: v => v.symbols * v.rate, n: 'After thinning. This does not grow with the number of users.' },
      { l: 'One-minute candles per day', f: v => v.symbols * 390, n: 'A trading day in New York has 390 minutes. Other markets differ a little.' },
      { l: 'Raw trades stored per day', f: v => v.ticks / 5 * 23400 * v.bytes, u: 'B', n: 'The average is taken as a fifth of the peak, over 6.5 hours.' }
    ],
    so: `500,000 trades a second come in, but the bigger number is what goes out: up to <b>40 million price updates a second</b>, about 1.6 GB each second. Thinning is what makes this possible. Two updates per second per share is an upper limit, however wild the market is. And grouping them turns 40 million updates into 4 million network messages, which 40 gateways can send.`
  },
  api: [
    { sig: `WebSocket /v1/stream\n-> { "op": "subscribe", "ids": [8812, 120, 4471] }\n<- { "type": "snapshot", "quotes": [ { "id": 8812, "last": "187.42", "high": "188.10",\n      "low": "185.90", "vol": 48211900, "prevClose": "186.00", "seq": 99121, "state": "open" } ] }`, d: `The app sends the list of what is visible. The first answer is a full snapshot. When the user scrolls, the app sends a new list, so we never push prices that nobody sees.` },
    { sig: `<- { "type": "update", "quotes": [ { "id": 8812, "last": "187.45", "vol": 48212400, "seq": 99340 } ] }`, d: `At most twice a second, with every share that changed. Values replace the old ones, so a missed message repairs itself. The gap from 99121 to 99340 is normal: we skipped updates on purpose.` },
    { sig: `<- { "type": "heartbeat", "ts": 1718900000 }`, d: `Sent every few seconds. Without it, the app could not tell "nothing is trading" from "the connection is dead".` },
    { sig: `GET /v1/candles/8812?step=5m&from=2026-03-02&to=2026-03-06\n-> 200 [ ["2026-03-02T14:30Z", "186.0", "186.9", "185.9", "186.4", 812300], ... ]`, d: `Open, high, low, close and volume for each step. Finished periods never change, so a CDN can keep them for a long time.` }
  ],
  data: [
    { t: 'instruments', store: 'PostgreSQL, copied into memory', cols: [['id', 'int, primary key', 'Our own number. Ticker names change and are used again'], ['ticker, exchange', 'text'], ['currency', 'text'], ['price_scale', 'int', 'Number of decimal places'], ['calendar_id', 'int', 'Opening hours and holidays']], why: `"ABC" can mean different companies on different exchanges. Give each one its own id at the door, and use only that inside.` },
    { t: 'trades', store: 'Event log such as Kafka, then object storage', cols: [['instrument_id', 'int', 'Partition key, which keeps the order for one share'], ['price', 'bigint', 'A whole number, such as 18742 for 187.42'], ['size', 'bigint'], ['exchange_time', 'timestamp'], ['seq', 'bigint', 'Order given by the exchange feed'], ['kind', 'text', 'normal, late, cancelled, corrected']], why: `Every trade, once, in order. Everything else on this page can be calculated again from it. See [[streams]].` },
    { t: 'latest quote', store: 'Memory of the quote processor, with a copy in Redis', cols: [['instrument_id', 'int'], ['last, high, low, volume', 'numbers'], ['prev_close', 'bigint'], ['state', 'text', 'pre-market, open, halted, closed'], ['seq, updated_at', 'bigint, timestamp']], why: `One small row per share: 50,000 rows, a few megabytes. A new gateway loads it in a moment and can answer at once.` },
    { t: 'candles', store: 'A time-series table, such as TimescaleDB or ClickHouse', cols: [['instrument_id, step, start', 'primary key'], ['open, high, low, close', 'bigint'], ['volume', 'bigint']], why: `Charts read a range of time for one share, so rows for the same share must lie next to each other. We store one-minute, one-hour and one-day steps.` }
  ],
  evolve: [
    { n: 'The app asks every second', how: `The server keeps prices in a table and each app calls <code>GET /prices</code> once a second.`, breaks: `2 million users make 2 million requests a second. Most answers are the same as before, and the price is still up to a second late. With a thousand users, this would be perfectly fine.` },
    { n: 'Push every trade', how: `Each user holds a WebSocket. Each trade is sent at once to everybody who watches that share.`, breaks: `A share trades 400 times a second on a bad day, and 300,000 people watch it. That is 120 million messages a second for one name. Phones fall behind, data piles up in server memory, and the server dies at the worst moment.` },
    { n: 'Send only the newest value, twice a second', how: `A processor keeps the latest quote for each share. Gateways send changes every 500 milliseconds. Whatever happened in between is covered by the newest value. This is called <b>conflation</b>.`, breaks: `The one machine that reads the exchange is now the weak point. And after a restart, the day's high and the volume are gone.` },
    { n: 'Put a log in the middle', how: `A small program for each exchange only reads, cleans and writes trades to a durable log. The quote processor and the chart builder both read from the log and can start again from any point.`, breaks: `All users connect to one place. From Singapore to New York, each message needs over 100 milliseconds, and every user there needs their own copy of the same data across the ocean.` },
    { n: 'A fan-out point in each region', how: `The thinned stream crosses the ocean <b>once</b> for each region. Local gateways copy it to local users.`, breaks: `Good for a worldwide product. Professional traders need something else: direct lines, all updates and special hardware.` }
  ],
  diagram: {
    nodes: [
      { id: 'exch', l: 'Exchanges', kind: 'external', c: 0, r: 1, d: `Send every trade with a sequence number, often over two separate lines at the same time.`, x: `If one line fails, the other has the same data. If the exchange itself stops, we show "no data since 15:02".` },
      { id: 'feed', l: 'Feed handlers', kind: 'worker', c: 1, r: 1, d: `One small program for each exchange. It understands that exchange's format, removes duplicates, notices gaps and writes a common format.`, x: `A second copy already runs and reads the same feed. Duplicates are removed by sequence number.` },
      { id: 'log', l: 'Trade log\n(Kafka)', kind: 'queue', c: 2, r: 1, d: `Keeps every trade in order for each share. Readers can go back and read again.`, x: `It runs on several machines with copies, so one can fail. If all fail, prices stop and are marked as old.` },
      { id: 'proc', l: 'Quote processor', kind: 'worker', c: 3, r: 0, d: `Turns trades into the current quote: last price, high, low, volume. It publishes each changed share at most twice a second.`, x: `Another copy loads the last saved quotes and reads the log from that point. Prices pause for some seconds.` },
      { id: 'state', l: 'Latest quotes\n(Redis)', kind: 'cache', c: 3, r: 1, d: `A copy of the current quote of every share, for gateways that have just started.`, x: `Running gateways do not notice, because they have their own copy. New gateways must wait.` },
      { id: 'bus', l: 'Price bus\n(one per region)', kind: 'queue', c: 4, r: 0, d: `Brings the thinned stream to all gateways in a region. Nothing is stored, because the next update replaces this one.`, x: `Gateways get no changes, notice the missing heartbeat within seconds and mark all prices as old.` },
      { id: 'gw', l: 'Gateways', kind: 'service', c: 4, r: 1, d: `Hold the WebSockets, know which screen shows what, and send each screen its changes in one message.`, x: `50,000 users reconnect to other gateways, each after a random short wait, and get a snapshot.` },
      { id: 'client', l: 'App or browser', kind: 'client', c: 4, r: 2, d: `Subscribes to the shares on the screen, ignores updates with an older sequence number, and shows when the data is old.`, x: `One user is affected. On return, the app gets a full snapshot.` },
      { id: 'builder', l: 'Candle builder', kind: 'worker', c: 2, r: 2, d: `Groups all trades into one-minute steps, and those into hours and days.`, x: `Charts stop growing. After the restart it continues from its saved place in the log, so no trade is missed.` },
      { id: 'candles', l: 'Candle database', kind: 'db', c: 2, r: 3, d: `Open, high, low, close and volume for each share and step. Never the raw trades.`, x: `Charts fail unless the CDN has them. Live prices continue.` },
      { id: 'hist', l: 'History API\nand CDN', kind: 'service', c: 3, r: 2.5, d: `Serves charts. Finished days are kept at the edge of the network, close to the user.`, x: `Charts that were opened before may still be in the app. Live prices are not affected.` }
    ],
    edges: [['exch', 'feed', 'raw trades'], ['feed', 'log', 'clean trades'], ['log', 'proc', 'all trades', 1], ['proc', 'state', 'save'], ['proc', 'bus', 'thinned', 1], ['bus', 'gw', '', 1], ['gw', 'state', 'at start'], ['gw', 'client', 'WebSocket'], ['log', 'builder', 'all trades', 1], ['builder', 'candles', 'write'], ['candles', 'hist'], ['hist', 'client', 'charts']],
    flows: [
      { n: 'A trade reaches the screen', steps: [['exch', 'feed', 'The exchange reports: 500 shares at 187.45, message number 71,202.'], ['feed', 'log', 'The handler checks that 71,201 was the last one it saw, translates the message and writes it to the log.'], ['log', 'proc', 'The processor updates last price, volume, and perhaps the high of the day.'], ['proc', 'bus', 'At the next half-second tick it publishes the newest quote. Two hundred trades may have become one message.'], ['bus', 'gw', 'Every gateway in the region receives it once.'], ['gw', 'client', 'The gateway sends one message with everything that changed on this user\'s screen.']] },
      { n: 'A user opens the app', steps: [['client', 'gw', 'The app connects and sends the ids of ten visible shares.'], ['gw', 'client', 'The gateway answers from its own memory with a full snapshot. No database is involved.'], ['gw', 'client', 'From now on it sends only changes, at most twice a second.'], ['client', 'hist', 'For the chart, the app makes a separate request.'], ['candles', 'hist', 'If the CDN does not have this range, the API reads about 300 candles.']] },
      { n: 'Building the charts', steps: [['log', 'builder', 'The builder reads every trade, with nothing left out.'], ['builder', 'candles', 'At the end of each minute, it writes open, high, low, close and volume for each share that traded.'], ['candles', 'hist', 'Bigger steps are made from smaller ones, so a ten-year chart reads days and not minutes.']] }
    ]
  },
  deep: [
    { t: 'Conflation: losing updates on purpose', h: `<p>The gateway does not keep a queue of messages for each user. It keeps two things: the newest quote for each share, shared by all connections, and for each user a small set of "shares that changed since the last send". The processor publishes on every half second of the clock. After each of these batches, the gateway takes the set, looks up the newest values, sends them in one message and empties the set.</p><p>Look at what this does for a <b>slow phone</b>. If the last message has not left yet, we skip this round. The set simply grows, up to the ten shares on the screen. When the phone is ready, it gets the newest values. The memory for a slow user can never grow beyond ten entries. With a queue, it would grow until the server dies. That is why conflation is also the best protection here, see [[backpressure]].</p><p><b>The trap:</b> if the price jumped to 190 for a tenth of a second and fell back, the screen may never show 190. That is fine for the last price. It is <b>not</b> fine for the high of the day. So high, low and volume are calculated <b>before</b> the thinning, from all trades, and sent as finished values.</p><p>Rule: thin out values that replace each other. Never thin out things that must be added up.</p>`, code: `const latest = new Map();            // shareId -> newest quote, shared by all users\n\nclass Connection {\n  changed = new Set();               // at most the shares on this screen\n  onQuote(q) { this.changed.add(q.id); }   // called only for subscribed shares\n  flush() {                          // after each half-second batch\n    if (!this.changed.size) return;\n    if (this.socket.bufferedAmount > 0) return;   // slow client: skip this round\n    const quotes = [...this.changed].map(id => latest.get(id));\n    this.changed.clear();\n    this.socket.send(JSON.stringify({ type: 'update', quotes }));\n  }\n}` },
    { t: 'Snapshot first, then changes', h: `<p>A new user needs the full picture and then every later change. There is a gap where this goes wrong. You read the snapshot at number 100. While it travels, update 101 arrives, and you have not subscribed yet. You subscribe and receive 102. Update 101 is lost.</p><p>The safe order is:</p><ol><li>Subscribe to changes and keep them aside.</li><li>Take the snapshot, which says "valid up to 100".</li><li>Throw away the changes up to 100 and apply the rest.</li></ol><p>In our gateway it is easy, because the snapshot and the changes are in the same process and the same memory. The same care is needed when a new gateway starts: it listens to the bus first, then loads Redis, then compares sequence numbers.</p><p><b>Why we are forgiving.</b> Each of our updates carries complete values ("last is 187.45") and not differences ("plus 3 cents"). If one is lost, the next repairs it. For an <b>order book</b>, updates are differences: "remove 200 shares at 187.40". Losing one makes everything after it wrong, so the client must notice the gap in the numbers and ask for a new snapshot. Sending complete values costs a few more bytes and saves a whole class of bugs.</p>` },
    { t: 'Reading exchanges: gaps, duplicates and odd trades', h: `<p>Each exchange has its own format. A feed handler hides this. Outside the handler, there is one format for all.</p><p><b>Gaps.</b> Fast feeds are often sent without delivery guarantees, so packets can be lost. Every message has a number. If 71,202 is followed by 71,205, the handler knows that two are missing and asks the exchange to send them again. Nasdaq's protocol works like this. Many exchanges also send the same feed on two lines, and you take whichever copy comes first.</p><p><b>Prices are whole numbers.</b> Store 187.42 as 18742 plus "two decimals". With floating point numbers, 0.1 + 0.2 is not exactly 0.3, and somebody will find your wrong cent.</p><p><b>Not every trade is a price.</b> Some trades are reported minutes late. Some are cancelled or corrected. A late trade counts in the volume but must not become the "last price". Each exchange marks these, and you must read its manual.</p><p><b>Names.</b> Companies change their ticker. Map it to your own id once, in the handler.</p><p><b>Splits.</b> When a share is split four for one, the price falls from 400 to 100 and nobody has lost money. Keep the raw history, store the split, and adjust the older candles when you show them. Otherwise the chart shows a crash that never happened.</p>` },
    { t: 'History: candles and not trades', h: `<p>A chart on a phone is perhaps 300 points wide. A ten-year chart from raw trades would read billions of rows to draw them. So we prepare <b>candles</b>: for each share and each minute, the first price (open), the highest, the lowest, the last (close) and the volume. The short name is OHLC.</p><p>The nice property: big candles can be built from small ones. The open of an hour is the open of its first minute, the high is the highest of the 60 highs, the volume is the sum. You never need the raw trades again.</p><p>We store three sizes: minute, hour and day. A one-day chart reads 390 minute candles, or 78 if we show five-minute steps. A ten-year chart reads about 2,500 day candles.</p><p><b>The current candle</b> is still moving. The app builds it itself from the live prices, starting from the last finished one. Small differences disappear when the finished candle arrives.</p><p><b>Corrections.</b> If a trade is cancelled an hour later, its minute must be calculated again, and the hour and day above it too. So candles are written with "replace if it exists" and never with "add". In the evening, a job rebuilds the day from the log and compares.</p><p>Finished candles can be cached almost for ever. Use a short lifetime only for today.</p>` },
    { t: 'Market hours, silence and several regions', h: `<p>At 3 in the morning in New York no price changes. Is that normal, or is our system broken? Without knowing the calendar you cannot say.</p><p>So the market calendar is real data: opening times, half days, holidays, and daylight saving time, which starts on different dates in America and Europe. Store hours in the local time of the exchange. From it we derive a <b>state</b> for each share: before opening, open, halted, closed. The app shows it. "Closed, 187.42" and "187.42" are different statements.</p><p><b>Knowing that data is old.</b> Exchanges send heartbeats even when nobody trades. If the market should be open and no heartbeat has come for 5 seconds, we mark all prices of that exchange as delayed. A quiet share is fine. A quiet <em>feed</em> is not.</p><p><b>Regions.</b> Put feed handlers and the log close to the exchange. Send only the thinned stream abroad, once per region. Users in Singapore connect to Singapore. They are behind by the length of the ocean cable, which is fine for people.</p><p><b>Delayed prices</b> for free users are the same pipeline with a second processor that reads the log 15 minutes behind. Do not send live data to the app and hide it there. Anybody can look inside the network messages, and your licence would be broken.</p>` }
  ],
  decisions: [
    { q: `How do prices reach the screen?`, options: [{ n: 'Ask every few seconds', good: 'Simple. Works with any cache.', bad: 'Always a bit late. Many useless requests.' }, { n: 'Server-sent events', good: 'Simple one-way push over HTTP.', bad: 'Changing the list of shares needs a second request.' }, { n: 'WebSocket', good: 'Both directions: the list of shares changes while the user scrolls.', bad: 'Long connections make deployments and load balancing harder.' }], pick: 2, why: `The visible shares change with each scroll, so the client also has much to say. See [[realtime]].`, flip: `For a web page that shows five fixed indexes, I would take server-sent events, or simply ask every 10 seconds.` },
    { q: `Where do we thin out updates?`, options: [{ n: 'Only in the gateway', good: 'Each user could have their own speed.', bad: 'Every gateway receives all 500,000 trades a second.' }, { n: 'Only in the processor', good: 'Little traffic everywhere after it.', bad: 'A slow phone can still fall behind.' }, { n: 'In both', good: 'Little traffic, and protection for each slow client.', bad: 'Two places to understand.' }], pick: 2, why: `The processor limits the flood for all. The gateway protects itself from the slowest phone. The gateway sends as soon as a batch arrives, so the thinning costs at most half a second in total and we stay within our limit of one second.`, flip: `With a few hundred shares and one region, thinning in the gateway alone is enough.` },
    { q: `What carries updates to the gateways?`, options: [{ n: 'The durable log (Kafka)', good: 'One system for everything. Can be read again.', bad: 'Every gateway must read every partition. Storing values that are old in half a second has no use.' }, { n: 'A light publish and subscribe bus', good: 'Fast. Gateways subscribe only to shares that are needed.', bad: 'Messages can be lost.' }], pick: 1, why: `Each update replaces the last, so a lost one is repaired in half a second. Before the thinning we use the log, because there every trade counts.`, flip: `With fewer than about ten gateways, I would read from Kafka directly and not run a second system.` },
    { q: `How are charts stored?`, options: [{ n: 'Calculate from trades on request', good: 'Any step size. Nothing to prepare.', bad: 'Reads millions of rows for one chart.' }, { n: 'Prepared candles in three sizes', good: 'Fast, small and easy to cache.', bad: 'Corrections must update several rows.' }], pick: 1, why: `The same charts are opened millions of times and past days never change. Calculate once and read often.`, flip: `For a research tool where experts ask for unusual steps, I would query the raw trades in a column database.` }
  ],
  failures: [
    { if: `Bad news breaks and trading is ten times the normal rate.`, then: `The thinned stream hardly grows, because two updates per share and second is the limit. The handlers and the log do feel it, so test them with ten times the usual peak. This is also when most users arrive, so keep spare gateways running and do not wait for automatic scaling.` },
    { if: `An exchange feed goes silent while the market is open.`, then: `The missing heartbeat is noticed in 5 seconds. Prices of that exchange turn grey with the time of the last update. The old number stays visible, but never as if it were live.` },
    { if: `The quote processor crashes.`, then: `Another copy loads the saved quotes with their log position and continues from there. High, low and volume are right, because the trades in between are read again. Adding a trade twice would spoil the volume, so it ignores everything at or before the saved position.` },
    { if: `A deployment restarts all gateways at once.`, then: `2 million people reconnect within seconds. Restart one gateway at a time, tell clients to move before closing, and let each client wait a random moment.` },
    { if: `A wrong price arrives: 18.74 in place of 187.40.`, then: `Exchanges correct these later, but users have seen it. The handler can hold back a price that is far from the last one until a second trade confirms it. Be careful: on a truly bad day, large jumps are real. Flag it, and do not delete it.` },
    { if: `The line between two regions breaks.`, then: `Users far away see prices marked as old, or their app connects to another region. Do not continue with guesses. History keeps working from the local copy.` }
  ],
  mistakes: [
    { m: `Sending every trade to every phone.`, fix: `Ask what a person can see. Two updates a second look alive, and they put a fixed limit on the load.` },
    { m: `Keeping an unlimited queue for each slow client.`, fix: `Keep the set of changed shares and send the newest values. The memory is then limited by the size of the screen.` },
    { m: `Calculating high and volume from the thinned stream.`, fix: `Calculate them from all trades first. Thin out afterwards.` },
    { m: `Using floating point numbers for prices.`, fix: `Use whole numbers with a known number of decimals.` },
    { m: `Showing the last price without its age or market state.`, fix: `Send a time and a state with each quote, and let the app show when it is old.` },
    { m: `Forgetting that "15 minutes delayed" is a legal matter.`, fix: `Delay on the server. Never send live data to a client that may not have it.` }
  ],
  lld: {
    zoom: `We open the <b>Quote processor</b>. The gateway's conflation is already shown in the first deep dive. The processor is where the rules that protect the numbers live: count every trade before thinning, let only a normal trade become the last price, never count a trade twice after a restart, publish only the newest values twice a second, and mark a silent feed as stale. The log consumer, the price bus, Redis and the market calendar stay outside behind small interfaces.`,
    flow: [
      `One processor owns one partition of the trade log, so all trades of a share come to it in order. A loop reads trades and calls <code>QuoteProcessor.onTrade(trade)</code> for each.`,
      `<code>onTrade</code> first compares the trade's log offset with <code>appliedOffset</code>. Anything at or before it was already counted before a restart, so it is skipped.`,
      `It updates the <code>LiveQuote</code> of that share. A normal trade changes last, high, low and volume. A late trade adds only volume. A cancelled one takes its volume back. The share id goes into the <code>changed</code> set.`,
      `Exchange heartbeats call <code>onHeartbeat</code>, and opening, halt and close messages call <code>onStatus</code>.`,
      `Every 500 ms the same loop calls <code>onTick(now)</code>. It marks every share of an exchange as stale if that exchange has been silent for 5 seconds while <code>MarketCalendar</code> says it is open.`,
      `It then turns each changed share into an immutable <code>Quote</code> and hands the list to <code>QuotePublisher</code>. Two hundred trades of one share became one message.`,
      `Every 10 seconds it saves all quotes <em>together with</em> the log offset through <code>CheckpointStore</code>. After a crash, a new copy loads both and reads the log from that offset.`
    ],
    classes: [
      { n: 'QuoteProcessor', kind: 'class', role: `Turns every trade into the current quote for each share, and decides when and what to publish. One per log partition, one thread.`, has: ['Map<Integer, LiveQuote> quotes', 'Map<String, List<LiveQuote>> byExchange', 'Map<String, Long> lastBeat', 'Set<String> staleExchanges', 'Set<Integer> changed', 'QuotePublisher bus', 'CheckpointStore checkpoints', 'MarketCalendar calendar', 'long appliedOffset'], does: ['void onTrade(Trade t)', 'void onHeartbeat(String exchange, long nowMs)', 'void onStatus(int instrumentId, MarketState state)', 'void onTick(Instant now)'] },
      { n: 'LiveQuote', kind: 'class', role: `The working copy of one share's numbers. Mutable, because it changes hundreds of times a second, and only the processor thread touches it.`, has: ['int id', 'String exchange', 'long prevClose', 'long last, high, low, volume, seq', 'MarketState state', 'boolean stale'], does: ['Quote snapshot()'] },
      { n: 'Trade', kind: 'record', role: `One clean trade from the log, in our own format. Prices are whole numbers in the share's smallest unit.`, has: ['int instrumentId', 'long price', 'long size', 'TradeKind kind  // NORMAL, LATE or CANCELLED', 'long offset  // position in the log'] },
      { n: 'Quote', kind: 'record', role: `What leaves the processor: complete values, not differences, so a lost message is repaired by the next one.`, has: ['int id', 'long last, high, low, volume, prevClose', 'MarketState state  // PRE_MARKET, OPEN, HALTED, CLOSED', 'boolean stale', 'long seq'] },
      { n: 'QuotePublisher', kind: 'interface', role: `Sends a batch of quotes to the regional price bus. It must not block: a lost batch is repaired half a second later.`, does: ['void publish(List<Quote> quotes)'] },
      { n: 'CheckpointStore', kind: 'interface', role: `Saves all quotes and the log offset in one write, in Redis. Gateways that start also read it.`, does: ['void save(long offset, List<Quote> quotes)'] },
      { n: 'MarketCalendar', kind: 'interface', role: `Opening hours, half days and holidays per exchange, in the exchange's local time. Tells a quiet night from a broken feed.`, does: ['boolean isOpen(String exchange, Instant now)'] }
    ],
    patterns: [
      { p: 'Single writer', where: 'QuoteProcessor, driven by one loop', why: `Trades, heartbeats and ticks all arrive on the same thread, so the quotes need no locks. The log partition already gives one order per share, and this keeps it.` },
      { p: 'Conflation with a dirty set', where: 'The changed set and onTick', why: `It is the rule "thin out what is replaced, never what is added up" in code: sums are updated on every trade, but only the newest values leave, at most twice a second.` },
      { p: 'Checkpoint plus replay', where: 'CheckpointStore and appliedOffset', why: `The quotes and the offset are saved together. A restart replays the log from that offset and skips older trades, so volume is never counted twice.` },
      { p: '[[testable-code|Dependency injection]]', where: 'Constructor and onTick(now)', why: `Time comes in as a parameter, and the calendar, bus and store are passed in. A test can make an exchange silent for 6 seconds without waiting 6 seconds.` }
    ],
    code: { lang: 'Java 21', src: `public enum TradeKind { NORMAL, LATE, CANCELLED }
public enum MarketState { PRE_MARKET, OPEN, HALTED, CLOSED }
public record Trade(int instrumentId, long price, long size, TradeKind kind, long offset) {}
public record Quote(int id, long last, long high, long low, long volume, long prevClose,
                    MarketState state, boolean stale, long seq) {}

final class LiveQuote {                            // mutable, touched only by the processor thread
  final int id; final String exchange; final long prevClose;
  long last, high = Long.MIN_VALUE, low = Long.MAX_VALUE, volume, seq;   // volume 0 = no trade yet
  MarketState state = MarketState.PRE_MARKET;
  boolean stale;
  LiveQuote(int id, String exchange, long prevClose) { this.id = id; this.exchange = exchange; this.prevClose = prevClose; }
  Quote snapshot() { return new Quote(id, last, high, low, volume, prevClose, state, stale, seq); }
}

public final class QuoteProcessor {                // one per log partition, one thread
  private static final long STALE_AFTER_MS = 5_000, CHECKPOINT_EVERY_MS = 10_000;
  private final Map<Integer, LiveQuote> quotes;
  private final Map<String, List<LiveQuote>> byExchange = new HashMap<>();
  private final Map<String, Long> lastBeat = new HashMap<>();
  private final Set<String> staleExchanges = new HashSet<>();
  private final Set<Integer> changed = new LinkedHashSet<>();   // since the last publish
  private final QuotePublisher bus;
  private final CheckpointStore checkpoints;
  private final MarketCalendar calendar;
  private long appliedOffset;                      // last log position already counted
  private long lastCheckpointMs;

  public QuoteProcessor(Map<Integer, LiveQuote> restored, long restoredOffset, QuotePublisher bus,
                        CheckpointStore checkpoints, MarketCalendar calendar) {
    this.quotes = new HashMap<>(restored); this.appliedOffset = restoredOffset;
    this.bus = bus; this.checkpoints = checkpoints; this.calendar = calendar;
    for (LiveQuote q : quotes.values()) byExchange.computeIfAbsent(q.exchange, e -> new ArrayList<>()).add(q);
  }

  public void onTrade(Trade t) {
    if (t.offset() <= appliedOffset) return;       // replayed after a restart: already counted
    appliedOffset = t.offset();
    LiveQuote q = quotes.get(t.instrumentId());
    if (q == null) return;                         // unknown id: the feed handler maps names
    switch (t.kind()) {
      case NORMAL -> {
        q.last = t.price();                        // only a normal trade may become the last price
        q.high = Math.max(q.high, t.price());      // from every trade, before any thinning
        q.low = Math.min(q.low, t.price());
        q.volume += t.size();
      }
      case LATE -> q.volume += t.size();           // counts in volume, never moves the price
      case CANCELLED -> q.volume -= t.size();      // high and low are fixed by the evening rebuild
    }
    q.seq = t.offset();                            // the same number on every gateway
    changed.add(q.id);
  }

  public void onHeartbeat(String exchange, long nowMs) {
    lastBeat.put(exchange, nowMs);
    setStale(exchange, false);
  }

  public void onStatus(int instrumentId, MarketState state) {
    LiveQuote q = quotes.get(instrumentId);
    if (q != null && q.state != state) { q.state = state; changed.add(instrumentId); }
  }

  public void onTick(Instant now) {                // every 500 ms, on the same thread
    long ms = now.toEpochMilli();
    for (String ex : byExchange.keySet()) {        // a silent feed, not a quiet share
      if (ms - lastBeat.getOrDefault(ex, 0L) > STALE_AFTER_MS && calendar.isOpen(ex, now)) setStale(ex, true);
    }
    if (!changed.isEmpty()) {
      List<Quote> out = new ArrayList<>(changed.size());
      for (int id : changed) out.add(quotes.get(id).snapshot());  // newest values only
      changed.clear();
      bus.publish(out);                            // a lost batch is repaired by the next one
    }
    if (ms - lastCheckpointMs >= CHECKPOINT_EVERY_MS) {
      List<Quote> all = new ArrayList<>(quotes.size());
      for (LiveQuote q : quotes.values()) all.add(q.snapshot());
      checkpoints.save(appliedOffset, all);        // offset and quotes in one write
      lastCheckpointMs = ms;
    }
  }

  private void setStale(String exchange, boolean stale) {
    boolean flipped = stale ? staleExchanges.add(exchange) : staleExchanges.remove(exchange);
    if (!flipped) return;                          // no change: skip the loop over 20,000 shares
    for (LiveQuote q : byExchange.getOrDefault(exchange, List.of())) { q.stale = stale; changed.add(q.id); }
  }
}` },
    conc: `<p>The processor is a single writer. One loop polls the log, passes each trade to <code>onTrade</code>, and calls <code>onTick</code> when 500 ms have passed, using the poll timeout as the timer. Heartbeats and status messages come through the same log. So every field, including the mutable <code>LiveQuote</code> objects, is touched by one thread only, and there is not a single lock.</p><p>What leaves the thread is always immutable: <code>Quote</code> records in a fresh list. The bus client can send them from its own I/O thread while the processor goes on changing the live objects.</p><p>Scaling is by partition, not by threads. The trade log is partitioned by share, and each partition has one processor. Two processors never see the same share, so they share nothing. A standby copy of each processor waits, and takes over by loading the checkpoint and replaying from its offset. The log keeps the order, so the standby reaches the same numbers.</p>`,
    extend: `<p>Each rule has one place. A new kind of trade, such as an exchange's "corrected" trade, is one more case in the <code>switch</code> and one more enum value, and the compiler shows any switch that misses it. Delayed prices for free users need no new class: run a second processor whose loop reads the log 15 minutes behind. A new region is one more publisher behind <code>QuotePublisher</code>. This is the single responsibility idea from [[solid]]: the processor counts and decides, others move bytes.</p><p>What we did not abstract: the stale rule and the conflation. They are a few lines each and must be easy to find when a price looks wrong at 9:31 in the morning. An order book (the first twist) would be a different processor with sequence-checked differences, not a subclass of this one.</p>`,
    test: `<p>Unit tests build a processor with two shares on two exchanges, a recording publisher, a list-based checkpoint store and a calendar that says "open". One behaviour per test: a late trade raises volume and leaves the last price; three trades between ticks produce one published quote with the newest price and the highest high; a trade with an old offset changes nothing; 6 seconds without a heartbeat marks only that exchange's shares stale, and a heartbeat clears it; a closed market is never marked stale; nothing changed means nothing published.</p><p>Restart test: feed 100 trades, checkpoint at 60, build a new processor from the checkpoint, replay all 100, and check that the volume is the same as in one clean run.</p>`
  },
  twists: [
    { q: `Now paying users must also see the full list of buy and sell orders at each price.`, a: `Go back to <b>Ask</b>, because we answered "no order book". The trick that made everything cheap was that each update replaces the one before. An order book is built from small changes, so one lost change leaves the book wrong until the next full picture. Conflation still works, but per price level: keep the newest quantity for each price and send the changed levels twice a second. The decision "What carries updates to the gateways?" is shaken: a bus that may lose messages is now risky. Each change carries a sequence number, and a gateway that sees a gap asks for a fresh snapshot of that book. Messages get bigger, so fewer users fit on one gateway. The log, the handlers and the candles stay the same.` },
    { q: `Now 50 million people watch at the same time during a market crash, not 2 million.`, a: `Go back to <b>Size</b>. The upper bound becomes about 1 billion price updates a second, roughly 40 GB a second, and about 1,000 gateways at 50,000 connections each, plus spares. The good news comes from the decision "Where do we thin out updates?": what each gateway receives does not grow with users, so the processor and the log do not change. All the growth is at the edge. Each regional price bus now feeds hundreds of gateways, so add a middle layer of relays that each feed a group of gateways. When gateways run hot, they lower the rate to one update a second for screens in the background. The reconnect storm after a deploy is now 25 times bigger, so the waiting rules matter even more.` },
    { q: `Now it is a phone widget that updates once a minute, and the budget is a tenth of today's.`, a: `Go back to <b>Ask</b> and <b>Draw</b>. The decision "How do prices reach the screen?" flips to its first option: ask every minute. A price that may be a minute old is a page that thousands of people can share. So a small service writes a snapshot of all quotes every few seconds, and a [[dns-cdn|CDN]] serves it with a short cache time. Millions of requests then cost us only a few a second. The WebSocket gateways, the price bus and per-user conflation all disappear. What stays: the feed handlers, the log, the quote processor and the candles, because the history must still count every trade. The rule "mark an old price as old" stays too, using the time inside the snapshot.` }
  ],
  pitch: `The server counts every trade, but the screen needs only the newest value. A small handler for each exchange reads the feed, checks sequence numbers for gaps and writes clean trades to a log, partitioned by share. A quote processor reads the log and keeps last price, high, low and volume. It publishes each changed share at most twice a second. That goes once to each region, and gateways there hold the WebSockets. A gateway keeps the newest quote in memory and a small set of changed shares for each user, so a slow phone gets fewer updates and can never fill our memory. New users get a snapshot first, then changes. Charts come from prepared one-minute, hour and day candles, built from all trades. Each quote has a time and a market state, and if a feed goes silent we mark prices as old within five seconds. The main risk is the market open on a bad day, so the load test is ten times the normal peak.`,
  asks: [
    { q: `How do you handle a share that everybody watches?`, a: `The number of viewers does not matter until the gateway. The processor publishes it once, the bus delivers it to each of about 40 gateways, and each gateway copies it to its own users. So one very popular share costs 80 small messages a second inside our system, and the copying is spread over all gateways.` },
    { q: `What if a user needs every single trade?`, a: `Then they are a different customer. I would offer a separate feed straight from the log, with sequence numbers, and a clear rule: if you cannot keep up, you are disconnected and must start from a snapshot. I would not mix it with the gateways for phones.` },
    { q: `Can a user ever see a price go backwards in time?`, a: `It could happen after a reconnect to a gateway that is slightly behind. Each quote carries a sequence number, and the app ignores anything lower than what it already shows for that share. The number comes from the log position, so it is the same on all gateways.` },
    { q: `Why both Kafka and another bus?`, a: `They make different promises. The log must never lose a trade, because high, volume and charts are built from it. The bus carries values that are replaced in half a second, so speed matters and loss does not. In a small system I would use only one.` },
    { q: `How do you roll out a new version during market hours?`, a: `Some market is always open, so I need to be able to. Feed handlers run in pairs, so I update one and then the other. Gateways are emptied slowly: no new connections, then ask clients to move over several minutes. For the processor, I start the new one, let it catch up, compare its quotes with the old one, and then switch.` },
    { q: `How do you measure the delay?`, a: `Each trade carries the time from the exchange. I compare it with the time when it leaves the gateway, and the app reports now and then when it was displayed. Clocks differ, so I trust differences of tens of milliseconds only between servers that synchronise their clocks well.` },
    { q: `What would you build for the first thousand users?`, a: `I would buy a data feed, keep the latest quotes in memory on one server, and let the app ask every two seconds, or use one WebSocket server with conflation. Candles go into PostgreSQL. The parts I would keep from day one are the sequence numbers, the age of the price and prices as whole numbers.` }
  ],
  quiz: [
    { q: `A phone on a bad network cannot keep up. What should the gateway do?`, o: ['Queue all updates until it recovers', 'Close the connection at once', 'Skip rounds, then send the newest values', 'Slow down all users'], a: 2, why: `Only the newest values matter to a viewer. Skipping keeps the memory for this user fixed, whatever the network does.` },
    { q: `Where must the high of the day be calculated?`, o: ['In the app, from the prices it receives', 'Before thinning, from every trade', 'In the gateway', 'From the hourly candles'], a: 1, why: `The highest trade may fall between two updates on the screen. Anything after the thinning could miss it.` },
    { q: `No price of a small share has changed for ten minutes. Is something broken?`, o: ['Check the feed heartbeat and the market state first', 'Yes, always', 'No, never', 'Restart the gateway'], a: 0, why: `Silence of one share can be normal. Silence of the whole feed while the market is open is not. Only the heartbeat tells the two apart.` },
    { q: `Why does one lost update not matter here, while it would in an order book?`, o: ['Order books are encrypted', 'Our network is better', 'Order books are smaller', 'Our updates carry complete values and not differences'], a: 3, why: `A complete value repairs all earlier losses. A difference only makes sense if everything before it arrived.` },
    { q: `How do you give free users prices that are 15 minutes old?`, o: ['Send live data and let the app hide it', 'Ask them not to look', 'Run a second processor that reads the log 15 minutes behind', 'Use a slower network'], a: 2, why: `Data that reaches the device can be read, whatever the app shows. The delay must happen on our side.` },
    { q: `Trading volume rises tenfold. What happens to the traffic sent to phones?`, o: ['It also rises tenfold', 'It stays under a fixed limit', 'It falls', 'It stops'], a: 1, why: `At most two updates per share and second leave the processor. More trades are simply covered by the same updates.` }
  ],
  recap: [`Ask who reads the output. People and machines need very different speeds.`, `When a new value replaces the old one, keep the newest and drop the rest. Never queue.`, `Thin out what is replaced, never what is added up. Calculate sums and maximums first.`, `Complete values heal themselves after a loss. Differences need numbers and a way to start again.`, `Snapshot plus changes is safe only in the right order: listen first, then load, then compare numbers.`, `Silence is ambiguous. A heartbeat tells "nothing happened" from "nothing works".`, `Send shared data across an ocean once, and copy it there.`],
  sources: [
    { t: 'Nasdaq: MoldUDP64 protocol (sequence numbers and gaps)', u: 'https://m.nasdaqtrader.com/content/technicalsupport/specifications/dataproducts/moldudp64.pdf' },
    { t: 'Ably: conflated subscriptions', u: 'https://ably.com/blog/reduce-bandwidth-and-processing-overhead-with-conflated-subscriptions' },
    { t: 'Tiger Data: building candles from tick data', u: 'https://www.tigerdata.com/learn/tick-data-ohlc-candlesticks-postgresql' },
    { t: 'NYSE: trading hours and holidays', u: 'https://www.nyse.com/markets/hours-calendars' },
    { t: 'MarketData: real-time and delayed data licences', u: 'https://www.marketdata.app/education/stocks/stock-market-data-licensing/' },
    { t: 'Hello Interview: Design Robinhood', u: 'https://www.hellointerview.com/learn/system-design/problem-breakdowns/robinhood' }
  ]
});
