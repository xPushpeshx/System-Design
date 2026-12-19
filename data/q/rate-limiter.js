SD.q({
  id: 'rate-limiter',
  story: `Think of a free coffee machine in an office. A small tray next to it holds 10 tokens, and someone adds one token every minute until the tray is full again. Each coffee costs a token. If you are in a hurry you may take several coffees at once, but then the tray is empty and you must wait. A rate limiter gives every caller a tray like this, so one person cannot drink all the coffee.`,
  core: `The counting itself is easy. Two things make it hard. First, the caller's requests land on <b>many servers at the same time</b>, so they all have to update one shared count without reading old values. Second, the check runs in front of <b>every single request</b>, so it must be very fast, and you must decide what happens to your whole API on the day the limiter itself breaks.`,
  clarify: [
    { q: `Who do we limit: a user, an API key or an IP address?`, a: `The API key if there is one, otherwise the IP address.`, why: `This becomes the key of the counter. IP addresses are a weak identity: a whole office can share one, and an attacker can use thousands.` },
    { q: `What are the limits, and do they differ per endpoint or plan?`, a: `For example 100 requests a minute per key, plus 5 a minute on login. Different plans have different numbers.`, why: `Limits are data, not code. They live in a table and must be changeable without a deployment.` },
    { q: `Are short bursts allowed?`, a: `Yes. A web page may fire 20 calls at once and then be quiet.`, why: `This chooses the algorithm. A token bucket allows a burst up to a size you set. A leaky bucket smooths bursts away.` },
    { q: `How exact must the limit be?`, a: `A few per cent over is fine.`, why: `An exact count needs a shared counter for every request. A little slack lets us use cheaper algorithms and survive failures.` },
    { q: `If the limiter is broken, do we let requests through or block them?`, a: `Let them through for normal traffic. Stay strict for login and password reset.`, why: `This is the choice between failing open and failing closed. It is a business decision, so ask it before someone has to guess during an incident.` },
    { q: `Is this one region and one company's API?`, a: `Yes. One region, a few dozen servers.`, why: `Sharing limits between continents and selling quotas to many customers is a bigger problem. See [[q:api-gateway|the API gateway]].` }
  ],
  fr: [`Allow or reject each request, based on the caller and the endpoint.`, `Support several rules at once, such as "100 a minute per key" and "5 logins a minute per IP".`, `On rejection, return 429 and say when to try again.`, `Let operators change a rule without restarting anything.`, `Run a new rule in watch-only mode first.`],
  out: [`Protection from huge network floods, which must be stopped earlier, at the network edge`, `Monthly quotas and billing (see [[q:api-gateway|API gateway]])`, `Deciding who the caller is: [[authn-authz|authentication]] happens before us`],
  nfr: [
    { k: 'Added delay', v: 'Under 5 ms for 99% of requests', why: 'Every request pays this price, including the ones from well-behaved callers.' },
    { k: 'Availability', v: 'Limiter failure must not cause API failure', why: 'A safety device that can take down the whole system is worse than no device.' },
    { k: 'Accuracy', v: 'Within about 5% of the configured limit', why: 'The goal is protecting the service. Nobody is harmed if call 103 gets through.' },
    { k: 'Rule changes', v: 'Active everywhere within 30 seconds', why: 'During an attack you need to tighten a limit quickly.' }
  ],
  est: {
    inputs: [
      { k: 'callers', l: 'Active callers per hour', v: 1e6, min: 1000, max: 1e8 },
      { k: 'per', l: 'Requests per caller per hour', v: 120, min: 1, max: 10000 },
      { k: 'rules', l: 'Rules checked per request', v: 2, min: 1, max: 10 },
      { k: 'bytes', l: 'Memory per counter', v: 150, min: 50, max: 1000, u: 'B' },
      { k: 'limit', l: 'Limit per caller per minute', v: 100, min: 5, max: 10000 }
    ],
    rows: [
      { l: 'Requests per second, average', f: v => v.callers * v.per / 3600, n: 'An hour has 3,600 seconds.' },
      { l: 'Requests per second, at peak', f: v => v.callers * v.per / 3600 * 3, n: 'Three times the average. The limiter matters most at the worst moment, so size it for that.' },
      { l: 'Counter checks per second, at peak', f: v => v.callers * v.per / 3600 * 3 * v.rules, n: 'Each rule is one read and one write on a counter.' },
      { l: 'Redis machines needed for that', f: v => Math.ceil(v.callers * v.per / 3600 * 3 * v.rules / 50000), n: 'Assumes about 50,000 script calls a second per machine. Measure your own script before you trust this.' },
      { l: 'Memory for token buckets', f: v => v.callers * v.rules * v.bytes, u: 'B', n: 'One small record per caller and rule, whatever the limit is.' },
      { l: 'Memory if we logged every request', f: v => v.callers * v.rules * v.limit * 60, u: 'B', n: 'Worst case: one 60-byte entry per request in the window, with every caller at the limit.' }
    ],
    so: `At the default numbers we make about 200,000 counter checks a second at peak, and the buckets need only 300 MB. <b>Memory is not the problem. The number of operations is.</b> So we spread counters over about four Redis machines because of speed, not size. Also compare the last two rows: 300 MB against 12 GB. That gap is why few systems keep a full log of requests.`
  },
  api: [
    { sig: `check(key, rule, cost = 1)\n-> { allowed: true, remaining: 37, retryAfter: 0 }`, d: `The internal call, made by middleware before your real code runs. <code>cost</code> lets an expensive call, such as an export, use 10 tokens instead of 1.` },
    { sig: `GET /v1/orders\n-> 429 Too Many Requests\nRetry-After: 12\n{ "error": "rate_limited", "rule": "100 per minute" }`, d: `What a rejected caller sees. <code>429</code> means "you did too much". <code>Retry-After</code> gives the number of seconds to wait, so good clients do not have to guess.` },
    { sig: `PUT /admin/rules/orders-per-key\n{ "ratePerSecond": 1.67, "burst": 100, "mode": "watch" }\n-> 200`, d: `Changes a rule. In <code>watch</code> mode the limiter records what it <em>would</em> have blocked but blocks nothing. Switch to <code>enforce</code> when the numbers look right.` }
  ],
  data: [
    { t: 'bucket:{rule}:{caller}', store: 'Redis hash, with an expiry time', cols: [['tokens', 'number', 'How many are left, with a fraction'], ['ts', 'number', 'When we last calculated it']], why: `Two numbers are enough. We do not need a background job that adds tokens. We work out how many should have been added since <code>ts</code> when the next request arrives. Full buckets expire on their own, because a missing bucket means "full".` },
    { t: 'rules', store: 'PostgreSQL, copied into each server\'s memory', cols: [['id', 'text, primary key'], ['match', 'text', 'Which path, method and plan it applies to'], ['rate_per_second', 'numeric'], ['burst', 'int', 'Size of the bucket'], ['mode', 'text', 'watch or enforce'], ['on_failure', 'text', 'allow or block']], why: `Rules are few, change rarely and are read on every request. So the truth is in a database and every server keeps a copy, refreshed every 10 seconds or so.` }
  ],
  evolve: [
    { n: 'Count in the memory of one server', how: `A map from caller to count, reset every minute. If the count passes 100, return 429. This is about ten lines of code and takes no network call.`, breaks: `It is right for one server. With ten servers behind a load balancer, each has its own map, so a caller can make up to 1,000 requests a minute instead of 100.` },
    { n: 'One shared counter in Redis', how: `All servers run <code>INCR key</code> on the same counter, named after the caller and the current minute, such as <code>k42:12:01</code>. Redis adds one and returns the new value in a single step.`, breaks: `A caller sends 100 requests at 12:01:59 and 100 more at 12:02:00. Both minutes look fine, but you received 200 requests in about one second. This is the fixed window edge problem.` },
    { n: 'Token bucket, updated by a script', how: `Store tokens and a timestamp. A small Lua script inside Redis refills, checks and subtracts as one step that cannot be interrupted. A burst can never be larger than the bucket, and after it the caller is held to the steady rate.`, breaks: `Redis is now in front of every request. If it is slow or down, the whole API is slow or down.` },
    { n: 'Make the limiter safe to lose', how: `Give the Redis call a timeout of about 10 ms. On failure, fall back to a rough limit in each server's own memory. Stop calling Redis for a few seconds after repeated failures, using a [[circuit-breaker]]. Split counters over several Redis machines.`, breaks: `Good for one region. Several regions need a way to share one limit across slow links, which is the [[q:api-gateway|API gateway]] question.` }
  ],
  diagram: {
    nodes: [
      { id: 'client', l: 'Caller', kind: 'client', c: 0, r: 1, d: `A browser, a phone or another company's server that holds an API key.`, x: `One caller is affected. Nothing for us to do.` },
      { id: 'lb', l: 'Load balancer', kind: 'lb', c: 1, r: 1, d: `Spreads requests over the API servers. This is the reason one caller's requests end up on many machines.`, x: `The API is unreachable, so run at least two. Cloud load balancers do this for you.` },
      { id: 'api', l: 'API server with\nlimiter inside', kind: 'service', c: 2, r: 1, d: `The limiter is middleware: code that runs before your handler. It finds the matching rules in memory, asks Redis, then continues or returns 429.`, x: `The load balancer stops using it. No counts are lost because they live in Redis.` },
      { id: 'redis', l: 'Redis counters', kind: 'cache', c: 2, r: 0, d: `Holds one small bucket per caller and rule. Every server updates the same bucket, so the limit is shared.`, x: `Servers fall back to rough limits in their own memory. Callers may get somewhat more or less than their limit until it returns.` },
      { id: 'rep', l: 'Redis replica', kind: 'cache', c: 3, r: 0, d: `A copy that can take over. Copying is asynchronous, so it may be a moment behind.`, x: `Nothing visible happens, but a second failure would now lose the counters. Replace it soon.` },
      { id: 'rules', l: 'Rules database', kind: 'db', c: 2, r: 2, d: `The source of truth for limits. Servers read it every few seconds, not on every request.`, x: `Servers continue with the rules they already have in memory. You cannot change limits until it is back.` },
      { id: 'ops', l: 'Operator', kind: 'client', c: 1, r: 2, d: `A person who raises a limit for a customer or tightens one during an attack.`, x: `No effect on traffic. Make sure more than one person can do this at night.` },
      { id: 'back', l: 'Real work and\nits database', kind: 'service', c: 3, r: 1, d: `What we protect. Rejected requests never get here, so they cost almost nothing.`, x: `The limiter cannot help. Requests are allowed and then fail with a 5xx error.` },
      { id: 'met', l: 'Metrics', kind: 'external', c: 3, r: 2, d: `Counts allowed, rejected and "would have rejected" requests per rule. It shows whether a limit is sensible.`, x: `Limits still work, but you are blind. You would not notice a rule that blocks good customers.` }
    ],
    edges: [['client', 'lb', 'HTTPS'], ['lb', 'api'], ['api', 'redis', 'run script'], ['redis', 'rep', 'copy', 1], ['ops', 'rules', 'edit'], ['rules', 'api', 'refresh', 1], ['api', 'back', 'if allowed'], ['api', 'met', 'count', 1]],
    flows: [
      { n: 'A request is allowed', steps: [['client', 'lb', 'The caller sends GET /v1/orders with its API key.'], ['lb', 'api', 'Any server can take it.'], ['api', 'redis', 'The middleware runs the script for this key. The bucket had 38 tokens and now has 37.'], ['api', 'back', 'It is allowed, so the real handler runs.'], ['client', 'lb', 'The answer goes back with "37 remaining" in a header.']] },
      { n: 'A request is rejected', steps: [['client', 'lb', 'A script with a bug sends its 101st request in one burst.'], ['lb', 'api', 'It lands on a different server than the last one. That does not matter.'], ['api', 'redis', 'The bucket has 0.2 tokens left, less than 1, so the script says no. A rejected request takes no token.'], ['api', 'met', 'The server counts one rejection for this rule.'], ['client', 'lb', 'The caller receives 429 with Retry-After: 1. The database was never touched.']] },
      { n: 'Redis is down', steps: [['client', 'lb', 'Traffic continues as normal.'], ['lb', 'api', 'A server receives the request.'], ['api', 'redis', 'No answer within 10 ms. After several failures the server stops asking for a few seconds.'], ['api', 'back', 'The server uses its own rough in-memory limit and lets the request through.'], ['api', 'met', 'It reports "limiter in fallback mode", which wakes someone up.']] }
    ]
  },
  deep: [
    { t: 'The five algorithms, side by side', h: `<p>Use a limit of 100 a minute for all of them.</p><table><thead><tr><th>Name</th><th>How it works</th><th>Weak point</th></tr></thead><tbody><tr><td>Fixed window</td><td>Count per clock minute, then start again at zero</td><td>Up to 200 requests around the edge of a minute</td></tr><tr><td>Sliding window log</td><td>Keep the time of every request, count those in the last 60 seconds</td><td>Exact, but stores up to 100 entries per caller</td></tr><tr><td>Sliding window counter</td><td>Keep two counts, this minute and the last one, and blend them</td><td>An estimate, because it assumes last minute's traffic was even</td></tr><tr><td>Token bucket</td><td>Tokens drip in, each request takes one</td><td>You have to explain two numbers: rate and burst</td></tr><tr><td>Leaky bucket</td><td>Requests wait in a short queue that empties at a steady speed</td><td>Adds waiting time, and drops requests when the queue is full</td></tr></tbody></table><p>The blend works like this. Last minute had 80 requests, this minute has 30 so far, and we are 15 seconds in. The last 60 seconds still cover 75% of the old minute, so the estimate is 30 + 80 × 0.75 = 90. Allowed. Cloudflare tested this method on 400 million requests and found that only 0.003% were wrongly allowed or blocked.</p><p>Choose token bucket when bursts are normal, as they are for most APIs. Choose leaky bucket when the thing behind you needs a steady flow.</p>` },
    { t: 'Why "read, check, write" is broken', h: `<p>Suppose one token is left and two servers handle requests from the same caller at the same moment:</p><ol><li>Server A reads 1.</li><li>Server B reads 1.</li><li>A decides "allowed" and writes 0.</li><li>B decides "allowed" and writes 0.</li></ol><p>Two requests passed on one token. This is a <b>race condition</b>, and under an attack, with hundreds of requests at once, the limiter hardly limits at all.</p><p>You could take a [[distributed-locks|lock]] first, but that means extra network trips for every request. It is better to send the whole decision to where the data is. Redis runs a Lua script from start to finish before it runs anything else, so nobody can get between the read and the write.</p><p>Notice that the script uses the clock of Redis and not the clock of your server. Ten servers have ten slightly different clocks. If each sent its own time, tokens could be added too early or too late.</p>`, code: `-- KEYS[1] = bucket, ARGV = rate per second, bucket size, cost
local rate, size, cost = tonumber(ARGV[1]), tonumber(ARGV[2]), tonumber(ARGV[3])
local t = redis.call('TIME')
local now = tonumber(t[1]) + tonumber(t[2]) / 1000000

local b = redis.call('HMGET', KEYS[1], 'tokens', 'ts')
local tokens = tonumber(b[1] or size)      -- no bucket yet means full
local last   = tonumber(b[2] or now)

tokens = math.min(size, tokens + math.max(0, now - last) * rate)
local ok = tokens >= cost
if ok then tokens = tokens - cost end

redis.call('HSET', KEYS[1], 'tokens', tokens, 'ts', now)
redis.call('EXPIRE', KEYS[1], math.ceil(size / rate) + 1)  -- full again by then
local wait = ok and 0 or math.ceil((cost - tokens) / rate)
return { ok and 1 or 0, math.floor(tokens), wait }` },
    { t: 'Fail open or fail closed', h: `<p>One day Redis will not answer. You have three choices.</p><ul><li><b>Fail open</b>: let everything through. Customers notice nothing, but you have no protection at that moment. Stripe describes doing this: errors in the limiter must not affect requests.</li><li><b>Fail closed</b>: reject everything. Safe for the systems behind you, but a small cache problem has become a full outage.</li><li><b>Fall back</b>: use a simple limit in each server's memory. With 20 servers and a limit of 100, give each server about 10 per caller, so the total is at most 200. It is wrong in a controlled way.</li></ul><p>Use the fallback for ordinary endpoints. For login and password reset, keep the fallback very strict, because someone may be guessing passwords, and an attacker could even try to break your limiter on purpose.</p><p>Equally important is <b>how fast</b> you notice. Without a timeout, a slow Redis is worse than a dead one: every request waits, threads run out and the API stops. So set a short timeout and stop asking for a while after repeated failures.</p>` },
    { t: 'Local limits or one shared limit', h: `<p>A network call for each request is not always needed. Compare the two:</p><ul><li><b>Local</b>: each of 10 servers allows 10 a minute, for 100 in total. No network, nothing to break. But it is only right if traffic is spread evenly. If one caller holds a single long connection, all its requests may go to one server, and it is blocked at 10. When you add servers, every share must change too.</li><li><b>Shared</b>: one true count in Redis. Correct for any distribution, at the price of about a millisecond and one more dependency.</li></ul><p>Many systems use both in two stages. A generous local limit stops the crazy traffic first, for free. Only what passes goes to the precise shared limit. This protects Redis from the very flood that it is supposed to help you with.</p><p>If one caller is so busy that its single bucket becomes a hot key, let each server take tokens in small groups, say 20 at a time. It makes 20 times fewer calls and is slightly less exact.</p>` },
    { t: 'Being polite when you say no', h: `<p>A rejection is a message to another developer. Make it useful.</p><ul><li>Use <b>429 Too Many Requests</b> when this caller did too much. Use <b>503 Service Unavailable</b> when you are overloaded and it is not their fault. Their code can then react correctly.</li><li>Send <b>Retry-After</b> with the number of seconds. Without it, clients retry at once and make things worse.</li><li>On successful answers, send how much is left, for example <code>X-RateLimit-Remaining: 37</code>. Good clients slow down before they hit the wall.</li></ul><p>There is a trap here. If you tell 5,000 blocked clients "retry in 30 seconds", all 5,000 return in the same second. Clients should add a random extra delay, called <b>jitter</b>. See [[retries]].</p><p>Before you enforce any new rule, run it in watch mode for a week. You will nearly always find an honest customer who would have been blocked.</p>` }
  ],
  decisions: [
    { q: `Which algorithm?`, options: [{ n: 'Fixed window', good: 'One INCR. The easiest to explain.', bad: 'Allows double the limit around the edge of a window.' }, { n: 'Sliding window counter', good: 'Two small numbers, close to exact.', bad: 'No separate setting for bursts.' }, { n: 'Token bucket', good: 'Two small numbers, with a burst size you control.', bad: 'Needs a script. A full bucket plus a minute of refill lets almost 200 through in one minute.' }], pick: 2, why: `Real callers are bursty: a page opens and sends 20 calls. A token bucket says yes to that and still holds the long-term rate.`, flip: `If the rule is sold to customers as "100 per minute", the sliding window counter matches those words better.` },
    { q: `Where does the limiter run?`, options: [{ n: 'Inside each API server', good: 'No extra network hop. Knows the user.', bad: 'Every language and service needs the library.' }, { n: 'In the gateway', good: 'One place for all services. Bad traffic stops early.', bad: 'Knows less about what a request really costs.' }, { n: 'As its own service', good: 'Shared by any system.', bad: 'One more call and one more thing to operate.' }], pick: 0, why: `We have one API and a few dozen servers. Middleware in the app is the fewest moving parts.`, flip: `When you have many services in several languages, move it to a [[gateway]] so that the rule is written once.` },
    { q: `What do we do when Redis fails?`, options: [{ n: 'Allow everything', good: 'Customers see no problem.', bad: 'No protection, perhaps during the attack that caused it.' }, { n: 'Block everything', good: 'Systems behind us are safe.', bad: 'A cache problem becomes a full outage.' }, { n: 'Rough local limits', good: 'Still some protection, and the API stays up.', bad: 'A second code path that must be tested.' }], pick: 2, why: `It keeps both promises roughly: the API stays up, and one caller still cannot send unlimited traffic.`, flip: `For a small internal API, plain "allow everything" is fine and saves you the extra code.` },
    { q: `How exact must the shared count be?`, options: [{ n: 'Ask Redis for every request', good: 'Correct to one request.', bad: 'One network trip each time.' }, { n: 'Take tokens in groups', good: 'Far fewer calls to Redis.', bad: 'Unused tokens on one server cannot help another.' }], pick: 0, why: `At about 200,000 checks a second, four Redis machines are enough. The simple way fits.`, flip: `At millions of requests a second, or with one extremely busy caller, take groups of tokens.` }
  ],
  failures: [
    { if: `Redis becomes slow instead of dead: 2 seconds per answer.`, then: `Without a timeout, all server threads wait and the API stops. With a 10 ms timeout and a circuit breaker, servers switch to local limits within a second or so. Test this by adding artificial delay.` },
    { if: `A Redis machine dies and its replica takes over.`, then: `The replica may have missed the last moments of updates, so some callers get a few extra requests. That is acceptable here. This data is only valuable for about a minute.` },
    { if: `An attacker uses 50,000 different IP addresses, each below the limit.`, then: `Per-caller limits do not see this. Add a global limit per endpoint that protects the database, and use a network-level defence in front. A rate limiter is one layer, not the whole defence.` },
    { if: `An operator types 10 instead of 1000 in a rule.`, then: `Thousands of good requests get 429 within seconds. Validate changes, start them in watch mode, alert when rejections jump, and keep the previous version so you can go back with one click.` },
    { if: `A caller ignores 429 and keeps sending as fast as it can.`, then: `Rejecting is cheap but not free. Remember in local memory that this key is blocked for the next few seconds, and answer 429 without asking Redis.` },
    { if: `The limiter trusts the <code>X-Forwarded-For</code> header to find the IP address.`, then: `Anyone can write any value in that header and get a fresh bucket each time. Use only the part added by your own load balancer.` }
  ],
  mistakes: [
    { m: `Reading the count, checking it in code, then writing it back.`, fix: `Two servers can read the same value. Make it one step in Redis with <code>INCR</code> or a script.` },
    { m: `Calling INCR and then EXPIRE as two separate commands.`, fix: `If the server dies in between, the key never expires and the caller may be blocked for ever. Put both in one script.` },
    { m: `Storing every request time for exactness.`, fix: `Ask how exact it must be. "About 5%" saves you 12 GB of memory in our numbers.` },
    { m: `Returning 500 or 403 for too many requests.`, fix: `Return 429 with <code>Retry-After</code>. Clients react to the status code.` },
    { m: `Limiting only by IP address.`, fix: `Hundreds of people can share one office IP. Prefer the API key or user id, and use IP only before login.` },
    { m: `Leaving out what happens when the limiter fails.`, fix: `Say it yourself, early: short timeout, local fallback, alert.` }
  ],
  lld: {
    zoom: `We open the <b>API server with limiter inside</b> box, and in it the middleware that runs before every handler. The Lua script from the deep dive is the Redis side; this is the Java side around it, and it holds the decisions that keep the limiter from ever taking the API down: which rules apply, which identity counts, what watch mode means, how a 10 ms timeout and a circuit breaker switch to a local fallback, and which rules fail closed. Redis, the rules database and metrics stay outside behind small interfaces.`,
    flow: [
      `The middleware builds a <code>RequestInfo</code> (API key, client IP from our own load balancer, path, plan, cost) and calls <code>RateLimiter.check</code>.`,
      `<code>RuleBook.matching(req)</code> returns the rules that apply, from an in-memory copy that a background task refreshes every 10 seconds. A request to <code>/login</code> may match two: "100 a minute per key" and "5 a minute per IP".`,
      `For each rule, the limiter picks the identity (the API key, or the IP for per-IP rules and callers without a key) and builds the bucket key <code>bucket:{rule}:{caller}</code>.`,
      `<code>take</code> asks <code>CircuitBreaker.allowCall()</code>. If Redis is healthy, <code>BucketStore.take</code> runs the script with a 10 ms timeout. A timeout or error counts as a failure; enough failures open the breaker, and Redis is not asked again for a few seconds.`,
      `Without Redis, the rule's <code>OnFailure</code> decides. ALLOW uses <code>LocalBuckets</code> with this server's share of the limit (the limit divided by the number of servers). BLOCK, used for login, rejects: fail closed.`,
      `A rule in WATCH mode that would reject only counts "would_block" in metrics. The first ENFORCE rule that rejects ends the check with a <code>Decision</code> holding its Retry-After; otherwise the request is allowed with the smallest "remaining" of all rules.`,
      `The middleware turns a rejection into <code>429</code> with <code>Retry-After</code>, and an allowance into the handler call plus an <code>X-RateLimit-Remaining</code> header.`
    ],
    classes: [
      { n: 'RateLimiter', kind: 'class', role: `Combines the rules into one decision, and owns the failure behaviour. The only class the middleware knows.`, has: ['RuleBook rules', 'BucketStore redis', 'LocalBuckets local', 'CircuitBreaker breaker', 'Metrics metrics', 'int servers'], does: ['Decision check(RequestInfo req)', 'private BucketResult take(String key, Rule rule, int cost)'] },
      { n: 'Rule', kind: 'record', role: `One row of the rules table, as an immutable value. Limits are data, so a new limit is a new row, not new code.`, has: ['String id', 'String pathPrefix', 'String plan  (null = any)', 'boolean perIp', 'double ratePerSecond', 'int burst', 'Mode mode', 'OnFailure onFailure'], does: ['boolean matches(RequestInfo r)'] },
      { n: 'Mode, OnFailure', kind: 'enum', role: `Two decisions that the page made in words, now as types: watch before enforce, and fail open or closed per rule.`, has: ['WATCH, ENFORCE', 'ALLOW (local share), BLOCK'] },
      { n: 'RequestInfo, Decision, BucketResult', kind: 'record', role: `What comes in, what goes out, and what one bucket says. All immutable.`, has: ['String apiKey, String clientIp, String path, String plan, int cost  (RequestInfo)', 'boolean allowed, long remaining, long retryAfterSeconds, String ruleId  (Decision)', 'boolean allowed, long remaining, long retryAfterSeconds  (BucketResult)'] },
      { n: 'RuleBook', kind: 'class', role: `The in-memory copy of the rules. A refresh builds a new list and swaps one <code>volatile</code> reference, so readers never see half a change.`, has: ['volatile List<Rule> all'], does: ['List<Rule> matching(RequestInfo r)', 'void replaceAll(List<Rule> fresh)'] },
      { n: 'BucketStore', kind: 'interface', role: `The shared buckets. The real one runs the Lua script in Redis with a 10 ms timeout and throws on any failure.`, does: ['BucketResult take(String key, double ratePerSecond, int burst, int cost)  // throws BucketStoreException'] },
      { n: 'LocalBuckets', kind: 'class', role: `Token buckets in this server's memory, used only while Redis is unavailable. Wrong in a controlled way.`, has: ['Map<String, Bucket> buckets  (ConcurrentHashMap)', 'LongSupplier nanoTime'], does: ['BucketResult take(String key, double ratePerSecond, int burst, int cost)'] },
      { n: 'CircuitBreaker', kind: 'class', role: `Stops asking a sick Redis after a few failures in a row, so requests do not each wait 10 ms for nothing.`, has: ['int threshold', 'long openNanos', 'AtomicInteger failures', 'volatile long openUntil'], does: ['boolean allowCall()', 'void success()', 'void failure()'] },
      { n: 'Metrics', kind: 'interface', role: `Counts allowed, blocked, would_block and fallback per rule. Watch mode is useless without it.`, does: ['void count(String ruleId, String outcome)'] }
    ],
    patterns: [
      { p: '[[circuit-breaker|Circuit breaker]]', where: 'CircuitBreaker around BucketStore', why: `The failure the page fears most is a <em>slow</em> Redis. After a few timeouts the breaker opens, and every request goes straight to the local fallback for a few seconds instead of waiting.` },
      { p: '[[behavioural-patterns|Strategy]], chosen by data', where: 'OnFailure on each Rule', why: `"Fail open" and "fail closed" are two behaviours selected per rule from the table, so login can be strict while ordinary endpoints stay up, as the clarifying question asked.` },
      { p: 'Copy-on-write', where: 'RuleBook.replaceAll', why: `Rules are read on every request and changed every few minutes at most. A new immutable list swapped in one step needs no lock on the hot path. See [[thread-safety]].` },
      { p: '[[testable-code|Dependency injection]]', where: 'Constructors, including LongSupplier nanoTime', why: `Tests control time and can make the fake <code>BucketStore</code> throw, so refills, the breaker and the fallback are tested without sleeping.` }
    ],
    code: { lang: 'Java 21', src: `public record Rule(String id, String pathPrefix, String plan, boolean perIp,
                   double ratePerSecond, int burst, Mode mode, OnFailure onFailure) {
  boolean matches(RequestInfo r) {
    return r.path().startsWith(pathPrefix) && (plan == null || plan.equals(r.plan()));
  }
}

public final class RateLimiter {
  private final RuleBook rules;
  private final BucketStore redis;                     // the Lua script, 10 ms timeout
  private final LocalBuckets local;
  private final CircuitBreaker breaker;
  private final Metrics metrics;
  private final int servers;                           // to split a limit into local shares

  public RateLimiter(RuleBook rules, BucketStore redis, LocalBuckets local,
                     CircuitBreaker breaker, Metrics metrics, int servers) {
    this.rules = rules; this.redis = redis; this.local = local;
    this.breaker = breaker; this.metrics = metrics; this.servers = servers;
  }

  public Decision check(RequestInfo req) {
    long remaining = Long.MAX_VALUE;
    for (Rule rule : rules.matching(req)) {
      String who = rule.perIp() || req.apiKey() == null ? "ip:" + req.clientIp() : "key:" + req.apiKey();
      BucketResult r = take("bucket:" + rule.id() + ":" + who, rule, req.cost());
      if (r.allowed()) { metrics.count(rule.id(), "allowed"); remaining = Math.min(remaining, r.remaining()); continue; }
      if (rule.mode() == Mode.WATCH) { metrics.count(rule.id(), "would_block"); continue; }  // record only
      metrics.count(rule.id(), "blocked");
      return new Decision(false, 0, r.retryAfterSeconds(), rule.id());   // first enforced "no" wins
    }
    return new Decision(true, remaining, 0, null);
  }

  private BucketResult take(String key, Rule rule, int cost) {
    if (breaker.allowCall()) {
      try {
        BucketResult r = redis.take(key, rule.ratePerSecond(), rule.burst(), cost);
        breaker.success();
        return r;
      } catch (BucketStoreException e) {               // timeout or connection error
        breaker.failure();
      }
    }
    metrics.count(rule.id(), "fallback");
    return switch (rule.onFailure()) {
      case BLOCK -> new BucketResult(false, 0, 1);     // login: fail closed
      case ALLOW -> local.take(key, rule.ratePerSecond() / servers,   // this server's share
                               Math.max(1, rule.burst() / servers), cost);
    };
  }
}

final class LocalBuckets {
  private final Map<String, Bucket> buckets = new ConcurrentHashMap<>();
  private final LongSupplier nanoTime;
  LocalBuckets(LongSupplier nanoTime) { this.nanoTime = nanoTime; }

  BucketResult take(String key, double ratePerSecond, int burst, int cost) {
    Bucket b = buckets.computeIfAbsent(key, k -> new Bucket(burst, nanoTime.getAsLong()));
    synchronized (b) {                                 // one lock per bucket: other callers never wait
      long now = nanoTime.getAsLong();
      b.tokens = Math.min(burst, b.tokens + (now - b.lastNanos) / 1e9 * ratePerSecond);  // refill on read
      b.lastNanos = now;
      if (b.tokens < cost) return new BucketResult(false, 0, (long) Math.ceil((cost - b.tokens) / ratePerSecond));
      b.tokens -= cost;
      return new BucketResult(true, (long) b.tokens, 0);
    }
  }

  private static final class Bucket {
    double tokens; long lastNanos;                     // guarded by the bucket itself
    Bucket(double tokens, long lastNanos) { this.tokens = tokens; this.lastNanos = lastNanos; }
  }
}

final class CircuitBreaker {
  private final int threshold;
  private final long openNanos;
  private final LongSupplier nanoTime;
  private final AtomicInteger failures = new AtomicInteger();
  private volatile long openUntil;

  CircuitBreaker(int threshold, Duration open, LongSupplier nanoTime) {
    this.threshold = threshold; this.openNanos = open.toNanos();
    this.nanoTime = nanoTime; this.openUntil = nanoTime.getAsLong();   // starts closed
  }
  boolean allowCall() { return nanoTime.getAsLong() - openUntil >= 0; } // subtraction is safe if nanoTime wraps
  void success() { failures.set(0); }
  void failure() {
    if (failures.incrementAndGet() >= threshold) {     // e.g. 5 in a row: skip Redis for a few seconds
      openUntil = nanoTime.getAsLong() + openNanos;
      failures.set(0);
    }
  }
}` },
    conc: `<p>Hundreds of request threads call <code>check</code> at once. Across servers, the shared count is protected by Redis running the script as one uninterrupted step, so Java needs no lock for it. Inside one server there are three pieces of shared state, each with the lightest tool that is enough. <code>RuleBook</code> holds an immutable list behind a <code>volatile</code> reference: readers take the reference once, and a refresh swaps it. <code>LocalBuckets</code> uses a <code>ConcurrentHashMap</code> to find a bucket and a <code>synchronized</code> block on that one bucket to refill and spend, so only threads for the same caller ever wait for each other, for nanoseconds. <code>CircuitBreaker</code> uses an <code>AtomicInteger</code> and a <code>volatile</code> long; two threads may open it at the same moment, which is harmless.</p><p>Idle local buckets are removed by a small task every minute, or the map would grow during a long Redis outage.</p>`,
    extend: `<p>A new algorithm, such as the sliding window counter for "sold as 100 per minute" customers, is a second <code>BucketStore</code> with its own script, chosen per rule. The global per-endpoint limit from the failures list is just a rule whose identity is the endpoint, not the caller. The third twist (taking tokens in groups) wraps <code>BucketStore</code> in a class with the same interface that takes 500 at a time and spends them locally. That is the Open/Closed idea from [[solid]]: <code>RateLimiter</code> does not change for any of these.</p><p>What we did not abstract: identity. "API key, else IP" is one line. If user ids, organisations and IP ranges arrive, an <code>IdentityResolver</code> earns its place then.</p>`,
    test: `<p>Unit tests use a fake <code>BucketStore</code>, a manual clock as <code>LongSupplier</code>, and a recording <code>Metrics</code>. One behaviour per test: a WATCH rule that would block allows the request and counts "would_block"; of two rules, the enforced one that rejects decides; "remaining" is the smallest of all rules; after 5 store failures, the 6th request does not call the store; after the open time, the store is called again; a BLOCK rule rejects while Redis is down; an ALLOW rule falls back to a local share of 10 when the limit is 100 and there are 10 servers.</p><p>For <code>LocalBuckets</code>, call <code>take</code> from 16 threads 10,000 times with no time passing and assert exactly <code>burst</code> successes. An integration test runs the real script against Redis in a container with an added network delay, to prove the 10 ms timeout really triggers.</p>`
  },
  twists: [
    { q: `Now limits are paid monthly quotas, such as 1 million calls a month, and customers are billed for what they use.`, a: `Go back to <b>Ask</b>. "A few per cent over is fine" was true for protection, and it is not true for money. Buckets in Redis may lose their state, so they stay as the fast per-minute guard, but they are no longer the record. A new part appears: each server sends a usage event per request, or a small sum per second, to a durable log, and a worker adds them into a usage table per customer and month. Billing reads only that table. The monthly check can be a few seconds late, so the API reads a cached usage total. When Redis fails, we still fail open, and bill afterwards from the log. See [[streams]].` },
    { q: `Now the API runs in three regions, and a caller's 100 a minute is one limit across all of them.`, a: `Go back to <b>Ask</b> and <b>Draw</b>, where we chose one region. Asking one central Redis from another continent adds 100 ms or more to every request, which breaks the 5 ms goal. So each region keeps its own buckets and the regions share their counts in the background every second. A caller who sprays all three regions at once may get a bit more than 100 for a second or two. If that is too loose, give each region a fixed share, such as 40, 30 and 30, matched to where the caller's traffic usually lands. The script, 429 with Retry-After and the local fallback stay the same.` },
    { q: `Now there are 20 million checks a second, 100 times more, and one customer alone sends 1 million a second.`, a: `Go back to <b>Size</b>. One check per request to Redis would need about 400 machines, and the big customer's single bucket becomes a hot key that no machine can serve. The decision "How exact must the shared count be?" flips to taking tokens in groups: each server takes, say, 500 tokens at a time and spends them from memory, so Redis sees up to 500 times fewer calls. The two-stage design becomes the default: a generous local limit first, the shared one second. The big customer might get a dedicated Redis machine. Exactness falls to a few per cent, which the requirements allow. Token buckets and the fallback stay.` }
  ],
  pitch: `The limiter runs as middleware before our real code, so a rejected request costs almost nothing. Each caller and rule has a token bucket in Redis: two numbers, the tokens left and the last update time. A Lua script refills, checks and subtracts in one step, so servers cannot both spend the last token. I chose token bucket because our callers are bursty. Rules live in a database and each server keeps a copy, refreshed every few seconds. A rejected caller gets a 429 with Retry-After. At peak we expect about 200,000 checks a second, so counters are spread over about four Redis machines. The biggest risk is the limiter itself, so the Redis call has a 10 millisecond timeout and falls back to a rough local limit. New rules start in watch mode, so we see who would be blocked first.`,
  asks: [
    { q: `Why a Lua script and not a Redis transaction?`, a: `MULTI and EXEC send a fixed list of commands. My decision depends on the value I just read, so I would need WATCH and retries when someone else changed the key. Under heavy load those retries are common. The script reads, decides and writes in one go.` },
    { q: `What if the two rules for one request live on different Redis machines?`, a: `A script can only touch keys on one machine, so I make two calls, in parallel. If one rule allows and the other rejects, a token was spent for nothing. I accept that small error. If it mattered, I would use a hash tag so that all buckets of one caller are on the same machine.` },
    { q: `How do you choose the number for a limit?`, a: `I start from what the system can survive, measured with a load test, and from what real callers do today. I would set it well above the busiest normal customer, run it in watch mode for a week, and then enforce it.` },
    { q: `Would this stop a denial-of-service attack?`, a: `Only a small one. The request has already reached our servers and used a connection. A large flood must be stopped at the network edge or by a provider such as a CDN. This limiter is mainly for fairness and for accidents, like a customer's script in an endless loop.` },
    { q: `How would you limit work that is slow but not frequent?`, a: `Requests per second is the wrong unit for that. I would limit how many may run at the same time per caller: take a slot at the start and give it back at the end. The slot needs an expiry time, because a crashed server never gives it back.` },
    { q: `Do we lose anything by keeping counters only in memory?`, a: `If both copies are lost, every bucket starts full. Callers get one extra burst. That is a fair price for speed. If these were paid monthly quotas, I would store them durably.` }
  ],
  quiz: [
    { q: `The limit is 100 a minute in fixed clock-minute windows. How many requests can arrive within two seconds?`, o: ['100', '200', '1,000', 'No limit at all'], a: 1, why: `100 in the last second of one minute and 100 in the first second of the next. Both windows are within the rule.` },
    { q: `One token is left. Two servers run "read, check, write" at the same time. What happens?`, o: ['One waits for the other', 'Both are rejected', 'Redis returns an error', 'Both are allowed'], a: 3, why: `Both read 1 before either writes 0. Only a single atomic step, such as a script, prevents this.` },
    { q: `Why does the script ask Redis for the time, when the server already knows it?`, o: ['All servers then share one clock', 'It is faster', 'Redis refuses times from clients', 'It saves memory'], a: 0, why: `Server clocks differ a little. With several clocks, the refill amount would depend on which server got the request.` },
    { q: `Redis starts answering in 2 seconds instead of 1 ms. What saves the API?`, o: ['More Redis memory', 'A larger bucket', 'A short timeout and a local fallback', 'Returning 429 to everyone until it is fast'], a: 2, why: `Slow dependencies are dangerous because requests pile up waiting. The timeout limits the waiting, and the fallback keeps some protection.` },
    { q: `You have a hard limit of 50 calls a second at an old partner system, which breaks on bursts. Which algorithm fits best?`, o: ['Leaky bucket', 'Token bucket with a large burst', 'Fixed window per minute', 'No limit, only retries'], a: 0, why: `A leaky bucket sends requests out at a steady pace. The token bucket would let a burst through, which is exactly what breaks the partner.` },
    { q: `Why run a new rule in watch mode first?`, o: ['It uses less CPU', 'Redis needs time to warm up', 'To find good customers it would block', 'Clients must be updated before it can work'], a: 2, why: `Real traffic is always stranger than you expect. Watch mode shows the mistakes without any customer feeling them.` }
  ],
  recap: [`When many servers share a number, move the whole decision to where the number lives.`, `Two numbers per caller are enough. You can calculate the refill when you need it, with no background job.`, `A protective part must not become the thing that takes you down. Give it a timeout and a fallback.`, `Ask how exact the answer must be. A little slack often makes a design much cheaper.`, `An error message is part of your API: say what happened and when to try again.`, `Release new blocking rules in watch mode first.`],
  sources: [
    { t: 'Stripe: Scaling your API with rate limiters', u: 'https://stripe.com/blog/rate-limiters' },
    { t: 'Cloudflare: How we built rate limiting capable of scaling to millions of domains', u: 'https://blog.cloudflare.com/counting-things-a-lot-of-different-things/' },
    { t: 'Redis tutorial: five rate limiters compared', u: 'https://redis.io/tutorials/howtos/ratelimiting/' },
    { t: 'RFC 6585: status code 429 Too Many Requests', u: 'https://www.rfc-editor.org/rfc/rfc6585.html' },
    { t: 'Hello Interview: Design a distributed rate limiter', u: 'https://www.hellointerview.com/learn/system-design/problem-breakdowns/distributed-rate-limiter' }
  ]
});
