SD.q({
  id: 'stock-exchange',
  story: `Picture a market stall with one clerk and a noticeboard. Sellers pin notes saying "I will sell 100 at 10.02", buyers pin "I will buy 300 at 10.00". When a new note arrives, the clerk checks whether it matches a note already on the board. If two sellers ask the same price, the one who pinned first is served first. There is exactly one clerk, so there is never an argument about who came first, and the clerk writes every note in a numbered ledger, so anyone can replay the day and get the same result.`,
  core: `Matching itself is simple. What is hard is doing it in a few microseconds, in an order everyone agrees is fair, while never losing an accepted order and never letting two machines disagree about which trades happened. The usual instincts of web design, such as more threads, more servers and a distributed database, make each of those harder here.`,
  clarify: [
    { q: `How many symbols and how many messages?`, a: `About 10,000 symbols. Up to 1 million messages a second at peak across all of them.`, why: `The total sounds huge, but it is spread across symbols. What matters is the busiest single symbol, because one order book cannot be split.` },
    { q: `What kinds of messages arrive?`, a: `New orders, cancels and changes. Assume about half are new orders, a third or more are cancels, and only 1 or 2% end in a trade.`, why: `Jane Street's talk on building an exchange gives a mix like this. It means cancelling must be as fast as adding, and the book must find any order by id instantly.` },
    { q: `Which order types?`, a: `Limit and market orders, and cancels. No auctions, stops or hidden orders for now.`, why: `Each extra type adds rules to the engine. Starting small keeps the core easy to test and explain.` },
    { q: `How fast must we answer?`, a: `Under 50 microseconds from order in to acknowledgement out, measured inside our network, for 99% of orders.`, why: `A microsecond is a millionth of a second. At this scale a single database round trip or a lock wait spends the whole budget, which rules out most familiar tools in the hot path.` },
    { q: `What is worse: halting trading for a minute, or a wrong trade?`, a: `A wrong trade, by far.`, why: `So correctness beats availability. When in doubt, the system stops a symbol rather than guess. See [[consistency]].` },
    { q: `Who connects to us?`, a: `Member firms such as brokers, over a binary protocol, often from servers placed in our data centre.`, why: `Members are few, known and contracted, not millions of anonymous users. We can give each one a session, limits and an identity on every message.` }
  ],
  fr: [`Accept limit and market orders, and cancels, from member firms.`, `Match orders by price, then by arrival time, and report every fill to both sides.`, `Check risk limits before an order reaches the book.`, `Publish every change to the book and every trade as market data.`, `Keep a complete, numbered record that can replay the day exactly.`],
  out: [`Clearing and settlement: moving the shares and the money after the trade`, `Retail brokerage apps and customer accounts`, `Opening and closing auctions, and complex order types`, `Price charts for the public (see [[q:stock-prices|live stock prices]])`, `Anything about choosing what to trade`],
  nfr: [
    { k: 'Latency', v: 'Under 50 µs at p99 from order in to acknowledgement out', why: 'Members compare exchanges on speed and, above all, on how predictable it is. A rare 5 ms pause is worse than a steady 30 µs.' },
    { k: 'Determinism', v: 'The same input log always produces the same trades', why: 'This is what makes replicas, recovery, testing and regulatory replay possible. See [[clocks]] for why we never use wall clocks to decide order.' },
    { k: 'Durability', v: 'No acknowledged order is ever lost', why: 'Once we say "accepted", the member acts on it. Losing it is a broken promise with money attached.' },
    { k: 'Recovery', v: 'A standby takes over within seconds, with an identical book', why: 'Members hold thousands of open orders. A failover that loses or changes them is worse than a short halt.' },
    { k: 'Fairness', v: 'One point decides arrival order; market data reaches every subscriber at the same moment', why: 'An exchange sells trust. If some members can see or act on information earlier, others leave.' }
  ],
  est: {
    inputs: [
      { k: 'msgs', l: 'Peak messages per second, all symbols', v: 1e6, min: 1e3, max: 1e8 },
      { k: 'symbols', l: 'Symbols traded', v: 10000, min: 1, max: 1e6 },
      { k: 'hot', l: 'Share of traffic on the busiest symbol', v: 5, min: 0.01, max: 100, u: '%' },
      { k: 'us', l: 'Engine time per message, in microseconds', v: 2, min: 0.1, max: 1000 },
      { k: 'bytes', l: 'Bytes per message', v: 50, min: 20, max: 500, u: 'B' },
      { k: 'hours', l: 'Trading hours per day', v: 6.5, min: 1, max: 24 }
    ],
    rows: [
      { l: 'Average messages per second per symbol', f: v => v.msgs / v.symbols, n: 'Most symbols are quiet. The total hides this.' },
      { l: 'Messages per second on the busiest symbol', f: v => v.msgs * v.hot / 100, n: 'This is the number one order book must survive, because a book cannot be split.' },
      { l: 'Messages one engine thread can handle per second', f: v => 1e6 / v.us, n: 'One second is a million microseconds.' },
      { l: 'Headroom on the busiest symbol (times)', f: v => (1e6 / v.us) / (v.msgs * v.hot / 100), n: 'Above 1 means one thread is enough for that symbol. Below 1 means the design must change.' },
      { l: 'Engine threads needed at 50% load', f: v => v.msgs * v.us / 1e6 / 0.5, n: 'Quiet symbols share a thread. We run more than this for isolation.' },
      { l: 'Market data per second at peak', f: v => v.msgs * v.bytes, u: 'B', n: 'With multicast this is the same for 10 subscribers or 1,000.' },
      { l: 'Event log per day', f: v => v.msgs / 3 * v.hours * 3600 * v.bytes, u: 'B', n: 'Assumes the daily average is a third of peak. Written in order, kept for years.' }
    ],
    so: `One million messages a second sounds frightening, but per symbol the average is 100 a second and the busiest symbol takes 50,000. If the engine spends about 2 µs per message, which is deliberately cautious, one thread handles 500,000 a second: ten times the busiest symbol. <b>So the hot path needs no locks and no distributed database.</b> Each symbol belongs to exactly one thread, and quiet symbols share. Market data is about 50 MB a second at peak, and with multicast that does not grow with the number of subscribers. The log is about 400 GB a day, appended in order and kept for years.`
  },
  api: [
    { sig: `NewOrder { clientOrderId: "881", symbol: "XYZ", side: BUY,\n           type: LIMIT, price: 10002, qty: 350 }\n-> Ack { orderId: 55107, seq: 1000457 }  or  Reject { reason: PRICE_BAND }`, d: `Prices are whole numbers of ticks (here, cents), never floating point, so 100.02 is exactly <code>10002</code>. <code>clientOrderId</code> is unique per member session, so a resend after a dropped connection is recognised instead of creating a second order. See [[idempotency]].` },
    { sig: `Cancel { clientOrderId: "881" }\n-> Cancelled { seq: 1000460, leftQty: 0 }  or  CancelReject { reason: TOO_LATE }`, d: `A cancel races with incoming orders. Whichever the sequencer numbers first wins, and the answer says honestly what was left.` },
    { sig: `Fill { orderId: 55107, tradeId: 9001, price: 10002, qty: 100,\n       leftQty: 250, seq: 1000458 }`, d: `Sent to both sides of every trade. <code>seq</code> lets a member check it has seen every message in order.` },
    { sig: `Market data (UDP multicast, anonymous):\nAddOrder  { seq, symbol, ref, side, price, qty }\nExecuted  { seq, ref, qty, tradeId }\nDeleted   { seq, ref }`, d: `Every change to the book, without member names, in the style of Nasdaq's ITCH feed. Subscribers rebuild the full book themselves.` },
    { sig: `Retransmit { channel: 3, fromSeq: 7001, count: 3 }\n-> the missing messages, in order`, d: `Multicast does not resend lost packets, so a separate service does. See the market data deep dive.` }
  ],
  data: [
    { t: 'order book (one per symbol, in memory)', store: 'Memory of the engine thread', cols: [['bids', 'price levels, highest first', 'Each level: total quantity and a queue of orders, oldest first'], ['asks', 'price levels, lowest first'], ['byId', 'hash map: orderId to queue node', 'Finds any order instantly, so a cancel does not search the book']], why: `Price levels are kept sorted so the best price is found at once. Within a level, a queue keeps time priority. The map exists because cancels are a third or more of all traffic.` },
    { t: 'order', store: 'Node inside the book', cols: [['orderId', 'int64', 'Assigned by the exchange'], ['member, clientOrderId', 'int32, string'], ['side', 'BUY or SELL'], ['price', 'int64 ticks', 'Never a float'], ['leftQty', 'int64'], ['seq', 'int64', 'Sequencer number at arrival; this is the time in time priority']], why: `Small and fixed in size, so millions fit in memory and stay close together for the CPU cache.` },
    { t: 'event journal', store: 'Append-only files, plus a copy on the replica', cols: [['seq', 'int64', 'Gap-free, never reused'], ['received_at', 'timestamp', 'Stamped by the sequencer, for records only'], ['type, payload', 'binary message']], why: `The real database of the exchange. The order book is just the result of replaying this log, which is the idea behind event sourcing (see [[cqrs]] and [[streams]]).` },
    { t: 'risk state per member', store: 'Memory of the gateway that owns that member', cols: [['member', 'int32'], ['openBuyValue, openSellValue', 'int64', 'Updated from acks and fills'], ['limits', 'max order size, max open value, price band']], why: `Checked before every order without a network call. Kept in one place per member so two gateways cannot each think the member has room.` }
  ],
  evolve: [
    { n: 'Orders in a database table', how: `Each order is a row. To match, a transaction selects the best opposite order with <code>ORDER BY price, created_at FOR UPDATE</code>, updates both rows and inserts a trade.`, breaks: `Correct, and easy to understand, but each match takes milliseconds and every order for a symbol waits on the same rows. A few hundred orders a second is the ceiling.` },
    { n: 'An in-memory book with many threads and locks', how: `Keep the book in memory and let any thread process any order, locking the book while it works.`, breaks: `Faster, but threads wait on the lock, and which of two close orders gets the lock first depends on the operating system, not on arrival. You cannot replay the day and get the same trades, and a crash loses the book.` },
    { n: 'Sequencer, single-threaded engine, journal', how: `Every message gets a gap-free number at one point and is written to a journal. One thread per symbol applies messages strictly in number order. The book is now a pure result of the log.`, breaks: `Fast, fair and replayable. But if that machine dies, rebuilding the book from the start of the day takes too long.` },
    { n: 'Hot replica, multicast market data, risk at the gateway', how: `A replica applies the same numbered stream and can take over within seconds. Market data goes out once by multicast with a retransmit service. Gateways check risk in memory before the sequencer.`, breaks: `This is the shape of a real exchange. Further work is about order types, auctions and spreading symbols across more machines.` }
  ],
  diagram: {
    nodes: [
      { id: 'member', l: 'Member systems', kind: 'client', c: 0, r: 1, d: `Brokers and trading firms, connected over long-lived binary sessions.`, x: `Their session drops. If the member chose cancel-on-disconnect, its open orders are cancelled by a numbered message.` },
      { id: 'gateway', l: 'Order gateway', kind: 'service', c: 1, r: 1, d: `Holds member sessions, parses messages, rejects malformed orders and runs risk checks from memory.`, x: `Its members reconnect to another gateway. Orders already numbered are safe; unacknowledged ones are resent with the same client order id.` },
      { id: 'seq', l: 'Sequencer', kind: 'service', c: 2, r: 0, d: `The single point that decides order. Gives each message the next number and sends it to the journal, the replica and the engine.`, x: `Trading pauses until a standby sequencer continues from the last journaled number. It must never reuse a number.` },
      { id: 'journal', l: 'Event journal', kind: 'db', c: 3, r: 0, d: `Append-only record of every numbered message. The source of truth for recovery and for regulators.`, x: `A second copy is kept on the replica machine. If both fail, stop trading rather than accept orders we cannot record.` },
      { id: 'engine', l: 'Matching engine', kind: 'service', c: 2, r: 2, d: `One thread per symbol group applying numbered messages to the order book in memory. Deterministic: no clocks, no randomness, no shared state.`, x: `The replica takes over with an identical book.` },
      { id: 'replica', l: 'Engine replica', kind: 'service', c: 3, r: 1, d: `Runs the same code on the same numbered stream, so its book is identical. Its output is ignored until it is promoted.`, x: `No effect on trading. Rebuild it from a snapshot plus the journal.` },
      { id: 'mdpub', l: 'Market data\npublisher', kind: 'service', c: 3, r: 2, d: `Turns engine events into anonymous book updates and sends each once by UDP multicast to every subscriber.`, x: `Market data stops while trading continues, which is unfair. A standby publisher takes over, or the exchange halts trading.` },
      { id: 'retrans', l: 'Retransmitter', kind: 'cache', c: 4, r: 2, d: `Records every market data packet and resends gaps on request.`, x: `Subscribers who lost packets must rebuild from a snapshot instead.` },
      { id: 'subs', l: 'Data subscribers', kind: 'client', c: 3, r: 3, d: `Members and data vendors who rebuild the order book from the feed.`, x: `One subscriber is affected. It recovers from a snapshot and the retransmitter.` },
      { id: 'clearing', l: 'Clearing house', kind: 'external', c: 1, r: 2, d: `Receives every trade and handles settlement: moving shares and money later.`, x: `Trades queue up and are sent when it returns. Matching does not wait for it.` }
    ],
    edges: [['member', 'gateway', 'orders'], ['gateway', 'seq', 'checked order'], ['seq', 'journal', 'append'], ['seq', 'engine', 'numbered'], ['seq', 'replica', 'same stream'], ['replica', 'journal', 'catch up'], ['engine', 'gateway', 'acks, fills'], ['engine', 'mdpub', 'book changes'], ['engine', 'clearing', 'trades', 1], ['mdpub', 'subs', 'multicast', 1], ['mdpub', 'retrans', 'record'], ['retrans', 'subs', 'resend gaps']],
    flows: [
      { n: 'A buy order meets two sellers', steps: [['member', 'gateway', 'A broker sends: buy 350 XYZ, limit 100.02, client order id 881.'], ['gateway', 'seq', 'The gateway checks the price band, the size and the member\'s open value in memory. All pass.'], ['seq', 'journal', 'The sequencer gives it number 1,000,457 and appends it.'], ['seq', 'replica', 'The same numbered message goes to the replica.'], ['seq', 'engine', 'The engine thread for XYZ takes the message in number order.'], ['engine', 'gateway', 'It fills 100 from seller S1 and 250 from seller S2, both at 100.02, and sends fills to the buyer and both sellers.'], ['engine', 'mdpub', 'Book changes go out: S1 gone, S2 reduced to 50, two trades.'], ['mdpub', 'subs', 'One multicast packet reaches every subscriber at the same moment.'], ['engine', 'clearing', 'The two trades are sent on for settlement.']] },
      { n: 'The engine machine dies', steps: [['seq', 'engine', 'The engine stops answering heartbeats.'], ['seq', 'replica', 'The replica has applied every message up to the same number. Its book is identical.'], ['replica', 'journal', 'It checks the journal for any numbered message it has not yet applied, and applies it.'], ['seq', 'replica', 'The sequencer promotes it with a new epoch number. Output tagged with the old epoch is now refused, so the old engine cannot come back and disagree.'], ['gateway', 'seq', 'Gateways resend any order that was never acknowledged. Client order ids stop duplicates.']] },
      { n: 'A subscriber loses packets', steps: [['mdpub', 'subs', 'Packets 7,001 to 7,003 are lost on the way to one subscriber.'], ['mdpub', 'retrans', 'The retransmitter has recorded every packet, including those three.'], ['retrans', 'subs', 'The subscriber sees the jump from 7,000 to 7,004, asks for the gap, and applies it in order before continuing.']] }
    ]
  },
  deep: [
    { t: 'The order book and a worked match', h: `<p>The book for XYZ before a new order arrives:</p><table><thead><tr><th>Side</th><th>Price</th><th>Orders, oldest first</th></tr></thead><tbody><tr><td>Ask</td><td>100.03</td><td>S3: 200</td></tr><tr><td>Ask</td><td>100.02</td><td>S1: 100, then S2: 300</td></tr><tr><td>Bid</td><td>100.00</td><td>B1: 500</td></tr><tr><td>Bid</td><td>99.99</td><td>B2: 200</td></tr></tbody></table><p>A limit order arrives: <b>buy 350 at up to 100.02</b>. <b>Price priority</b>: the cheapest ask is 100.02, which the buyer accepts. <b>Time priority</b>: at that price, S1 came first. So S1 sells 100, then S2 sells 250 and keeps 50 in the book. The buyer is done. Both trades happen at 100.02, the resting order's price. 100.03 is never touched.</p><p>Had the order been <b>buy 700 at 100.03</b>, it would take S1's 100, S2's 300 and S3's 200, then rest as a bid of 100 at 100.03. A <b>market order</b> takes any price, which is why it needs a price band: on a thin book it could walk to absurd prices.</p><p>The best price must be found at once, and any order found by id for a cancel. So price levels are sorted, each level is a queue, and a map points from order id to its place in the queue.</p>`, code: `// One step of matching an incoming buy. Prices are integer ticks.\nfunction matchBuy(book, order, emit) {\n  while (order.qty > 0) {\n    const level = book.asks.best();                  // lowest ask level\n    if (!level || level.price > order.price) break;  // too expensive: stop\n    const resting = level.queue.first();             // oldest at that price\n    const qty = Math.min(order.qty, resting.qty);\n    emit({ type: 'TRADE', price: level.price, qty, buy: order.id, sell: resting.id });\n    order.qty -= qty; resting.qty -= qty;\n    if (resting.qty === 0) { level.queue.removeFirst(); book.byId.delete(resting.id); }\n    if (level.queue.isEmpty()) book.asks.removeLevel(level.price);\n  }\n  if (order.qty > 0 && order.type === 'LIMIT') book.addBid(order); // rest the rest\n}` },
    { t: 'Why one thread per symbol, deterministic', h: `<p>The web instinct is "more threads, more speed". Here it backfires:</p><ul><li><b>Locks cost more than the work.</b> A match takes about a microsecond. Waiting for a lock, or a thread being paused by the operating system, can take far longer, and at random.</li><li><b>Order must not depend on luck.</b> With two threads, which of two close orders wins depends on scheduling. With one thread reading numbered messages, it depends only on the number.</li><li><b>Replay must give the same answer.</b> If the engine is a pure function of its input log, a replica fed the same log has the same book, a bug can be reproduced exactly, and a regulator can check any trade.</li></ul><p>The estimate shows one thread has ten times the headroom of the busiest symbol. Martin Fowler's article on LMAX describes a retail trading platform that ran all its business logic on one thread, in memory, at millions of orders a second, with event sourcing for recovery.</p><p>Determinism needs discipline: the engine never reads the wall clock (the time comes inside the message from the sequencer), never iterates a hash map where order matters, never uses randomness, and the primary and replica always run the same code version. Parallelism comes from giving different symbols to different threads, never from sharing one book.</p>` },
    { t: 'Sequencer, event log and replicas', h: `<p>The <b>sequencer</b> gives every incoming message the next number: 1,000,457, then 1,000,458, with no gaps and no reuse. That number <em>is</em> the arrival order. It is the one place where order is decided, so gateways, engines and subscribers never have to agree on time (see [[clocks]]).</p><p>Each numbered message goes, in parallel, to the <b>journal</b> and the <b>replica</b>. The engine acts on it only when it is safely stored, so an acknowledged order exists on at least two machines.</p><p>The <b>replica</b> runs the same engine on the same stream and ends up with an identical book, but its output is thrown away. If the primary dies, it is promoted. The promotion carries an <b>epoch number</b>, and output from an older epoch is refused, so a primary that only looked dead cannot come back and publish different trades.</p><p>Who decides to fail over? Jane Street's talk says exchanges rarely run consensus protocols such as Paxos on every message, because the extra round trips cost too much latency, and that failover can be an operator's decision. Compare with [[consensus]], which buys automatic failover with those round trips.</p><p>To rebuild a replica, load a <b>snapshot</b> of the book taken every few minutes and replay the journal from that number. Replaying a whole day would take too long.</p>` },
    { t: 'Market data fan-out and fairness', h: `<p>Every change to the book is published so that members and data vendors can rebuild the book themselves. Nasdaq's ITCH feed is a well-documented example: messages such as "order added", "order executed" and "order deleted", each a few dozen bytes, and usually without member names.</p><p>Sending one TCP stream per subscriber would mean the 1,000th subscriber gets each update after the first 999, which is unfair and slow. <b>UDP multicast</b> lets the network copy one packet to every subscriber at the same moment, so the cost does not grow with subscribers. The price: UDP does not resend lost packets. So:</p><ul><li>Every packet carries a sequence number. A jump from 7,000 to 7,004 reveals a gap.</li><li>A <b>retransmitter</b> records the feed and resends gaps on request.</li><li>A late joiner loads a <b>snapshot</b> of the book, then applies the live feed from the snapshot's number.</li><li>Sending two identical feeds over separate networks makes most gaps disappear without asking.</li></ul><p><b>Fairness</b> runs through the whole design. One sequencer decides order. The same code path serves every member, with no faster lane. Public data leaves at the same time for everyone. If members can rent space next to your servers, give every one of them the same length of cable.</p>` },
    { t: 'Risk checks and the latency budget', h: `<p>Before an order reaches the book, the gateway rejects anything dangerous: a price far from the last trade (a "fat finger"), a size above the member's maximum, or more open value than the member's credit limit. In the US, SEC Rule 15c3-5 also requires brokers with market access to apply pre-trade controls on their side, so orders are checked twice.</p><p>The checks run in microseconds because the gateway holds each member's limits and open value in memory, updated from acks and fills. If a member connects through two gateways, either route all its sessions through one gateway or give each gateway a share of the limit. Otherwise both might allow the last million. A <b>kill switch</b> lets a member or the exchange cancel all of one member's orders at once.</p><table><thead><tr><th>Step</th><th>About</th></tr></thead><tbody><tr><td>Gateway: parse and risk checks</td><td>3 µs</td></tr><tr><td>Network to sequencer</td><td>2 µs</td></tr><tr><td>Number, store on two machines</td><td>10 µs</td></tr><tr><td>Network to engine, match</td><td>4 µs</td></tr><tr><td>Fill back through gateway</td><td>5 µs</td></tr><tr><td><b>Total</b></td><td><b>about 25 µs</b></td></tr></tbody></table><p>That leaves room within 50 µs for the bad moments. The enemy is not the average but the pauses: garbage collection, the operating system moving threads, a full queue. Low-latency systems pin threads to CPU cores and avoid allocating memory in the hot path for this reason.</p>` }
  ],
  decisions: [
    { q: `How does the engine use threads?`, options: [{ n: 'Many threads sharing a book, with locks', good: 'Uses every core for one symbol.', bad: 'Lock waits, order decided by scheduling, no exact replay.' }, { n: 'One thread per symbol group', good: 'No locks, fair, deterministic, replayable.', bad: 'One symbol can never use more than one core.' }], pick: 1, why: `One thread has ten times the headroom of the busiest symbol. Determinism is worth far more than parallelism inside one book.`, flip: `If one symbol ever needed more than a single core can do, you would first make the engine faster. Only then would you consider splitting the work, never the book.` },
    { q: `How do we survive the engine machine dying?`, options: [{ n: 'Consensus (Raft or Paxos) on every message', good: 'Automatic, proven failover.', bad: 'Extra network round trips on every order.' }, { n: 'Hot replica replaying the sequenced log', good: 'Identical book, no extra round trip on the hot path.', bad: 'Failover needs a careful decision and fencing with epochs.' }], pick: 1, why: `The sequencer already produces one agreed order, so the replica only has to follow it. That keeps microsecond latency, which a consensus round per message would not.`, flip: `For an exchange running in the cloud, where latency is already in milliseconds, a consensus log such as Raft is a reasonable and simpler choice.` },
    { q: `When do we acknowledge an order?`, options: [{ n: 'After matching, store the log later', good: 'Lowest latency.', bad: 'A crash loses orders we already confirmed.' }, { n: 'After it is stored on two machines', good: 'An acknowledged order is never lost.', bad: 'Adds about 10 µs.' }], pick: 1, why: `"Accepted" is a promise with money attached. Ten microseconds is a fair price for keeping it.`, flip: `Never for a real exchange. A test environment or a simulation could acknowledge first.` },
    { q: `How is market data delivered?`, options: [{ n: 'TCP stream per subscriber', good: 'Reliable delivery built in. Works over the internet.', bad: 'Subscriber 1,000 is always later than subscriber 1. Cost grows with subscribers.' }, { n: 'UDP multicast with retransmit', good: 'Everyone gets the same packet at the same moment, at one cost.', bad: 'Packets can be lost, so you need sequence numbers, a retransmitter and snapshots.' }], pick: 1, why: `Fairness and cost both point to multicast, and the extra parts are well understood.`, flip: `Where multicast is not available, such as the public cloud or the internet, use TCP or WebSocket fan-out through layers of relays (see [[q:stock-prices|live stock prices]]).` }
  ],
  failures: [
    { if: `The primary engine machine crashes.`, then: `The replica already has the same book. It catches up from the journal, is promoted with a new epoch and continues. Gateways resend unacknowledged orders using client order ids, so nothing is doubled.` },
    { if: `The primary only looks dead, because of a network problem, and comes back.`, then: `It still uses the old epoch, so the sequencer and gateways refuse its output. Without this fence, two engines could publish different trades.` },
    { if: `A bug in the engine produces a wrong trade.`, then: `Determinism cuts both ways: the replica made the same wrong trade. Halt the symbol, replay the journal in a test environment to find the cause, and handle the trade under the exchange's rules for clearly erroneous trades.` },
    { if: `One member's software goes wild and sends 50,000 orders a second.`, then: `The gateway limits messages per session and checks open value, so the member hits its own limits first. A kill switch cancels all its orders. Other members are not slowed down.` },
    { if: `The sequencer fails.`, then: `Trading pauses. A standby sequencer reads the journal, continues from the last number, and never reuses one. This is the most critical part, so it is kept as small and simple as possible.` },
    { if: `A subscriber misses packets.`, then: `It sees a gap in the sequence numbers, asks the retransmitter for it, and applies the messages in order. If it fell far behind, it loads a snapshot instead.` },
    { if: `The clearing house link is down.`, then: `Trades queue up and are sent when it returns. Matching does not wait for anything outside the hot path.` }
  ],
  mistakes: [
    { m: `Storing prices as floating point numbers.`, fix: `0.1 + 0.2 is not 0.3 in floating point. Use whole numbers of ticks.` },
    { m: `Putting the order book in a database with row locks.`, fix: `Keep the book in memory and make the log durable. The log is the database.` },
    { m: `Deciding order by timestamps from several servers.`, fix: `Clocks on different machines disagree. One sequencer number decides order.` },
    { m: `Adding threads to make the engine faster.`, fix: `Give each symbol to one thread. Speed comes from removing waits, not adding workers.` },
    { m: `Putting a general-purpose message broker in the hot path.`, fix: `It adds milliseconds. Use one for slow consumers such as reporting, not between gateway and engine.` },
    { m: `Designing for new orders and forgetting cancels.`, fix: `Cancels are a third or more of traffic. Find any order by id in one step.` },
    { m: `Letting market orders run without a price band.`, fix: `On a thin book they can trade at absurd prices. Reject or cap them.` }
  ],
  lld: {
    zoom: `We open the <b>Matching engine</b> and, inside it, the order book of one symbol. This is the heart of the exchange: price-time priority, instant cancels, and a result that is exactly the same every time the log is replayed. The sequencer, the journal, the gateways and market data stay outside. The engine sees only numbered commands coming in and events going out, through one small interface, which is what makes it deterministic and testable.`,
    flow: [
      `The engine thread takes the next numbered message from the sequencer and calls <code>MatchingEngine.onMessage(command)</code>. It checks that the number is exactly the one it expected. A gap or a repeat stops the engine, because guessing could make a wrong trade.`,
      `If this thread owns the symbol, it calls <code>OrderBook.apply(command)</code>. A Java 21 <code>switch</code> over the sealed <code>Command</code> sends a <code>NewOrder</code> to <code>add</code> and a <code>Cancel</code> to <code>cancel</code>.`,
      `<code>add</code> looks at the best level on the opposite side: the lowest ask for a buy, the highest bid for a sell. If the price crosses the limit, it trades with the oldest <code>Order</code> in that <code>PriceLevel</code>, at the resting order's price, and emits a <code>Trade</code>.`,
      `It repeats until the order is filled or the next price is beyond its limit. Empty orders leave their level, and empty levels leave the book.`,
      `What is left of a limit order rests at the back of its price level's queue and is put in the <code>byId</code> map. A market order arrives from the gateway as an immediate-or-cancel order with a price at the edge of the price band, so whatever is left is cancelled, never rested.`,
      `<code>cancel</code> finds the order by id in one step, unlinks it from the middle of its queue, and reports how much was left. If the id is unknown, the order was already filled, and the answer is "too late".`,
      `Every result goes to <code>EventSink</code>, which the code outside turns into acks, fills and market data.`
    ],
    classes: [
      { n: 'MatchingEngine', kind: 'class', role: `One per engine thread. Reads the whole numbered stream, checks there is no gap, and passes each command to the book of a symbol it owns.`, has: ['Map<String, OrderBook> books  // only the symbols of this thread', 'long expectedSeq'], does: ['void onMessage(Command c)'] },
      { n: 'OrderBook', kind: 'class', role: `The book of one symbol: sorted price levels on each side and an index by order id. All matching rules live here.`, has: ['NavigableMap<Long, PriceLevel> bids  // highest first', 'NavigableMap<Long, PriceLevel> asks  // lowest first', 'Map<Long, Order> byId', 'EventSink out', 'long tradeIds'], does: ['void apply(Command c)'] },
      { n: 'PriceLevel', kind: 'class', role: `All resting orders at one price, oldest first, as a doubly linked list. It gives time priority and removal from the middle in one step.`, has: ['long price', 'long totalQty', 'Order head, tail'], does: ['void append(Order o)', 'void remove(Order o)', 'boolean isEmpty()'] },
      { n: 'Order', kind: 'class', role: `A resting order. Mutable on purpose, because its quantity shrinks with each fill, and it is only ever touched by one thread.`, has: ['long id', 'int member', 'Side side  // enum BUY or SELL', 'long price  // ticks', 'long seq', 'long left', 'Order prev, next', 'PriceLevel level'] },
      { n: 'Command', kind: 'interface', role: `Sealed: the only inputs are <code>NewOrder</code> and <code>Cancel</code>. The compiler checks that the switch handles both.`, does: ['long seq()', 'String symbol()'] },
      { n: 'NewOrder', kind: 'record', is: 'Command', role: `A checked order from the gateway. The price is a whole number of ticks, never a floating point number.`, has: ['long seq', 'String symbol', 'long orderId', 'int member', 'Side side', 'long price', 'long qty', 'boolean ioc  // immediate or cancel'] },
      { n: 'Cancel', kind: 'record', is: 'Command', role: `Remove a resting order. It races with trades, and the sequence number decides who wins.`, has: ['long seq', 'String symbol', 'long orderId'] },
      { n: 'Trade', kind: 'record', role: `One fill between a buyer and a seller, always at the resting order's price.`, has: ['long tradeId', 'long seq', 'long price', 'long qty', 'long buyOrderId', 'long sellOrderId'] },
      { n: 'EventSink', kind: 'interface', role: `Everything the book decides goes out here. The live one writes to a ring buffer for gateways and market data; a test one records into a list.`, does: ['void accepted(long seq, long orderId)', 'void traded(Trade t)', 'void cancelled(long seq, long orderId, long leftQty)', 'void rejected(long seq, long orderId, String reason)'] }
    ],
    patterns: [
      { p: 'Single writer and [[behavioural-patterns|Command]]', where: 'MatchingEngine with the sealed Command records', why: `Every input is a numbered command object, and one thread applies them in order. That is what lets the replica, a test, or a regulator replay the log and get the same trades.` },
      { p: 'Intrusive linked list', where: 'Order.prev and next inside PriceLevel', why: `Cancels are a third of all traffic. Keeping the links inside the order means the <code>byId</code> map gives the exact node to unlink, with no search through the queue.` },
      { p: '[[testable-code|Dependency injection]]', where: 'EventSink passed to OrderBook', why: `The book never knows about networks, multicast or the clearing house. A test passes a list-recording sink and compares the exact events with the expected ones.` }
    ],
    code: { lang: 'Java 21', src: `public enum Side { BUY, SELL }
public sealed interface Command permits NewOrder, Cancel { long seq(); String symbol(); }
public record NewOrder(long seq, String symbol, long orderId, int member, Side side,
                       long price, long qty, boolean ioc) implements Command {}   // price in ticks
public record Cancel(long seq, String symbol, long orderId) implements Command {}
public record Trade(long tradeId, long seq, long price, long qty, long buyOrderId, long sellOrderId) {}

final class Order {                                   // mutable, owned by one thread only
  final long id, price, seq; final int member; final Side side;
  long left;
  Order prev, next; PriceLevel level;                 // links inside its price level
  Order(NewOrder n) { id = n.orderId(); price = n.price(); seq = n.seq(); member = n.member(); side = n.side(); left = n.qty(); }
}

final class PriceLevel {                              // FIFO queue, removal from the middle in O(1)
  final long price; long totalQty; Order head, tail;
  PriceLevel(long price) { this.price = price; }
  void append(Order o) {
    o.level = this; o.prev = tail;
    if (tail != null) tail.next = o; else head = o;
    tail = o; totalQty += o.left;
  }
  void remove(Order o) {
    if (o.prev != null) o.prev.next = o.next; else head = o.next;
    if (o.next != null) o.next.prev = o.prev; else tail = o.prev;
    totalQty -= o.left; o.prev = null; o.next = null; o.level = null;
  }
  boolean isEmpty() { return head == null; }
}

public final class OrderBook {
  private final NavigableMap<Long, PriceLevel> bids = new TreeMap<>(Comparator.reverseOrder()); // best = highest
  private final NavigableMap<Long, PriceLevel> asks = new TreeMap<>();                          // best = lowest
  private final Map<Long, Order> byId = new HashMap<>();   // lookups only, never iterated: order stays deterministic
  private final EventSink out;
  private long tradeIds;                                   // unique within this symbol

  public OrderBook(EventSink out) { this.out = out; }

  public void apply(Command c) {
    switch (c) {
      case NewOrder n -> add(n);
      case Cancel x -> cancel(x);
    }
  }

  private void add(NewOrder n) {
    if (byId.containsKey(n.orderId())) { out.rejected(n.seq(), n.orderId(), "DUPLICATE"); return; }
    Order o = new Order(n);
    out.accepted(n.seq(), o.id);
    NavigableMap<Long, PriceLevel> opposite = o.side == Side.BUY ? asks : bids;
    while (o.left > 0 && !opposite.isEmpty()) {
      PriceLevel best = opposite.firstEntry().getValue();
      boolean crosses = o.side == Side.BUY ? best.price <= o.price : best.price >= o.price;
      if (!crosses) break;                                 // price priority: stop at our limit
      Order resting = best.head;                           // time priority: oldest at this price
      long q = Math.min(o.left, resting.left);
      o.left -= q; resting.left -= q; best.totalQty -= q;
      boolean buy = o.side == Side.BUY;
      out.traded(new Trade(++tradeIds, n.seq(), best.price, q,   // at the resting order's price
          buy ? o.id : resting.id, buy ? resting.id : o.id));
      if (resting.left == 0) { best.remove(resting); byId.remove(resting.id); }
      if (best.isEmpty()) opposite.pollFirstEntry();
    }
    if (o.left > 0 && !n.ioc()) {                          // rest the remainder at the back of its level
      (o.side == Side.BUY ? bids : asks).computeIfAbsent(o.price, PriceLevel::new).append(o);
      byId.put(o.id, o);
    } else if (o.left > 0) {
      out.cancelled(n.seq(), o.id, o.left);                // immediate-or-cancel: never rests
    }
  }

  private void cancel(Cancel x) {
    Order o = byId.remove(x.orderId());
    if (o == null) { out.rejected(x.seq(), x.orderId(), "TOO_LATE"); return; } // already filled or gone
    PriceLevel level = o.level;
    long left = o.left;
    level.remove(o);
    if (level.isEmpty()) (o.side == Side.BUY ? bids : asks).remove(level.price);
    out.cancelled(x.seq(), o.id, left);
  }
}

public final class MatchingEngine {                        // one per engine thread
  private final Map<String, OrderBook> books;              // only the symbols this thread owns
  private long expectedSeq;

  public MatchingEngine(Map<String, OrderBook> books, long firstSeq) {
    this.books = Map.copyOf(books); this.expectedSeq = firstSeq;
  }

  public void onMessage(Command c) {
    if (c.seq() != expectedSeq)                            // a gap or a repeat: halt, never guess
      throw new IllegalStateException("expected " + expectedSeq + " but got " + c.seq());
    expectedSeq++;
    OrderBook book = books.get(c.symbol());
    if (book != null) book.apply(c);                       // other threads own the other symbols
  }
}` },
    conc: `<p>There is no lock in this code, and that is the design. Each <code>MatchingEngine</code> runs on exactly one thread, pinned to one CPU core, and owns its books completely. Nothing else reads or writes an <code>Order</code> or a <code>PriceLevel</code>, so the mutable fields need no protection.</p><p>Data crosses threads in only two places, both outside the book. Numbered commands arrive through a single-producer ring buffer from the sequencer, and events leave through another one to the gateways and the market data publisher. Those ring buffers handle memory visibility with a few ordered writes, in the style of the LMAX Disruptor.</p><p>Determinism is a concurrency rule as well: the book never reads a clock, never uses randomness, and never iterates a <code>HashMap</code>, whose order could differ between runs. The replica runs the same code on the same numbers, so it holds the same book without ever sharing memory with the primary.</p>`,
    extend: `<p>A new order type, such as stop orders, is a new record that <code>Command</code> permits. The compiler then points at every <code>switch</code> that must handle it, which is safer than a string type field. The opening auction twist adds a phase to <code>OrderBook</code>, and the phase change is itself a <code>Command</code>, so replay still works. This is the open-closed idea from [[solid]], made strict by sealed types.</p><p>What we deliberately did not do: a strategy interface for matching rules, or an abstract book. There is one rule, price-time priority, and indirection costs nanoseconds in the hottest loop. A real engine would also replace <code>TreeMap&lt;Long, ...&gt;</code>, which boxes every price, with arrays indexed by tick distance from the last price, and would reuse <code>Order</code> objects from a pool to avoid garbage collection pauses. That is a later, measured change behind the same public methods.</p>`,
    test: `<p>Tests feed commands into an <code>OrderBook</code> with a recording <code>EventSink</code> and compare the exact list of events. One behaviour per test: the worked example from the deep dive (buy 350 at 100.02 takes 100 from S1 and 250 from S2, and leaves S2 with 50); a buy below the best ask rests and trades nothing; a cancel of a filled order returns <code>TOO_LATE</code>; cancelling the middle order of a level keeps the other two in order; an immediate-or-cancel order never rests.</p><p>Property tests generate thousands of random commands and check rules that must always hold: the best bid is below the best ask after every command, no trade is outside either limit, and the total quantity is conserved. Replay tests run a recorded day twice and require identical output, byte for byte.</p>`
  },
  twists: [
    { q: `Now it must run in the public cloud, with no multicast and no control over cables.`, a: `Go back to the market data and failover decisions. Without multicast, publish through layers of TCP or WebSocket relays, accepting that some subscribers get data later, and say so. Latency becomes milliseconds, so a consensus log such as Raft for the sequencer becomes affordable and gives automatic failover. Fairness by speed is now impossible to promise, so some designs collect orders for a short window, for example 50 ms, and match them as one batch so tiny speed differences stop mattering. The single-threaded deterministic engine and the event log stay exactly as they are.` },
    { q: `Now one symbol suddenly gets ten times its normal traffic.`, a: `Go back to the estimate. At 500,000 messages a second, that symbol uses all the headroom of one thread. The book still cannot be split, so the decision does not flip. Instead, give the symbol its own thread and core, move its neighbours elsewhere, and make the gateway limit messages per member so a few firms cannot crowd out the rest. If even that is not enough, the exchange can pause the symbol briefly. Storage, replication and market data stay the same, just busier.` },
    { q: `Now add an opening auction: collect orders for 10 minutes, then trade them all at one price.`, a: `Go back to the order book. During the auction, nothing matches: orders only rest. At the end, the engine finds the single price that lets the most shares trade, and executes everything it can at that price. The engine gains a phase per symbol, and the switch between phases must itself be a numbered message in the log, not a timer inside the engine, or replay would break. Sequencer, replicas and journal stay the same. Market data gains messages for the indicative auction price.` }
  ],
  pitch: `Members connect to gateways, which parse each order and run risk checks from memory: price band, size and the member's open value. A single sequencer gives every message a gap-free number, which defines arrival order, and stores it on two machines before it is acted on. Each symbol belongs to one engine thread that applies messages strictly in number order. The book keeps sorted price levels with a queue per level, so matching follows price then time priority, and a map makes cancels instant. Because the engine is deterministic, a hot replica fed the same stream holds an identical book and can take over, fenced by an epoch number. Market data goes out once by UDP multicast with sequence numbers, a retransmitter and snapshots. One thread handles about ten times our busiest symbol, so the hot path needs no locks and no distributed database.`,
  asks: [
    { q: `Is the sequencer a single point of failure?`, a: `Yes, on purpose. It is the one place where order is decided. We keep it tiny, give it a standby that reads the same journal, and accept a short pause on failover. It must never reuse a number.` },
    { q: `Why not shard one busy symbol's book across machines?`, a: `Price-time priority needs every order for that symbol in one place. Splitting the book means two machines must agree on every match, which adds the latency we are trying to avoid. One thread has plenty of headroom.` },
    { q: `How do you test a matching engine?`, a: `Replay recorded days of real input and compare outputs with the previous version, message by message. Determinism makes any difference a real change. Add property tests, such as "no trade ever happens outside both limit prices".` },
    { q: `What happens to open orders if a member disconnects?`, a: `Members choose in advance. Cancel-on-disconnect suits a firm that can no longer manage orders it cannot see. Either way it is a numbered message in the log, so the replica agrees.` },
    { q: `How do you know you are fair?`, a: `Every order passes through the same path and one sequencer. We measure each gateway's latency, publish market data to everyone at once, and keep the journal so anyone can check the order later.` },
    { q: `Where does garbage collection fit in?`, a: `It must not happen in the hot path. Either use a language without it, or allocate everything at start-up and reuse objects so the collector has nothing to do during trading.` }
  ],
  quiz: [
    { q: `Asks are S1: 100 at 100.02 (first), S2: 300 at 100.02 (second), S3: 200 at 100.03. A buy for 350 at 100.02 arrives. What trades?`, o: ['350 from S2, the larger order', '200 from S3, then 150 from S1', '100 from S1, then 250 from S2', 'Nothing, the quantities do not match'], a: 2, why: `Best price first (100.02), then oldest first at that price (S1, then S2). S3 is above the buyer's limit.` },
    { q: `Why does a single engine thread per symbol help fairness?`, o: ['Order depends only on the number', 'It uses less memory than many threads', 'Threads take too long to start up', 'It avoids traffic between machines'], a: 0, why: `With several threads, scheduling decides which of two close orders wins. With one thread, the number decides.` },
    { q: `Why can a replica take over with an identical book?`, o: ['It copies the primary\'s memory every second', 'It reads the same shared database', 'Same code, same numbered input', 'The gateways rebuild the book for it'], a: 2, why: `A deterministic engine fed the same input in the same order always reaches the same state.` },
    { q: `Why are prices stored as integer ticks?`, o: ['Integers use less memory than floats', 'Floats cannot hold 100.02 exactly', 'Market data rules require integers', 'It lets matching run in parallel'], a: 1, why: `Rounding errors in floating point could make two equal prices compare as different, which breaks matching.` },
    { q: `A subscriber gets market data packets 7,000 and then 7,004. What should it do?`, o: ['Ignore it, the next update will fix it', 'Switch to a TCP connection for good', 'Ask the exchange to pause trading', 'Ask the retransmitter for the gap'], a: 3, why: `The sequence numbers reveal the gap. The retransmitter recorded every packet for exactly this.` },
    { q: `What stops an old primary that only looked dead from publishing trades after failover?`, o: ['An epoch number on its output', 'Its clock is now slower than others', 'The replica deletes the old journal', 'Members decide whom to believe'], a: 0, why: `Promotion raises the epoch. Anything tagged with an older epoch is refused, so only one engine's output counts.` }
  ],
  recap: [`Split total load by the unit that cannot be divided (here, one symbol) before deciding you need many machines.`, `One writer that processes inputs in order removes locks and makes results reproducible.`, `Make the log the source of truth; state is what you get by replaying it.`, `Decide order in one place with a number, never with clocks from many machines.`, `A replica of a deterministic process needs only the same inputs, not copies of memory.`, `Fence old leaders with an epoch, or a machine that only looked dead can cause damage.`, `For latency, the pauses matter more than the average.`],
  sources: [
    { t: 'Jane Street tech talk: How to Build an Exchange', u: 'https://www.janestreet.com/tech-talks/building-an-exchange/' },
    { t: 'Martin Fowler: The LMAX Architecture', u: 'https://martinfowler.com/articles/lmax.html' },
    { t: 'Nasdaq TotalView-ITCH 5.0 specification (PDF)', u: 'https://www.nasdaqtrader.com/content/technicalsupport/specifications/dataproducts/NQTVITCHspecification.pdf' },
    { t: 'SEC: Market Access Rule 15c3-5, frequently asked questions', u: 'https://www.sec.gov/files/faq-15c-5-risk-management-controls-bd.htm' }
  ]
});
