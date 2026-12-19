SD.q({
  id: 'marketplace',
  story: `Think of the notice board in a supermarket. Someone pins a card: "Blue bike, 80 euros, call me", with a photo. You walk past, see it and call. The board works because it is <b>local</b>, and somebody from the shop takes down cards that are rude or fake. It also has the classic problem: the bike was sold on Monday and the card still hangs there on Friday. This design is that board for a hundred million people.`,
  core: `Each single part is easy. The difficulty is that every listing lives in <b>several places at once</b>: a row in a database, photos in storage, an entry in a search index, a card in somebody's chat. They are never updated in the same instant. And the content comes from strangers, some of whom are there to cheat. So the two real subjects are <b>keeping copies in step</b> and <b>keeping people safe</b>.`,
  clarify: [
    { q: `Do we handle the payment and the delivery?`, a: `No. Buyer and seller meet and pay each other.`, why: `It removes the hardest part of [[q:ecommerce|an online store]]: money, refunds and stock. It also means that we cannot protect a buyer with a refund, so warning people about scams becomes more important.` },
    { q: `Is each item unique?`, a: `Yes. One bike, one buyer.`, why: `There is no stock count. But a sold item must disappear quickly, because it can never come back.` },
    { q: `How far away is "nearby"?`, a: `The user chooses, from 2 to 100 km. The default is 20 km.`, why: `Search must combine words, filters and distance in one query. See [[q:nearby-places|nearby places]] for the map part.` },
    { q: `How soon must a new listing appear in search?`, a: `Within a minute or so. The seller must see it at once in their own list.`, why: `The delay gives us time to check photos and text first. "At once for the seller" means that their own page reads the database and not the search index.` },
    { q: `Do we check listings before or after they go live?`, a: `Automatic checks before, in seconds. People look only at the doubtful ones.`, why: `With 2 million new listings a day, people cannot read everything. The state "being checked" must exist in the design.` },
    { q: `We are inside a social app. What can we reuse?`, a: `Accounts, profiles, blocking, and the chat system.`, why: `A real profile with years of history is our best protection against fraud. And we do not build another chat, we connect to the existing one.` }
  ],
  fr: [`Create a listing with text, price, place and up to 10 photos.`, `Search by words, category, price and distance.`, `Write to the seller about an item.`, `Mark an item as reserved or sold, and have it disappear from search.`, `Check content automatically and let users report it.`],
  out: [`Payment, shipping and refunds`, `How the chat system works inside (see [[q:chat-app|chat application]])`, `Auctions`, `Personal recommendations (see [[q:recommendations|recommendations]])`],
  nfr: [
    { k: 'Search speed', v: 'Under 300 ms at the server for 99% of searches', why: 'People browse for fun and scroll a lot. If it is slow, they simply leave.' },
    { k: 'Freshness', v: 'New, changed and sold items correct in search within 1 minute', why: 'A minute is fine. An hour of "sorry, already sold" makes people stop writing to sellers.' },
    { k: 'Safety', v: 'No listing is visible before its automatic checks are done', why: 'Once a million people have seen something terrible, deleting it does not help any more.' },
    { k: 'Location privacy', v: 'A buyer can never work out the home address of a seller', why: 'The listing says "expensive camera, at home". In the wrong hands, that is an invitation to burglars.' },
    { k: 'Availability', v: '99.9% for browsing and selling', why: 'About 43 minutes a month. Nobody is hurt if selling a sofa has to wait, so we do not pay for more.' }
  ],
  est: {
    inputs: [
      { k: 'new', l: 'New listings per day', v: 2e6, min: 1000, max: 1e8 },
      { k: 'days', l: 'Days a listing stays online', v: 30, min: 1, max: 180 },
      { k: 'photos', l: 'Photos per listing', v: 5, min: 1, max: 20 },
      { k: 'pbytes', l: 'Bytes per photo, all sizes together', v: 600000, min: 50000, max: 1e7, u: 'B' },
      { k: 'searches', l: 'Searches per day', v: 2e8, min: 10000, max: 1e10 },
      { k: 'doc', l: 'Bytes per listing in the search index', v: 2000, min: 200, max: 20000, u: 'B' }
    ],
    rows: [
      { l: 'New listings per second', f: v => v.new / 86400, n: 'Small. One database can write this without effort.' },
      { l: 'Listings online at any time', f: v => v.new * v.days, n: 'Fewer if many are sold early. This is what search has to look through.' },
      { l: 'Size of the search index', f: v => v.new * v.days * v.doc, u: 'B', n: 'A bit too much for one ordinary machine, so it is split into a few parts.' },
      { l: 'Searches per second, at peak', f: v => v.searches / 86400 * 3, n: 'Three times the average, on a Sunday evening.' },
      { l: 'Small photos requested per second, at peak', f: v => v.searches / 86400 * 3 * 20, n: '20 results per page, each with a picture. A CDN must answer nearly all of these.' },
      { l: 'New photo data per day', f: v => v.new * v.photos * v.pbytes, u: 'B', n: 'Object storage. Delete them some time after the listing has ended.' }
    ],
    so: `23 new listings a second is very little. About 7,000 searches a second at peak needs a search engine with several copies. The photos dominate everything: 6 TB of new data a day, and nearly 140,000 small pictures a second. <b>So photos must never pass through our own servers</b>, neither on the way in nor on the way out. The index of about 120 GB fits into a handful of parts, for example 4 parts with 3 copies each.`
  },
  api: [
    { sig: `POST /v1/listings\nIdempotency-Key: 5f1c...\n{ "title": "Blue city bike", "price": "80.00", "currency": "EUR", "category": "bikes",\n  "location": [52.52, 13.40], "photoCount": 3 }\n-> 201 { "id": "l_55", "status": "draft", "uploadUrls": ["https://storage...", "...", "..."] }`, d: `Creates a draft and returns short-lived addresses for the photos. The phone sends the files straight to storage (see [[blob-storage]]), so our servers never touch them.` },
    { sig: `POST /v1/listings/{id}/submit\n-> 202 { "status": "checking" }`, d: `"I am finished." The checks run in the background. <code>202</code> is honest: accepted, but not online yet.` },
    { sig: `GET /v1/listings/search?q=bike&lat=52.5&lng=13.4&radiusKm=20&maxPrice=100&sort=best\n-> 200 { "items": [ { "id": "l_55", "title": "Blue city bike", "price": "80.00",\n         "area": "Berlin Mitte", "about": "3 km" } ], "next": "eyJz..." }`, d: `Returns an area and a rounded distance. It never returns coordinates.` },
    { sig: `PATCH /v1/listings/{id}\n{ "status": "sold" }\n-> 200   or   409 Conflict`, d: `Only the seller may do this. <code>409</code> means that the step is not allowed, for example making a removed listing live again.` },
    { sig: `POST /v1/listings/{id}/messages\n{ "text": "Is it still available?" }\n-> 201 { "conversationId": "c_901" }`, d: `Opens one conversation for each pair of listing and buyer, or continues the one that exists. Answers <code>410 Gone</code> if the item is sold.` },
    { sig: `POST /v1/listings/{id}/report\n{ "reason": "scam" }\n-> 202`, d: `Several reports from independent people move a listing up in the queue for human review.` }
  ],
  data: [
    { t: 'listings', store: 'PostgreSQL', cols: [['id', 'bigint, primary key'], ['seller_id', 'bigint, indexed'], ['title, description', 'text'], ['price, currency', 'decimal, text'], ['category', 'text'], ['exact_location', 'geography, protected', 'Never leaves this service'], ['public_location', 'geography', 'Moved to the middle of a map cell. Everything else uses this one'], ['status', 'text', 'draft, checking, live, reserved, sold, removed, expired'], ['version', 'int', 'Goes up with each change']], why: `The source of truth. 60 million live rows and 23 new ones a second are comfortable for one well-sized database with a standby.` },
    { t: 'listing_photos', store: 'Same database, files in object storage', cols: [['listing_id, position', 'primary key'], ['storage_key', 'text', 'Where the file is. Never the file itself'], ['fingerprint', 'bigint', 'A number that stays nearly the same if the picture is slightly changed'], ['ready', 'boolean']], why: `Large files in a database make backups slow and memory useless. The row only says where the photo is.` },
    { t: 'outbox', store: 'Same database', cols: [['seq', 'bigint, primary key'], ['listing_id, version', 'bigint, int'], ['event', 'text', 'submitted, changed, sold, removed']], why: `Written in the same transaction as the listing. It guarantees that a change is announced if, and only if, it was saved. See [[outbox]].` },
    { t: 'search index', store: 'OpenSearch or Elasticsearch', cols: [['id, version', 'keyword, number'], ['title, description', 'text', 'Split into words'], ['public_location', 'geo_point'], ['category, price, created_at', 'filter and sort fields']], why: `Holds only listings that are live. A copy that can be rebuilt. See [[inverted-index]].` },
    { t: 'conversations', store: 'The existing chat system', cols: [['id', 'bigint, primary key'], ['listing_id, buyer_id', 'unique together'], ['seller_id', 'bigint']], why: `We store only the link between an item and a chat. The unique rule prevents two chats when the buyer taps twice.` }
  ],
  evolve: [
    { n: 'One app, one database, photos on its disk', how: `A form saves a row and some files. Search is <code>WHERE title LIKE '%bike%'</code> with the city as a filter.`, breaks: `It works for a student town. But <code>LIKE '%bike%'</code> reads every row, "bicycle" is not found, and a second server cannot see the photos on the first one's disk.` },
    { n: 'Photos to object storage, search in the database', how: `Phones upload directly to storage and a CDN delivers the pictures. PostgreSQL gets a text index and a map index.`, breaks: `Good for a country. With 7,000 searches a second, each mixing words, price, distance and age, the database is busy with searching, and sellers wait for their "save".` },
    { n: 'A separate search engine', how: `The app writes to the database and then to the search engine.`, breaks: `Two writes, and between them the process can crash. The bike is sold in the database and for sale in the search, for ever. Nobody notices until a buyer complains.` },
    { n: 'One write, and changes flow through an outbox', how: `The app writes only to the database. The same transaction adds a row to the outbox. A worker carries each change to the index and tries again until it works.`, breaks: `Listings are now correct, though a little late. And with a million sellers come the cheaters: the same stolen photo of a car, 400 times, "please pay a deposit first".` },
    { n: 'Checks before going live', how: `New listings wait in the state "checking". A worker looks at photos, text and the seller's history. Clear cases go live or are refused in seconds. Doubtful ones go to people.`, breaks: `Good for a large service. From here on, the work is in better ranking and in staying ahead of the cheaters, who read our refusals and adapt.` }
  ],
  diagram: {
    nodes: [
      { id: 'client', l: 'Social app', kind: 'client', c: 0, r: 1, d: `Shows the marketplace, uploads photos straight to storage, and opens chats.`, x: `One user is affected. A listing that was half written stays as a draft.` },
      { id: 'gw', l: 'API gateway', kind: 'lb', c: 1, r: 1, d: `Knows who is logged in, limits how often one person may call, and passes requests on.`, x: `Everything stops, so run several copies.` },
      { id: 'blob', l: 'Photo storage\nand CDN', kind: 'blob', c: 1, r: 0, d: `Receives uploads directly from phones and delivers pictures from a place near the user.`, x: `Listings appear without pictures. Text, search and chat still work.` },
      { id: 'listing', l: 'Listing service', kind: 'service', c: 2, r: 1, d: `Owns listings and their states. The only part that writes to the listings database.`, x: `Nobody can sell or change anything. Search still shows results.` },
      { id: 'db', l: 'Listings database', kind: 'db', c: 3, r: 1, d: `The source of truth, including the outbox table with changes that must be announced.`, x: `A standby takes over, usually within a minute. Search results can still be shown, perhaps with an item that was just sold.` },
      { id: 'stream', l: 'Change stream', kind: 'queue', c: 4, r: 1, d: `Carries "listing 55 is now version 4, sold" to everyone who needs it.`, x: `Changes wait safely in the outbox. New listings stay in "checking" and search gets older.` },
      { id: 'check', l: 'Check worker', kind: 'worker', c: 3, r: 0, d: `Makes small picture sizes, removes hidden data from photos, and looks for forbidden content and scams.`, x: `New listings wait. Nothing goes live without being checked, so the queue grows and an alert is raised.` },
      { id: 'indexer', l: 'Indexer', kind: 'worker', c: 4, r: 2, d: `Adds live listings to the index, and removes sold, removed and expired ones.`, x: `Search shows old data. The final status check hides sold items, but new ones are missing.` },
      { id: 'index', l: 'Search index', kind: 'db', c: 3, r: 2, d: `Finds listings by words, filters and distance together. Four parts, each with several copies.`, x: `If one copy fails, others answer. If all fail, search is down. Direct links to listings still open.` },
      { id: 'search', l: 'Search service', kind: 'service', c: 2, r: 2, d: `Builds the query, ranks the results and asks for the current status of the 20 that it will show.`, x: `Other copies take over. It keeps no data.` },
      { id: 'chat', l: 'Chat system', kind: 'service', c: 1, r: 2, d: `The messenger that the social app already has. It connects each conversation to one listing.`, x: `Nobody can write to sellers. Browsing goes on. Show a clear notice and no endless spinner.` }
    ],
    edges: [['client', 'gw', 'HTTPS'], ['client', 'blob', 'photos'], ['gw', 'listing', 'sell, edit'], ['gw', 'search', 'search'], ['gw', 'chat', 'message'], ['listing', 'db', 'save'], ['db', 'stream', 'outbox', 1], ['stream', 'check', 'submitted', 1], ['check', 'blob', 'resize, look'], ['check', 'listing', 'verdict', 1], ['stream', 'indexer', 'changed', 1], ['indexer', 'index', 'add, remove'], ['search', 'index', 'query'], ['search', 'listing', 'still live?']],
    flows: [
      { n: 'Sell a bike', steps: [['client', 'gw', 'The seller enters title, price and place.'], ['gw', 'listing', 'The service saves a draft and returns three upload addresses that are valid for a few minutes.'], ['client', 'blob', 'The phone sends the photos straight to storage.'], ['listing', 'db', 'On "submit", one transaction sets the state to "checking" and writes an outbox row.'], ['db', 'stream', 'The change is announced.'], ['stream', 'check', 'The check worker takes the job.'], ['check', 'blob', 'It reads the photos, makes small sizes, removes the GPS data, and compares them with known bad pictures.'], ['check', 'listing', 'Verdict: fine. The listing becomes "live" after a few seconds, and this change is announced too.']] },
      { n: 'Search nearby', steps: [['client', 'gw', 'The user searches "bike" within 20 km for up to 100 euros.'], ['gw', 'search', 'The search service cleans the words and adds filters.'], ['search', 'index', 'One query combines words, price, distance and age, and returns 30 ids.'], ['search', 'listing', 'It asks for the current state of these 30. Two were sold in the last seconds and are dropped.'], ['client', 'blob', 'The app shows 20 results and loads the small pictures from the CDN.']] },
      { n: 'Sold', steps: [['client', 'gw', 'The seller taps "sold".'], ['gw', 'listing', 'The service checks that this person is the seller.'], ['listing', 'db', 'One update: set "sold" if the state is live or reserved. The outbox row is in the same transaction.'], ['db', 'stream', 'The change is announced.'], ['stream', 'indexer', 'The indexer picks it up, usually within a second or two.'], ['indexer', 'index', 'It removes the listing from the index. Open chats show a "sold" label.']] }
    ]
  },
  deep: [
    { t: 'Why search is always a little behind, and how to hide it', h: `<p>The database says "sold". The search index still says "for sale". How long can this last?</p><ul><li>The outbox relay reads new rows: under a second.</li><li>The indexer works through its queue: usually under a second, longer when it is busy.</li><li>The search engine makes changes visible in steps. In Elasticsearch, the default is once a second.</li></ul><p>So normally it takes two or three seconds. After a deployment or a failure, it can take minutes. You cannot remove this delay, but you can stop users from suffering from it:</p><ul><li><b>Check at the end.</b> Before showing 20 results, ask the listing service for the state of those ids. It is one read by primary key for 30 rows, and very cheap. We ask the index for 30 so that 20 are left after dropping a few.</li><li><b>Check at the action.</b> "Message the seller" reads the database. A sold item answers with a friendly notice.</li><li><b>Show the seller their own listings from the database.</b> Otherwise they save, do not see the item, and create it again.</li></ul><p><b>Order.</b> "Price changed" and "sold" may be processed in the wrong order if two workers run. Each message has the version of the listing, and the index rejects a lower version than it has. For the same reason, the indexer reads the current row and does not trust the old message. More in [[consistency]].</p>` },
    { t: 'A search that mixes words, distance and age', h: `<p>The index does two different jobs in one query.</p><p><b>Filters</b> answer yes or no: category is bikes, price is at most 100, within 20 km, live. They are cheap and can be cached inside the engine.</p><p><b>Scoring</b> decides the order: how well do the words match, how near is it, how new is it? A perfect match from five weeks ago is probably sold. So the score falls with age and with distance, for example to half after 10 days.</p><p>People describe the same thing in different words: bike, bicycle, two-wheeler. Help the search with a list of synonyms and with a category that is suggested from the photo. Sellers are bad at choosing categories, and pictures are surprisingly good at it. Facebook describes using image and text models in this way for its Marketplace.</p><p><b>Splitting the index.</b> 120 GB goes into about 4 parts. Split by a hash of the listing id. Each search asks all 4 parts and merges the results. Splitting by city sounds natural, but then Paris has one overloaded part and others are asleep, and a search near a border needs two.</p><p><b>Caching.</b> "Newest items near me" without words is the most common request. Cache the list of ids by map cell for 30 seconds. The check of the state still runs on each request, so a cached list can never show sold items.</p>` },
    { t: 'Photos: uploads, hidden data and copies', h: `<p>Our servers should not carry 6 TB of photos a day. So the phone asks for a <b>signed upload address</b>: permission to put one file with a limited size in one place for a few minutes. The file goes straight to storage.</p><p>Never show the original file. The check worker creates new pictures from it, in about three sizes. This has three effects: the results page loads small pictures of perhaps 30 KB, a file that only pretends to be an image is rejected because it cannot be decoded, and all <b>hidden data is removed</b>. Phones write GPS coordinates into photos. A seller who hides their address and uploads the original has just published it.</p><p><b>Finding copies.</b> For each picture we calculate a short fingerprint that stays nearly the same if somebody crops or brightens the picture. This is a <em>perceptual hash</em>. An ordinary hash such as SHA-256 changes completely if one pixel changes, so it finds only exact copies. If the same car photo belongs to 40 different sellers, something is wrong.</p><p><b>Cleaning up.</b> People begin a draft, upload and leave. A daily job deletes photos of drafts older than a few days. Photos of sold items stay for some months, because a complaint may need them, and then they go too.</p>` },
    { t: 'Moderation and scams', h: `<p>Think in three layers, from cheap to expensive.</p><ol><li><b>Rules.</b> Forbidden words and categories, links in the text, more than 20 listings from an account that is one day old, a price that is 90% below normal. Milliseconds.</li><li><b>Models.</b> Does the photo show a weapon? Does the text look like known scams? They give a score and not a yes or no. Seconds.</li><li><b>People.</b> Only for the middle: scores that are neither clearly good nor clearly bad, and listings that users reported. Minutes to hours.</li></ol><p>Where to put the borders is a decision about costs. A wrongly refused sofa annoys one person. A scam that goes live costs somebody their savings. So the borders differ for sofas and for flats to rent.</p><p><b>Scams happen in the chat.</b> The listing looks innocent. Then comes: "My cousin will pick it up, please pay the deposit here." Typical signs are moving to another app early, links to payment pages, and the same text to 50 people. Show a warning <em>in that moment</em>, inside the conversation: "Never pay before you have seen the item". It works better than a page with safety tips.</p><p><b>Slow them down.</b> Trust grows with time. A new account may have a few listings and a few new chats per day. See [[rate-limiting]].</p><p><b>Do not explain too much.</b> Tell people which rule they broke, and offer a way to object. Do not say which signal gave them away.</p>` },
    { t: 'Near, but not exactly where', h: `<p>We want "3 km away", and we must not reveal the house. Hiding the coordinates is not enough. Here is the attack: ask for the distance from three different points. Three exact distances give three circles, and they cross in one place. That is the seller's door. This has really been done with dating apps.</p><p>The defence is to move the position <b>once</b>, at the beginning:</p><ul><li>When the listing is saved, take the map cell of about 1 km in which the address lies, and use its centre as the <b>public location</b>.</li><li>The search index, the API and the map on the screen know only this point. The exact one stays in one protected column.</li><li>Distances are calculated from the public point and rounded.</li></ul><p>Now an attacker can measure as exactly as they like. They find the middle of a cell where many people live.</p><p>Adding a <em>random</em> offset for each request is worse: ask a hundred times, take the average, and the randomness is gone. A fixed shift is right. In the countryside, one cell may contain a single farm, so use larger cells where few people live.</p><p>The lesson is general. Do not send data and ask the app to hide it. What you do not send cannot be stolen.</p>`, code: `// Once, when the listing is saved. The exact point is never indexed.\nfunction publicPoint(lat, lng) {\n  const size = 0.01;                       // about 1.1 km north to south\n  const middle = x => (Math.floor(x / size) + 0.5) * size;\n  return [middle(lat), middle(lng)];       // same cell -> always the same point\n}` }
  ],
  decisions: [
    { q: `Where does search run?`, options: [{ n: 'In PostgreSQL', good: 'Always up to date. Nothing to synchronise.', bad: 'Competes with sellers. Weaker at ranking words.' }, { n: 'In a search engine', good: 'Words, filters, distance and age in one query. Easy to add copies.', bad: 'Always a little behind. Must be kept in step.' }], pick: 1, why: `7,000 searches a second with scoring is too much work to share a machine with the source of truth.`, flip: `For one city or an internal board at a company, PostgreSQL with a text index and PostGIS is enough, and you avoid the whole subject of delay.` },
    { q: `How does the index learn about changes?`, options: [{ n: 'The app writes to both', good: 'Simple to write. Fast.', bad: 'A crash between the two writes leaves them different for ever.' }, { n: 'A nightly job copies everything', good: 'Repairs itself each night.', bad: 'Up to a day late.' }, { n: 'Outbox and a worker', good: 'No change is ever lost. Seconds late.', bad: 'More parts. Messages may come twice.' }], pick: 2, why: `A sold item must disappear within a minute and no change may be lost. Processing the same version twice does no harm.`, flip: `I would still add the nightly comparison as a safety net. For a small shop, it could be the only mechanism.` },
    { q: `Check before or after publishing?`, options: [{ n: 'Publish first, check later', good: 'The seller is online at once.', bad: 'Bad content is visible, even if only for minutes.' }, { n: 'Automatic check first', good: 'Most bad content is never seen.', bad: 'A few seconds of delay. If the checker is down, nothing goes live.' }, { n: 'People check everything', good: 'Best quality.', bad: 'Impossible at 2 million a day.' }], pick: 1, why: `Some seconds of waiting are hardly noticed, and the requirement says that nothing is visible before the checks are done.`, flip: `For accounts with years of good history, I would publish at once and check straight afterwards. That also keeps selling alive when the checker is slow.` },
    { q: `Build a chat or use the existing one?`, options: [{ n: 'Own chat for the marketplace', good: 'Can be shaped for selling.', bad: 'Messages in order, offline phones, notifications: months of work.' }, { n: 'Use the messenger of the social app', good: 'Works today. People already know it. Blocking is included.', bad: 'We depend on another team.' }], pick: 1, why: `Chat is not what makes this product special. We only need the link between a listing and a conversation, and a place for warnings.`, flip: `If the marketplace were a company of its own, I would buy a chat service before I wrote one.` }
  ],
  failures: [
    { if: `The check worker is down for an hour on a Sunday.`, then: `About 80,000 listings wait in "checking". Nothing bad goes live, but sellers ask questions. The page says "being checked". Let trusted sellers pass with the quick rules only, and add workers to catch up.` },
    { if: `Two people both want the bike, and the seller promises it to both.`, then: `We cannot prevent what people agree in a chat. "Reserved" helps: one tap shows everybody that it is taken. Because the app takes no money, there is no double payment to repair.` },
    { if: `The seller taps "sold" and, at the same moment, edits the price on a laptop.`, then: `Both requests carry the version that they saw. The second one gets a <code>409</code> and must load the page again. Without it, the edit could make a sold item live again. See [[concurrency-control]].` },
    { if: `The search index is lost or damaged.`, then: `Build a new one from the database: 60 million rows, which takes some hours. Keep daily snapshots to shorten this. Meanwhile, show "newest in your category" from a read replica, so that the page is not empty.` },
    { if: `A famous person lists a guitar, and a million people open it.`, then: `The photos come from the CDN, and the listing page is cached for a few seconds. The real problem is the seller with 50,000 messages. Limit new chats per listing and say "this seller has many requests".` },
    { if: `A gang opens 5,000 accounts and posts fake flats to rent.`, then: `New accounts have tight limits. The same photo fingerprints and similar texts link the accounts to each other. Remove them as a group, and warn everyone who already wrote to them.` }
  ],
  mistakes: [
    { m: `Writing to the database and then to the search engine in the same request.`, fix: `A crash in between leaves a permanent difference. Write once, and let an outbox carry the change.` },
    { m: `Sending photos through your own API servers.`, fix: `Use signed upload addresses and a CDN. Your servers handle only the small data.` },
    { m: `Returning the exact location and letting the app blur it.`, fix: `Anyone can read the answer of the API. Move the point once on the server, and never send the real one.` },
    { m: `Believing the search index.`, fix: `It is a late copy. Before you show or sell something, check the state in the source of truth.` },
    { m: `Treating moderation as a feature for later.`, fix: `It needs a state in the listing, a queue and a worker. Adding these afterwards touches every part.` },
    { m: `Designing a new messenger in the interview.`, fix: `Say that you use the existing one, show the link table, and use the time for what is special here.` }
  ],
  lld: {
    zoom: `We open the <b>Listing service</b> box from the diagram. It is the only writer of listings, so it holds the rules that keep every copy honest: which state may follow which, who may make each step, how two edits at once are caught, and how each change is announced through the outbox in the same transaction. Search, the check worker and the indexer stay outside. They only see the events that this box writes. PostgreSQL stays behind a repository interface.`,
    flow: [
      `The seller taps "sold". The controller calls <code>ListingService.changeStatus(55, sellerId, SOLD, 3)</code>. The <code>3</code> is the version the seller's screen was showing.`,
      `The service opens a transaction through <code>Transactions.inTransaction</code> and loads the <code>Listing</code> from <code>ListingRepository.find</code>.`,
      `It checks the owner and the version. A stranger gets 403. An old screen gets 409 "reload".`,
      `It asks the state itself: <code>LIVE.canMoveTo(SOLD, Actor.SELLER)</code>. The rules for every state live in the <code>ListingStatus</code> enum, so a removed listing can never become live again.`,
      `It builds the next <code>Listing</code> with version 4 and calls <code>updateIfVersion(next, 3)</code>. That runs <code>UPDATE ... WHERE id = 55 AND version = 3</code>. If a laptop changed the row a moment ago, zero rows match and the answer is 409.`,
      `In the same transaction it adds a <code>ListingEvent(55, 4, "sold")</code> to the <code>Outbox</code>. The commit saves both or neither. The indexer later removes the listing from search.`,
      `The check worker uses a second entry point, <code>applyVerdict(55, 1, true)</code>. If the listing is no longer in "checking" at version 1, the message is a duplicate or out of date, and it is ignored.`
    ],
    classes: [
      { n: 'ListingService', kind: 'class', role: `Every change of state goes through here. It checks who is asking, which version they saw and whether the step is allowed, and writes the change and its event together.`, has: ['ListingRepository repo', 'Outbox outbox', 'Transactions tx'], does: ['Listing changeStatus(long listingId, long callerId, ListingStatus to, int expectedVersion)', 'void applyVerdict(long listingId, int checkedVersion, boolean approved)'] },
      { n: 'Listing', kind: 'record', role: `One item for sale. Immutable: a change makes a new <code>Listing</code> with the version one higher. The exact address is not in it, only the public point.`, has: ['long id', 'long sellerId', 'String title', 'BigDecimal price', 'double publicLat, publicLng', 'ListingStatus status', 'int version'], does: ['Listing withStatus(ListingStatus s)'] },
      { n: 'ListingStatus', kind: 'enum', role: `The seven states and the arrows between them. The whole state diagram is one method, which makes it easy to read and to test.`, has: ['DRAFT, CHECKING, LIVE, RESERVED, SOLD, REMOVED, EXPIRED'], does: ['boolean canMoveTo(ListingStatus next, Actor by)', 'boolean searchable()'] },
      { n: 'Actor', kind: 'enum', role: `Who asks for the change. The seller, the check worker and the nightly expiry job may make different steps.`, has: ['SELLER, CHECKER, SYSTEM'] },
      { n: 'ListingEvent', kind: 'record', role: `One outbox row: "listing 55 is now version 4, sold". The indexer and the check worker read these.`, has: ['long listingId', 'int version', 'String type'] },
      { n: 'ListingRepository', kind: 'interface', role: `Reads a listing and saves it only if nobody changed it in between.`, does: ['Optional<Listing> find(long id)', 'boolean updateIfVersion(Listing next, int expectedVersion)'] },
      { n: 'Outbox', kind: 'interface', role: `Inserts an event row. It must use the same database connection as the repository, so both are in one transaction.`, does: ['void add(ListingEvent event)'] },
      { n: 'Transactions', kind: 'interface', role: `Runs a piece of work in one database transaction: commit if it returns, roll back if it throws.`, does: ['<T> T inTransaction(Supplier<T> work)'] }
    ],
    patterns: [
      { p: '[[state-machines|State machine]]', where: 'ListingStatus.canMoveTo', why: `"Sold" can never become "live", and only the checker may make a listing live. Writing every allowed arrow in one place turns a forgotten <code>if</code> somewhere into a 409 here. This is what protects the failure "sold and price edit at the same moment".` },
      { p: 'Transactional outbox', where: 'ListingService.move writes the row and the ListingEvent together', why: `The decision "How does the index learn about changes?" picked the outbox. In code, that means the service never calls the search engine or a queue. It writes one more row, and [[outbox]] relay code does the rest.` },
      { p: 'Repository', where: 'ListingRepository with updateIfVersion', why: `The [[concurrency-control|optimistic lock]] (<code>WHERE version = ?</code>) is a database detail, but the service needs its answer. The method name says exactly that promise.` },
      { p: '[[testable-code|Dependency injection]]', where: 'Constructor of ListingService', why: `Tests pass an in-memory repository, a list as the outbox and a transaction runner that just calls the work, and check each rule without PostgreSQL.` }
    ],
    code: { lang: 'Java 21', src: `public enum ListingStatus {
  DRAFT, CHECKING, LIVE, RESERVED, SOLD, REMOVED, EXPIRED;

  /** The only allowed steps. Anything else becomes a 409. */
  public boolean canMoveTo(ListingStatus next, Actor by) {
    return switch (this) {
      case DRAFT    -> by == Actor.SELLER && (next == CHECKING || next == REMOVED);
      case CHECKING -> by == Actor.CHECKER && (next == LIVE || next == REMOVED);
      case LIVE     -> (by == Actor.SELLER && (next == RESERVED || next == SOLD || next == REMOVED))
                    || (by == Actor.CHECKER && next == REMOVED)     // a report confirmed by a person
                    || (by == Actor.SYSTEM && next == EXPIRED);     // the nightly job after 30 days
      case RESERVED -> by == Actor.SELLER && (next == LIVE || next == SOLD || next == REMOVED);
      case SOLD, REMOVED, EXPIRED -> false;                         // final: never back
    };
  }
  public boolean searchable() { return this == LIVE; }
}

public record Listing(long id, long sellerId, String title, BigDecimal price,
                      double publicLat, double publicLng, ListingStatus status, int version) {
  public Listing withStatus(ListingStatus s) {
    return new Listing(id, sellerId, title, price, publicLat, publicLng, s, version + 1);
  }
}

public final class ListingService {
  private final ListingRepository repo;
  private final Outbox outbox;
  private final Transactions tx;

  public ListingService(ListingRepository repo, Outbox outbox, Transactions tx) {
    this.repo = repo; this.outbox = outbox; this.tx = tx;
  }

  /** The seller taps submit, reserved, sold or remove. expectedVersion is what their screen showed. */
  public Listing changeStatus(long listingId, long callerId, ListingStatus to, int expectedVersion) {
    return tx.inTransaction(() -> {
      Listing current = repo.find(listingId).orElseThrow(() -> new NotFoundException(listingId));
      if (current.sellerId() != callerId) throw new ForbiddenException(listingId);
      if (current.version() != expectedVersion) throw new ConflictException("changed meanwhile, reload");
      return move(current, to, Actor.SELLER);
    });
  }

  /** Called by the check worker. Messages may come twice or late, so repeating must be harmless. */
  public void applyVerdict(long listingId, int checkedVersion, boolean approved) {
    tx.inTransaction(() -> {
      Listing current = repo.find(listingId).orElse(null);
      if (current == null || current.status() != ListingStatus.CHECKING
          || current.version() != checkedVersion) return null;     // done already, or edited since
      move(current, approved ? ListingStatus.LIVE : ListingStatus.REMOVED, Actor.CHECKER);
      return null;
    });
  }

  private Listing move(Listing current, ListingStatus to, Actor by) {
    if (!current.status().canMoveTo(to, by))
      throw new ConflictException(current.status() + " -> " + to + " is not allowed");
    Listing next = current.withStatus(to);                          // version + 1
    if (!repo.updateIfVersion(next, current.version()))            // UPDATE ... WHERE id = ? AND version = ?
      throw new ConflictException("changed meanwhile, reload");    // another request won the race
    String type = switch (to) {
      case CHECKING -> "submitted";
      case SOLD -> "sold";
      case REMOVED, EXPIRED -> "removed";
      default -> "changed";
    };
    outbox.add(new ListingEvent(next.id(), next.version(), type)); // same transaction as the update
    return next;
  }
}

public final class ConflictException extends RuntimeException {   // the controller answers 409
  public ConflictException(String message) { super(message); }
}` },
    conc: `<p>The service object has only <code>final</code> fields and no changing state, so many request threads can share it. <code>Listing</code> is a record and is never changed in place.</p><p>The real shared state is the row in PostgreSQL, and two machines can change it at once: the phone says "sold" while the laptop saves a new price. Both read version 3. The first <code>UPDATE ... WHERE version = 3</code> sets version 4. The second one waits for the row lock, then finds version 4, matches zero rows and gets a 409. No Java lock could do this, because the two requests may run on different servers.</p><p>Atomicity between the row and its event is also the database's job: the outbox insert is in the same transaction. Messages from the outbox may be delivered twice, which is why <code>applyVerdict</code> checks the state and the version and does nothing when they no longer match.</p>`,
    extend: `<p>A new state, such as "paused while the seller is on holiday", is one enum value and a few arrows in <code>canMoveTo</code>. A test that walks every pair of states tells you at once what you allowed. New readers of changes, such as the saved-search matcher in the twists, subscribe to the stream and need no change here: the service is closed for modification and the system is open for extension, as in [[solid]].</p><p>What we did not build: one class per state (the classic State pattern with <code>LiveState</code>, <code>SoldState</code> and so on). The states have no behaviour of their own beyond the allowed steps, so an enum with a switch is shorter and easier to review. If each state later gets real behaviour, for example different prices or deadlines, split it then.</p>`,
    test: `<p>Test the enum alone with a table: for every state, every target and every actor, assert the expected answer. That is 7 × 7 × 3 cases, and it documents the diagram.</p><p>For <code>ListingService</code>, use an in-memory repository whose <code>updateIfVersion</code> compares versions, a list as the outbox, and a transaction runner that just calls the work. One behaviour per test: a stranger gets <code>ForbiddenException</code>; an old version gets a conflict; "sold" writes exactly one event with type "sold" and version 4; a second identical verdict writes nothing; a rejected move writes no event.</p><p>One integration test against real PostgreSQL: two threads change the same listing at once, and exactly one succeeds. Another forces the outbox insert to fail and checks that the status did not change either.</p>`
  },
  twists: [
    { q: `Now buyers can save a search, such as "bike under 100 euros within 5 km", and get a message when a match appears.`, a: `Go back to <b>Scope</b> and <b>Draw</b>. Search usually runs a query against listings. This runs the other way: each new listing must find the saved searches it matches, perhaps among 50 million. A new part appears: an index of saved searches, keyed by map cell and category, so a bike in one cell checks only the few thousand searches for that cell. A matcher worker reads the same change stream as the indexer, only for listings that just became live, and sends matches to the notification system. Limit it to a few messages per person a day. The outbox, the checks and the search engine stay as they are.` },
    { q: `Now there are 2 billion searches a day, ten times more, and most are "newest near me" without words.`, a: `Go back to <b>Size</b>. Peak becomes about 70,000 searches a second and 1.4 million small pictures a second. The search engine needs more copies of each part, and the cache of id lists by map cell for 30 seconds becomes the main path, not an extra. The weak point moves: "check at the end" now means 70,000 status lookups of 30 ids each on the listings database. So a new part appears, a status cache fed by the same change stream. Sold items drop out of it within seconds. The outbox, one write to the database, and public locations all stay. See [[caching]].` },
    { q: `Now the marketplace opens in 30 countries with 25 languages.`, a: `Go back to <b>Go deep</b>, to the search section. Words now need rules per language: "Fahrräder" must find "Fahrrad", and synonyms differ in every language. So each listing is indexed with the analyser for its language. The earlier advice "do not split by city" partly flips. Buyers rarely search across a border, so it makes sense to put one index per group of countries, in a region near those users, and keep the hash split inside it. Scam rules and text models must be trained per language. Prices get a currency per country. The outbox, photos through the CDN and the public location stay.` }
  ],
  pitch: `Each listing is a row in PostgreSQL, which is the source of truth. Photos go from the phone straight to object storage with signed addresses and come back through a CDN. When a seller submits, the state becomes "checking", and a worker makes small pictures, removes hidden data and looks for scams. Clear cases go live in seconds, and doubtful ones go to people. Every change writes an outbox row in the same transaction, and an indexer carries it to a search engine that combines words, price, distance and age. Search is always a few seconds behind, so before showing 20 results we check their current state by id. For chat we use the messenger that exists and store only which listing it is about. The public location is the middle of a map cell, fixed once, so nobody can calculate an address. The biggest risks are fraud and index delay, not traffic: we get only about 23 new listings a second.`,
  asks: [
    { q: `How long can a sold item still appear in search?`, a: `In the index, normally two or three seconds, and longer if something is stuck. On the screen, almost never, because we check the state of the results by id just before we show them. If the user already has the page open, they find out when they tap on it.` },
    { q: `Why not let the index be the only place for listings?`, a: `A search engine is built for finding, not for being right. It has no real transactions, changes become visible with a delay, and I want to be able to delete it and build a better one. That is only possible if the truth is somewhere else.` },
    { q: `How do you rank?`, a: `I start simply: text match, reduced by distance and by age. Then I look at what people do. A message to the seller is a much better sign than a click. When there is enough data, I let a model reorder the top few hundred. I also make sure that new listings get seen at all, or they would never collect any signals.` },
    { q: `What if your scam detection blocks honest people?`, a: `It will. So I measure it: take a sample of blocked listings and let people judge them. There is a way to object, and a person decides. For cheap items I would be more relaxed, and for flats and cars more strict, because the damage is so different.` },
    { q: `Do you need to shard the database?`, a: `Not at this size. 60 million live rows and 23 writes a second fit on one server with a standby and read replicas. Old listings move to an archive after some months. If I had to split, I would use the seller id, since "my listings" is the main query that is not a search.` },
    { q: `How would you add payment later?`, a: `Then each item needs a real reservation with a time limit, a payment that cannot be taken twice, and a way to handle disputes. I would build it as a separate service with its own states and leave the listing almost as it is. It is a big step, closer to an online shop than to a notice board.` },
    { q: `What do you watch in production?`, a: `The age of the oldest change that is not yet in the index, the time from "submit" to "live", the share of searches without results, the number of "already sold" answers when people try to write, and reports per thousand listings. The last two show the pain of users directly.` }
  ],
  quiz: [
    { q: `The app saves "sold" in the database and crashes before it updates the search engine. Which design survives this?`, o: ['Writing to the search engine first', 'Trying both writes twice', 'An outbox row in the same transaction', 'A longer timeout'], a: 2, why: `The row and the announcement are saved together or not at all. The worker then delivers the change later, however often the app crashes.` },
    { q: `Why check the state of 30 ids after the search has already answered?`, o: ['The index may be some seconds behind', 'The index cannot filter', 'To calculate the distance', 'To load the photos'], a: 0, why: `The index is a late copy. One cheap read by primary key hides the delay from the user.` },
    { q: `You add a new random offset to the location on every request. What can an attacker do?`, o: ['Nothing', 'Only find the city', 'Change the listing', 'Ask many times and take the average'], a: 3, why: `Random errors cancel each other out. A position that is moved once and then stays the same gives nothing to average.` },
    { q: `Why does the check worker create new pictures and not just copy the uploaded file?`, o: ['To add a logo', 'To remove hidden data such as GPS, and to reject fake files', 'Because storage is slow', 'To make the photos larger'], a: 1, why: `The original may contain the seller's exact position. Decoding and drawing it again keeps only the picture.` },
    { q: `A seller saves a listing and does not see it in "my listings". What was probably done wrong?`, o: ['The photos are too big', 'The CDN is down', 'That page reads from the search index', 'The price is missing'], a: 2, why: `A person expects to see their own change at once. Read it from the database, and leave the index for other people's searches.` },
    { q: `Which number should decide how the photos are delivered?`, o: ['23 new listings a second', 'Nearly 140,000 pictures a second', '60 million listings', '20 km radius'], a: 1, why: `No application server should carry that load. It points directly to object storage with a CDN in front.` }
  ],
  recap: [`Write to one place. Let an outbox carry the change to all copies.`, `A search index is a late copy. Check the truth just before it matters.`, `Show people their own changes from the source of truth.`, `Large files go directly between the phone and storage, never through your servers.`, `Do not send what must stay secret. Hiding it in the app protects nobody.`, `Content from strangers needs a "being checked" state from the first version.`, `Use what exists. Say clearly which parts you do not build.`],
  sources: [
    { t: 'Meta Engineering: Facebook Marketplace and AI', u: 'https://engineering.fb.com/2018/10/02/ml-applications/under-the-hood-facebook-marketplace-powered-by-artificial-intelligence/' },
    { t: 'Meta: how Marketplace ranks listings', u: 'https://transparency.meta.com/features/explaining-ranking/fb-marketplace/' },
    { t: 'Elastic: near real-time search', u: 'https://www.elastic.co/docs/manage-data/data-store/near-real-time-search' },
    { t: 'Elastic: geo-distance query', u: 'https://www.elastic.co/docs/reference/query-languages/query-dsl/query-dsl-geo-distance-query' },
    { t: 'Cisco Talos: online marketplace scams', u: 'https://blog.talosintelligence.com/online-marketplace-scams/' }
  ]
});
