SD.q({
  id: 'ecommerce',
  story: `Picture a big furniture shop. Thousands of people wander through the showroom, and they only look. A few write items on a paper list. Very few reach the till. At the till the assistant does things in a careful order: put your sofa aside so nobody else can take it, take the payment, then hand the order to the warehouse. If your card is refused, the sofa goes back on the floor. An online store is the same: an enormous showroom, a casual list, and a small, very careful till.`,
  core: `Browsing and buying are two different problems under one roof. Browsing is huge, read-only and may be slightly out of date. Buying is small, and must be right: never sell the last item twice, never charge without an order, and never lose an order that was paid for. The hard part is that stock, payment and order live in <b>different systems</b>, so no single database transaction can cover all three.`,
  clarify: [
    { q: `How many people visit, and how many buy?`, a: `10 million visits a day, 20 pages each, and 5% of visits end in an order.`, why: `That is 400 page views for every order. Browsing needs [[caching]] and copies. Buying needs correctness. You can design them separately.` },
    { q: `When is an item reserved: when it goes in the basket, or at checkout?`, a: `At checkout, for 15 minutes.`, why: `People leave things in baskets for weeks. If a basket held stock, you could be "sold out" with a full warehouse.` },
    { q: `Is selling one item too many ever acceptable?`, a: `No. We would have to cancel and apologise.`, why: `The stock check must happen in one place, in one atomic step. Some shops do accept rare overselling for cheap goods that are easy to reorder, and that makes the design simpler.` },
    { q: `Do we handle card numbers ourselves?`, a: `No. We use an outside payment gateway.`, why: `It removes a large security burden, but adds a slow call over the internet that can time out in the middle of a checkout. See [[q:payment-gateway|payment gateway]].` },
    { q: `How fresh must prices and stock be on the product page?`, a: `A minute old is fine. At checkout they must be exact.`, why: `This permission lets you cache product pages. The exact check happens once, at the moment it matters.` },
    { q: `Must a guest be able to fill a basket and keep it after logging in?`, a: `Yes.`, why: `The basket needs an id of its own, not only a user id, and the two baskets must be merged at login.` },
    { q: `Is there one seller or many?`, a: `One seller, several warehouses.`, why: `Many sellers would add payouts, seller accounts and splitting an order by seller. That is a project of its own.` }
  ],
  fr: [`Browse categories, search, and open a product page.`, `Put items in a basket that survives closing the browser.`, `Check out: confirm price, reserve stock, pay, and receive an order number.`, `Follow an order: paid, packed, shipped, delivered.`, `Cancel an order before it ships.`, `Show recommendations on product pages.`],
  out: [`How the recommendation model works (see [[q:recommendations|content recommendations]])`, `Inside the search index (see [[q:search-engine|search engine]])`, `Returns, gift cards and loyalty points`, `Tools for outside sellers`],
  nfr: [
    { k: 'Page speed', v: 'Product page data in under 200 ms for 99% of requests', why: 'Slow pages lose buyers before they ever reach the till.' },
    { k: 'Stock correctness', v: 'Units sold never exceed units owned', why: 'This is a rule, not a target. It decides that reserving stock is an atomic database step.' },
    { k: 'Order durability', v: 'A confirmed order is never lost', why: 'The customer has paid. Orders are written to a replicated database before we say "thank you".' },
    { k: 'Availability', v: '99.99% for browsing and basket, 99.9% for checkout', why: 'Checkout depends on an outside gateway, so promise less there. A broken checkout must not take browsing down with it.' }
  ],
  est: {
    inputs: [
      { k: 'visits', l: 'Visits per day', v: 1e7, min: 1e4, max: 5e8 },
      { k: 'pages', l: 'Pages per visit', v: 20, min: 1, max: 100 },
      { k: 'conv', l: 'Visits that end in an order', v: 5, min: 0.5, max: 20, u: '%' },
      { k: 'lines', l: 'Different items per order', v: 3, min: 1, max: 20 },
      { k: 'peak', l: 'Peak compared with average', v: 5, min: 1, max: 50, u: 'times' },
      { k: 'bytes', l: 'Bytes stored per order', v: 2000, min: 500, max: 20000, u: 'B' }
    ],
    rows: [
      { l: 'Page views per second, average', f: v => v.visits * v.pages / 86400, n: 'A day has 86,400 seconds.' },
      { l: 'Page views per second, at peak', f: v => v.visits * v.pages / 86400 * v.peak, n: 'Sales events are sharp. Five times the average is modest for a shop.' },
      { l: 'Orders per second, average', f: v => v.visits * v.conv / 100 / 86400, n: 'Surprisingly small. This is why checkout can afford to be careful.' },
      { l: 'Orders per second, at peak', f: v => v.visits * v.conv / 100 / 86400 * v.peak, n: 'Still comfortable for one relational database.' },
      { l: 'Stock rows changed per second, at peak', f: v => v.visits * v.conv / 100 / 86400 * v.peak * v.lines, n: 'Easy when spread over many products. Hard if everyone wants the same one.' },
      { l: 'Orders stored in a year', f: v => v.visits * v.conv / 100 * 365, n: 'Old orders are rarely read, so they can move to cheaper storage.' },
      { l: 'Order storage per year', f: v => v.visits * v.conv / 100 * 365 * v.bytes, u: 'B', n: 'Before indexes and copies. One large server can hold it.' }
    ],
    so: `At the default numbers there are about 2,300 page views a second (about 12,000 at peak) and only about 6 orders a second (about 29 at peak). <b>Scale the browsing side with caches, and keep the checkout side small and strict.</b> The danger in checkout is never the total. It is many people buying the same product in the same second.`
  },
  api: [
    { sig: `GET /v1/products/{id}\n-> 200 { "id": "p_81", "name": "Desk lamp", "priceCents": 2499, "currency": "EUR", "availability": "IN_STOCK" }`, d: `Served from a cache. Availability is a hint and may be a minute old. Money is a whole number of cents, never a decimal fraction.` },
    { sig: `PUT /v1/baskets/{basketId}/items/{productId}\n{ "quantity": 2 }\n-> 200 { "items": [ ... ] }`, d: `Sets the quantity to 2. It does not add 2. If the phone retries because of a bad connection, the basket still holds 2.` },
    { sig: `POST /v1/orders\nIdempotency-Key: 7c9e...\n{ "basketId": "b_55", "addressId": "a_9", "paymentToken": "tok_...", "expectedTotalCents": 4998 }\n-> 202 { "orderId": "o_1001", "status": "PENDING" }`, d: `Starts the checkout. Returns <code>409</code> if the price changed, so the buyer can look again. The key makes a double click safe: the second call returns the same order. See [[idempotency]].` },
    { sig: `GET /v1/orders/{orderId}\n-> 200 { "status": "SHIPPED", "history": [ { "status": "PAID", "at": "..." } ] }`, d: `Used by the "please wait" page and by order tracking.` },
    { sig: `POST /v1/orders/{orderId}/cancel\n-> 202 { "status": "CANCELLING" }`, d: `Allowed until the warehouse has packed it. After that it returns <code>409</code> and the customer uses a return instead.` }
  ],
  data: [
    { t: 'products', store: 'PostgreSQL, copied to a search index and a cache', cols: [['id', 'bigint, primary key'], ['name, description', 'text'], ['price_cents', 'bigint', 'Whole cents'], ['attributes', 'jsonb', 'Size, colour, voltage: differs by product type'], ['updated_at', 'timestamp']], why: `Products of different kinds have different properties, so a flexible JSON column avoids a table with 500 mostly empty columns.` },
    { t: 'basket_items', store: 'Redis with disk storage, or DynamoDB', cols: [['basket_id', 'key'], ['product_id', 'key within the basket'], ['quantity', 'int'], ['updated_at', 'timestamp', 'Old baskets are removed after 90 days']], why: `Always read and written by one key. There is no price here on purpose: the price is looked up again at checkout.` },
    { t: 'stock', store: 'PostgreSQL', cols: [['product_id, warehouse_id', 'primary key'], ['on_hand', 'int', 'Units physically on the shelf'], ['reserved', 'int', 'Promised to open checkouts'], ['', 'CHECK (reserved &lt;= on_hand)', 'The last line of defence']], why: `What we can sell is <code>on_hand - reserved</code>. Both numbers sit in one row so that one statement can check and change them.` },
    { t: 'reservations', store: 'Same database as stock', cols: [['order_id, product_id', 'primary key', 'Makes a repeated request harmless'], ['warehouse_id', 'bigint'], ['quantity', 'int'], ['state', 'HELD, COMMITTED or RELEASED'], ['expires_at', 'timestamp', 'now + 15 minutes']], why: `Records who holds what. Without it you could lower <code>reserved</code> twice for one order and never know.` },
    { t: 'orders', store: 'PostgreSQL', cols: [['id', 'bigint, primary key'], ['customer_id', 'bigint, indexed'], ['idempotency_key', 'text, unique'], ['status', 'PENDING, STOCK_HELD, PAID, SHIPPED, CANCELLED...'], ['total_cents', 'bigint'], ['lines', 'jsonb', 'Name and price copied at purchase time']], why: `The names and prices are <b>copied</b> into the order. If the lamp costs more next month, your old receipt must not change. This is deliberate [[denormalization|duplication]].` },
    { t: 'outbox', store: 'Same database as orders', cols: [['id', 'bigint, primary key'], ['event', 'jsonb', 'For example "order 1001 paid"'], ['sent_at', 'timestamp, null']], why: `Written in the same transaction as the order change, so an event can never be forgotten. See [[outbox]].` }
  ],
  evolve: [
    { n: 'One application, one database', how: `Products, baskets, stock and orders are tables in PostgreSQL. Checkout is one transaction: check stock, lower it, insert the order, commit.`, breaks: `This is a good design and many real shops should stop here. Two things hurt as it grows. Browsing traffic competes with checkout for the same database, and the call to the payment gateway sits inside a transaction, holding locks for seconds.` },
    { n: 'Serve browsing from copies', how: `Product pages come from a cache and a CDN, search comes from a search index. Both are refreshed when a product changes. The main database now sees mostly baskets and checkouts.`, breaks: `A slow payment gateway still keeps a transaction open and locks the stock row. One slow call stops everyone else who wants that product.` },
    { n: 'Reserve first, pay outside the transaction', how: `Step 1, a short transaction: reserve stock and save the order as pending. Step 2, no transaction open: call the gateway. Step 3, another short transaction: mark the order paid and the reservation as final.`, breaks: `The server can crash between steps. Now there is a reservation without an order, or a payment that nobody recorded. Something has to notice and finish the job.` },
    { n: 'Make checkout a saga, and split by team', how: `The order service saves which step it has reached. Every step can be repeated safely, and every step has an undo. A background process picks up orders that stopped moving. With separate steps it is now natural to give stock, payment and basket their own services when separate teams need them.`, breaks: `You gave up the comfort of one transaction. People can see in-between states such as "payment being confirmed", and somebody must watch for orders that are stuck.` }
  ],
  diagram: {
    nodes: [
      { id: 'user', l: 'Shopper', kind: 'client', c: 0, r: 1.5, d: `A browser or phone app. It creates one idempotency key when the checkout page opens and sends the same key on every retry.`, x: `One buyer is affected. The order keeps moving on the server, and they can open it later from the email.` },
      { id: 'gw', l: 'CDN and\nAPI gateway', kind: 'lb', c: 1, r: 1.5, d: `Serves images and cached pages close to the user, checks the login, and sends each request to the right service.`, x: `Nobody can shop. Run it in several locations, which a managed service does for you.` },
      { id: 'cat', l: 'Catalogue\nand search', kind: 'service', c: 2, r: 0, d: `Product pages and search, answered from a cache and a search index. The product database is only read when the cache misses.`, x: `People cannot browse, but those already at the till can still pay. That is the reason to keep it separate.` },
      { id: 'cart', l: 'Basket service', kind: 'service', c: 2, r: 1, d: `Stores product ids and quantities by basket id. It never reserves stock and never fixes a price.`, x: `Adding to the basket fails, which loses sales directly. Keep its data copied across several machines.` },
      { id: 'order', l: 'Order service', kind: 'service', c: 2, r: 2, d: `Runs the checkout step by step and writes each step down before doing the next one. This is the saga coordinator.`, x: `Another copy continues. It finds unfinished orders in the database and repeats the current step, which is safe to repeat.` },
      { id: 'odb', l: 'Orders database', kind: 'db', c: 3, r: 2, d: `The source of truth for orders and their current step. It also holds the outbox table of events waiting to be published.`, x: `No new orders until a standby takes over, usually within a minute. Browsing and baskets continue.` },
      { id: 'stock', l: 'Stock service', kind: 'db', c: 2, r: 3, d: `Owns the stock and reservation tables. It is the only place allowed to answer "is there one left?".`, x: `Checkout stops, because guessing would oversell. Product pages keep showing the last known availability.` },
      { id: 'pay', l: 'Payment gateway', kind: 'external', c: 1, r: 3, d: `An outside company that charges the card. We send a token, so card numbers never touch our servers.`, x: `Orders wait in "payment pending". Tell the buyer honestly, keep the stock held, and retry with the same key.` },
      { id: 'bus', l: 'Event log', kind: 'queue', c: 3, r: 3, d: `Carries facts such as "order 1001 was paid" to anyone who needs them, so the order service does not have to call each one.`, x: `Events wait safely in the outbox table. Emails and shipping start late, but nothing is lost.` },
      { id: 'ship', l: 'Warehouse\nand email', kind: 'worker', c: 4, r: 3, d: `Starts packing, sends the confirmation email, and publishes "packed" and "shipped" events for order tracking.`, x: `Packing starts late. Events are read again from the last position after a restart.` },
      { id: 'rec', l: 'Recommendations', kind: 'service', c: 4, r: 2, d: `Learns from purchase and view events and prepares a short list of product ids for each product or customer.`, x: `The page shows best sellers instead. It is optional content, so the catalogue gives it about 50 ms and then moves on.` }
    ],
    edges: [['user', 'gw', 'HTTPS'], ['gw', 'cat', 'browse'], ['gw', 'cart', 'add'], ['gw', 'order', 'pay'], ['order', 'cart', 'read items'], ['order', 'odb', 'save step'], ['order', 'stock', 'reserve'], ['order', 'pay', 'charge'], ['odb', 'bus', 'outbox', 1], ['bus', 'ship', 'order paid', 1], ['bus', 'rec', 'purchases', 1], ['rec', 'cat', 'product ids']],
    flows: [
      { n: 'Successful checkout', steps: [['user', 'gw', 'The shopper presses Pay. The request carries an idempotency key.'], ['gw', 'order', 'The order service checks whether it has seen this key before. It has not.'], ['order', 'cart', 'It reads the basket and looks up current prices. If the total differs from what the shopper saw, it stops here.'], ['order', 'odb', 'It saves order 1001 as PENDING, with names and prices copied in.'], ['order', 'stock', 'It reserves the items for 15 minutes in one atomic step.'], ['order', 'pay', 'It asks the gateway to charge the card, using the order id as the key.'], ['order', 'stock', 'It turns the reservation into a final sale.'], ['order', 'odb', 'In one transaction it marks the order PAID and writes an outbox event.'], ['odb', 'bus', 'A relay publishes "order 1001 paid".'], ['bus', 'ship', 'The warehouse starts packing and the confirmation email goes out.']] },
      { n: 'Card refused', steps: [['order', 'stock', 'The stock is reserved, so nobody else can take it.'], ['order', 'pay', 'The gateway answers: declined.'], ['order', 'stock', 'The order service runs the undo for step one: release the reservation.'], ['order', 'odb', 'The order becomes PAYMENT_FAILED. The shopper can try another card, which starts a new reservation.']] },
      { n: 'Order tracking', steps: [['ship', 'bus', 'The warehouse scans the parcel and publishes "order 1001 shipped".'], ['bus', 'odb', 'The order service reads the event and moves the order to SHIPPED, only if it is currently PAID or PACKED.'], ['user', 'gw', 'The shopper opens "my orders".'], ['gw', 'order', 'The order service returns the status and its history from the database.']] },
      { n: 'Recommendations', steps: [['bus', 'rec', 'Each purchase event says which products were bought together.'], ['rec', 'cat', 'The catalogue asks for ids related to this lamp and waits at most 50 ms.'], ['gw', 'cat', 'The page is returned with suggestions, or with best sellers if the answer was late.']] }
    ]
  },
  deep: [
    { t: 'Checkout as a saga', h: `<p>A database transaction gives you "all or nothing" inside one database. Here the steps live in three places, and one of them belongs to another company. A [[saga]] is the replacement: a list of steps, each with an undo step called a <b>compensation</b>.</p><table><thead><tr><th>Step</th><th>If a later step fails</th></tr></thead><tbody><tr><td>1. Save order as PENDING</td><td>Mark it CANCELLED</td></tr><tr><td>2. Reserve stock</td><td>Release the reservation</td></tr><tr><td>3. Charge the card</td><td>Void or refund the payment</td></tr><tr><td>4. Finalise stock, mark order PAID</td><td>Nothing: from here we only go forward</td></tr></tbody></table><p>The order matters. Put steps that are easy to undo first and steps that are painful to undo last. Releasing a reservation is free and invisible. Refunding a card takes days and upsets people. So reserve <em>before</em> you charge.</p><p>Step 4 has no undo because it must not fail for a business reason. It can only fail technically, for example when a database is restarting, so we repeat it until it works.</p><p>Two styles exist. In <b>orchestration</b> one service gives the orders, as in our diagram. In <b>choreography</b> each service reacts to the events of the others. With four steps and real money, choose orchestration: one place can answer "where is order 1001 stuck?".</p>` },
    { t: 'Reserving the last item', h: `<p>Here is the bug everybody writes once. There is one lamp left. Request A reads "1 available". Request B reads "1 available". A writes 0. B writes 0. Two people have bought one lamp.</p><p>The fix is to let the database check and change in a <b>single statement</b>. The second request waits a moment for the row, then sees the new value and changes nothing.</p><p>We insert the reservation row in the same transaction. Its primary key is the order and the product, so a retry hits a duplicate key and we know that the work was already done.</p><p>An order with several products changes several rows. Always go through them in the same order, for example by product id. Otherwise two orders can each hold a row the other one needs, and both wait for ever. That is a deadlock.</p>`, code: `BEGIN;\nINSERT INTO reservations (order_id, product_id, warehouse_id, quantity, state, expires_at)\nVALUES (1001, 81, 3, 2, 'HELD', now() + interval '15 minutes');\n-- duplicate key? roll back: a retry already did this\n\nUPDATE stock\n   SET reserved = reserved + 2\n WHERE product_id = 81 AND warehouse_id = 3\n   AND on_hand - reserved >= 2;\n-- 1 row changed: you have them.  0 rows: sold out, ROLLBACK.\nCOMMIT;` },
    { t: 'When the payment answer never comes', h: `<p>You call the gateway and get a timeout. Was the card charged? You do not know, and both simple guesses are wrong. If you assume "no" and release the stock, the customer may have paid for nothing. If you assume "yes", you may ship for free.</p><p>So the order gets an honest third state, <code>PAYMENT_UNKNOWN</code>, and you do the following:</p><ol><li>Ask again with the <b>same</b> idempotency key. The gateway then returns the original result instead of charging twice.</li><li>If it still does not answer, keep the order in this state and keep trying in the background, more slowly each time.</li><li>Extend the reservation while you wait. It is better to hold one lamp for an hour than to sell it twice.</li></ol><p>Now the reverse case: the 15 minutes pass, the stock is released, and <em>then</em> the payment succeeds. Finalising must therefore be conditional: change the reservation from HELD to COMMITTED only if it is still HELD. If it was released, try to reserve again. If nothing is left, refund and apologise. The expiry job uses the same rule in the other direction, so only one of the two can win.</p>` },
    { t: 'The basket is allowed to be a little wrong', h: `<p>Amazon's paper about its Dynamo database used the shopping cart as its example. The rule was that a customer must always be able to add an item, even when machines are failing. Refusing the item loses a sale, so the basket chooses [[consistency|availability over consistency]].</p><p>What does this cost? Suppose two copies of a basket are changed at the same time, on your phone and on your laptop. When they meet, the system merges them by keeping every item from both. Nothing you added is lost, but an item you deleted may come back. That is a small annoyance, and a good trade.</p><p>A basket can accept this because nothing final happens in it. Prices, stock and quantities are all checked again at checkout. This is a pattern worth remembering: be relaxed where mistakes are cheap, and strict at the one gate where they are not.</p><p>At our size, one replicated Redis or DynamoDB table is enough. Merging only becomes your problem when two regions both accept writes, or when a guest basket meets a saved basket at login.</p>` },
    { t: 'One product, everybody at once', h: `<p>29 orders a second is nothing. But if a famous game console goes on sale and all 29 want the same row, or if it is 2,900, each update waits for the one before it. If one update holds the row for 5 ms, that row can serve at most 200 buyers a second.</p><p>Ways out, from simple to complex:</p><ul><li><b>Keep the locked part short.</b> No network calls inside the transaction. This alone solves most cases.</li><li><b>Many rows instead of one.</b> Store one row per unit, and let each buyer take any free row with <code>SKIP LOCKED</code>, which means "skip rows somebody else is holding". Shopify has written about using this in MySQL, with a limited pool of unit rows that is refilled from the main stock count.</li><li><b>Let people in slowly.</b> A waiting room in front of checkout turns a crowd into a queue. See [[q:ticket-booking|event tickets]].</li></ul><p>Keep reservations in the same database as the stock count. If one is in Redis and the other in SQL, a crash between the two writes leaves them disagreeing.</p>` }
  ],
  decisions: [
    { q: `One application or many services?`, options: [{ n: 'One well-organised application', good: 'One transaction can cover stock and orders. Easy to run and debug.', bad: 'All teams release together. Browsing load and checkout load share machines.' }, { n: 'Services by business area', good: 'Teams release alone. Checkout survives a catalogue failure.', bad: 'Network calls, sagas, and much more to operate.' }], pick: 1, why: `The question is about a shop the size of Amazon, with many teams and very different loads. The separation between browsing and buying pays for itself.`, flip: `With one team of eight developers, choose the single application and keep clean modules inside it. You can split later. See [[microservices]].` },
    { q: `When do we reserve stock?`, options: [{ n: 'When added to the basket', good: 'The buyer is sure to get it.', bad: 'Abandoned baskets lock up stock. Bots can empty the shop without paying.' }, { n: 'When checkout starts', good: 'Short holds, by people who mean it.', bad: 'An item in your basket can sell out before you pay.' }, { n: 'After payment succeeds', good: 'Nothing is ever held for nothing.', bad: 'Some people pay and then hear that it is gone. Refunds cost money and trust.' }], pick: 1, why: `It protects the buyer during the only minutes that matter, and a 15-minute limit keeps abandoned checkouts from doing harm.`, flip: `For concert seats, where each item is unique, reserve at selection. The buyer has chosen that exact seat.` },
    { q: `How do other systems learn that an order was paid?`, options: [{ n: 'The order service calls each of them', good: 'Simple to read.', bad: 'Checkout is slowed, and fails, when the email service is down.' }, { n: 'Event through an outbox', good: 'Checkout depends on one database only. New listeners need no change.', bad: 'Arrives a moment later, and sometimes twice.' }], pick: 1, why: `The buyer is not waiting for the email or the warehouse. The outbox also guarantees that an order marked as paid always produces its event.`, flip: `If only one thing happens after an order and it lives in the same application, a background job in the same database is enough.` },
    { q: `Charge the card now or when we ship?`, options: [{ n: 'Charge at checkout', good: 'One step. Final.', bad: 'If you cannot ship, you must refund.' }, { n: 'Hold now, take the money at shipping', good: 'Releasing a hold is cleaner than refunding.', bad: 'Holds expire, often after about a week. You need a second step that can fail.' }], pick: 0, why: `We ship from our own warehouses within a day or two, and stock is reserved before paying, so cancellations are rare. One step is easier to get right.`, flip: `If items often ship weeks later, or the final amount can change, hold first and capture later. [[q:card-processing|Card processing]] explains both.` }
  ],
  failures: [
    { if: `The order service crashes right after the card was charged.`, then: `The order is still saved as STOCK_HELD. A background sweep finds orders that have not moved for a minute, and repeats the payment step with the same idempotency key. The gateway returns the original success, and the saga continues.` },
    { if: `The payment gateway is down for 20 minutes.`, then: `A [[circuit-breaker|circuit breaker]] stops sending it traffic, so our own threads do not all hang. Show "payments are delayed" and keep baskets intact, or send payments to a second provider if you have one. Browsing is unaffected.` },
    { if: `The cache in front of the catalogue is emptied.`, then: `Up to 12,000 page views a second reach the product database together. Let one request per product refill the cache, serve a slightly old copy to the others, and limit the number of database queries at the same time. See [[cache-invalidation]].` },
    { if: `The expiry job stops running.`, then: `Abandoned reservations stay, and products look sold out while they sit on the shelf. Nobody gets an error, so nobody complains. Put an alert on "HELD reservations older than 30 minutes".` },
    { if: `The "order paid" event is delivered twice.`, then: `The warehouse must not send two lamps. Its table has a unique key on the order id, so the second event changes nothing. Queues give you [[delivery-semantics|at-least-once]], so every reader needs this.` },
    { if: `The recommendation service becomes slow.`, then: `Without a time limit, it would slow down every product page in the shop. The catalogue waits 50 ms, then shows best sellers. Optional content must never be able to break required content.` }
  ],
  mistakes: [
    { m: `Calling the payment gateway inside a database transaction.`, fix: `The row lock is held for as long as the gateway takes, perhaps 10 seconds. Reserve and commit first, then call, then record the result.` },
    { m: `Checking stock with a SELECT and then lowering it with an UPDATE.`, fix: `Two requests can both pass the check. Put the condition inside the UPDATE and look at how many rows changed.` },
    { m: `Trusting the price sent by the browser.`, fix: `Anyone can edit it. Read the price on the server. Use the sent total only to notice that the buyer saw something different.` },
    { m: `Storing prices as floating-point numbers.`, fix: `0.1 + 0.2 is not exactly 0.3 in floating point. Use whole cents in an integer, plus a currency code.` },
    { m: `Linking orders to the live product row to show name and price.`, fix: `Receipts would change when the product changes. Copy the name and price into the order.` },
    { m: `Starting with twelve microservices.`, fix: `Start from what hurts. First separate browsing from checkout. Split further when a team or a load needs it.` }
  ],
  lld: {
    zoom: `We open the <b>Order service</b>, the saga coordinator. Browsing is big but simple; the till is small but every line of it decides whether someone pays twice or a lamp is sold twice. Inside this box live the order states, the order of the steps, the undo for each, the "payment unknown" case and the sweep that continues after a crash. The stock service, the payment gateway, the basket and the orders database stay outside, behind interfaces. Each of them is <em>asked</em> to be safe to repeat, and this code relies on it.`,
    flow: [
      `The API calls <code>CheckoutSaga.place(request)</code>. <code>BasketPricer</code> reads the basket and today's prices and returns order lines with names and prices copied in. If the total differs from what the shopper saw, it throws, and the API answers 409.`,
      `<code>OrderRepository.insertPending</code> saves the order as PENDING. The idempotency key is a unique column, so a double click gets the same order back. The service hands <code>advance(orderId)</code> to a background thread and returns 202.`,
      `<code>advance</code> loads the order and looks at its <code>OrderStatus</code>. PENDING: <code>StockClient.reserve</code> holds the items for 15 minutes. Held: move to STOCK_HELD. Sold out: move to CANCELLED, which is the undo of step 1.`,
      `STOCK_HELD: <code>PaymentGateway.charge</code> with the key <code>order-1001</code>. The answer is a <code>PaymentResult</code>: Approved, Declined or Unknown.`,
      `Declined: release the stock, then PAYMENT_FAILED. Unknown: hold the stock for an hour more and move to PAYMENT_UNKNOWN; the sweeper asks again with the same key later.`,
      `Approved: <code>StockClient.commit</code> turns HELD into COMMITTED. If the hold had already expired, try to reserve once more, or refund. Then one transaction marks the order PAID and writes the "order paid" row to the outbox.`,
      `Every minute, <code>StuckOrderSweeper</code> finds orders that have not moved for a minute and calls <code>advance</code> on them. It does not need to know why they stopped.`
    ],
    classes: [
      { n: 'CheckoutSaga', kind: 'class', role: `The orchestrator. It knows the order of the steps and the undo for each, and nothing about SQL or card networks. It keeps no state of its own: the order row is its memory.`, has: ['OrderRepository orders', 'BasketPricer pricer', 'StockClient stock', 'PaymentGateway payments', 'Executor executor'], does: ['Order place(PlaceOrder req)', 'void advance(long orderId)'] },
      { n: 'Order', kind: 'record', role: `One order as stored. Lines are <code>OrderLine(productId, name, unitCents, quantity)</code> records, copied at purchase time so the receipt never changes.`, has: ['long id', 'String idempotencyKey', 'OrderStatus status', 'List<OrderLine> lines', 'long totalCents', 'String paymentToken'] },
      { n: 'OrderStatus', kind: 'enum', role: `The steps of the saga, plus the warehouse states that come after it. The saga only acts on the first three.`, has: ['PENDING', 'STOCK_HELD', 'PAYMENT_UNKNOWN', 'PAID', 'PAYMENT_FAILED', 'CANCELLED', 'PACKED', 'SHIPPED'] },
      { n: 'PaymentResult', kind: 'interface', role: `A sealed interface with three answers. "Unknown" is a real answer, not an exception, so the compiler forces us to handle it.`, has: ['record Approved(String paymentId)', 'record Declined(String reason)', 'record Unknown()'] },
      { n: 'StockClient', kind: 'interface', role: `The stock service. <code>reserve</code> holds all lines or none, in one transaction, keyed by order and product, so a repeat is harmless. <code>commit</code> returns true if the hold is COMMITTED afterwards, including "it already was".`, does: ['boolean reserve(long orderId, List<OrderLine> lines, Duration hold)', 'boolean commit(long orderId)', 'void release(long orderId)', 'void extend(long orderId, Duration more)'] },
      { n: 'PaymentGateway', kind: 'interface', role: `An adapter around the outside gateway. Every call carries an idempotency key, and a timeout becomes <code>Unknown</code>.`, does: ['PaymentResult charge(String key, long cents, String token)', 'void refund(String key, String paymentId, long cents)'] },
      { n: 'OrderRepository', kind: 'interface', role: `The orders table and the outbox. <code>transition</code> is <code>UPDATE ... WHERE status = from</code>, and writes the optional <code>OutboxEvent</code> in the same transaction.`, does: ['Order insertPending(String key, List<OrderLine> lines, long totalCents, String token)', 'Optional<Order> find(long id)', 'boolean transition(long id, OrderStatus from, OrderStatus to, OutboxEvent event)', 'List<Long> stuck(Instant notMovedSince)'] },
      { n: 'BasketPricer', kind: 'interface', role: `Reads the basket and today's prices. The browser's total is only used to notice that the shopper saw something else.`, does: ['List<OrderLine> priceBasket(String basketId)'] },
      { n: 'StuckOrderSweeper', kind: 'class', is: 'Runnable', role: `The safety net. Runs every minute and continues any order that stopped moving: a crash, a timeout, a lost thread.`, has: ['OrderRepository orders', 'CheckoutSaga saga', 'Clock clock'], does: ['void run()'] }
    ],
    patterns: [
      { p: '[[saga|Saga, orchestrated]]', where: 'CheckoutSaga.advance', why: `The deep dive picked orchestration so that one place can answer "where is order 1001 stuck?". Here that place is one method and one status column.` },
      { p: '[[state-machines|State machine]]', where: 'OrderStatus and OrderRepository.transition', why: `Every move is "from X to Y, only if still X". That one rule settles the races between the request thread, the sweeper and the expiry job.` },
      { p: '[[structural-patterns|Adapter]]', where: 'PaymentGateway', why: `Each provider has its own API and its own way of saying "timeout". The adapter turns them all into three answers, so a second provider (the circuit breaker failure) is a new class.` },
      { p: '[[outbox|Transactional outbox]]', where: 'The event argument of transition', why: `"Order paid" and its event are written together. The warehouse can never miss a paid order, which was the pick for "how do others learn about it?".` }
    ],
    code: { lang: 'Java 21', src: `import static shop.checkout.OrderStatus.*;

public final class CheckoutSaga {
  private static final Duration HOLD = Duration.ofMinutes(15);
  private final OrderRepository orders;
  private final BasketPricer pricer;
  private final StockClient stock;
  private final PaymentGateway payments;
  private final Executor executor;

  public CheckoutSaga(OrderRepository o, BasketPricer b, StockClient s, PaymentGateway p, Executor e) {
    orders = o; pricer = b; stock = s; payments = p; executor = e;
  }

  public Order place(PlaceOrder req) {
    List<OrderLine> lines = pricer.priceBasket(req.basketId());   // prices from the server
    long total = lines.stream().mapToLong(l -> l.unitCents() * l.quantity()).sum();
    if (total != req.expectedTotalCents()) throw new PriceChangedException(total); // 409
    // The key is unique in the table: a double click gets the first order back.
    Order o = orders.insertPending(req.idempotencyKey(), lines, total, req.paymentToken());
    executor.execute(() -> advance(o.id()));                       // the shopper polls the status
    return o;
  }

  /** Moves one order as far as it can. Safe from the request, the sweeper, or both at once. */
  public void advance(long orderId) {
    while (true) {
      Order o = orders.find(orderId).orElseThrow();
      boolean moved = switch (o.status()) {
        case PENDING -> reserve(o);
        case STOCK_HELD, PAYMENT_UNKNOWN -> charge(o);
        default -> false;                       // PAID and later, or failed: the saga is over
      };
      if (!moved) return;                       // reload after every move: someone may have raced us
    }
  }

  private boolean reserve(Order o) {            // step 2, keyed by (order, product) in stock
    if (stock.reserve(o.id(), o.lines(), HOLD))
      orders.transition(o.id(), PENDING, STOCK_HELD, null);
    else                                        // sold out: the undo of step 1
      orders.transition(o.id(), PENDING, CANCELLED, new OutboxEvent("SOLD_OUT", o.id()));
    return true;
  }

  private boolean charge(Order o) {             // step 3: the same key on every attempt
    PaymentResult r = payments.charge("order-" + o.id(), o.totalCents(), o.paymentToken());
    return switch (r) {
      case PaymentResult.Approved a -> finalise(o, a.paymentId());
      case PaymentResult.Declined d -> {
        stock.release(o.id());                  // the undo of step 2: free and invisible
        orders.transition(o.id(), o.status(), PAYMENT_FAILED, new OutboxEvent("PAYMENT_FAILED", o.id()));
        yield true;
      }
      case PaymentResult.Unknown u -> {
        stock.extend(o.id(), Duration.ofHours(1));   // hold one lamp an hour, never sell it twice
        orders.transition(o.id(), o.status(), PAYMENT_UNKNOWN, null);
        yield false;                            // the sweeper asks again, with the same key
      }
    };
  }

  private boolean finalise(Order o, String paymentId) {   // step 4: no undo, only "repeat"
    boolean ours = stock.commit(o.id())                    // HELD or COMMITTED -> COMMITTED
        || (stock.reserve(o.id(), o.lines(), HOLD) && stock.commit(o.id()));  // hold had expired
    if (!ours) {                                           // paid, but the item is gone
      payments.refund("refund-" + o.id(), paymentId, o.totalCents());
      orders.transition(o.id(), o.status(), CANCELLED, new OutboxEvent("REFUNDED", o.id()));
      return true;
    }
    // One transaction: status PAID plus the outbox row that tells the warehouse.
    orders.transition(o.id(), o.status(), PAID, new OutboxEvent("ORDER_PAID", o.id()));
    return true;
  }
}

public final class StuckOrderSweeper implements Runnable {
  private final OrderRepository orders;
  private final CheckoutSaga saga;
  private final Clock clock;

  public StuckOrderSweeper(OrderRepository o, CheckoutSaga s, Clock c) { orders = o; saga = s; clock = c; }

  @Override public void run() {                            // scheduled every minute
    for (long id : orders.stuck(clock.instant().minus(Duration.ofMinutes(1)))) {
      try { saga.advance(id); }
      catch (RuntimeException e) { /* logged; the next round tries again */ }
    }
  }
}` },
    conc: `<p>The same order can be pushed by two threads at once: the request's background task and the sweeper, perhaps on different servers. Nothing in Java protects against that, on purpose. <code>CheckoutSaga</code> has only <code>final</code> fields, and the order row is the only state.</p><p>Two rules make the race harmless. First, every status change is <code>UPDATE orders SET status = ? WHERE id = ? AND status = ?</code>; the loser changes no row and simply reloads. Second, every outside call is safe to repeat: the stock service's primary key on (order, product), the gateway's idempotency key, a refund with its own key. If both threads call <code>charge</code>, the gateway returns one result twice and charges once.</p><p>The expiry job and <code>finalise</code> both touch the reservation with conditional updates (only if still HELD), so exactly one wins. Locks on stock rows, taken in product id order to avoid deadlocks, live inside the stock service.</p>`,
    extend: `<p>The bank transfer twist adds a state, AWAITING_PAYMENT, one case in <code>advance</code>, and a method that the bank's webhook calls to move the order on. The steps that exist do not change. A second payment provider is a new <code>PaymentGateway</code> adapter. "Hold now, capture at shipping", the flip of the last decision, adds a capture step that listens for "packed". Each change adds code next to the old code, which is the open/closed idea from [[solid]].</p><p>What we did not build: a general workflow engine with step objects, as on the [[q:db-control-plane|database control plane]] page. Checkout has four steps that every developer must understand when a customer calls; plain code in one class is easier to read than a framework.</p>`,
    test: `<p>All tests use an in-memory repository that implements the conditional <code>transition</code>, a fake stock service with a counter per product, and a fake gateway that can be told to approve, decline or time out.</p><ul><li>Happy path: PENDING ends as PAID with one ORDER_PAID event.</li><li>Sold out: CANCELLED, and the gateway was never called.</li><li>Declined: stock released, PAYMENT_FAILED.</li><li>Timeout, then approve on the next <code>advance</code>: one charge in the gateway, order PAID.</li><li>The hold expired before approval and the last unit is gone: one refund, order CANCELLED.</li><li>Price changed: <code>PriceChangedException</code>, nothing saved.</li></ul><p>Crash tests: make the repository throw right after the gateway approves, then run the sweeper. The order ends PAID with exactly one charge. Finally, run <code>advance</code> on 2 threads for 1,000 orders and check that no order was charged twice.</p>`
  },
  twists: [
    { q: `Now 10,000 outside sellers may list their products in our shop.`, a: `Go back to Ask. The clarify answer "one seller" kept this design small, and it said why. One basket can now hold items from five sellers, so one checkout becomes one payment but five sub-orders, each shipped and cancelled on its own. Stock partly lives in sellers' own systems, which may be slow or wrong, so the stock service keeps its own count that sellers update, and the rule becomes "never sell more than the seller told us they have". New parts appear: seller accounts, a ledger of what we owe each seller, and payouts minus our fee, as in a [[q:marketplace|marketplace]]. The saga gains steps and undo actions per sub-order. Browsing, the cache and the outbox stay.` },
    { q: `Now the shop runs in three regions, and a customer in any region may buy from any warehouse.`, a: `Go back to Draw. Browsing is easy: copy the catalogue and the cache to every region, since a minute old is already allowed. Stock is the hard part, because "one atomic step in one place" cannot hold if two regions both change the same row. So each warehouse's stock gets one home region, and every reservation for it goes there, even from another continent. That adds about 100 ms to checkout, which a buyer does not notice. If a home region is down, its warehouse cannot sell, but the others can. Orders live in the buyer's region. The saga, the outbox and payment stay; the saga simply calls a stock service that may be far away.` },
    { q: `Now most customers pay by bank transfer, which is confirmed between a few minutes and two days later.`, a: `Go back to Contract. Checkout can no longer end with "paid". The saga stops in a new state, AWAITING_PAYMENT, and the bank's confirmation arrives later as a webhook or a file. The 15 minute reservation no longer fits. Holding stock for two days makes popular items look sold out. Releasing it means money may arrive for an item that is gone, followed by a refund. Most shops hold for a few hours and then cancel the order. The sweep now also matches incoming payments to orders by reference, and a payment that matches nothing goes to a person. The browsing side, the outbox and the "order paid" event stay; the event simply comes later.` }
  ],
  pitch: `I treat browsing and buying as two systems. Browsing is about 2,300 page views a second, 400 for each order, so product pages come from a cache and a search index and may be a minute old. Buying is about 6 orders a second, so I can afford to be strict. Checkout is a saga run by the order service. It saves a pending order, reserves stock with one conditional update, charges the card through an outside gateway, then finalises the stock and marks the order paid. Each step is safe to repeat and has an undo, and a sweep continues orders after a crash. A payment timeout becomes an unknown state that we resolve with the same key. An outbox publishes "order paid" to the warehouse, email and recommendations. The main risk is one very popular product, because all buyers then queue for the same row.`,
  asks: [
    { q: `Why not use two-phase commit across the services?`, a: `Two-phase commit makes everybody vote, and then holds locks until the coordinator decides. If the coordinator dies in between, those locks stay. And the payment gateway would never take part in our transaction anyway. A saga gives up isolation, but no lock is held while we wait for someone else.` },
    { q: `What does the customer see while the saga runs?`, a: `Usually a spinner for two or three seconds, because all the steps finish quickly. The API returns an order number at once and the page asks for the status. If it takes longer, we say "we are confirming your payment and will email you". We never say "failed" when we do not know.` },
    { q: `How do you know that stock numbers are right?`, a: `I compare. A nightly job checks that "reserved" equals the sum of HELD reservations, and reports any difference. The physical shelf also differs because of theft and damage, so warehouses count items and record corrections as separate entries. I would not silently overwrite the number.` },
    { q: `How would you handle Black Friday?`, a: `I would raise the peak from five to perhaps twenty times the average and load-test that. Browsing scales by adding cache and servers in advance. For checkout I would protect the database with a limit on simultaneous checkouts and a waiting page. I would also prepare switches to turn off optional parts, such as recommendations.` },
    { q: `How would you split the orders database later?`, a: `I would shard by customer id, because the common question is "show my orders". The order number would contain the shard, so a lookup by order number still goes to one place. At half a million orders a day we are far from needing it. Moving old orders to an archive comes first.` },
    { q: `Can the search page show an item that is sold out?`, a: `Yes, for a minute or so, because the index is updated from events. That is acceptable, since checkout does the real check. For a sale, I would send "sold out" changes with priority so people do not waste clicks.` }
  ],
  quiz: [
    { q: `Why reserve stock before charging the card, and not after?`, o: ['Reserving is faster than charging', 'Undoing a reservation is free, and undoing a charge is slow and visible', 'Payment gateways demand it', 'It avoids using a database'], a: 1, why: `In a saga, put the steps that are easy to undo first. A released reservation is invisible to the customer. A refund is not.` },
    { q: `The gateway call times out. What should the order service do next?`, o: ['Release the stock and tell the buyer it failed', 'Mark the order as paid', 'Charge again with a new key', 'Ask again with the same key'], a: 3, why: `A timeout means "unknown". The same key makes the question safe, because the gateway returns the first result instead of charging again.` },
    { q: `Two requests run: UPDATE stock SET reserved = reserved + 1 WHERE on_hand - reserved >= 1. One unit is left. What happens?`, o: ['One changes a row, the other changes none', 'Both succeed', 'Both fail', 'The database reports a deadlock'], a: 0, why: `The second update waits for the first, then evaluates the condition again on the new values and finds nothing to change.` },
    { q: `Why does the order keep its own copy of the product name and price?`, o: ['To make the orders table smaller', 'Because joins are not allowed', 'A receipt must stay the same when the product changes', 'To speed up search'], a: 2, why: `An order is a record of what was agreed at that moment. The live product is something else.` },
    { q: `Which part is the best candidate for showing slightly old data?`, o: ['The product page', 'The reservation', 'The payment status used for shipping', 'The stock check at checkout'], a: 0, why: `Nothing final is decided on the product page. Every fact is checked again at checkout, so an old value costs little.` },
    { q: `The expiry job and a late payment both try to finish the same reservation. What keeps this safe?`, o: ['The job runs at night', 'A longer expiry time', 'Each changes the state only if it is still HELD', 'The cache'], a: 2, why: `Both use a conditional update on the same row, so exactly one succeeds and the other one knows that it lost.` }
  ],
  recap: [`Separate the large, relaxed part of a system from the small, strict part.`, `Check and change in one atomic statement. A check that runs earlier is only a hint.`, `When one transaction cannot cover everything, use a saga: saved steps, safe repeats, and an undo for each.`, `A timeout is a third answer. Give "unknown" its own state.`, `Never hold a database lock while waiting for the network.`, `Copy facts that must not change, such as the price on a receipt.`, `Optional features get a short time limit and a fallback.`],
  sources: [
    { t: 'Temporal: Saga patterns for distributed transactions in microservices', u: 'https://temporal.io/blog/mastering-saga-patterns-for-distributed-transactions-in-microservices' },
    { t: 'Microsoft Azure Architecture Center: Saga pattern', u: 'https://learn.microsoft.com/en-us/azure/architecture/patterns/saga' },
    { t: 'Shopify Engineering: Replacing Redis with MySQL for inventory reservations', u: 'https://shopify.engineering/scaling-inventory-reservations' },
    { t: 'Amazon: Dynamo, the key-value store behind the shopping cart (paper)', u: 'https://www.allthingsdistributed.com/files/amazon-dynamo-sosp2007.pdf' }
  ]
});
