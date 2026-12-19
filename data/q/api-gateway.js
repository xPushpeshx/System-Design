SD.q({
  id: 'api-gateway',
  story: `Think of the reception desk in a large office building shared by many companies. Reception checks your badge, tells you which floor to go to, and refuses someone who has already used up the visitor passes their company paid for. The building has three entrances, each with its own desk. If every desk gave out the full number of passes, a company could use three times what it paid for. If the desks had to phone each other for every visitor, there would be a queue into the street.`,
  core: `A [[q:rate-limiter|rate limiter]] protects one API in one place. A gateway is a product that many paying customers share, in several data centres. The hard parts are: keeping <b>one customer from hurting the others</b>, honouring <b>one monthly quota across regions</b> that are 80 milliseconds apart, and adding almost no delay or risk, because <b>every</b> call to every service passes through this one door.`,
  clarify: [
    { q: `Who are the callers?`, a: `10,000 business customers. We call each one a tenant. Each has its own keys and plan.`, why: `Limits belong to the tenant, not to a person or an IP address. Fairness between tenants becomes a main requirement.` },
    { q: `What exactly is limited?`, a: `Two things: requests per second, and total requests per month.`, why: `They look alike but are different problems. The first protects machines and may be rough. The second is in a contract, so it must be counted carefully and stored safely.` },
    { q: `How many data centres, and can one tenant use several at once?`, a: `Three regions, all active. A tenant with users worldwide uses all of them.`, why: `If each used one region only, we could count locally and be done. This answer creates the quota sharing problem.` },
    { q: `How bad is it if a tenant goes slightly over the monthly quota?`, a: `One per cent over is acceptable. Wrongly blocking a paying customer is worse.`, why: `It lets a region keep working when it cannot reach the others. See [[consistency]].` },
    { q: `How do callers prove who they are?`, a: `An API key for servers, and a signed token (JWT) for apps acting for a user.`, why: `A signed token can be checked without a database call. A key needs a lookup, which we must cache.` },
    { q: `Does the gateway contain business rules, such as "only managers may refund"?`, a: `No. It checks who you are and whether your plan includes this API. The services decide the rest.`, why: `If business rules move into the gateway, every team must change the gateway for every feature, and it becomes the slowest place in the company.` },
    { q: `How quickly must a disabled key stop working?`, a: `Within one minute.`, why: `This tells us how long a gateway may remember that a key is valid.` }
  ],
  fr: [`Send each request to the right internal service, based on path and version.`, `Identify the tenant and reject invalid or disabled keys.`, `Enforce requests per second per tenant, and a monthly quota shared by all regions.`, `Keep tenants fair to each other when a service is overloaded.`, `Stop abusive traffic before it costs us real work.`, `Record usage per tenant for billing and for the customer's dashboard.`],
  out: [`Detailed permissions inside each service`, `Combining several service answers into one`, `Invoices and payments`, `How a single token bucket works: see [[q:rate-limiter|rate limiter]]`],
  nfr: [
    { k: 'Added delay', v: 'Under 10 ms for 99% of requests', why: 'So no request may wait for a call to another continent, which takes about 80 ms or more.' },
    { k: 'Availability', v: '99.99%', why: 'If the gateway is down, every product is down, even if all services are healthy. That allows about 52 minutes a year.' },
    { k: 'Quota accuracy', v: 'At most 1% over the monthly quota', why: 'Close enough for a contract, loose enough to survive a broken link between regions.' },
    { k: 'Isolation', v: 'One tenant can never use more than its share of a busy service', why: 'In a shared system, the loudest customer otherwise decides how good the service is for all the others.' },
    { k: 'Key removal', v: 'Active everywhere in 60 seconds', why: 'A leaked key is being used by a stranger until it stops working.' }
  ],
  est: {
    inputs: [
      { k: 'tenants', l: 'Tenants', v: 10000, min: 10, max: 1e6 },
      { k: 'per', l: 'Requests per tenant per month', v: 5e7, min: 1e4, max: 1e9 },
      { k: 'regions', l: 'Regions', v: 3, min: 2, max: 10 },
      { k: 'cap', l: 'Requests per second one gateway server handles', v: 10000, min: 500, max: 100000 },
      { k: 'block', l: 'Quota block size, in requests', v: 10000, min: 100, max: 1e6 },
      { k: 'cfg', l: 'Settings per tenant', v: 10000, min: 500, max: 1e6, u: 'B' }
    ],
    rows: [
      { l: 'Requests per second, average', f: v => v.tenants * v.per / 2.6e6, n: 'A month is about 2.6 million seconds.' },
      { l: 'Requests per second, at peak', f: v => v.tenants * v.per / 2.6e6 * 3, n: 'Three times the average.' },
      { l: 'Gateway servers, all regions', f: v => Math.ceil(v.tenants * v.per / 2.6e6 * 3 / (v.regions - 1) / v.cap) * v.regions, n: 'Enough that the other regions can carry the full peak if one region is lost.' },
      { l: 'Memory for all tenant settings', f: v => v.tenants * v.cfg, u: 'B', n: 'Small enough to keep a full copy in every gateway server.' },
      { l: 'Global quota calls per second, one per request', f: v => v.tenants * v.per / 2.6e6 * 3, n: 'The simple design. Each call may also cross an ocean.' },
      { l: 'Global quota calls per second, in blocks', f: v => v.tenants * v.per / 2.6e6 * 3 / v.block, n: 'Regions take a block of requests at a time and spend it locally.' }
    ],
    so: `At the default numbers we handle about 190,000 requests a second on average and 580,000 at peak, with about 87 gateway servers. Two rows decide the design. <b>All tenant settings fit in about 100 MB</b>, so every server can keep them and needs no lookup for most decisions. And taking quota in blocks of 10,000 turns 580,000 global calls a second into about 58. One ordinary database can do that.`
  },
  api: [
    { sig: `GET https://api.example.com/orders/v2/items\nAuthorization: Bearer <key or token>\n-> 200 ...\nX-Quota-Remaining: 8120344`, d: `A normal call. The gateway finds the route for <code>/orders/v2</code>, removes the key, and adds a trusted header such as <code>X-Tenant-Id: 881</code> for the internal service. It must delete any <code>X-Tenant-Id</code> the caller sent.` },
    { sig: `-> 401 { "error": "invalid_key" }\n-> 403 { "error": "api_not_in_plan" }\n-> 429 { "error": "too_fast" }        Retry-After: 2\n-> 429 { "error": "quota_used_up" }   resets 1 July`, d: `Different problems need different answers. Someone who is too fast should wait two seconds. Someone with no quota left must change the plan. Give each its own error code.` },
    { sig: `POST /internal/quota/take\n{ "tenant": 881, "region": "eu", "requestId": "eu-77123", "want": 10000 }\n-> 200 { "granted": 10000, "validUntil": "12:05:00" }`, d: `A region asks the quota service for a block. <code>requestId</code> makes a retry safe: if the answer got lost, the same id returns the same block. See [[idempotency]].` },
    { sig: `PUT /admin/routes/orders-v2\n{ "path": "/orders/v2/*", "target": "orders-service", "timeoutMs": 2000, "maxInFlightPerTenant": 50 }`, d: `Teams register their own routes. The change is checked, stored with a version number, then sent to a few gateways before all of them.` }
  ],
  data: [
    { t: 'tenants and api_keys', store: 'PostgreSQL, copied to every gateway', cols: [['key_hash', 'text, primary key', 'SHA-256 of the key. We never store the key itself'], ['tenant_id', 'bigint'], ['plan', 'text'], ['enabled', 'boolean'], ['rate_per_second', 'int'], ['weight', 'int', 'Share of a busy service']], why: `If this table leaks, hashes are useless to a thief. A fast hash is acceptable here because the keys are long and random. Passwords are different: they need a slow hash.` },
    { t: 'quotas', store: 'PostgreSQL, in one home region per tenant', cols: [['tenant_id, month', 'primary key'], ['monthly_limit', 'bigint'], ['handed_out', 'bigint', 'Total of all blocks given, minus those returned']], why: `One row per tenant and month is the single truth. It must be durable, because it is part of a contract.` },
    { t: 'quota_blocks', store: 'Same database', cols: [['request_id', 'text, primary key', 'Makes retries safe'], ['tenant_id', 'bigint'], ['region', 'text'], ['size', 'int'], ['valid_until', 'timestamp'], ['returned', 'int, null']], why: `Remembers who holds what, so unused requests can come back to the pool.` },
    { t: '{tenant}:rate and {tenant}:block', store: 'Redis in each region', cols: [['tokens, ts', 'numbers', 'For requests per second'], ['left', 'number', 'What remains of the current block']], why: `The part in braces puts both keys of a tenant on the same Redis machine, so one script can check both in one step.` },
    { t: 'usage events', store: 'Event stream, then a warehouse', cols: [['tenant_id, route, minute', 'key'], ['server_id', 'text'], ['requests, errors, bytes', 'numbers']], why: `Invoices come from these records and not from the limiter's counters. The counters may be rough. The bill may not.` }
  ],
  evolve: [
    { n: 'Every service does its own checks', how: `Each team adds key checks and limits to its own code.`, breaks: `Twenty services have twenty slightly different versions. One team forgets to check disabled keys. Nobody can say how much a tenant uses in total.` },
    { n: 'One gateway in front, one region', how: `A group of identical servers checks the key, applies the limit with a shared Redis, and forwards the request. Services only accept traffic from the gateway.`, breaks: `Each request asks the database about the key. Customers in other continents wait 200 ms. If the region fails, everything fails.` },
    { n: 'Three regions, each with a full copy of the settings', how: `A config service sends keys, plans and routes to every gateway. Decisions use local memory. Each region has its own Redis for limits.`, breaks: `Each region counts only what it sees. A tenant with 10 million requests a month can now use 30 million, 10 in each region. This is what really happens when gateways do not share counts.` },
    { n: 'Share the quota in blocks', how: `One quota service owns the monthly number. A region takes 10,000 requests at a time, spends them locally, and asks for the next block in the background before the first one is empty.`, breaks: `The totals are right. But if 200 tenants are each within their limits at the same time, a service can still be overloaded, and the biggest tenant gets nearly all of it.` },
    { n: 'Fair shares when things are busy', how: `Limit how many requests each tenant may have <em>in progress</em> per service. When a service is struggling, reject the tenants who are above their fair share first.`, breaks: `Good for most companies. After that, give the largest tenants their own gateway group, so that a problem with one cannot touch the rest.` }
  ],
  diagram: {
    nodes: [
      { id: 'app', l: 'Tenant\'s system', kind: 'client', c: 0, r: 2, d: `A customer's server or app that calls our APIs with a key.`, x: `Only that tenant is affected.` },
      { id: 'edge', l: 'Edge: routing and\nflood filter', kind: 'lb', c: 1, r: 2, d: `Sends the caller to the nearest healthy region and drops obvious floods before they reach us.`, x: `This is usually a provider with many locations. If it fails completely, we are unreachable, so keep a tested way to bypass it.` },
      { id: 'gw', l: 'Gateway servers,\nthis region', kind: 'service', c: 2, r: 2, d: `Checks the key, the rate and the quota, then forwards. It keeps all settings in memory and stores nothing important.`, x: `Others take over. If the whole region is gone, the edge sends traffic to the next region, which has spare room for it.` },
      { id: 'redis', l: 'Redis,\nthis region', kind: 'cache', c: 2, r: 1, d: `Shared by the gateways of one region. Holds the rate buckets and what remains of each quota block.`, x: `Gateways use rough limits in memory. The current blocks are lost. We count them as used until usage records correct the number.` },
      { id: 'gwb', l: 'Gateways in\nother regions', kind: 'service', c: 3, r: 0, d: `The same setup on another continent. Takes its own blocks from the same quota.`, x: `Its open blocks count as used until the usage records show how much of them was really spent.` },
      { id: 'quota', l: 'Quota service', kind: 'service', c: 3, r: 1, d: `Hands out blocks. It is the only part that knows the global total, and no customer request waits for it.`, x: `Regions live on the blocks they hold, then on a small overdraft for paying tenants. A short failure is invisible.` },
      { id: 'ledger', l: 'Quota ledger', kind: 'db', c: 4, r: 1, d: `One durable row per tenant and month. A block is given only if the total stays within the limit.`, x: `A standby takes over. No new blocks for about a minute, which the blocks already handed out should cover.` },
      { id: 'svc', l: 'Internal services', kind: 'service', c: 3, r: 2, d: `Orders, search, payments and so on. They trust the tenant id that the gateway adds.`, x: `The gateway opens a circuit breaker for that one service and answers 503 at once. Other services are not affected.` },
      { id: 'cfg', l: 'Config service', kind: 'service', c: 2, r: 3, d: `Stores routes, keys and plans, and sends changes to every gateway with a version number.`, x: `Gateways continue with the last settings they have. Nothing can be changed, including disabling a key, so fix it soon.` },
      { id: 'use', l: 'Usage stream', kind: 'queue', c: 3, r: 3, d: `Receives totals per tenant and minute from every gateway server.`, x: `Gateways hold totals in memory and on local disk for a while. Requests are not slowed down.` },
      { id: 'bill', l: 'Usage and\nbilling data', kind: 'db', c: 4, r: 3, d: `The precise record for invoices and dashboards. It also corrects the ledger once an hour.`, x: `Dashboards stop moving. The stream keeps the records until it returns.` }
    ],
    edges: [['app', 'edge', 'HTTPS'], ['edge', 'gw', 'nearest'], ['gw', 'redis', 'rate, block'], ['gw', 'quota', 'take block', 1], ['gwb', 'quota', 'take block', 1], ['quota', 'ledger', 'add to total'], ['gw', 'svc', 'forward'], ['cfg', 'gw', 'push settings', 1], ['gw', 'use', 'totals', 1], ['use', 'bill', '', 1]],
    flows: [
      { n: 'A normal call', steps: [['app', 'edge', 'The tenant calls /orders/v2/items. The edge picks the nearest region.'], ['edge', 'gw', 'A gateway hashes the key and finds the tenant in its own memory. No database is asked.'], ['gw', 'redis', 'One script checks the rate bucket and takes 1 from the local quota block.'], ['gw', 'svc', 'The gateway adds the tenant id and forwards the request with a 2 second limit.'], ['gw', 'use', 'Later, it reports "tenant 881, 412 requests this minute" in one message.']] },
      { n: 'A block runs low', steps: [['gw', 'redis', 'The script says that only 20% of the block is left. The request itself is served as usual.'], ['gw', 'quota', 'In the background, one gateway asks for another 10,000.'], ['quota', 'ledger', 'The ledger adds 10,000 to the total, but only if it stays within the monthly limit.'], ['gw', 'redis', 'The new block is added. No customer waited for any of this.']] },
      { n: 'A key is leaked', steps: [['cfg', 'gw', 'The tenant disables the key. The config service sends the change to every gateway.'], ['app', 'edge', 'The thief sends a request with the old key.'], ['edge', 'gw', 'The gateway finds the key marked as disabled and answers 401. Nothing behind it was touched.']] }
    ]
  },
  deep: [
    { t: 'One monthly quota, three regions', h: `<p>There are four ways to do this. Know what each one gives up.</p><ul><li><b>Ask a global counter each time.</b> Exact, but each call waits 80 ms or more, and if the link fails, nobody can call anything.</li><li><b>Split it in advance</b>, one third each. It never goes over. But a tenant with all its users in Europe is stopped at a third of what it paid for.</li><li><b>Count locally and tell each other later.</b> Fast, but you only learn about overuse after the delay. At 5,000 requests a second and a 10 second delay, up to 50,000 extra requests get through.</li><li><b>Hand out blocks.</b> The total is reduced <em>before</em> the requests are spent, so it cannot go over while the link works.</li></ul><p>We choose blocks. The weak point is that requests can get stuck: Asia holds 10,000 that it does not need, while Europe has none left. Two rules fix most of it. Blocks expire after five minutes, and the unused part goes back. And blocks become smaller near the end: take 10,000 while there is plenty, and 100 when little is left.</p><p>A region must stop spending an expired block <em>before</em> the quota service gives it to someone else. Clocks differ a little, so the region stops 10 seconds early.</p>`, code: `-- Runs in the tenant's home region, inside one transaction.
-- If this request id was already answered, return that block and stop.
UPDATE quotas
   SET handed_out = handed_out + 10000
 WHERE tenant_id = 881 AND month = '2027-06'
   AND handed_out + 10000 <= monthly_limit;
-- 1 row changed: save the block and grant it
-- 0 rows changed: try again with a smaller block, or say "used up"
INSERT INTO quota_blocks (request_id, tenant_id, region, size, valid_until)
VALUES ('eu-77123', 881, 'eu', 10000, now() + interval '5 minutes');` },
    { t: 'What happens when regions cannot talk', h: `<p>The cable between Europe and the quota service fails. Europe still holds a block of 10,000 for tenant 881, which sends 100 requests a second. That lasts 100 seconds. Then we must choose, and this is the [[consistency|CAP]] choice in real life:</p><ul><li><b>Stay correct</b>: no block, no service. The contract is respected, and a paying customer is down because of <em>our</em> network.</li><li><b>Stay available</b>: let them continue and count what they use.</li></ul><p>We said wrongly blocking is worse, so paying tenants get an <b>overdraft</b>: up to 1% of the monthly quota, written down locally and sent to the ledger when the link returns. Free tenants are stopped, because free accounts are where abuse happens.</p><p>For the requests per second limit we do not use blocks from far away, since one second is shorter than the trip for a reply. Each region gets a share of the rate, based on how much traffic it had in the last minute, and the shares are adjusted every few seconds. It is rough, and that is fine, because this limit protects machines and is not in a contract.</p><p>Even large providers say this openly. AWS describes the throttles and quotas of its API Gateway as best effort targets and not guaranteed ceilings.</p>` },
    { t: 'Fairness: limits alone are not enough', h: `<p>Suppose the search service can handle 1,000 requests at once. You have sold limits to 10,000 tenants, and together those limits are far more than the service can do. This is normal. Planes are oversold too, because not everyone comes.</p><p>One day search becomes slow. Requests that took 50 ms take 5 seconds. A tenant sending 100 a second now has 500 requests waiting instead of 5. It broke no limit, and it holds half of the service.</p><p>The right tool counts requests <b>in progress</b>, not requests per second:</p><ul><li>Each tenant may have at most 50 requests in progress per service. The slower the service is, the fewer requests it lets in, automatically.</li><li>When the service is nearly full, compare each tenant with its <b>fair share</b>: the room divided by the active tenants, adjusted by the weight of the plan. Reject those above their share first.</li><li>Keep some room for important calls. Creating a payment goes before listing old ones.</li></ul><p>Amazon describes the same goal for its shared services: the unplanned part of one tenant's load is rejected, and everyone else sees normal speed.</p>` },
    { t: 'Checking who is calling, without a database call', h: `<p><b>API keys.</b> The gateway hashes the key and looks in its own memory. All keys are pushed to it, so there is normally no network call. If a key is unknown, it asks the config service once and remembers "not valid" for 30 seconds. Otherwise an attacker with random keys creates one database query per request.</p><p><b>Signed tokens (JWT).</b> The token contains the tenant and an expiry time, with a signature. The gateway checks the signature with a public key it already has. The price: a valid token cannot easily be taken back. So tokens live only 5 to 15 minutes, and a short list of blocked tokens is pushed to the gateways for emergencies. See [[authn-authz]].</p><p>Then the gateway tells the internal service who is calling. Two common security holes live here. A caller can send its own <code>X-Tenant-Id: 1</code> header, so always delete such headers first. And an attacker inside the network can skip the gateway, so services must accept only connections that prove they come from the gateway, for example with certificates on both sides (mutual TLS).</p>` },
    { t: 'Stopping abuse in the right order', h: `<p>Every check costs something. Do the cheap ones first, so that bad traffic costs you as little as possible:</p><ol><li><b>Edge</b>: drop floods and known bad addresses.</li><li><b>Size and shape</b>: refuse bodies over the allowed size and broken requests.</li><li><b>Per IP address, before login</b>: a loose limit, and a strict one on <em>failed</em> keys. Twenty wrong keys in a minute is someone guessing.</li><li><b>Identity</b>: whose key is it, and is it enabled?</li><li><b>Plan, rate, quota.</b></li><li><b>Room in the service</b>: the fairness check.</li></ol><p>Some abuse follows every rule. Someone opens 200 free accounts to get 200 free quotas. Limits per key cannot see that. You have to connect accounts that share a payment card, a company or a network, and count them together.</p><p>Also think about cost. One search with a wildcard may be 100 times more work than reading one order. Give each route a price in units and charge quota in units, or someone will find your most expensive call.</p>` }
  ],
  decisions: [
    { q: `How do regions share the monthly quota?`, options: [{ n: 'Global counter', good: 'Exact.', bad: 'Every request waits for a far region, and fails with it.' }, { n: 'Fixed split', good: 'Simple. Never goes over.', bad: 'Blocks customers whose traffic is in one region.' }, { n: 'Blocks on demand', good: 'Local speed, and the total is respected.', bad: 'Some requests are stuck in the wrong region near the end.' }], pick: 2, why: `It is the only one that is fast, nearly exact, and survives a broken link for as long as the blocks last.`, flip: `If each tenant lives in one region, count there and skip all of this. If a limit is only for protection, count locally and share later.` },
    { q: `Buy or build the gateway?`, options: [{ n: 'Existing gateway (Envoy, Kong, a cloud product)', good: 'Routing, TLS, timeouts and metrics are solved and tested.', bad: 'Your quota rules must fit its plug-in model.' }, { n: 'Write your own proxy', good: 'Total control.', bad: 'Years of small bugs in the most critical place you have.' }], pick: 0, why: `Only the quota and fairness logic is special to us. We write that as a plug-in and take the rest ready-made.`, flip: `At extreme scale, or with very unusual protocols, some companies do build their own.` },
    { q: `How do settings reach the gateways?`, options: [{ n: 'Look them up per request, with a cache', good: 'Simple. Always the latest after the cache expires.', bad: 'If the settings database fails, calls start failing.' }, { n: 'Push a full copy to each server', good: 'Requests never depend on the database.', bad: 'You must handle versions and slow servers.' }], pick: 1, why: `All settings are about 100 MB. Keeping them local removes a dependency from every request.`, flip: `With millions of tenants and large settings, keep only active tenants in memory and look up the rest.` },
    { q: `What do we do with a paying tenant when the quota service cannot be reached?`, options: [{ n: 'Stop them when the block is empty', good: 'Never over the quota.', bad: 'Our network problem becomes their outage.' }, { n: 'Allow a small, recorded overdraft', good: 'They notice nothing.', bad: 'We may give away up to 1%.' }], pick: 1, why: `The cost of 1% extra requests is tiny next to losing a customer's trust.`, flip: `If each call costs us real money, such as sending an SMS, stop at the limit.` }
  ],
  failures: [
    { if: `A whole region goes down.`, then: `The edge sends its traffic to the two others. They must already have the room, which is why we run 87 servers and not 58. New servers take minutes to start. Blocks held by the dead region count as used until the usage records correct the number.` },
    { if: `A wrong route is pushed and all /orders calls return 404.`, then: `Send each change to 1% of the gateways first, compare error rates, and go back automatically if they rise. Config changes deserve the same care as code. See [[deployment]].` },
    { if: `One internal service becomes slow.`, then: `Its waiting requests could use up all connections in the gateway and stop the healthy services too. A separate limit per service, short timeouts and a [[circuit-breaker]] keep the damage in one place.` },
    { if: `The gateway retries failed calls while a service is struggling.`, then: `One request becomes three and the service goes down fully. Retry only safe requests such as GET, at most once, and stop when more than about 10% of the traffic is retries.` },
    { if: `Redis in one region loses its data.`, then: `Rate buckets start full, which is harmless. The current quota blocks are gone. The quota service counts them as used, which is slightly unfair to the tenant, and the hourly correction from usage records gives the difference back.` },
    { if: `One tenant starts sending 50 times its normal traffic because of a bug.`, then: `The rate limit answers 429 cheaply. In-progress limits protect the services. The tenant gets an automatic message, because they probably do not know it yet.` }
  ],
  mistakes: [
    { m: `Using the same counter for protection and for billing.`, fix: `Protection may be rough and lost. Billing must be durable and explainable. Keep two separate paths.` },
    { m: `Giving every region the full limit and hoping.`, fix: `Say the number aloud: three regions means up to three times the quota. Then decide if that is acceptable.` },
    { m: `Trusting <code>X-Tenant-Id</code> from outside.`, fix: `Delete it at the door and add your own after checking the key.` },
    { m: `Putting business logic in the gateway.`, fix: `It should know tenants, routes and limits. Refund rules belong to the payments service.` },
    { m: `Believing that requests per second gives fairness.`, fix: `When a service is slow, count requests in progress. A slow service with a fixed request rate fills up.` },
    { m: `Making every request depend on a central settings database.`, fix: `Push settings to the gateways and let them continue with the last good copy.` }
  ],
  lld: {
    zoom: `We open the <b>Gateway servers</b> box, and inside it only the part we decided to write ourselves: the admission plug-in that runs before Envoy or Kong forwards a request. Routing, TLS and timeouts come ready-made. The plug-in answers one question per request, "let this in or not?", using memory, one Redis call and some counters. Redis, the quota service and the config push stay outside behind interfaces. The quota service and ledger are a small transaction (see the deep dive) and are less tricky than this code.`,
    flow: [
      `The proxy calls <code>AdmissionPipeline.admit(apiKey, service)</code> before it forwards. The checks run from cheap to expensive.`,
      `<code>TenantDirectory.byKey</code> hashes the key with SHA-256 and looks in memory. Unknown or disabled keys get <code>Rejected(401)</code>; a service outside the plan gets <code>Rejected(403)</code>.`,
      `<code>LimitStore.takeOne</code> runs one Redis script that checks the rate bucket and takes 1 from the tenant's quota block. Too fast gives <code>429 too_fast</code> with <code>Retry-After</code>.`,
      `If the block is below 20%, <code>QuotaRefiller.refillAsync</code> starts a background request for the next block. The request in hand never waits for it.`,
      `If the block was empty, <code>QuotaRefiller.mayOverdraw</code> decides: paying tenants may go up to 1% over, and that overdraft is recorded. Otherwise <code>429 quota_used_up</code>.`,
      `<code>FairShareLimiter.tryAcquire</code> counts requests in progress for this tenant and service. If there is room, it returns a <code>Permit</code>, and the answer is <code>Allowed(tenant, permit)</code>.`,
      `The proxy adds <code>X-Tenant-Id</code> and forwards. When the response is finished or times out, the proxy calls <code>permit.close()</code>, which frees the place for the next request.`
    ],
    classes: [
      { n: 'AdmissionPipeline', kind: 'class', role: `Runs the checks in a fixed order, cheapest first, and turns each failure into the right status code. No business rules.`, has: ['TenantDirectory tenants', 'LimitStore limits', 'QuotaRefiller refiller', 'FairShareLimiter fairness'], does: ['Admission admit(String apiKey, String service)'] },
      { n: 'Admission', kind: 'interface', role: `A sealed result with two cases, so the proxy must handle both. No exceptions for normal outcomes such as "too fast".`, has: ['record Allowed(Tenant tenant, Permit permit)', 'record Rejected(int status, String error, Duration retryAfter)'] },
      { n: 'Tenant', kind: 'record', role: `One tenant's settings from the config push. Immutable, replaced whole when the plan changes.`, has: ['long id', 'boolean enabled, paying', 'Set<String> services', 'int ratePerSecond', 'long monthlyQuota', 'int weight', 'int maxInFlightPerService'] },
      { n: 'TenantDirectory', kind: 'class', role: `All keys and tenants in memory, about 100 MB, swapped whole when a new settings version arrives. Remembers unknown keys as "not valid" for 30 seconds.`, has: ['volatile Map<String, Tenant> byKeyHash', 'long version'], does: ['Optional<Tenant> byKey(String apiKey)', 'void replace(long version, Map<String, Tenant> fresh)'] },
      { n: 'LimitStore', kind: 'interface', role: `The regional Redis. One script checks the rate and takes from the block in one step, on one Redis machine thanks to the <code>{tenant}</code> key tag.`, has: ['record Take(boolean rateOk, boolean fromBlock, long blockLeft)'], does: ['Take takeOne(long tenantId, int ratePerSecond)', 'void addToBlock(long tenantId, long amount, Instant usableUntil)'] },
      { n: 'QuotaClient', kind: 'interface', role: `Calls <code>POST /internal/quota/take</code> in the tenant's home region. The same request id always returns the same block.`, has: ['record Grant(long granted, Instant validUntil)'], does: ['Grant take(long tenantId, String region, String requestId, long want) throws IOException'] },
      { n: 'QuotaRefiller', kind: 'class', role: `Keeps each tenant's block topped up in the background, at most one refill per tenant at a time, and keeps the overdraft count.`, has: ['QuotaClient quota', 'LimitStore limits', 'String region', 'Executor background', 'Set<Long> refilling', 'Set<Long> usedUp', 'Map<Long, AtomicLong> overdraft'], does: ['void refillAsync(Tenant t)', 'boolean mayOverdraw(Tenant t)', 'long lowMark(Tenant t)'] },
      { n: 'FairShareLimiter', kind: 'class', role: `Counts requests in progress per tenant and service. When a service is more than 80% full, a tenant may only hold its weighted fair share.`, has: ['Map<String, Integer> capacity', 'ConcurrentHashMap<String, AtomicInteger> perTenant', 'ConcurrentHashMap<String, AtomicInteger> perService', 'ConcurrentHashMap<String, AtomicLong> activeWeight'], does: ['Optional<Permit> tryAcquire(Tenant t, String service)'] },
      { n: 'Permit', kind: 'class', is: 'AutoCloseable', role: `One place in a service. Closing it gives the place back, exactly once, even if the proxy calls <code>close</code> twice.`, has: ['Runnable onRelease', 'AtomicBoolean closed'], does: ['void close()'] }
    ],
    patterns: [
      { p: '[[behavioural-patterns|Chain of Responsibility]]', where: 'The ordered checks in AdmissionPipeline.admit', why: `The deep dive "stopping abuse in the right order" becomes the order of lines in one method: memory before Redis, Redis before counters. Any check can stop the chain with its own answer.` },
      { p: 'Sealed result type', where: 'Admission with Allowed and Rejected', why: `"Too fast" and "used up" are normal answers, not errors, so they are values. A <code>switch</code> over a sealed interface will not compile if the proxy forgets a case, and each case carries its own status and <code>Retry-After</code>.` },
      { p: 'Immutable snapshot', where: 'TenantDirectory and Tenant', why: `Settings arrive as a whole new version and replace the old map in one write. A request never sees half of a plan change, and no request takes a lock to read settings.` },
      { p: '[[error-handling|Resource handle]] (try-with-resources)', where: 'Permit', why: `A place in a service must be returned on every path, including timeouts. Making it <code>AutoCloseable</code> lets code use <code>try (Permit p = ...)</code>, and IDEs warn about an unclosed one. Making <code>close</code> safe to call twice means a timeout and a late response cannot free two places.` }
    ],
    code: { lang: 'Java 21', src: `public sealed interface Admission {
  record Allowed(Tenant tenant, Permit permit) implements Admission {}
  record Rejected(int status, String error, Duration retryAfter) implements Admission {}
}

public final class AdmissionPipeline {
  private final TenantDirectory tenants; private final LimitStore limits;
  private final QuotaRefiller refiller;  private final FairShareLimiter fairness;
  // constructor sets the four fields

  public Admission admit(String apiKey, String service) {
    Optional<Tenant> found = tenants.byKey(apiKey);               // memory only
    if (found.isEmpty() || !found.get().enabled()) return new Admission.Rejected(401, "invalid_key", null);
    Tenant t = found.get();
    if (!t.services().contains(service)) return new Admission.Rejected(403, "api_not_in_plan", null);

    LimitStore.Take take = limits.takeOne(t.id(), t.ratePerSecond()); // one Redis script
    if (!take.rateOk()) return new Admission.Rejected(429, "too_fast", Duration.ofSeconds(1));
    if (take.blockLeft() < refiller.lowMark(t)) refiller.refillAsync(t); // background, no waiting
    if (!take.fromBlock() && !refiller.mayOverdraw(t))
      return new Admission.Rejected(429, "quota_used_up", null);

    Optional<Permit> permit = fairness.tryAcquire(t, service);
    if (permit.isEmpty()) return new Admission.Rejected(429, "service_busy", Duration.ofSeconds(1));
    return new Admission.Allowed(t, permit.get());
  }
}

public final class QuotaRefiller {
  private final QuotaClient quota; private final LimitStore limits;
  private final String region;     private final Executor background;
  private final Set<Long> refilling = ConcurrentHashMap.newKeySet();
  private final Set<Long> usedUp = ConcurrentHashMap.newKeySet();     // cleared each month
  private final Map<Long, AtomicLong> overdraft = new ConcurrentHashMap<>(); // sent to the ledger later

  public long lowMark(Tenant t) { return blockSize(t) / 5; }           // 20% left
  private long blockSize(Tenant t) { return Math.max(100, Math.min(10_000, t.monthlyQuota() / 100)); }

  public void refillAsync(Tenant t) {
    if (usedUp.contains(t.id()) || !refilling.add(t.id())) return;    // one refill per tenant
    background.execute(() -> {
      try { refill(t); } finally { refilling.remove(t.id()); }
    });
  }

  private void refill(Tenant t) {
    String requestId = region + "-" + UUID.randomUUID();              // reused on every retry
    for (int attempt = 0; attempt < 3; attempt++) {
      try {
        QuotaClient.Grant g = quota.take(t.id(), region, requestId, blockSize(t));
        if (g.granted() == 0) { usedUp.add(t.id()); return; }
        limits.addToBlock(t.id(), g.granted(), g.validUntil().minusSeconds(10)); // clocks differ
        return;
      } catch (IOException e) {
        // the link is down or the answer was lost: same id, so no double block
      }
    }
  }

  /** The block was empty. May this request still pass? */
  public boolean mayOverdraw(Tenant t) {
    if (usedUp.contains(t.id()) || !t.paying()) return false;        // free tenants stop here
    long used = overdraft.computeIfAbsent(t.id(), id -> new AtomicLong()).incrementAndGet();
    return used <= t.monthlyQuota() / 100;                             // at most 1% over
  }
}

public final class FairShareLimiter {
  private final Map<String, Integer> capacity;                        // "search" -> 1000 at once
  private final ConcurrentHashMap<String, AtomicInteger> perTenant = new ConcurrentHashMap<>();
  private final ConcurrentHashMap<String, AtomicInteger> perService = new ConcurrentHashMap<>();
  private final ConcurrentHashMap<String, AtomicLong> activeWeight = new ConcurrentHashMap<>();
  public FairShareLimiter(Map<String, Integer> capacity) { this.capacity = Map.copyOf(capacity); }

  public Optional<Permit> tryAcquire(Tenant t, String service) {
    int cap = capacity.getOrDefault(service, 100);
    AtomicInteger mine = perTenant.computeIfAbsent(t.id() + "|" + service, k -> new AtomicInteger());
    AtomicInteger all = perService.computeIfAbsent(service, k -> new AtomicInteger());
    AtomicLong weights = activeWeight.computeIfAbsent(service, k -> new AtomicLong());
    int now = mine.incrementAndGet();                                  // count first, then judge
    if (now == 1) weights.addAndGet(t.weight());                       // tenant became active
    int total = all.incrementAndGet();
    long fairShare = Math.max(1, (long) cap * t.weight() / Math.max(1, weights.get()));
    boolean ok = now <= t.maxInFlightPerService() && total <= cap
        && (total <= cap * 8 / 10 || now <= fairShare);                // busy: keep to your share
    Runnable release = () -> { all.decrementAndGet(); if (mine.decrementAndGet() == 0) weights.addAndGet(-t.weight()); };
    if (!ok) { release.run(); return Optional.empty(); }
    return Optional.of(new Permit(release));
  }
}` },
    conc: `<p>Thousands of proxy threads call <code>admit</code> at once. Settings are an immutable map behind a <code>volatile</code> field, replaced whole by the config push, so reading them needs no lock.</p><p>The in-progress counters are <code>AtomicInteger</code>s in <code>ConcurrentHashMap</code>s. <code>tryAcquire</code> increments <b>first</b> and judges afterwards, and undoes the increment if the answer is no. If it checked first and then incremented, two threads could both see 49 of 50 and both enter. The active weight can be wrong for a moment when a tenant goes from 0 to 1 and back on two threads; fairness only needs to be roughly right, so we accept that rather than lock.</p><p><code>refilling.add</code> is atomic, so at most one background refill per tenant runs, however many requests see a low block. The real shared state across servers, the block in Redis and the monthly total in the ledger, is protected by a Redis script and a conditional SQL update, not by Java locks.</p>`,
    extend: `<p>Adding a check, such as "charge quota in units by route cost" from the deep dive, means one new step in <code>admit</code> and a <code>cost</code> field on the route, not a change to the counters (Single Responsibility, from [[solid]]). For the twist "no overdraft because each call costs money", <code>mayOverdraw</code> returns false and <code>blockSize</code> shrinks near the end: two methods in one class. For the twist "disable a key within one second", only <code>TenantDirectory</code> gets a second, faster input.</p><p>What we did not abstract: each check is a plain line, not a plug-in object in a configurable list. There are six checks and the order matters for cost and safety. A list that any team could reorder would make the most critical path harder to read.</p>`,
    test: `<p>Unit tests use a fake <code>LimitStore</code> that returns chosen <code>Take</code> values, and a fake <code>QuotaClient</code>. One behaviour each: a disabled key gives 401 before Redis is called; a block at 15% starts exactly one refill even when called 100 times; a lost answer is retried with the <em>same</em> request id; a free tenant with an empty block gets 429, a paying one passes until 1% over; a grant of 0 marks the tenant used up.</p><p>For <code>FairShareLimiter</code>: with capacity 10 and two tenants of equal weight, a greedy tenant gets 5 places when the service is busy. A concurrency test runs 32 threads doing acquire and close for 10 seconds and asserts all counters return to 0. An integration test runs the Redis script against a real Redis in a container.</p>`
  },
  twists: [
    { q: `Now a law says requests from European tenants may only be handled in the European region.`, a: `Go back to Ask. "Send to the nearest region" no longer works for these tenants. The edge must read the tenant from the key and send European tenants to the European region, even when the caller is in Tokyo and waits 200 ms more. The hard problem of sharing one quota across three regions disappears for them: this is the flip that decision named, so count in their one region. The cost moves to availability. If the European region fails, its traffic may not move to the US, so that region now needs at least two separate data centres and spare room in each. Usage records that hold request data must stay there too. Keys, fairness limits and the config push stay the same.` },
    { q: `Now every request we forward costs us real money, because the service behind it calls a paid AI model, so no tenant may go even 1% over quota.`, a: `Go back to Ask, then Go deep. The pick "allow a small, recorded overdraft" flips to "stop at the limit", the exact case its flip named. Blocks on demand still work, but they must shrink as the quota runs low: with 2% left, a region takes 100 requests instead of 10,000, and the last few hundred need a call to the quota service. If the home region cannot be reached, a region spends what it holds and then returns 429. Some paying customers will be blocked during a network problem, and the contract must say so. The cost may also be counted in model tokens, known only after the answer. Then reserve an estimate before forwarding and settle the difference afterwards.` },
    { q: `Now a disabled key must stop working everywhere within one second, not one minute.`, a: `Go back to Contract, then Go deep. A minute let every gateway keep keys in memory and receive the full settings push now and then. One second does not. Removals get their own small, fast path: the config service writes them to a stream that every gateway follows, separate from the 100 MB settings copy. Signed tokens (JWT) are the bigger problem, because they stay valid until they expire, with no lookup. Either make them live only a few minutes and keep a short block list in every gateway, or check each one in Redis, which costs about a millisecond. A gateway that loses the stream for more than a few seconds reports itself unhealthy and leaves the load balancer until it catches up. Routing, quotas and fairness do not change.` }
  ],
  pitch: `The gateway is one front door for 10,000 tenants, in three active regions. Each gateway server keeps all keys, plans and routes in memory, about 100 megabytes, so a normal request needs only one local Redis call. That call checks the tenant's requests per second and takes one from a local quota block. The monthly quota has one owner, a ledger in the tenant's home region. Regions take blocks of 10,000 in the background, so no customer waits for another continent. If the link breaks, regions live on their blocks, then paying tenants get a small recorded overdraft. For fairness I limit requests in progress per tenant and service, because a rate limit does not help when a service becomes slow. Billing uses separate usage records. The main risk is a bad config change, so changes go to one per cent first.`,
  asks: [
    { q: `How is this different from a rate limiter?`, a: `A rate limiter is one part of it. The gateway also decides who you are and where the request goes, and it has to share a contract number between regions. The new problems are fairness between customers and doing all that without depending on a far data centre.` },
    { q: `How did you choose a block of 10,000?`, a: `It is a balance. Small blocks mean many calls and a short survival time when the link breaks. Large blocks mean more requests stuck in the wrong region. I would size it per tenant as a few minutes of their traffic, with an upper limit of about 1% of the quota, and shrink it near the end.` },
    { q: `Isn't the gateway a single point of failure?`, a: `Logically yes, since everything passes through it. So it is many identical servers in three regions, with no state of its own, and it keeps working if the config service, the quota service or Redis is down. What worries me more is a bad change that reaches all servers at once, so changes go out in stages.` },
    { q: `Why not let the services do the authentication themselves?`, a: `They should still check that the call came from the gateway and that this user may do this action. The gateway removes the repeated part: validating keys, plans and limits in twenty places. I would not trust the network alone.` },
    { q: `A customer says you blocked them although their dashboard shows quota left. What happened?`, a: `Most likely the rest was held in blocks by other regions, or the dashboard is a minute behind. I would check which regions hold blocks, and then make blocks shrink earlier for small quotas. The error message should also say which limit was hit, so they can tell a rate limit from a quota.` },
    { q: `How do you give one huge customer special treatment?`, a: `First with their own numbers in the plan, which is only data. If they are so large that their bad day becomes everybody's bad day, I would give them their own group of gateways and their own part of the services. It costs more but it is real isolation.` },
    { q: `How do you test the fairness logic?`, a: `With a load test where one fake tenant sends ten times its share while I slow a service down on purpose. Then I check that the other tenants' latency stays nearly the same. If nobody has run that test, I assume it does not work.` }
  ],
  quiz: [
    { q: `Each of three regions enforces the full quota of 1,000 a day alone. How much can a tenant use?`, o: ['1,000', '333', '3,000', 'It depends on the network speed'], a: 2, why: `Each region sees only its own traffic and allows 1,000. Without sharing, limits multiply by the number of regions.` },
    { q: `Why take quota in blocks and not one at a time?`, o: ['Requests do not have to wait for a far region', 'It makes the total exact to a single request', 'It saves disk space', 'Redis cannot count by one'], a: 0, why: `Spending happens locally. The slow global call happens rarely and in the background.` },
    { q: `A service slows from 50 ms to 5 seconds. A tenant still sends 100 requests a second, within its limit. What happens?`, o: ['The rate limit stops it', 'It goes from 5 to 500 requests in progress', 'Nothing changes, because the rate is the same', 'The quota block expires'], a: 1, why: `In progress equals rate times duration. 100 × 0.05 = 5, and 100 × 5 = 500. Only a limit on requests in progress sees this.` },
    { q: `What should a gateway do when the config service is down?`, o: ['Reject all requests', 'Ask the settings database directly instead', 'Allow requests without a key', 'Continue with the last settings it received'], a: 3, why: `Old settings are nearly always still right. The risk is only that a recently disabled key works a bit longer.` },
    { q: `Why must the gateway delete X-Tenant-Id from incoming requests?`, o: ['A caller could pretend to be another tenant', 'The header makes the requests much too large', 'It slows down routing', 'HTTP does not allow it'], a: 0, why: `Internal services trust this header. If outsiders can set it, they can read other customers' data.` },
    { q: `Which record should the invoice be based on?`, o: ['The Redis token bucket', 'The number of blocks handed out', 'The separate usage records', 'The load balancer\'s connection count'], a: 2, why: `Buckets may be lost and blocks may be partly unused. Usage records count what was actually served and are stored durably.` }
  ],
  recap: [`Separate the fast path, which runs on each request, from the slow path that manages it. The fast path must survive when the slow one is down.`, `To share a number across slow links, hand out blocks in advance.`, `Protection can be rough. Contracts and bills cannot. Do not use one counter for both.`, `For fairness in a slow system, count work in progress and not requests per second.`, `Do cheap checks first, so that bad traffic costs you little.`, `Decide in advance who gets the benefit of the doubt when you cannot check.`],
  sources: [
    { t: 'Amazon Builders\' Library: Fairness in multi-tenant systems', u: 'https://aws.amazon.com/builders-library/fairness-in-multi-tenant-systems/' },
    { t: 'Tyk docs: rate limits and quotas across regions', u: 'https://tyk.io/docs/api-management/mdcb-rate-limits-and-quotas' },
    { t: 'Envoy docs: global rate limiting, per request and by quota', u: 'https://www.envoyproxy.io/docs/envoy/latest/intro/arch_overview/other_features/global_rate_limiting' },
    { t: 'AWS API Gateway: throttling and quotas', u: 'https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-request-throttling.html' },
    { t: 'Uber: rate limiting system', u: 'https://www.uber.com/en-IN/blog/ubers-rate-limiting-system/' }
  ]
});
