/* The list of everything in the course. Question text lives in data/q/<id>.js, concept text in data/concepts-*.js */
window.SD = {
  content: {}, concepts: {}, tales: {},
  q(o) { this.content[o.id] = o; },
  t(o) { this.tales[o.id] = o; },
  c(o) { this.concepts[o.id] = o; },
  levels: ['', 'Warm-up', 'Core', 'Hard', 'Expert'],
  lines: [
    { id: 'start', name: 'First principles', color: '#e6261f', on: '#fff', about: 'Small systems where you can see every moving part. Do these first, in order.' },
    { id: 'code', name: 'Code-level design', color: '#3d5a80', on: '#fff', about: 'Classes, data structures and libraries inside one program. The closest to your everyday work, and asked as "low-level design".' },
    { id: 'blocks', name: 'Building blocks', color: '#0a5cff', on: '#fff', about: 'The caches, queues, stores and gateways that every larger design is assembled from.' },
    { id: 'social', name: 'Social and real time', color: '#e0408a', on: '#fff', about: 'Feeds, chat, likes and live updates. The theme is fan-out: one action, many readers.' },
    { id: 'files', name: 'Files, media and documents', color: '#00989f', on: '#fff', about: 'Moving and storing big bytes, and letting several people change the same thing.' },
    { id: 'money', name: 'Commerce and money', color: '#ffb400', on: '#141414', about: 'Where being wrong costs real money. The theme is correctness under concurrency.' },
    { id: 'world', name: 'Places and time', color: '#00a05a', on: '#fff', about: 'Maps, rides, parking and calendars. The theme is indexing space and time.' },
    { id: 'data', name: 'Search, data and ranking', color: '#8347e0', on: '#fff', about: 'Huge inputs, small useful answers. The theme is precomputation and approximation.' },
    { id: 'ops', name: 'Platform and operations', color: '#a0602f', on: '#fff', about: 'The systems that keep other systems alive, and the ones senior engineers worry about most.' }
  ],
  cgroups: [
    ['basics', 'Foundations'], ['network', 'Getting requests in'], ['data', 'Storing data'], ['cache', 'Caching'],
    ['async', 'Working asynchronously'], ['dist', 'Many machines agreeing'], ['reliab', 'Staying up'], ['arch', 'Security and structure'], ['code', 'Code-level design (LLD)'], ['special', 'Special-purpose tools']
  ],
  /* id, title, group */
  clist: [
    ['client-server', 'Client, server, database', 'basics'], ['http-apis', 'HTTP and API styles', 'basics'], ['latency-throughput', 'Latency and throughput', 'basics'],
    ['estimation', 'Back-of-envelope estimation', 'basics'], ['scaling', 'Vertical and horizontal scaling', 'basics'], ['stateless', 'Stateless services', 'basics'],
    ['tcp-udp', 'TCP, UDP and HTTP versions', 'basics'],
    ['dns-cdn', 'DNS and CDNs', 'network'], ['load-balancing', 'Load balancing', 'network'], ['gateway', 'Reverse proxies and API gateways', 'network'], ['realtime', 'Polling, SSE and WebSockets', 'network'], ['service-discovery', 'Service discovery', 'network'],
    ['sql-nosql', 'SQL and NoSQL', 'data'], ['indexing', 'Database indexes', 'data'], ['transactions', 'Transactions and ACID', 'data'], ['concurrency-control', 'Isolation and locking', 'data'],
    ['replication', 'Replication', 'data'], ['sharding', 'Sharding and hot keys', 'data'], ['storage-engines', 'B-trees and LSM trees', 'data'], ['blob-storage', 'Object storage', 'data'], ['denormalization', 'Normalising and denormalising', 'data'], ['federation', 'Federation: a database per feature', 'data'],
    ['caching', 'Caching', 'cache'], ['cache-invalidation', 'Cache invalidation and stampedes', 'cache'], ['eviction', 'Eviction policies', 'cache'], ['cache-patterns', 'Cache read and write patterns', 'cache'],
    ['message-queues', 'Message queues', 'async'], ['streams', 'Event logs and streams', 'async'], ['outbox', 'Dual writes and the outbox', 'async'], ['batch-stream', 'Batch and stream processing', 'async'], ['backpressure', 'Backpressure', 'async'],
    ['consistency', 'CAP and consistency models', 'dist'], ['consensus', 'Consensus and leader election', 'dist'], ['quorum', 'Quorums', 'dist'], ['consistent-hashing', 'Consistent hashing', 'dist'], ['idempotency', 'Idempotency', 'dist'],
    ['delivery-semantics', 'At-least-once and exactly-once', 'dist'], ['saga', 'Sagas and two-phase commit', 'dist'], ['distributed-locks', 'Distributed locks and leases', 'dist'], ['clocks', 'Clocks and ordering', 'dist'], ['heartbeats', 'Heartbeats and gossip', 'dist'],
    ['availability', 'Availability and SLOs', 'reliab'], ['failover', 'Failover: active-passive and active-active', 'reliab'], ['retries', 'Timeouts, retries and backoff', 'reliab'], ['circuit-breaker', 'Circuit breakers and bulkheads', 'reliab'], ['rate-limiting', 'Rate limiting', 'reliab'], ['observability', 'Logs, metrics and traces', 'reliab'], ['deployment', 'Safe deployments', 'reliab'],
    ['authn-authz', 'Authentication and authorisation', 'arch'], ['encryption', 'Encryption and secrets', 'arch'], ['web-security', 'Web security basics', 'arch'], ['microservices', 'Monoliths and microservices', 'arch'], ['cqrs', 'CQRS and event sourcing', 'arch'],
    ['oop', 'Classes, objects and interfaces', 'code'], ['solid', 'SOLID principles', 'code'], ['composition', 'Composition over inheritance', 'code'], ['class-diagrams', 'Class diagrams and relationships', 'code'],
    ['creational-patterns', 'Creational patterns', 'code'], ['structural-patterns', 'Structural patterns', 'code'], ['behavioural-patterns', 'Behavioural patterns', 'code'], ['state-machines', 'State machines in code', 'code'],
    ['thread-safety', 'Thread safety in code', 'code'], ['error-handling', 'Errors, exceptions and resources', 'code'], ['testable-code', 'Testable code and dependency injection', 'code'], ['interface-design', 'Designing a good interface', 'code'],
    ['probabilistic', 'Bloom filters and sketches', 'special'],
 ['geo-index', 'Geospatial indexes', 'special'], ['fanout', 'Fan-out on write and read', 'special'], ['inverted-index', 'Inverted indexes', 'special']
  ],
  companies: {
    B1: 'Google, Facebook, Amazon, eBay, Datadog, Atlassian', B2: 'Amazon, Microsoft, Wise, Confluent', B3: 'Apple, Google, Canva, Avalara, Rubrik, OpenDoor', B4: 'LinkedIn, Facebook, Twitter',
    B5: 'Amazon, Atlassian, Uber, Patreon, Microsoft, Stripe, Headway, Reputation.com, Pinterest', B6: 'Google, Datadog, Amazon, eBay, LinkedIn', B7: 'Google, LinkedIn', B8: 'Amazon, Apple, Instacart', B9: 'Microsoft, Facebook, Qualtrics, Google',
    B10: 'Google, Microsoft', B11: 'Amazon, Bloomberg, Facebook, Pinterest', B12: 'Dropbox, Facebook, Google, Amazon, Microsoft, OCI', B13: 'Google, Amazon, Microsoft, Doordash, Netflix, Atlassian', B14: 'Google, Pinterest, OCI, Stubhub, Amazon, Airbnb, Instacart',
    B15: 'Uber, Lyft', B16: 'Some FAANG', B17: 'Uber, some FAANG', B18: 'Amazon, Square, Booking.com', B19: 'Affirm, some FAANG', B20: 'Facebook, Bloomberg, Coinbase, Swyftx, Trade Republic', B21: 'ADP, some FAANG',
    B22: 'Stripe, Paytm, Paypal, Databricks, Capital One', B23: 'Facebook, Amazon, Twitter', B24: 'Netflix', B25: 'Google, Visa, Gusto', B26: 'Amazon, Chime, Facebook, Hubspot, Uber, Klaviyo', B27: 'Google, Flipkart, Notion, Amazon',
    B28: 'Facebook, Roblox', B29: 'Uber, Lacework, Amazon, Google', B30: 'Facebook, Uber, Google, Microsoft', B31: 'Uber, Amazon', B32: 'Google, Deliveroo', B33: 'Facebook', B34: 'Google, Bloomberg, Amazon', B35: 'Google, Doordash, Amazon, Uber, Facebook',
    B36: 'Uber', B37: 'Google, Capital One, Revolut', B38: 'Facebook', B39: 'Booking.com', B40: 'Facebook, Coinbase', B41: 'Google, OCI', B42: 'Facebook, Lyft', B43: 'Google, Atlassian, Twitch', B44: 'Some FAANG', B45: 'Facebook, Google, Amazon, Pinterest'
  },
  /* id, title, one-line plain description, level, minutes, refs (A = first list, B = second list, + = added), concepts */
  list: {
    start: [
      ['scale-an-app', 'Grow a to-do app from 1 to 1 million users', 'Start with one server and add a piece only when something breaks.', 1, 35, '+', 'client-server scaling stateless load-balancing caching replication dns-cdn message-queues'],
      ['url-shortener', 'URL shortener (Bit.ly)', 'Turn a long link into a short one, and redirect people fast.', 1, 40, 'A1', 'estimation http-apis caching indexing sharding load-balancing stateless'],
      ['pastebin', 'Pastebin', 'Store a block of text and share it by link.', 1, 30, '+', 'blob-storage caching dns-cdn sql-nosql estimation'],
      ['unique-id', 'Unique ID generator', 'Give every row in a big system its own number without a central counter.', 2, 30, '+', 'clocks sharding consensus indexing'],
      ['bulk-import', 'Bulk CSV import and report export', 'Handle slow work that would time out in a web request.', 2, 35, '+', 'message-queues idempotency blob-storage backpressure retries'],
      ['zero-downtime-migration', 'Change a live database without downtime', 'Rename, split or move a table while customers are using it.', 2, 35, '+', 'deployment replication outbox transactions idempotency']
    ],
    code: [
      ['hash-map', 'Hash map, in code', 'Build the data structure that sits under every cache and index.', 1, 30, '+', 'consistent-hashing eviction concurrency-control'],
      ['lru-cache', 'LRU cache, in code', 'Build the small class that sits inside every cache.', 1, 25, '+', 'eviction caching concurrency-control'],
      ['parking-lot', 'Parking lot, in code', 'Model spots, vehicles, tickets and payment as classes.', 1, 30, '+', 'concurrency-control transactions idempotency'],
      ['elevator', 'Elevator system, in code', 'Decide which lift answers which call, and model what each lift is doing.', 2, 35, '+', 'concurrency-control backpressure'],
      ['file-downloader', 'File downloader library', 'A library other developers trust to fetch files reliably.', 2, 35, 'B33', 'http-apis retries concurrency-control caching'],
      ['di-framework', 'Dependency injection framework', 'Build a tiny Spring: create objects and wire them together.', 2, 35, 'B21', 'microservices concurrency-control']
    ],
    blocks: [
      ['rate-limiter', 'Rate limiter', 'Stop one caller from using up everyone else\'s share.', 2, 40, 'A11 B5', 'rate-limiting distributed-locks caching gateway availability'],
      ['api-gateway', 'Rate-limited API gateway', 'One front door that checks, limits and routes every API call.', 3, 45, 'A14', 'gateway rate-limiting authn-authz circuit-breaker consistency'],
      ['key-value-store', 'Key-value store', 'A giant dictionary spread over many machines.', 3, 50, 'B3', 'consistent-hashing replication quorum storage-engines heartbeats consistency'],
      ['distributed-cache', 'Distributed cache (Redis)', 'Keep hot data in memory across a group of servers.', 3, 45, 'A2', 'caching eviction consistent-hashing replication cache-invalidation consistency'],
      ['message-queue', 'Distributed queue (RabbitMQ)', 'Hand work from one service to another without losing it.', 3, 45, 'B8', 'message-queues delivery-semantics retries backpressure replication'],
      ['stream-platform', 'Event streaming platform (Kafka)', 'An append-only log that many services read at their own pace.', 4, 55, 'B2', 'streams replication consensus delivery-semantics backpressure storage-engines'],
      ['job-scheduler', 'Job scheduler', 'Run millions of jobs at the right time, once each.', 3, 45, 'B13', 'distributed-locks idempotency message-queues heartbeats sharding'],
      ['external-sort', 'Sort data that does not fit in memory', 'Sort terabytes with machines that hold gigabytes.', 3, 35, 'B10', 'batch-stream sharding storage-engines latency-throughput'],
      ['login-system', 'Login and authentication', 'Prove who a user is, and keep proving it safely.', 2, 45, 'B25', 'authn-authz encryption stateless rate-limiting caching']
    ],
    social: [
      ['social-feed', 'Social network and news feed (Facebook)', 'Show each person fresh posts from everyone they follow.', 3, 55, 'A5', 'fanout caching sharding message-queues denormalization consistency'],
      ['photo-sharing', 'Photo sharing (Flickr, Google Photos)', 'Upload, process, store and browse billions of photos.', 2, 45, 'B35', 'blob-storage dns-cdn message-queues sharding denormalization'],
      ['chat-app', 'Chat application (WhatsApp)', 'Deliver messages in order, even to a phone that is offline.', 3, 55, 'A12', 'realtime delivery-semantics sharding encryption heartbeats clocks'],
      ['notification-system', 'Notification system', 'Reach people by push, email and SMS without spamming them.', 2, 45, 'A8 B14', 'message-queues retries idempotency rate-limiting circuit-breaker'],
      ['live-comments', 'Live comments', 'Show comments on a live video to millions of viewers at once.', 3, 45, 'B38', 'realtime fanout streams backpressure load-balancing'],
      ['likes-counter', 'Likes with live updates', 'Count likes on a celebrity post without melting one row.', 3, 45, 'B23 B40', 'sharding caching streams realtime idempotency consistency'],
      ['page-viewers', 'People viewing this page now', 'Show "14 people are looking at this" honestly and cheaply.', 2, 30, 'B39', 'heartbeats probabilistic caching realtime'],
      ['nested-comments', 'Nested comments (Reddit)', 'Store and show replies to replies to replies, in a sensible order.', 2, 35, '+', 'sql-nosql indexing denormalization caching'],
      ['social-graph', 'Social graph: people you may know (LinkedIn)', 'Find how two people are connected, and suggest new connections.', 3, 45, '+', 'sharding caching batch-stream denormalization']
    ],
    files: [
      ['video-streaming', 'Video streaming (Netflix)', 'Turn one uploaded film into smooth playback on any device.', 3, 55, 'A6', 'dns-cdn blob-storage message-queues caching availability'],
      ['file-storage', 'File storage and sync (Dropbox, Drive)', 'Keep the same folder identical on every device.', 3, 50, 'A7 B12', 'blob-storage consistency realtime authn-authz replication'],
      ['collab-docs', 'Collaborative documents (Docs, Notion, Wikipedia)', 'Let several people type in one document at the same time.', 4, 55, 'B27', 'realtime concurrency-control clocks cqrs sharding'],
      ['bittorrent', 'Peer-to-peer file transfer (BitTorrent)', 'Let downloaders share pieces so the server does not carry it all.', 3, 40, 'B43', 'heartbeats consistent-hashing latency-throughput encryption'],
      ['data-migration', 'Move huge data sets to the cloud', 'Copy petabytes, prove nothing was lost, then switch over.', 3, 40, 'B41', 'blob-storage batch-stream idempotency latency-throughput encryption'],
      ['concurrent-streams', 'Limit screens per account (Netflix)', 'Allow two screens at once, and not three.', 2, 30, 'B16', 'distributed-locks heartbeats consistency availability']
    ],
    money: [
      ['ecommerce', 'Online store (Amazon)', 'Browse, basket, pay and track, without selling stock you do not have.', 3, 55, 'A3', 'microservices saga transactions caching outbox idempotency'],
      ['hotel-booking', 'Hotel booking (Booking.com)', 'Sell each room once per night, even when two people click together.', 2, 45, 'B18', 'transactions concurrency-control idempotency caching'],
      ['ticket-booking', 'Event tickets (Ticketmaster)', 'Sell numbered seats to a crowd that arrives in the same second.', 3, 45, '+', 'concurrency-control distributed-locks backpressure realtime caching'],
      ['free-burgers', '6 million free burgers in one hour', 'Give away exactly 6 million coupons during a huge spike.', 3, 40, 'B32', 'sharding backpressure idempotency rate-limiting estimation'],
      ['payment-gateway', 'Payment gateway (Stripe)', 'Take a payment for a shop exactly once, whatever the network does.', 3, 55, 'A10', 'idempotency transactions encryption retries outbox saga'],
      ['card-processing', 'Credit card processing', 'Follow the money from authorisation to settlement to the ledger.', 4, 50, 'B22', 'transactions idempotency encryption batch-stream cqrs'],
      ['stock-exchange', 'Stock exchange matching engine', 'Match buy and sell orders fairly, in order, in microseconds.', 4, 50, '+', 'consensus clocks replication latency-throughput streams'],
      ['wire-transfer', 'Wire transfer API', 'Move money between accounts and never create or lose a cent.', 3, 45, 'B37', 'transactions idempotency saga concurrency-control outbox'],
      ['webhooks', 'Webhook delivery', 'Tell other companies\' servers that something happened, reliably.', 2, 35, '+', 'retries delivery-semantics idempotency circuit-breaker encryption'],
      ['price-alert', 'Price alerts', 'Tell a user the moment a price drops below their target.', 2, 40, 'B20', 'streams indexing idempotency sharding message-queues'],
      ['stock-prices', 'Live stock prices', 'Stream fast-changing prices to screens worldwide.', 3, 45, 'B34', 'realtime streams fanout backpressure latency-throughput'],
      ['marketplace', 'Marketplace inside a social app', 'List second-hand items, search nearby and message the seller.', 2, 45, 'B28', 'geo-index inverted-index blob-storage outbox caching'],
      ['parts-compatibility', 'Does this part fit my car?', 'Answer a fit check for millions of parts and vehicles instantly.', 2, 35, 'B44', 'indexing denormalization caching sql-nosql']
    ],
    world: [
      ['nearby-places', 'Nearby places (Yelp)', 'Find the closest coffee shops to a point on a map.', 2, 40, '+', 'geo-index caching replication sharding'],
      ['ride-sharing', 'Ride sharing (Uber), with rider matching', 'Match a rider to a close driver while everyone is moving.', 3, 55, 'A4 B30', 'geo-index realtime distributed-locks streams sharding'],
      ['eta-location', 'ETA and live location sharing', 'Show where the driver is and when they will arrive.', 3, 45, 'B17', 'realtime geo-index streams caching'],
      ['surge-pricing', 'Surge pricing', 'Raise and lower prices by area as demand changes.', 3, 40, 'B15', 'streams batch-stream geo-index caching'],
      ['smart-parking', 'Smart parking', 'Track free spaces from sensors, and charge correctly.', 2, 40, 'A15', 'concurrency-control message-queues heartbeats idempotency'],
      ['calendar', 'Calendar (Google Calendar)', 'Repeat events, time zones, invitations and reminders.', 3, 45, 'B7', 'indexing clocks message-queues concurrency-control'],
      ['weather-app', 'Weather application', 'Serve forecasts to millions from a slow outside provider.', 1, 35, 'B26', 'caching geo-index circuit-breaker dns-cdn']
    ],
    data: [
      ['typeahead', 'Search suggestions as you type', 'Suggest the right phrase within 100 ms of each key press.', 2, 40, '+', 'caching inverted-index batch-stream sharding'],
      ['web-crawler', 'Web crawler', 'Visit billions of pages politely and never twice by mistake.', 3, 45, '+', 'probabilistic message-queues sharding rate-limiting dns-cdn'],
      ['search-engine', 'Search engine (Google)', 'Find the ten best pages out of billions in under a second.', 4, 60, 'A9', 'inverted-index sharding caching batch-stream replication'],
      ['top-k', 'Top K: trending articles and best sellers', 'Keep a live top ten over five minutes, an hour and a day.', 3, 45, 'B4 B11', 'probabilistic streams batch-stream sharding caching'],
      ['leaderboard', 'Game leaderboard', 'Show a player\'s rank among millions, right after they score.', 2, 35, '+', 'caching sharding indexing streams'],
      ['web-analytics', 'Web analytics (Google Analytics)', 'Collect every click and turn it into a dashboard.', 3, 45, 'B9', 'streams batch-stream storage-engines probabilistic'],
      ['recommendations', 'Content recommendations', 'Pick twenty good videos out of a hundred million.', 4, 50, 'A13', 'batch-stream caching streams latency-throughput'],
      ['ads-system', 'Ads in a social feed', 'Choose, show, count and bill for ads in milliseconds.', 4, 55, 'B45', 'streams idempotency caching inverted-index batch-stream'],
      ['ab-testing', 'A/B testing platform (Optimizely)', 'Put each user in one group, every time, and measure the result.', 3, 40, 'B19', 'consistent-hashing stateless streams batch-stream caching'],
      ['llm-assistant', 'AI assistant over company documents', 'Answer questions with a language model and your own files.', 3, 45, '+', 'realtime caching rate-limiting authn-authz message-queues']
    ],
    ops: [
      ['metrics-system', 'Metrics collection and monitoring (Datadog)', 'Collect numbers from thousands of servers, graph them and alert.', 3, 50, 'B1 B6', 'observability streams storage-engines batch-stream backpressure'],
      ['cluster-health', 'Cluster health monitor', 'Know which machines are sick without crying wolf.', 3, 40, 'B29', 'heartbeats consensus availability observability'],
      ['tracing-system', 'Distributed tracing', 'Follow one request through forty services.', 3, 40, 'B31', 'observability streams storage-engines clocks'],
      ['oncall-escalation', 'On-call escalation (PagerDuty)', 'Wake the right person, and the next one if they do not answer.', 2, 40, 'B36', 'availability idempotency message-queues retries'],
      ['db-control-plane', 'Control plane for a distributed database', 'The system that creates, heals and upgrades database clusters.', 4, 50, 'B24', 'consensus heartbeats replication deployment idempotency'],
      ['fleet-coordination', 'Coordinate 10,000 worker machines', 'The "botnet" interview question, reframed as a legal managed fleet.', 3, 40, 'B42', 'heartbeats consistent-hashing sharding authn-authz probabilistic'],
      ['online-judge',
 'Online code judge (LeetCode)', 'Run strangers\' code safely and grade it fast.', 3, 40, '+', 'message-queues encryption backpressure caching']
    ]
  }
};
SD.qs = []; SD.byId = {};
for (const l of SD.lines) for (const r of SD.list[l.id]) {
  const [id, title, about, level, mins, refs, concepts] = r;
  const q = { id, title, about, level, mins, refs: refs.split(' '), concepts: concepts.split(' '), line: l };
  q.asked = [...new Set(q.refs.flatMap(x => (SD.companies[x] || '').split(', ')).filter(Boolean))];
  SD.qs.push(q); SD.byId[id] = q;
}
SD.cmeta = {}; for (const [id, title, group] of SD.clist) SD.cmeta[id] = { id, title, group };
