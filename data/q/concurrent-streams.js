SD.q({
  id: 'concurrent-streams',
  story: `Think of a library with two reading lamps for each family. You take a lamp at the desk, and you must come back every few minutes to have your card stamped. If a family member asks for a third lamp, the librarian looks at the cards and says no. If somebody leaves through the window with a lamp in their bag, their card is not stamped any more. After three missed stamps the librarian puts a fresh lamp on the desk. Nobody has to search for the person.`,
  core: `Counting to two sounds trivial. But two devices can press Play <b>in the same instant</b>, and both see "one screen in use". And screens stop without telling you: someone pulls the plug of a TV. If you never free that place, a paying customer is locked out by their own ghost. So you need a check that cannot be split in two, and a permission that ends by itself. After that comes a question about values: if your counter is broken, does everybody watch, or nobody?`,
  clarify: [
    { q: `What counts as a screen: a login, a device, or a video that is playing?`, a: `A device that is playing a video now.`, why: `People may be logged in on ten devices. Only playing uses a place, so we control the moment of pressing Play and not the login.` },
    { q: `What happens to the third person?`, a: `They see which devices are playing and can stop one of them.`, why: `So the check must return a list and not only "no". It also means that a running stream must be able to learn that it lost its place.` },
    { q: `How strict must it be? Is a third screen for one minute a disaster?`, a: `No. A short overlap is acceptable. Locking out a paying customer is not.`, why: `This is the most useful answer. It is about fairness and not about money in an account, so when in doubt we let people watch. See [[availability]].` },
    { q: `A TV loses power. How long may its place stay blocked?`, a: `At most about 3 minutes. Not at all for the same TV when it starts again.`, why: `It decides how long a permission lasts, and gives us a special rule for the same device.` },
    { q: `Does a paused video count?`, a: `Yes, for 10 minutes. After that the place is free.`, why: `Otherwise a paused film on a forgotten tablet blocks the family all evening.` },
    { q: `How many people watch at the same time?`, a: `30 million streams at the peak.`, why: `Each one reports regularly, so the reports are the real load. Starting a film is rare in comparison.` }
  ],
  fr: [`Allow a stream to start only if the account has a free screen.`, `Free the screen when playing ends, also after a crash or a lost network.`, `Show which devices are playing, and let a person stop one.`, `Respect the plan: 1, 2 or 4 screens.`],
  out: [`Delivering the video (see [[q:video-streaming|video streaming]])`, `Finding accounts that are shared between households`, `Films downloaded for a flight`, `Logging in (see [[q:login-system|login]])`],
  nfr: [
    { k: 'Speed at start', v: 'The check adds less than 50 ms for 99% of starts', why: 'People judge a service by the time from Play to picture. This check comes on top of everything else.' },
    { k: 'Availability', v: 'Playing continues even if the limiter is completely down', why: 'The limiter protects some income. Stopping 30 million films would cost far more.' },
    { k: 'Correctness', v: 'Two starts at the same moment never both get the last place, in normal operation', why: 'Otherwise the limit can be passed simply by pressing Play together.' },
    { k: 'Release after a crash', v: 'Within 3 minutes', why: 'Short enough to wait, and long enough to survive a bad Wi-Fi moment.' }
  ],
  est: {
    inputs: [
      { k: 'now', l: 'Streams at the same time', v: 3e7, min: 100, max: 5e8 },
      { k: 'beat', l: 'Seconds between two reports', v: 60, min: 5, max: 900 },
      { k: 'miss', l: 'Missed reports before the place is free', v: 3, min: 1, max: 10 },
      { k: 'len', l: 'Minutes watched per start', v: 45, min: 1, max: 240 },
      { k: 'bytes', l: 'Memory per stream', v: 200, min: 50, max: 2000, u: 'B' },
      { k: 'ops', l: 'Checks per second on one Redis machine', v: 50000, min: 1000, max: 500000 }
    ],
    rows: [
      { l: 'Reports per second', f: v => v.now / v.beat, n: 'The real load. Doubling the time between reports halves it.' },
      { l: 'Starts per second', f: v => v.now / (v.len * 60), n: 'In a steady state, as many start as end. Only these need the strict check.' },
      { l: 'Seconds a place stays blocked after a crash', f: v => v.beat * v.miss, u: 's', n: 'The price of fewer reports. These two rows pull against each other.' },
      { l: 'Memory for all places', f: v => v.now * v.bytes, u: 'B', n: 'Small enough for the memory of one machine, with nothing left over for safety.' },
      { l: 'Redis machines needed', f: v => Math.ceil((v.now / v.beat + v.now / (v.len * 60)) / v.ops), u: 'machines', n: 'Set by the number of checks and not by memory. Each has a copy that can take over.' }
    ],
    so: `About 11,000 starts and 500,000 reports a second. <b>So 98% of the work is "I am still here", and only 2% is the question that we care about.</b> The memory is tiny: 6 GB. Every account is independent, so the data splits perfectly by account id, and about 11 small machines are enough. Try 10 seconds between reports: the place is free after 30 seconds, but you need six times the machines.`
  },
  api: [
    { sig: `POST /v1/playback/start\n{ "titleId": "t_81", "deviceId": "tv_3" }\n-> 200 { "sessionId": "s_55", "reportEverySeconds": 60, "manifestUrl": "...", "license": "..." }\n-> 409 { "error": "too_many_screens", "limit": 2,\n         "playing": [{ "sessionId": "s_41", "device": "Kitchen tablet", "title": "..." }] }`, d: `Asks for a place and starts the film in one request. <code>409</code> returns the list, so the app can show a useful message at once.` },
    { sig: `POST /v1/playback/{sessionId}/report\n{ "state": "playing", "position": 1834 }\n-> 200 { "continue": true }\n-> 200 { "continue": false, "reason": "stopped_from_other_device" }`, d: `"I am still here." It also saves the position in the film, which we need anyway. Note that "no" is a normal answer, and a missing answer is something else.` },
    { sig: `DELETE /v1/playback/{sessionId}\n-> 204`, d: `The viewer pressed Stop, or another device ends this stream. It is a courtesy that frees the place early. If another device did it, we remember the stopped session for some minutes, so that its next report cannot take the place back.` },
    { sig: `acquire(accountId, deviceId, sessionId, limit) -> { ok, playing }\nrenew(accountId, deviceId, sessionId, limit)   -> { ok }\nrelease(accountId, deviceId, sessionId)`, d: `The limiter inside. Three small functions, and each one is a single atomic step in the store.` }
  ],
  data: [
    { t: 'places:{account_id}', store: 'Redis hash, sharded by account', cols: [['device_id', 'field'], ['session_id', 'text', 'The current stream on this device'], ['ends_at', 'timestamp', 'Store time plus 180 seconds'], ['title, name', 'text', 'For the message to the family']], why: `One small object per account, with at most a few entries. All places of an account are on one machine, so one script can check and change them together. One entry per <em>device</em> means that a TV which restarts replaces its own old entry.` },
    { t: 'plans', store: 'Relational database, cached', cols: [['account_id', 'bigint, primary key'], ['screens', 'int', '1, 2 or 4'], ['valid_until', 'date']], why: `Rarely changes and is owned by the billing team. We read the limit at each start and cache it for some minutes.` },
    { t: 'playback_events', store: 'Event log, then a data warehouse', cols: [['account_id, session_id', 'key'], ['event', 'started, refused, stopped, allowed_without_check'], ['at', 'timestamp']], why: `It answers "why was I locked out yesterday?", and shows how many extra screens we gave away while the limiter was down.` }
  ],
  evolve: [
    { n: 'A number per account', how: `At Play: read <code>screens_in_use</code>. If it is less than 2, add 1. At Stop, subtract 1.`, breaks: `Two errors at once. The TV and the tablet both read 1 and both write 2, so three screens play. And if the power fails, nobody subtracts. After two such evenings the account is locked forever.` },
    { n: 'Rows and a transaction', how: `One row for each stream. At Play: lock the account, count the rows, insert one. The lock removes the first error.`, breaks: `The row of the TV without power is still there. A nightly cleaning job helps tomorrow, and the family wants to watch tonight.` },
    { n: 'Places that end by themselves', how: `Each row has an end time, 180 seconds from now. The player reports every 60 seconds and moves it forward. When counting, ignore rows that have ended. This is called a [[distributed-locks|lease]].`, breaks: `Correct now. But 500,000 reports a second are written to a database on disk, for data that is worthless three minutes later.` },
    { n: 'Keep the places in memory, split by account', how: `A Redis machine holds all places of an account. A script does "remove ended, count, add" in one step. If a machine is lost, the next reports fill the new one.`, breaks: `The limiter is now needed for every Play. If it is down, nobody can watch.` },
    { n: 'Decide what happens when it is down, and make the limit real', how: `No answer within 100 ms means: let them watch, and write it down. To stop changed apps that never report, the key that opens the video must be renewed regularly, and it is renewed only for a valid place.`, breaks: `Good for tens of millions of streams. What remains are product questions, such as families in two homes.` }
  ],
  diagram: {
    nodes: [
      { id: 'tv', l: 'Living room TV', kind: 'client', c: 0, r: 0.7, d: `Asks for a place when someone presses Play, and reports every 60 seconds. It keeps one to two minutes of video in advance.`, x: `The reports stop. Its place ends after 3 minutes. If the same TV starts again, it gets its place back immediately.` },
      { id: 'tab', l: 'Tablet', kind: 'client', c: 0, r: 2.4, d: `A second device of the same account. It may press Play in the same second as the TV.`, x: `The same as for the TV. Devices know nothing about each other.` },
      { id: 'cdn', l: 'CDN', kind: 'cache', c: 1, r: 0, d: `Delivers the encrypted video to all devices. It does not count screens, because the files are useless without a key.`, x: `Films stop or switch to another CDN. This has nothing to do with the limit.` },
      { id: 'gw', l: 'API gateway', kind: 'lb', c: 1, r: 1.5, d: `Checks the login and passes requests on. It adds the account id from the token, so no device can claim another account.`, x: `No new films start, and running ones continue. Several copies run in different data centres.` },
      { id: 'play', l: 'Playback service', kind: 'service', c: 2, r: 0.7, d: `Handles start, report and stop. It asks the limiter, and it decides what to do if the limiter does not answer.`, x: `Other copies take over. Players that get no answer continue and try again.` },
      { id: 'lic', l: 'Licence server', kind: 'service', c: 2, r: 2.4, d: `Gives out the key that opens the video, valid for about 10 minutes. It renews the key only if the stream still has a place. This is what makes the limit real.`, x: `Films run until their key ends. So give keys a bit more time than needed, and run this service in several places.` },
      { id: 'plans', l: 'Plans', kind: 'db', c: 3, r: 0, d: `How many screens the account has paid for. Cached for some minutes.`, x: `Use the cached value. If there is none, assume the largest plan. This mistake costs us almost nothing.` },
      { id: 'lim', l: 'Screen limiter', kind: 'service', c: 3, r: 1.5, d: `Runs the three small scripts: take a place, renew it, give it back. It knows nothing about films or billing.`, x: `The playback service lets people watch without a check and records it.` },
      { id: 'store', l: 'Places\n(Redis)', kind: 'cache', c: 4, r: 1.5, d: `The places of each account, split over about 11 machines by account id. Each machine has a copy that can take over.`, x: `The copy takes over in seconds. It may miss the last few places, and the next reports bring them back within a minute.` },
      { id: 'q', l: 'Playback events', kind: 'queue', c: 3, r: 2.8, d: `A record of starts, refusals and starts without a check. The viewer does not wait for it.`, x: `We lose some history. No film is affected.` },
      { id: 'hist', l: 'History', kind: 'db', c: 4, r: 2.8, d: `Used by customer support, and to see how often the limit is reached or was not enforced.`, x: `Reports are late. The queue keeps the events until it returns.` }
    ],
    edges: [['tv', 'gw', 'play, report'], ['tab', 'gw', 'play, report'], ['tv', 'cdn', 'video'], ['gw', 'play'], ['gw', 'lic', 'renew key'], ['play', 'plans', 'how many?'], ['play', 'lim', 'take, renew'], ['lic', 'lim', 'still valid?'], ['lim', 'store', 'one script'], ['lim', 'q', 'record', 1], ['q', 'hist', 'store', 1]],
    flows: [
      { n: 'Start a film', steps: [['tv', 'gw', 'Someone presses Play on the TV.'], ['gw', 'play', 'The gateway adds the account id from the login token.'], ['play', 'plans', 'This account has paid for two screens.'], ['play', 'lim', '"A place for the TV, please. The limit is 2."'], ['lim', 'store', 'One script removes ended places, counts 1, and adds the TV until 180 seconds from now.'], ['tv', 'gw', 'The TV gets the address of the video and a first key.'], ['tv', 'cdn', 'The film starts. From now on the TV reports every 60 seconds.']] },
      { n: 'The third screen', steps: [['tab', 'gw', 'The tablet presses Play while the TV and a phone are playing.'], ['gw', 'play', 'The request arrives at another copy of the service. That makes no difference.'], ['play', 'lim', '"A place for the tablet, please. The limit is 2."'], ['lim', 'store', 'The script counts 2 valid places and changes nothing. It returns the two entries.'], ['tab', 'gw', 'The tablet shows: "TV and Anna\'s phone are playing. Stop one?" The viewer chooses the phone.'], ['play', 'lim', 'In one step, the phone\'s place is given to the tablet. Nobody else can take it in between.'], ['tab', 'gw', 'The tablet starts. At its next report the phone hears "no" and shows why it stopped.']] },
      { n: 'The power fails', steps: [['tv', 'gw', 'The last report of the TV is at 20:00:00. Then the power goes off.'], ['lim', 'store', 'Its place is valid until 20:03:00. Nothing happens in the meantime.'], ['tab', 'gw', 'At 20:01 the tablet and the phone both want to play.'], ['lim', 'store', 'Only one gets a place, because the TV still counts. The other sees the TV in the list and can stop it.'], ['tv', 'gw', 'If the power returns at 20:02, the TV presses Play again.'], ['lim', 'store', 'The script finds an entry for this TV and replaces it, if it is still there. No waiting.']] },
      { n: 'The limiter is down', steps: [['tv', 'gw', 'Someone presses Play during a failure.'], ['gw', 'play', 'The request arrives as usual.'], ['play', 'lim', 'No answer within 100 ms. After several failures the service stops asking for a while.'], ['tv', 'gw', 'The film starts anyway, with a key for 10 minutes.'], ['play', 'lim', 'When the limiter is back, the next report of the TV takes a place, as if it were new.']] }
    ]
  },
  deep: [
    { t: 'The check that cannot be split', h: `<p>Look at what happens without care. The limit is 2, and one phone is playing.</p><ol><li>The TV asks: how many? Answer: 1.</li><li>The tablet asks: how many? Answer: 1.</li><li>The TV writes its place. The tablet writes its place.</li></ol><p>Three screens. Every step was right, and the result is wrong, because time passed between reading and writing. This is a <b>race condition</b>. It is the same error as selling the last ticket twice.</p><p>The cure is to do reading, deciding and writing in one step, at a place where only one such step happens at a time. In Redis this is a script. In DynamoDB it is a conditional write: "save this only if the version is still 7". In SQL you lock the account's row first. All three are correct. The important thing is that <b>the decision is made where the data is</b>, and not in your service.</p><p>Why is this cheap here? Because the lock covers one account, and an account has perhaps five devices. Millions of accounts never wait for each other. Always look for the smallest thing that must be protected.</p>`, code: `-- KEYS[1] = places:{account}   ARGV: device, session, limit, seconds, 'start' or 'report'\nlocal now = tonumber(redis.call('TIME')[1])\nlocal device, session = ARGV[1], ARGV[2]\nlocal all, used = redis.call('HGETALL', KEYS[1]), 0\nfor i = 1, #all, 2 do                        -- field, value, field, value ...\n  local ends, owner = string.match(all[i + 1], '^(%d+)|(.*)$')\n  if tonumber(ends) <= now then redis.call('HDEL', KEYS[1], all[i])   -- ended by itself\n  elseif all[i] ~= device then used = used + 1               -- other devices only\n  elseif ARGV[5] == 'report' and owner ~= session then\n    return {0, -1} end                       -- a newer stream runs on this device\nend\nif used >= tonumber(ARGV[3]) then return {0, used} end      -- no free place\nredis.call('HSET', KEYS[1], device, (now + ARGV[4]) .. '|' .. session)\nredis.call('EXPIRE', KEYS[1], ARGV[4])       -- an unused account leaves no trace\nreturn {1, used + 1}` },
    { t: 'Leases: permission with an end', h: `<p>A normal lock stays until someone opens it. If the owner dies, it stays closed. A <b>lease</b> is a lock with an end time. The owner must renew it, and if it goes silent, the place becomes free without anyone doing anything.</p><p>The length is a compromise. Long leases need few reports, but a crashed TV blocks its place longer. Short ones react quickly, but one bad minute of Wi-Fi throws a viewer out. With a report every 60 seconds and 180 seconds of validity, two reports may be lost.</p><p>You can see this compromise in real products. Netflix's help page says that after stopping on one device you may have to wait 5 to 10 minutes before another one can play.</p><p>Two rules make leases safe:</p><ul><li><b>One clock.</b> The end time is calculated and compared by the store only. If each server used its own clock, a server running two minutes ahead would free places that are in use. See [[clocks]].</li><li><b>The owner may have lost it without knowing.</b> A laptop sleeps for an hour and wakes up. It believes that it has a place, but somebody else may have it now. So a renewal is not simply "extend my time". It runs the same check as a start.</li></ul><p>With these rules, one script serves both start and report. The only difference: a report is refused if a newer stream has started on the same device.</p>` },
    { t: '"No answer" is different from "no"', h: `<p>The player sends a report and one of three things happens. Beginners often treat the last two in the same way.</p><table><thead><tr><th>Answer</th><th>Meaning</th><th>The player does</th></tr></thead><tbody><tr><td>continue</td><td>The place is yours</td><td>Goes on</td></tr><tr><td>stop</td><td>Your place was given to another device</td><td>Stops and shows why</td></tr><tr><td>nothing, or an error</td><td>We do not know</td><td>Goes on, and tries again soon</td></tr></tbody></table><p>If the third case stopped the film, a failure of one small service would end 30 million films in the same minute. People would all press Play again, and this wave would keep the service down.</p><p>So we <b>fail open</b>: no information means "allowed". The other way, <b>fail closed</b>, is right when a mistake is worse than waiting: for a payment, for access to medical files, for opening a door. Neither is right in general. Ask: what does a wrong yes cost, and what does a wrong no cost? Here a wrong yes is one extra screen for an hour. A wrong no is an angry customer who pays.</p><p>Fail open needs a limit and a record. The key is valid for 10 minutes only, so after the failure everyone is checked again. And count how often it happens, or you will not notice that the limiter has been dead for a month.</p>` },
    { t: 'Why the app alone cannot enforce it', h: `<p>So far we have trusted the player: it asks, it reports, it stops when told. Someone can change the app so that it never reports, or copy the address of the video and play it elsewhere.</p><p>Real enforcement has to be at something the player <b>cannot do without</b>. The video files are encrypted, and the player needs a key from the licence server. This is called DRM. If the key is valid for 10 minutes, the player has to come back, and then we look at the place. No place, no new key. Brightcove, a video platform, describes this way: it checks the number of streams when the licence is renewed during playback. It also shows the cost, since more renewals mean more licences to pay for.</p><p>Why not do everything with keys and drop the reports? Keys are renewed every 10 minutes, so a crashed TV would block its place for more than 10 minutes. Reports are cheap and make the system quick. Keys are slower and make it strict. They do two different jobs.</p><p>Do not go further than the problem deserves. Every extra control also hits honest people, with old TVs and bad networks. If 1 in 1,000 viewers cheats, and your control annoys 1 in 100, you have made things worse.</p>` }
  ],
  decisions: [
    { q: `What happens when the limiter cannot be reached?`, options: [{ n: 'Let people watch', good: 'A failure stays invisible.', bad: 'For a while the limit does not exist.' }, { n: 'Refuse', good: 'The rule is always kept.', bad: 'A small service can stop the whole product.' }], pick: 0, why: `A wrong yes costs nearly nothing, and a wrong no hits people who paid.`, flip: `If each extra stream costs real money, for example a boxing match with a price per view, refuse new starts after a short grace time, but let running streams continue.` },
    { q: `Who loses when all places are taken?`, options: [{ n: 'The newest device is refused', good: 'Nobody is interrupted in the middle of a film.', bad: 'A forgotten tablet in the kitchen blocks you.' }, { n: 'The oldest stream is stopped', good: 'Play always works for the person who is there now.', bad: 'Family members throw each other out.' }, { n: 'Show the list and let them choose', good: 'People solve it themselves.', bad: 'A bit more to build, and someone can still be annoying.' }], pick: 2, why: `We cannot know which screen is watched. The family can, and we have the list already.`, flip: `For music with one stream per account, stop the oldest. The person who presses Play is nearly always the one with the headphones on.` },
    { q: `Where do we keep the places?`, options: [{ n: 'Redis', good: 'Very fast and simple scripts. Cheap for 500,000 reports a second.', bad: 'A failure can lose the last second of changes.' }, { n: 'DynamoDB with conditional writes', good: 'Nothing is lost, and there are no machines to run.', bad: 'You pay for each of 43 billion reports a day.' }, { n: 'The main SQL database', good: 'You already have it, and transactions are easy.', bad: 'Constant writes for data that lives 3 minutes.' }], pick: 0, why: `A lost place comes back with the next report. This data heals itself, so it does not need expensive storage.`, flip: `With 20,000 streams there are only about 330 reports a second. Take the database that you have.` },
    { q: `How often do players report?`, options: [{ n: 'Every 10 seconds', good: 'A crashed TV is noticed after 30 seconds.', bad: 'Six times the load, all the time.' }, { n: 'Every 60 seconds', good: 'Moderate load, free after 3 minutes.', bad: 'A short wait after a crash.' }, { n: 'Every 10 minutes', good: 'Hardly any load.', bad: 'Half an hour of waiting after a crash.' }], pick: 1, why: `The most common case, the same TV starting again, needs no waiting at all. For the others, the list offers a way out.`, flip: `If the report also saves the position in the film, and the product wants that exact to 10 seconds, you pay for the traffic anyway.` }
  ],
  failures: [
    { if: `A Redis machine dies, and its copy misses the last second of changes.`, then: `A few places are missing, so an account might get a third screen for a short time. With the next report, each playing device takes its place again. If three devices report and only two places exist, the last one is told to stop. To be kind, let a running film finish and refuse only the next start.` },
    { if: `The whole limiter is down for 20 minutes.`, then: `Starts and reports go on without it. When it returns, 30 million players would report at once, so they spread their reports over the 60 seconds, as they do normally. The places are full again after about one minute.` },
    { if: `The Wi-Fi at home fails for two minutes during a film.`, then: `The player has one to two minutes of video in store and goes on. Two reports are missed. The place is valid for three, so when the network returns, everything continues as if nothing had happened.` },
    { if: `A laptop is closed for an hour and opened again.`, then: `Its place ended long ago. The first report runs the full check. If there is a free place, the film continues. If not, the viewer sees who is playing. The laptop must not assume that it still has its old place.` },
    { if: `A big football match starts, and 10 million people press Play within two minutes.`, then: `That is about 83,000 starts a second instead of 11,000. Because reports are the main load anyway, the limiter has room: together about 14% more. The plans database is in more danger, so its answers are cached. If something has to give, let people start without a check.` },
    { if: `Someone changes their app so that it uses the same device id on five TVs.`, then: `Each start replaces the entry of the one before. The older TV has an old session id, so its next report or key renewal is refused. Five TVs with one id can play only one film.` }
  ],
  mistakes: [
    { m: `Counting up at Play and down at Stop.`, fix: `A Stop that never comes locks out a customer. Store places with an end time and count the valid ones.` },
    { m: `Reading the count in one call and writing in another.`, fix: `Two devices can read the same number. Do it in one atomic step in the store.` },
    { m: `Stopping the film when a report gets no answer.`, fix: `Stop only for a clear "no". Silence says something about the network, not about the viewer.` },
    { m: `Counting logins instead of films that are playing.`, fix: `People stay logged in on old phones for years. Check when they press Play.` },
    { m: `Using the device's clock for the end time.`, fix: `TV clocks can be wrong by years. Only the store's clock counts.` },
    { m: `Answering only "too many screens".`, fix: `Say which devices are playing and offer to stop one. It saves a call to customer support.` }
  ],
  lld: {
    zoom: `We open the <b>Playback service</b> box. The Lua script in the deep dive already makes one check atomic; what is left is everything around it, and that is where products go wrong: reading the plan, deciding what "no answer" means, never stopping a film on silence, handing a place from the phone to the tablet in one step, and writing down every start that was allowed without a check. The limiter's Redis, the plans database and the event queue stay outside behind interfaces. The licence server uses the same <code>ScreenLimiter.renew</code> when it renews a key.`,
    flow: [
      `The TV presses Play. <code>PlaybackService.start(account, device, title)</code> makes a new session id and asks <code>PlanCache.screens(account)</code> for the limit, usually from memory.`,
      `It calls <code>ScreenLimiter.acquire</code> through <code>FailOpenGuard.call</code>, which waits at most 100 ms. The Redis version runs the script from the deep dive on the account's shard.`,
      `Three outcomes. A <code>Grant</code> with <code>ok</code>: return <code>Started</code>. A <code>Grant</code> without <code>ok</code>: return <code>TooManyScreens</code> with the list of playing devices. An empty <code>Optional</code> (timeout, error, or the guard is open): return <code>Started</code> anyway and record <code>allowed_without_check</code>.`,
      `Every 60 seconds the player calls <code>report</code>. It runs the same check through <code>renew</code>. Only a clear <code>false</code> stops the film; an empty answer means "carry on".`,
      `If the viewer picks "stop Anna's phone" in the list, <code>takeOver</code> calls <code>ScreenLimiter.replace</code>, one script that removes the phone's entry only if it still holds that session, adds the tablet, and remembers the phone's session as stopped for a few minutes so its next report cannot take the place back.`,
      `Every outcome goes to <code>PlaybackEvents</code> without waiting, for support and for counting how often the limit was not enforced.`
    ],
    classes: [
      { n: 'PlaybackService', kind: 'class', role: `The product rules around the limiter: fail open, only a clear no stops a film, the list on refusal, the take-over. It holds no state.`, has: ['ScreenLimiter limiter', 'PlanCache plans', 'FailOpenGuard guard', 'PlaybackEvents events'], does: ['StartResult start(long accountId, String deviceId, String titleId)', 'boolean report(long accountId, String deviceId, String sessionId)', 'StartResult takeOver(long accountId, String victimDevice, String victimSession, String deviceId)', 'void stop(long accountId, String deviceId, String sessionId)'] },
      { n: 'StartResult', kind: 'interface', role: `A sealed answer to Play, so the HTTP layer must turn each case into 200 or 409.`, has: ['record Started(String sessionId, int reportEverySeconds)', 'record TooManyScreens(int limit, List<Place> playing)'] },
      { n: 'ScreenLimiter', kind: 'interface', role: `The three small functions from the API section, plus the take-over. Each one is a single atomic step in the store.`, does: ['Grant acquire(long account, String device, String session, int limit, int leaseSeconds)', 'boolean renew(long account, String device, String session, int limit, int leaseSeconds)', 'Grant replace(long account, String victimDevice, String victimSession, String device, String session, int limit, int leaseSeconds)', 'void release(long account, String device, String session)'] },
      { n: 'RedisScreenLimiter', kind: 'class', is: 'ScreenLimiter', role: `Loads the Lua scripts once and calls them with <code>EVALSHA</code> on the key <code>places:{account}</code>. The braces keep an account's keys on one shard.`, has: ['JedisPooled redis', 'String acquireSha, replaceSha'], does: ['Grant acquire(...)'] },
      { n: 'Grant', kind: 'record', role: `The limiter's answer: a place or not, and who is playing, for the message to the family.`, has: ['boolean ok', 'List<Place> playing'] },
      { n: 'Place', kind: 'record', role: `One playing device, as shown in the "too many screens" list.`, has: ['String deviceId', 'String sessionId', 'String deviceName', 'String title'] },
      { n: 'PlanCache', kind: 'class', role: `Screens per account from the plans database, cached for some minutes. If the plan is unknown and the database is down, it answers 4, the largest plan.`, has: ['ConcurrentHashMap<Long, Integer> screens', 'ConcurrentHashMap<Long, Instant> loadedAt', 'LongFunction<Integer> readFromDatabase', 'Clock clock'], does: ['int screens(long accountId)'] },
      { n: 'FailOpenGuard', kind: 'class', role: `A time limit plus a simple [[circuit-breaker]]. Turns "slow", "error" and "down" into one answer: empty. After repeated failures it stops asking for a while.`, has: ['ExecutorService pool', 'Duration timeout  // 100 ms', 'int tripAfter', 'Duration coolDown', 'AtomicInteger failures', 'volatile Instant openUntil'], does: ['<T> Optional<T> call(Supplier<T> action)'] },
      { n: 'PlaybackEvents', kind: 'interface', role: `Puts "started", "refused", "stopped" and "allowed_without_check" on the queue. Never blocks a start.`, does: ['void record(long accountId, String sessionId, String event)'] }
    ],
    patterns: [
      { p: 'Fail open with a guard', where: 'FailOpenGuard, and <code>orElse(true)</code> in report', why: `The decision "let people watch" becomes one line per call site. The guard makes sure 30 million players do not each wait 100 ms on a dead limiter: after a few failures it answers empty at once. The boxing twist flips only the start path to fail closed.` },
      { p: '[[circuit-breaker|Circuit breaker]]', where: 'openUntil and failures in FailOpenGuard', why: `When the limiter returns, a wave of retries could knock it over again. The breaker stops asking for a cool-down period and then lets one call test the water.` },
      { p: 'Sealed result type', where: 'StartResult', why: `"Too many screens" is a normal answer with data, not an exception. The two cases carry exactly what the app needs: a session id, or the list.` },
      { p: '[[structural-patterns|Adapter]]', where: 'RedisScreenLimiter behind ScreenLimiter', why: `The pick "Redis" has a flip to a database for small services and to a durable store for paid events. Either is a new adapter; <code>PlaybackService</code> does not change.` }
    ],
    code: { lang: 'Java 21', src: `public sealed interface StartResult {
  record Started(String sessionId, int reportEverySeconds) implements StartResult {}
  record TooManyScreens(int limit, List<Place> playing) implements StartResult {}
}

public final class PlaybackService {
  private static final int REPORT_EVERY_S = 60, LEASE_S = 180;   // two reports may be lost
  private final ScreenLimiter limiter; private final PlanCache plans;
  private final FailOpenGuard guard;   private final PlaybackEvents events;
  // constructor sets the four fields

  public StartResult start(long accountId, String deviceId, String titleId) {
    String session = "s_" + UUID.randomUUID();
    int limit = plans.screens(accountId);
    Optional<Grant> g = guard.call(() -> limiter.acquire(accountId, deviceId, session, limit, LEASE_S));
    return decide(accountId, session, limit, g);
  }

  /** The viewer chose "stop the phone" in the list. One atomic step: nobody can take the place in between. */
  public StartResult takeOver(long accountId, String victimDevice, String victimSession, String deviceId) {
    String session = "s_" + UUID.randomUUID();
    int limit = plans.screens(accountId);
    Optional<Grant> g = guard.call(() ->
        limiter.replace(accountId, victimDevice, victimSession, deviceId, session, limit, LEASE_S));
    return decide(accountId, session, limit, g);
  }

  private StartResult decide(long accountId, String session, int limit, Optional<Grant> g) {
    if (g.isEmpty()) {                                         // no answer: let them watch, write it down
      events.record(accountId, session, "allowed_without_check");
      return new StartResult.Started(session, REPORT_EVERY_S);
    }
    if (!g.get().ok()) {
      events.record(accountId, session, "refused");
      return new StartResult.TooManyScreens(limit, g.get().playing());
    }
    events.record(accountId, session, "started");
    return new StartResult.Started(session, REPORT_EVERY_S);
  }

  /** true = continue. Only a clear "no" stops a film; silence never does. */
  public boolean report(long accountId, String deviceId, String sessionId) {
    int limit = plans.screens(accountId);
    Optional<Boolean> ok = guard.call(() -> limiter.renew(accountId, deviceId, sessionId, limit, LEASE_S));
    if (ok.isPresent() && !ok.get()) events.record(accountId, sessionId, "stopped");
    return ok.orElse(true);
  }

  public void stop(long accountId, String deviceId, String sessionId) {
    guard.call(() -> { limiter.release(accountId, deviceId, sessionId); return true; });  // a courtesy
  }
}

public final class FailOpenGuard {
  private final ExecutorService pool;
  private final Duration timeout;                              // 100 ms
  private final int tripAfter;                                 // e.g. 5 failures in a row
  private final Duration coolDown;                             // e.g. 10 seconds
  private final Clock clock;
  private final AtomicInteger failures = new AtomicInteger();
  private volatile Instant openUntil = Instant.MIN;
  // constructor sets the configuration fields

  /** Empty means "we do not know": slow, failed, or not even asked. */
  public <T> Optional<T> call(Supplier<T> action) {
    if (clock.instant().isBefore(openUntil)) return Optional.empty();   // open: do not ask now
    Callable<T> task = action::get;
    Future<T> f = pool.submit(task);
    try {
      T result = f.get(timeout.toMillis(), TimeUnit.MILLISECONDS);
      failures.set(0);                                         // healthy again
      return Optional.ofNullable(result);
    } catch (TimeoutException | ExecutionException e) {
      f.cancel(true);
      if (failures.incrementAndGet() >= tripAfter)            // after the cool-down, one failure re-opens it
        openUntil = clock.instant().plus(coolDown);
      return Optional.empty();
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      return Optional.empty();
    }
  }
}` },
    conc: `<p>The race this page is about, two devices taking the last place, is not solved in Java at all. It is solved by running the check and the change as one Lua script in Redis, which runs scripts one at a time per shard. <code>PlaybackService</code> has only <code>final</code> fields and handles each request on its own, so any number of threads and service copies can call it.</p><p><code>FailOpenGuard</code> is shared by all request threads. <code>failures</code> is an <code>AtomicInteger</code>, so concurrent failures are all counted. <code>openUntil</code> is <code>volatile</code>, so once one thread opens the breaker, every other thread sees it on its next call. Two threads may both open it at almost the same moment; they write nearly the same time, which is harmless, so no lock is needed. The guard's thread pool is bounded, so a hanging limiter can tie up at most that many threads, never the request threads themselves.</p><p><code>PlanCache</code> uses a <code>ConcurrentHashMap</code>; two threads may load the same plan at once, which costs one extra read and is accepted.</p>`,
    extend: `<p>Each class has one reason to change, the Single Responsibility idea from [[solid]]. For the boxing twist, the start path gets a different policy: <code>decide</code> treats an empty answer as "refuse after a short grace time" for paid events, and a durable <code>ScreenLimiter</code> adapter is used for those titles, chosen by the title's type. For the 15-second twist, the licence server calls <code>report</code> during each key renewal, and the separate report traffic disappears; this class does not change. For downloads, a second limiter with 48-hour leases on a durable store appears beside this one.</p><p>What we did not abstract: the fail-open rule is a plain <code>orElse(true)</code>, not a configurable policy object. There is one rule today, and making it look configurable would invite someone to flip it for all titles by accident.</p>`,
    test: `<p>Unit tests with a fake <code>ScreenLimiter</code>, a fixed <code>PlanCache</code> and a recording event sink. One behaviour each: a granted place returns <code>Started</code>; a refusal returns <code>TooManyScreens</code> with the list; a limiter that throws or sleeps 200 ms still returns <code>Started</code> and records <code>allowed_without_check</code>; <code>report</code> returns true on silence and false only on a clear no.</p><p>For <code>FailOpenGuard</code> with a movable clock: after 5 failures it answers empty without calling; after the cool-down it calls again; one success resets the count.</p><p>The race test runs against a real Redis in a container: 50 threads start the same account with limit 2 at once, repeated 1,000 times, and exactly 2 succeed each time. A take-over test checks that the stopped phone's next report is refused even after another place frees up.</p>`
  },
  twists: [
    { q: `Now we sell a boxing match for 30 euros per screen, so every extra stream is lost money.`, a: `Go back to Ask. The answer "a short overlap is acceptable" no longer holds for this event, and the pick "let people watch" when the limiter is down flips, exactly as its flip described: refuse new starts after a short grace time, but never stop a stream that is already running. Redis losing the last second of writes is now real money, so places for paid events need a store that confirms a write on two machines first, such as a replicated database with conditional writes. That store is slower and costs more, but only this event's starts use it. Leases, reports, the one-step check and the key renewal stay the same.` },
    { q: `Now a crashed TV must free its place within 15 seconds, not 3 minutes.`, a: `Go back to Size. With 3 missed reports as the rule, players must report every 5 seconds. At 30 million streams that is 6 million reports a second instead of 500,000, so about 12 times the Redis machines, all to save a short wait. A cheaper path is to stop sending separate reports. The player already renews its video key and fetches video pieces every few seconds, so the licence server can renew the place as part of that call. That merges two kinds of traffic into one. The same TV starting again still needs no wait at all. The script, the split by account and the "let them watch" rule stay.` },
    { q: `Now films downloaded for a flight count as screens too.`, a: `Go back to Scope, because this was left out on purpose. A downloaded film plays with no network, so it can never report, and a lease of 180 seconds means nothing. The place becomes a long lease, perhaps 48 hours, given when the download starts and written into the video key, so the player itself refuses to play after it ends. It must also be released on purpose: deleting the film tells us when the device is next online. If a phone is lost, the family waits up to 48 hours or stops it from the list. Downloads now need a durable record, not Redis, because a lost entry would free a place for two days. Streaming places do not change.` }
  ],
  pitch: `A screen is a device that plays a film now. When someone presses Play, the playback service reads the limit from the plan and asks for a place. The places of an account are in one small Redis object, and a script removes ended ones, counts and adds in a single step, so two devices cannot both take the last place. A place is a lease: it lasts 180 seconds, and the player renews it with a report every 60 seconds. A crashed TV frees its place by itself, and the same TV can replace its own entry at once. If all places are taken, we show which devices are playing and let people stop one. With 30 million streams that is 500,000 reports a second, split by account over about 11 machines. If the limiter does not answer, we let people watch, because a wrong no is worse than an extra screen. Changed apps are stopped by video keys, which are renewed only for a valid place.`,
  asks: [
    { q: `Couldn't you use a simple counter with an expiry?`, a: `One expiry for the whole counter doesn't work. If the phone keeps renewing it, the crashed TV stays counted too. Each device needs its own end time. That's why I store entries and count them.` },
    { q: `Is Redis safe enough for this? It can lose writes.`, a: `For this data, yes. If a place is lost, the worst result is one extra stream for a minute, until the next report. I would not use it like this for seats that are sold or for money. The strictness should match the damage.` },
    { q: `What if family members are on two continents?`, a: `Each account has a home region that keeps its places. The far device waits maybe 150 ms longer at the start, and nobody notices that behind a loading film. If the home region can't be reached, we let them watch. I would not keep places in two regions, because then both could give away the last one.` },
    { q: `How do you change the report interval later?`, a: `The server sends it in the answer to each start, so apps don't have it built in. The lease length has to change with it: first make leases longer, then slow down the reports. In the other order, people would lose their places.` },
    { q: `A customer says they were locked out, but nobody was watching. How do you find out?`, a: `I look in the history for that account. It shows the refusal and which devices held the places. Usually it's a paused film or a TV that was switched off at the wall. If it's a device they don't know, someone has their password, and that's a different conversation.` },
    { q: `Why not just look at which accounts download video from the CDN?`, a: `The logs come some minutes late, and the CDN knows addresses and not accounts. A player also loads a minute or two in advance. It is useful for finding abuse afterwards, but it can't say yes or no when someone presses Play.` },
    { q: `How would you test it?`, a: `First the race: start 50 devices for one account at the same moment, and check that exactly two get a place. I repeat that thousands of times. Then I kill players without a Stop and measure when the place is free. And I switch off the limiter in a test environment during normal traffic, to see that films really continue.` }
  ],
  quiz: [
    { q: `The TV and the tablet press Play in the same millisecond, and one place is left. What makes sure that only one gets it?`, o: ['The gateway puts requests in order', 'The end time of the place', 'Checking and adding in one atomic step in the store', 'The device with the faster network always wins, so no check is needed'], a: 2, why: `If reading and writing are separate, both can read "one left". Only a step that cannot be interrupted prevents this.` },
    { q: `A TV loses power. How does its place become free?`, o: ['It ends by itself when no report renews it', 'A nightly job removes it', 'The TV sends a message when the power returns', 'A person at customer support frees it'], a: 0, why: `That is the point of a lease. Nobody has to notice the failure or act on it.` },
    { q: `A player sends a report and gets no answer. What should it do?`, o: ['Stop the film at once', 'Log the user out', 'Start the film from the beginning', 'Go on playing and try again'], a: 3, why: `It does not know anything yet. Stopping would turn a small failure of ours into a large one for everybody.` },
    { q: `Why is "let them watch" the right choice when the limiter is down?`, o: ['It is always the safer choice', 'A wrong yes is cheap here, and a wrong no hits paying customers', 'Because Redis never fails', 'It makes the code shorter'], a: 1, why: `It depends on the damage. For a bank transfer the answer would be the opposite.` },
    { q: `A laptop wakes up after one hour and sends a report. What is correct?`, o: ['Extend its old place, because it had one', 'Refuse it forever', 'Run the same check as for a new start', 'Ignore the report'], a: 2, why: `Its place ended, and another device may have it now. Only a full check knows whether there is room.` },
    { q: `Why are video keys valid for only 10 minutes?`, o: ['So that a changed app must come back and be checked', 'Because keys get slow', 'To save storage on the CDN', 'So that films end on time'], a: 0, why: `The player cannot open the video without a new key. So the rule does not depend on the honesty of the app.` }
  ],
  recap: [`Never split "check" and "change". Make the decision where the data is.`, `If the owner can disappear, give permissions an end time.`, `Use one clock for all end times: the one in the store.`, `"No" and "no answer" are different, and they need different reactions.`, `Choose between fail open and fail closed by comparing the damage of both mistakes.`, `Data that comes back by itself does not need expensive storage.`, `Enforce a rule at something the client cannot do without.`],
  sources: [
    { t: 'Netflix Help: "account is already in use"', u: 'https://help.netflix.com/en/node/29' },
    { t: 'Brightcove: limiting concurrent streams per viewer', u: 'https://apis.support.brightcove.com/playback-restrictions/guides/stream-concurrency.html' },
    { t: 'AWS Builders\' Library: leader election and leases', u: 'https://aws.amazon.com/builders-library/leader-election-in-distributed-systems/' },
    { t: 'AWS: distributed locks with the DynamoDB lock client', u: 'https://aws.amazon.com/blogs/database/building-distributed-locks-with-the-dynamodb-lock-client' },
    { t: 'Redis: scripting with Lua', u: 'https://redis.io/docs/latest/develop/programmability/eval-intro/' }
  ]
});
