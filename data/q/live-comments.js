SD.q({
  id: 'live-comments',
  story: `Think of a football stadium with a big screen that shows messages from the crowd. Everyone may send one by phone. If 50 people are there, every message is shown. If 80,000 are there, hundreds arrive each second, and nobody could read them. So someone in the control room picks a few, and the screen shows those to everybody at once. The screen is not trying to be complete. It is trying to make people feel that they are there together.`,
  core: `A comment on a live video loses its value in seconds. It must reach everyone who is watching <em>right now</em>, and that number can be ten or two million. Multiply both sides: 1,000 comments a second for 2 million viewers is <b>2 billion deliveries a second</b>. No cleverness makes that cheap, and no person could read it. So the real work is deciding what not to send, and surviving thousands of viewers who join, leave and lose their connection all the time.`,
  clarify: [
    { q: `How many people watch one stream, at the extreme?`, a: `Up to 2 million. Most streams have fewer than 100 viewers.`, why: `The design must be cheap for a hundred thousand tiny streams and survive one giant. These are two different problems.` },
    { q: `Must every viewer see every comment?`, a: `In small streams, yes. In very busy ones, a good selection is enough.`, why: `This is the most important answer. It permits sampling, and makes the largest stream possible.` },
    { q: `How quickly must a comment appear?`, a: `Within about 2 seconds.`, why: `The video itself is often 5 to 20 seconds behind reality. So we have time to collect comments for a second and send them together.` },
    { q: `Do viewers mostly read or write?`, a: `Nearly all only read. Perhaps 1 in 100 writes something.`, why: `Traffic flows almost entirely from us to them. That points to [[realtime|server-sent events]] instead of a WebSocket.` },
    { q: `What does someone see who joins late or loses the connection?`, a: `The last 50 comments. After a short break, what they missed.`, why: `We need a short memory for each stream that is quick to read. Mobile viewers lose the connection often.` },
    { q: `Can comments be removed?`, a: `Yes, by the host, by moderators and by a filter, within a few seconds.`, why: `Removal must travel the same path as the comment itself, because it is already on two million screens.` },
    { q: `Are comments kept after the stream?`, a: `Yes. They are shown again with the recording, at the right moment.`, why: `So we save each comment with its position in the video, even those that we did not show live.` }
  ],
  fr: [`Post a comment on a live video.`, `See new comments appear while watching.`, `See the last 50 comments when joining.`, `Let hosts and moderators remove a comment or block a person.`, `Show comments at the right time when the recording is played.`],
  out: [`The video itself (see [[q:video-streaming|video streaming]])`, `Likes and hearts (see [[q:likes-counter|likes with live updates]])`, `Private messages and replies in threads`, `Gifts and payments`],
  nfr: [
    { k: 'Delay', v: 'Under 2 seconds from posting to screen for 95%', why: 'A reaction to a goal is funny for a few seconds. After that it is confusing.' },
    { k: 'Scale', v: '2 million viewers on one stream, 100,000 streams at the same time', why: 'The first number tests delivery, the second tests how well we divide the work.' },
    { k: 'Availability', v: '99.9%, and the video must continue if comments fail', why: 'Comments decorate the video. They must never be able to stop it.' },
    { k: 'Completeness', v: 'Every accepted comment is saved. Live display is best effort', why: 'This splits the promise: strict for storage, relaxed for the live view.' }
  ],
  est: {
    inputs: [
      { k: 'view', l: 'Viewers of the largest stream', v: 2e6, min: 10, max: 2e7 },
      { k: 'rate', l: 'Comments per 1,000 viewers per minute', v: 30, min: 1, max: 1000 },
      { k: 'cap', l: 'Comments shown per second, at most', v: 10, min: 1, max: 1000 },
      { k: 'bytes', l: 'Size of one comment', v: 200, min: 50, max: 2000, u: 'B' },
      { k: 'per', l: 'Connections per stream server', v: 1e5, min: 1e3, max: 1e6 }
    ],
    rows: [
      { l: 'Comments posted per second', f: v => v.view / 1000 * v.rate / 60, n: 'Saving this many is easy for one database.' },
      { l: 'Deliveries per second if everyone gets everything', f: v => v.view / 1000 * v.rate / 60 * v.view, n: 'It grows with the square of the audience: ten times more viewers means a hundred times more deliveries.' },
      { l: 'Deliveries per second with the limit', f: v => Math.min(v.cap, v.view / 1000 * v.rate / 60) * v.view, n: 'About 10 short comments a second is already more than most people can read.' },
      { l: 'Messages per second, if sent once a second', f: v => v.view, n: 'Each viewer gets one small package per second with up to 10 comments in it.' },
      { l: 'Traffic per second', f: v => Math.min(v.cap, v.view / 1000 * v.rate / 60) * v.view * v.bytes, u: 'B', n: 'Before compression. Small next to the video, which needs hundreds of times more per viewer.' },
      { l: 'Stream servers for this one video', f: v => Math.ceil(v.view / v.per), u: 'servers', n: 'Each sends 100,000 small packages a second. Plan double, so that half of them can fail.' }
    ],
    so: `Posting is small: 1,000 a second. Sending everything to everyone would be 2 billion deliveries a second. <b>A limit of 10 comments per second cuts this by 100 times, and packing them together by another 10.</b> What remains is 2 million small messages a second from about 20 servers. Change the number of viewers to 100 and everything is tiny, which shows that small streams need none of this.`
  },
  api: [
    { sig: `POST /v1/live/{videoId}/comments\nIdempotency-Key: 77ab...\n{ "text": "What a goal!", "videoTime": 1834 }\n-> 201 { "commentId": "9981", "createdAt": "..." }`, d: `An ordinary request, separate from the stream. <code>videoTime</code> is the second of the video that the writer was watching. Return <code>429</code> if they post too fast, and <code>403</code> if they are blocked.` },
    { sig: `GET /v1/live/{videoId}/stream\nAccept: text/event-stream\nLast-Event-ID: 1767-4        (only after a lost connection)\n-> id: 1791-0\n   event: comments\n   data: [{ "id": "9981", "name": "Ana", "text": "What a goal!" }, ...]`, d: `A response that never ends. The server adds a block of text whenever there is something new. Browsers reconnect by themselves and send the last id that they received.` },
    { sig: `   event: removed\n   data: ["9975", "9978"]`, d: `In the same stream: take these comments off the screen.` },
    { sig: `GET /v1/videos/{videoId}/comments?from=1800&to=1860`, d: `Used with the recording: the comments for one minute of the video. This is cached well, since it never changes after the stream.` },
    { sig: `DELETE /v1/live/{videoId}/comments/{id}\nPOST   /v1/live/{videoId}/blocked-users`, d: `For the host and moderators.` }
  ],
  data: [
    { t: 'comments', store: 'Cassandra or DynamoDB', cols: [['video_id, bucket', 'partition key', 'The bucket is one minute of video time'], ['video_time, comment_id', 'sort key'], ['user_id, name', 'bigint, text', 'The name at that moment'], ['text', 'text, up to 300 characters'], ['removed_by', 'bigint, null']], why: `Written once, read by time range. Without the bucket, all comments of one giant stream would be on a single partition. DynamoDB takes about 1,000 small writes a second on one partition, so for giants add a random number from 0 to 9 to the key as well.` },
    { t: 'live:{video_id}', store: 'Redis Stream', cols: [['entry id', 'time and number', 'Always growing. Also used as the event id'], ['package', 'json', 'The comments that were chosen in this second'], ['length', 'about 120 entries', 'Older ones are dropped']], why: `The short memory for people who join or reconnect. It holds what was <em>shown</em>, so after a break you see the same selection as everybody else.` },
    { t: 'viewers on this server', store: 'Memory of each stream server', cols: [['video_id', 'map key'], ['connections', 'set']], why: `Turns one incoming message into 100,000 outgoing ones. If the server dies, the list is worthless anyway, because the connections are gone too.` },
    { t: 'blocked:{video_id}', store: 'Redis set, saved in a database', cols: [['user_id', 'bigint']], why: `Checked for every posted comment, so it must be fast.` }
  ],
  evolve: [
    { n: 'Ask every two seconds', how: `The page calls "comments after number 41" every two seconds. It needs one table and one index, and it is fine for company events and small streams.`, breaks: `2 million viewers make 1 million requests a second, most of them for the same answer. Comments arrive in jumps.` },
    { n: 'Keep a stream open and push', how: `Each viewer opens a server-sent event stream. The server keeps a list of viewers for each video and writes each new comment to all of them.`, breaks: `One server holds about 100,000 connections. With several servers, a comment that arrives at server 1 is not known to the viewers on server 2.` },
    { n: 'Connect the servers with publish and subscribe', how: `Each comment is published on a channel for its video. A stream server subscribes to a channel only while it has viewers for that video.`, breaks: `It works well for nearly every stream. In the giant one, each server has to write 1,000 comments a second to 100,000 connections, which is 100 million writes a second.` },
    { n: 'Choose, pack, then publish', how: `A worker for each video collects comments for one second, chooses up to 10, and publishes them as one package. Small streams are under the limit, so nothing is dropped there.`, breaks: `A short break in the mobile network leaves a hole. A goal makes 300,000 people join in one minute, and all of them ask the database for the last 50 comments.` },
    { n: 'Keep a short memory and protect the servers', how: `The last two minutes of packages stay in Redis, and each stream server keeps a copy in its memory. Returning viewers get what they missed. Viewers who read too slowly lose packages instead of filling up our memory.`, breaks: `Good for millions on one stream. Above that, let a CDN do the last step: publish each package as a small file that all viewers fetch.` }
  ],
  diagram: {
    nodes: [
      { id: 'viewer', l: 'Viewers', kind: 'client', c: 0, r: 1.7, d: `Hold one open stream for reading. Posting a comment is a separate, normal request. The app shows your own comment at once, without waiting for it to come back.`, x: `One viewer less. The server notices when the connection closes or a write fails.` },
      { id: 'lb', l: 'Load balancer', kind: 'lb', c: 1, r: 1, d: `Tries to send viewers of the same video to the same few servers, by looking at the video id in the path. It must allow connections that stay open for an hour.`, x: `Open streams break and viewers come back through another balancer. New viewers need one too, so run several.` },
      { id: 'edge', l: 'Stream servers', kind: 'service', c: 2, r: 1, d: `Hold about 100,000 open connections each. They subscribe to the videos that their viewers watch, and copy each package to all of them.`, x: `Its viewers reconnect to other servers after a random wait, and report the last id they saw. They miss nothing important.` },
      { id: 'bus', l: 'Pub/sub by\nvideo', kind: 'queue', c: 3, r: 1.1, d: `One channel per video. It passes each package to the servers that subscribed, and then forgets it. Very fast, with no memory.`, x: `Live comments stop, and the video continues. Servers fall back to reading the short memory every two seconds.` },
      { id: 'recent', l: 'Short memory', kind: 'cache', c: 3, r: 0, d: `A Redis Stream for each video with the packages of the last two minutes. It serves people who join or come back.`, x: `New viewers start with an empty list and see comments from now on. Nobody is blocked by it.` },
      { id: 'pick', l: 'Comment picker', kind: 'worker', c: 4, r: 1.3, d: `One worker is responsible for each video. Every second it chooses up to 10 comments, packs them, stores the package and publishes it.`, x: `Another worker takes over the video within a few seconds and continues from the log. The screen is quiet for that time.` },
      { id: 'log', l: 'Comment log', kind: 'queue', c: 2, r: 2.5, d: `A durable log of accepted and removed comments, split by video. It separates posting from showing. See [[streams]].`, x: `Comments are saved but not shown live. Posting still works.` },
      { id: 'api', l: 'Comment service', kind: 'service', c: 1, r: 2.5, d: `Checks the login, the speed limit and the block list, saves the comment, and adds it to the log.`, x: `Another copy handles it. If all are down, posting fails and people continue to watch and read.` },
      { id: 'filter', l: 'Spam and\nabuse filter', kind: 'service', c: 1, r: 3.7, d: `Gives a quick yes or no within about 50 ms, by rules and a small model. Slower checks run later and can still remove a comment.`, x: `Use only the simple rules: banned words and speed limits. For streams marked as sensitive, stop posting instead.` },
      { id: 'db', l: 'Comments\ndatabase', kind: 'db', c: 2, r: 3.6, d: `Keeps every accepted comment, shown live or not. It is read later, together with the recording.`, x: `Posting fails for the affected part, because we promised to save each comment. Live reading does not touch it.` }
    ],
    edges: [['viewer', 'lb', 'open stream'], ['lb', 'edge'], ['viewer', 'api', 'post'], ['api', 'filter', 'allowed?'], ['api', 'db', 'save'], ['api', 'log', 'new, removed', 1], ['log', 'pick', 'all comments', 1], ['pick', 'bus', 'package', 1], ['pick', 'recent', 'remember'], ['bus', 'edge', 'to all', 1], ['edge', 'recent', 'catch up']],
    flows: [
      { n: 'Post a comment', steps: [['viewer', 'api', 'Ana writes "What a goal!". Her own screen shows it immediately.'], ['api', 'filter', 'The filter finds nothing wrong, after 20 ms.'], ['api', 'db', 'The comment is saved with its position in the video.'], ['api', 'log', 'It is added to the log for this video. Ana gets "201 Created".'], ['log', 'pick', 'The picker has 1,000 comments from this second and chooses 10.'], ['pick', 'recent', 'The package is stored and gets the id 1791-0.'], ['pick', 'bus', 'The package is published on the channel of this video.'], ['bus', 'edge', 'About 20 stream servers have viewers for it, and each receives one copy.'], ['lb', 'edge', 'Each server writes the package to its 100,000 open connections, through the balancer.'], ['viewer', 'lb', 'Two million screens show ten new comments.']] },
      { n: 'Join, or come back after a break', steps: [['viewer', 'lb', 'Ben\'s train leaves the tunnel. His browser reconnects by itself and sends the last id it saw, 1767-4.'], ['lb', 'edge', 'He lands on a different server than before. That does not matter.'], ['edge', 'bus', 'The server makes sure that it is subscribed to this video, before it does anything else.'], ['edge', 'recent', 'It reads all packages after 1767-4. If the break was longer than two minutes, it takes only the newest few.'], ['lb', 'edge', 'It sends them, and then continues with live packages. One that comes by both ways is dropped by its id.']] },
      { n: 'Remove a comment', steps: [['viewer', 'api', 'A moderator presses "remove" on comment 9975.'], ['api', 'db', 'The row is marked as removed, so it will not appear with the recording either.'], ['api', 'log', 'A "removed" event goes on the same log, behind the comment itself.'], ['log', 'pick', 'The picker never drops this kind of event, whatever the limit is.'], ['pick', 'recent', 'It stores the event, so people who reconnect hear about it too.'], ['pick', 'bus', 'It publishes the event at once, without waiting for the second to end.'], ['bus', 'edge', 'All servers pass it on, and the comment disappears from the screens.']] }
    ]
  },
  deep: [
    { t: 'Server-sent events or WebSocket?', h: `<p>Both keep one connection open so that the server can speak first. The differences are small but useful.</p><ul><li><b>Server-sent events (SSE)</b> are a normal HTTP response that does not end. They go in one direction. Login, balancers and logging work as for any request. The browser reconnects by itself and sends <code>Last-Event-ID</code>, so half of the recovery is already built.</li><li><b>WebSocket</b> begins as HTTP and then becomes its own protocol in both directions. You write reconnecting, message ids and the still-alive check yourself.</li></ul><p>Here 99% of viewers never write. When they do, it is one small <code>POST</code>, and the extra 100 ms does not matter. So we take SSE. In a game or a [[q:chat-app|chat]], where both sides speak all the time, the answer would be different.</p><p>Know the traps. With old HTTP/1.1, a browser opens only 6 connections to one domain, across all tabs. The seventh tab hangs. HTTP/2 solves this, so switch it on. Some proxies collect a response before passing it on, which would hold back your events. Turn that off. And send an empty comment line every 20 seconds, because many devices on the way close a connection that is silent.</p>` },
    { t: 'Who needs this message?', h: `<p>Suppose 300 stream servers and 100,000 streams. If each comment goes to every server, all of them process everything, and adding servers does not help. So a server <b>subscribes</b> to a video when its first viewer arrives, and leaves when the last one goes.</p><p>Now think of a stream with 50 viewers. If the balancer spreads them evenly, they land on 50 servers, and each comment is sent to 50 servers for one viewer each. It is better to keep them together. The balancer calculates a hash of the video id and always chooses the same server for it. See [[consistent-hashing]].</p><p>For the giant stream this would be a disaster: 2 million viewers on one machine. So the rule needs a limit: prefer the server chosen by the hash, and if that one is full, go to the next. Small streams stay together, large ones spread by themselves. This is called consistent hashing with bounded loads, and several balancers offer it.</p><p>Redis Pub/Sub fits as the channel, because subscribing and leaving are very cheap. It delivers <b>at most once</b>: a server that is disconnected for a second misses that second. Therefore each package carries the id of the one before. If the server sees that the previous id is not the one it has, it reads the gap from the short memory.</p>` },
    { t: 'Choosing what to show', h: `<p>When 1,000 comments arrive in a second, taking the first 10 seems fair. It is not. Bots are always the fastest, and the rest of the second is ignored.</p><p>A simple and good method: collect for one second, then fill the 10 places in this order:</p><ol><li>The host and moderators. Always shown.</li><li>One or two from people whose comments others liked, or who support the channel.</li><li>The rest at random, skipping texts that are nearly equal. Otherwise you show "GOAL!!!" ten times.</li></ol><p>For the random part use <b>reservoir sampling</b>. It chooses fairly from a list whose length you do not know, and keeps only 10 in memory.</p><p>Everybody gets the same selection. Choosing for each viewer, for example "my friends first", would mean 2 million selections a second. If the product wants that, let the app ask for friends' comments separately and slowly.</p><p>The writer must not notice that their comment was not chosen. They see it on their own screen. Is that honest? Many products do it. A fair way is a small line such as "showing some of many comments" when sampling is active.</p>`, code: `// Runs once per second for one video. "pinned" = host and moderators.\nfunction pick(comments, pinned, places) {\n  const out = [...pinned], seen = new Set(out.map(c => normalise(c.text)));\n  const pool = [];                       // reservoir sampling\n  let n = 0;\n  for (const c of comments) {\n    const key = normalise(c.text);       // "GOAL!!!" and "goal" become the same\n    if (seen.has(key)) continue;\n    seen.add(key); n++;\n    const room = Math.max(0, places - pinned.length);\n    if (pool.length < room) pool.push(c);\n    else { const i = Math.floor(Math.random() * n); if (i < room) pool[i] = c; }\n  }\n  return [...out, ...pool].sort((a, b) => a.id - b.id);\n}` },
    { t: 'Viewers who cannot keep up', h: `<p>A server writes to 100,000 connections. Some belong to phones with one bar of signal. They read slowly, so the bytes wait in a buffer in <em>our</em> memory. If 5,000 slow viewers each collect 1 MB, that is 5 GB. The server runs out of memory and crashes, and the 95,000 healthy viewers lose their connection too.</p><p>This is the classic way in which live systems die: <b>the slowest client decides what happens to everyone</b>. The cure is a hard limit for each connection. See [[backpressure]].</p><p>Allow perhaps 3 packages in the waiting line. When a new one comes and the line is full, drop the oldest. If it stays full for 30 seconds, close the connection. The app reconnects when the signal is better and gets the latest comments. For live comments, skipping is right, because an old comment is worth nothing. "Removed" events are the exception and must not be dropped.</p><p>A second saving: turn the package into bytes <b>once</b> per server, and write the same bytes to all connections. Creating the JSON 100,000 times would cost more than sending it.</p><p>The same thinking applies to people who hide the comments. The app should close the stream then. Do not pay for what nobody looks at.</p>` },
    { t: 'When the video is later than the comments', h: `<p>The video needs time: the camera, encoding, the CDN and a buffer in the player. Viewers see a goal 5 to 20 seconds after it happened, and <em>not all at the same time</em>. Comments take one second. So someone with a slow stream reads "GOOOAL" while the ball is still in the middle of the field.</p><p>That is why each comment stores <code>videoTime</code>, the second of the video that its writer was watching. The player knows its own position and can hold a comment back until the video reaches that second, with a limit of perhaps 10 seconds. After that, show it anyway.</p><p>The same number makes the recording work. Comments are stored by video time, so the player asks for "1800 to 1860" and shows each one at its moment. These answers never change after the stream, apart from removals, so the CDN can keep them for minutes.</p><p>Do not trust <code>videoTime</code> blindly. It comes from the client. Limit it to a range around the current position of the stream, or somebody will place their advert at second 0 of every recording.</p><p>This topic is a good example for a design discussion. It is not about load at all. You only find it when you imagine what the person sees on the screen.</p>` }
  ],
  decisions: [
    { q: `How do comments get to the viewers?`, options: [{ n: 'Ask repeatedly', good: 'Simple. A CDN can answer most requests.', bad: 'Arrives in jumps. Many useless requests in quiet streams.' }, { n: 'Server-sent events', good: 'Normal HTTP, reconnects by itself, includes the last id.', bad: 'One direction only. Needs HTTP/2 for many tabs.' }, { n: 'WebSocket', good: 'Both directions with little overhead.', bad: 'You build recovery yourself, for a direction that is rarely used.' }], pick: 1, why: `About 99% of the traffic goes from server to viewer. The tool that does exactly this is the simplest one.`, flip: `If viewers also play a quiz or send hearts several times a second, use a WebSocket. For 20 million viewers, let them fetch a small file from the CDN every second.` },
    { q: `How do the stream servers learn about new comments?`, options: [{ n: 'All servers get everything', good: 'No subscriptions to manage.', bad: 'Every server processes all 100,000 streams.' }, { n: 'One channel for each video', good: 'A server works only for its own viewers.', bad: 'Subscriptions change all the time as viewers come and go.' }, { n: 'A dispatcher with a list of servers', good: 'Full control over routing.', bad: 'One more service, and its list must always be up to date.' }], pick: 1, why: `Redis does the bookkeeping for us, and a missed message can be repaired from the short memory.`, flip: `With ten servers in total, send everything to all of them. A comment is 200 bytes, and you save a lot of logic.` },
    { q: `What happens when there are too many comments?`, options: [{ n: 'Show all', good: 'Honest and complete.', bad: 'Nobody can read 1,000 a second, and 2 billion deliveries are not affordable.' }, { n: 'One selection for all', good: 'Cheap. Everyone sees the same and can react to it.', bad: 'Most comments in giant streams are never shown live.' }, { n: 'A selection for each viewer', good: 'You see your friends.', bad: 'Different work for each of 2 million people, every second.' }], pick: 1, why: `The limit comes from the human eye. Saving everything and showing a selection keeps the promise we made.`, flip: `In a company meeting with 200 people, where each question counts, show all of them and let people vote.` },
    { q: `Where do returning viewers get what they missed?`, options: [{ n: 'From the database', good: 'Nothing extra to build.', bad: 'After a server crash, 100,000 people query it in the same seconds.' }, { n: 'From a short memory in Redis', good: 'Fast. Holds exactly what was shown.', bad: 'Covers only two minutes, and is one more thing to run.' }], pick: 1, why: `Breaks last seconds. After two minutes nobody wants the old comments, they want the present.`, flip: `In a chat, where each message matters, always go back to the durable store, however long the break was.` }
  ],
  failures: [
    { if: `A stream server with 100,000 viewers crashes.`, then: `The browsers reconnect on their own. If all do it in the same second, they can bring down the next server, so the app waits a random time of up to 10 seconds. The server sends this time in the <code>retry</code> field, and the app adds the random part. Viewers get the missed packages by their last id.` },
    { if: `A goal brings 300,000 new viewers within a minute.`, then: `That is 5,000 new connections a second. Each one needs the last comments, so stream servers keep the newest packages in their own memory and do not ask Redis each time. If a server is full, it refuses quickly, and the app shows the video without comments and tries again later.` },
    { if: `The worker that chooses comments for the giant stream dies.`, then: `Its part of the log goes to another worker within some seconds. That one reads from the last saved position. It skips everything older than 5 seconds, because it makes no sense to show a pile of old comments.` },
    { if: `Redis Pub/Sub is unavailable.`, then: `Stream servers notice it and read the short memory every two seconds instead, if it runs on a different machine. If that is gone too, the comment area says "comments are paused". The video does not notice.` },
    { if: `A group posts insults from 10,000 accounts.`, then: `The speed limit for each account does not help here. The host can switch to slow mode (one comment per minute each) or to followers only. Both are settings that the comment service reads for each stream. The filter also looks for the same text from many accounts.` },
    { if: `A comment was removed, but some viewers were offline at that moment.`, then: `The "removed" event is in the short memory, so they get it when they return. After more than two minutes away, the app clears its list and starts again with the newest comments, which no longer include it.` }
  ],
  mistakes: [
    { m: `Designing only for the stream with millions of viewers.`, fix: `Most streams have fewer than 100. Check that your design is also cheap for 100,000 of those.` },
    { m: `Sending every comment to every viewer because "it should be correct".`, fix: `Multiply first. Then ask whether a person could read the result.` },
    { m: `Choosing WebSocket because it is "real time".`, fix: `Say which direction the data flows. SSE is just as fast for data from the server.` },
    { m: `Keeping an unlimited waiting line for each connection.`, fix: `Set a small limit and drop old packages. One slow phone must not take memory from everybody.` },
    { m: `Reading the last 50 comments from the database for each new viewer.`, fix: `Everyone who joins needs the same 50. Keep them in memory.` },
    { m: `Forgetting that comments can spoil the video.`, fix: `Store the video position with each comment and let the player wait for it.` }
  ],
  lld: {
    zoom: `We open the <b>Stream servers</b> box. Each one holds about 100,000 open connections and turns one package from the channel into 100,000 writes. Three deep dives meet here: subscribe only to videos with viewers, repair a gap from the short memory, and never let a slow phone eat the server's memory. Picking comments is simple by comparison and is already sketched in its deep dive. Redis Pub/Sub, the Redis Stream and the HTTP connection itself stay behind interfaces, so the fan-out logic can be tested without a network.`,
    flow: [
      `A browser opens <code>/stream</code>. The HTTP layer wraps the connection in an <code>SseConnection</code>, creates a <code>Viewer</code>, starts its <code>writeLoop</code> on a virtual thread, and calls <code>RoomRegistry.join(videoId, viewer, lastEventId)</code>.`,
      `If this server has no <code>VideoRoom</code> for the video yet, the registry creates one, calls <code>warm()</code> to load the last two minutes of packages from <code>ShortMemory</code>, then subscribes to the video's channel through <code>PubSub</code>.`,
      `<code>VideoRoom.join</code> decides what the viewer missed. After a short break it queues every package newer than <code>Last-Event-ID</code>; for a new viewer, or after a long break, only the newest five packages. Then the viewer is added to the room, all under one lock, so no package can slip between the two steps.`,
      `When a package arrives, the pub/sub thread calls <code>onPackage</code>. If its <code>prevId</code> is not the room's last id, a package was lost on the way, and the room reads the gap from <code>ShortMemory.after</code>.`,
      `<code>publish</code> turns the package into SSE bytes <b>once</b> as a <code>Frame</code>, keeps it in the room's memory of 120 frames, and calls <code>Viewer.offer</code> for every viewer. Offer never blocks: it drops a duplicate by id, and if three frames already wait, it drops the oldest comment frame (never a "removed" frame).`,
      `Each viewer's own <code>writeLoop</code> takes frames from its little queue and writes them to the phone, or a keep-alive line after 20 silent seconds. A phone that accepts nothing for 30 seconds is disconnected; its browser will reconnect with its last id.`
    ],
    classes: [
      { n: 'RoomRegistry', kind: 'class', role: `One per server. Creates a room when the first viewer of a video arrives and subscribes it; removes and unsubscribes it when the last one leaves.`, has: ['Map<String, VideoRoom> rooms', 'PubSub pubsub', 'ShortMemory memory'], does: ['void join(String videoId, Viewer v, StreamId lastSeen)', 'void leave(String videoId, Viewer v)'] },
      { n: 'VideoRoom', kind: 'class', role: `Everything this server knows about one video: who watches it here, the last frames, the last id. Turns one package into many offers.`, has: ['String videoId', 'ShortMemory memory', 'Set<Viewer> viewers', 'Deque<Frame> recent  // 120 frames', 'StreamId lastId'], does: ['void warm()', 'void onPackage(CommentPackage p)', 'void join(Viewer v, StreamId lastSeen)', 'boolean leave(Viewer v)'] },
      { n: 'Viewer', kind: 'class', role: `One open connection with a queue of at most three frames. The only object that ever waits for a phone.`, has: ['SseConnection conn', 'LinkedBlockingDeque<Frame> waiting', 'StreamId lastQueued', 'volatile long lastProgress', 'Runnable onClose'], does: ['void offer(Frame f)  // never blocks', 'void writeLoop()'] },
      { n: 'CommentPackage', kind: 'record', role: `What the picker publishes each second: the chosen comments as JSON, or a "removed" event, with its own id and the id of the package before it.`, has: ['StreamId id', 'StreamId prevId', 'String event', 'String json'], does: [] },
      { n: 'Frame', kind: 'record', role: `A package already turned into SSE bytes. Made once per server and shared by 100,000 viewers.`, has: ['StreamId id', 'byte[] bytes', 'boolean mustDeliver'], does: ['static Frame of(CommentPackage p)'] },
      { n: 'StreamId', kind: 'record', is: 'Comparable', role: `A Redis Stream id such as <code>1791-0</code>, compared as two numbers. As text, "999-0" would sort after "1000-0".`, has: ['long millis', 'long seq'], does: ['static StreamId parse(String s)', 'int compareTo(StreamId o)'] },
      { n: 'ShortMemory', kind: 'interface', role: `The Redis Stream with the last two minutes of packages for each video.`, does: ['List<CommentPackage> latest(String videoId, int max)', 'List<CommentPackage> after(String videoId, StreamId id, int max)'] },
      { n: 'PubSub', kind: 'interface', role: `Redis Pub/Sub, one channel per video. At most once: that is why the room checks <code>prevId</code>.`, does: ['AutoCloseable subscribe(String channel, Consumer<CommentPackage> handler)'] },
      { n: 'SseConnection', kind: 'interface', role: `The open HTTP response. <code>write</code> may block for as long as the phone is slow; <code>close</code> never blocks.`, does: ['void write(byte[] bytes) throws IOException', 'void close()'] }
    ],
    patterns: [
      { p: '[[behavioural-patterns|Observer]]', where: 'VideoRoom and its viewers, and RoomRegistry subscribing rooms to PubSub', why: `A room only exists while somebody here watches the video, which is the deep dive "Who needs this message?" in code. A server with no viewers for a video receives nothing for it.` },
      { p: 'Bounded queue that drops the oldest', where: 'Viewer.offer', why: `This is the [[backpressure]] rule from "Viewers who cannot keep up": the slowest phone may lose old comments, but it can never hold more than three frames of our memory.` },
      { p: 'Serialise once, share the bytes', where: 'Frame.of in VideoRoom.publish', why: `An immutable byte array can be handed to 100,000 viewer threads without copying or locking. Building the JSON per viewer would cost more than sending it.` },
      { p: '[[testable-code|Dependency injection]]', where: 'Constructors of VideoRoom, Viewer and RoomRegistry', why: `A test can give a viewer a connection that never accepts bytes and a clock it moves by hand, and check that the server lets go after 30 seconds.` }
    ],
    code: { lang: 'Java 21', src: `public final class VideoRoom {
  static final int KEEP = 120;                               // about two minutes of packages
  static final int FOR_NEW_VIEWERS = 5;                      // about the last 50 comments
  private final String videoId;
  private final ShortMemory memory;
  private final Set<Viewer> viewers = ConcurrentHashMap.newKeySet();
  private final Deque<Frame> recent = new ArrayDeque<>();    // guarded by "this"
  private StreamId lastId;                                   // guarded by "this"

  public VideoRoom(String videoId, ShortMemory memory) { this.videoId = videoId; this.memory = memory; }

  public void warm() { memory.latest(videoId, KEEP).forEach(this::publish); } // before subscribing

  public void onPackage(CommentPackage p) {                  // the one pub/sub thread, in order
    StreamId last;
    synchronized (this) { last = lastId; }
    if (last == null || last.equals(p.prevId())) publish(p);
    else memory.after(videoId, last, KEEP).forEach(this::publish); // a gap: read it, p included
  }

  private void publish(CommentPackage p) {
    Frame f = Frame.of(p);                                   // bytes once, not 100,000 times
    synchronized (this) {
      if (lastId != null && f.id().compareTo(lastId) <= 0) return; // already have it
      lastId = f.id();
      recent.addLast(f);
      if (recent.size() > KEEP) recent.removeFirst();
    }
    for (Viewer v : viewers) v.offer(f);                     // never blocks
  }

  public void join(Viewer v, StreamId lastSeen) {
    synchronized (this) {                                    // nothing is published in between
      List<Frame> all = List.copyOf(recent);
      boolean shortBreak = lastSeen != null && !all.isEmpty() && all.get(0).id().compareTo(lastSeen) <= 0;
      List<Frame> missed = shortBreak
          ? all.stream().filter(f -> f.id().compareTo(lastSeen) > 0).toList()
          : all.subList(Math.max(0, all.size() - FOR_NEW_VIEWERS), all.size());
      missed.forEach(v::offer);                              // queued before any live frame
      viewers.add(v);
    }
  }

  public boolean leave(Viewer v) { viewers.remove(v); return viewers.isEmpty(); }
}

public final class Viewer {
  static final int MAX_WAITING = 3;
  static final long STUCK_NANOS = Duration.ofSeconds(30).toNanos();
  static final byte[] KEEP_ALIVE = ": ping\\n\\n".getBytes(StandardCharsets.US_ASCII);
  private final SseConnection conn;
  private final LongSupplier nanos;
  private final Runnable onClose;                            // tells the registry we are gone
  private final LinkedBlockingDeque<Frame> waiting = new LinkedBlockingDeque<>();
  private StreamId lastQueued;                               // guarded by "this"
  private volatile long lastProgress;                        // when the phone last took bytes

  public Viewer(SseConnection conn, LongSupplier nanos, Runnable onClose) {
    this.conn = conn; this.nanos = nanos; this.onClose = onClose; this.lastProgress = nanos.getAsLong();
  }

  public synchronized void offer(Frame f) {                  // called by the room: must never block
    if (lastQueued != null && f.id().compareTo(lastQueued) <= 0) return; // came by two ways
    lastQueued = f.id();
    if (waiting.size() >= MAX_WAITING) {
      if (nanos.getAsLong() - lastProgress > STUCK_NANOS) { conn.close(); return; } // stuck 30 s
      for (Iterator<Frame> it = waiting.iterator(); it.hasNext(); )
        if (!it.next().mustDeliver()) { it.remove(); break; } // drop the oldest comments, never a removal
    }
    waiting.addLast(f);
  }

  public void writeLoop() {                                  // this viewer's own virtual thread
    try {
      while (true) {
        Frame f = waiting.pollFirst(20, TimeUnit.SECONDS);
        conn.write(f != null ? f.bytes() : KEEP_ALIVE);      // the only line that waits for the phone
        lastProgress = nanos.getAsLong();
      }
    } catch (IOException | InterruptedException e) {
      conn.close();
      onClose.run();                                         // the registry calls room.leave(this)
    }
  }
}

public record CommentPackage(StreamId id, StreamId prevId, String event, String json) {}

public record Frame(StreamId id, byte[] bytes, boolean mustDeliver) {
  static Frame of(CommentPackage p) {
    String sse = "id: " + p.id().millis() + "-" + p.id().seq() + "\\nevent: " + p.event()
        + "\\ndata: " + p.json() + "\\n\\n";
    return new Frame(p.id(), sse.getBytes(StandardCharsets.UTF_8), p.event().equals("removed"));
  }
}

public record StreamId(long millis, long seq) implements Comparable<StreamId> {
  public static StreamId parse(String s) {                   // "1791-0", as Redis Streams write it
    int dash = s.indexOf('-');
    return new StreamId(Long.parseLong(s.substring(0, dash)), Long.parseLong(s.substring(dash + 1)));
  }
  @Override public int compareTo(StreamId o) {
    return millis != o.millis ? Long.compare(millis, o.millis) : Long.compare(seq, o.seq);
  }
}` },
    conc: `<p>A server has one pub/sub thread that delivers packages in order, a request thread for each joining viewer, and one virtual thread per connection, 100,000 of them. Virtual threads make "one thread per phone, blocked in <code>write</code>" cheap, so the code can stay simple and blocking.</p><p>Each room guards <code>recent</code> and <code>lastId</code> with its own lock, and <code>join</code> takes the same lock, so a viewer either gets a frame from the catch-up list or from the live loop, possibly from both, never from neither. A frame that arrives both ways is dropped by its id in <code>offer</code>. The viewer set is a concurrent set, so the live loop can walk it while people join and leave.</p><p>Nothing ever waits for a phone while holding a lock. In Java 21 a virtual thread that blocks inside <code>synchronized</code> also holds on to its carrier thread, so the only blocking calls, <code>pollFirst</code> and <code>write</code>, are outside every <code>synchronized</code> block. Frames are immutable, so their bytes are shared without copying.</p>`,
    extend: `<p>The flip to "20 million viewers, fetch a file from the CDN" replaces <code>Viewer</code> and the connections, while <code>CommentPackage</code> and the gap logic stay. The twist "every viewer sees every comment" changes the picker, not this box. A per-viewer filter, such as hiding blocked people, would be one check in <code>offer</code>, but it costs the shared <code>Frame</code>: bytes are no longer the same for everyone. That is the trade-off to name, guided by the Single Responsibility idea from [[solid]]: the room fans out, the viewer protects the server.</p><p>We did not write our own event loop or non-blocking I/O. Virtual threads give the same scale here with far less code.</p>`,
    test: `<p>Unit tests use a fake <code>ShortMemory</code> backed by a list, a recording <code>SseConnection</code>, and a clock moved by hand. One behaviour per test: a package with the expected <code>prevId</code> reaches every viewer once; a package after a gap triggers one <code>after</code> call and the missing packages arrive first; the same package twice is sent once; a viewer with a short break gets exactly the frames after its id; a new viewer gets the last five; a stuck connection keeps at most three frames and is closed after 30 seconds; a "removed" frame is never dropped.</p><p>A concurrency test joins 1,000 viewers from many threads while packages stream in, and asserts that each viewer received the packages in order with no holes. A load test holds 100,000 connections on one server to measure memory per viewer.</p>`
  },
  twists: [
    { q: `Now it is a live question session with a star, and the product says every viewer must see every comment.`, a: `Go back to <b>Ask</b> and multiply again: 1,000 comments a second to 2 million viewers is still 2 billion deliveries, and nobody can read 1,000 a second. So you cannot meet this on the sending side. Move the limit to the writing side: slow mode for everyone, such as one comment per person every 5 minutes, or only viewers' questions that others voted up. When fewer than 10 a second get in, the decision "What happens when there are too many comments?" flips to "Show all", and it is honest. The picker becomes a gate on writers instead of a sampler. Stream servers, packages and the short memory stay the same.` },
    { q: `Now no comment may appear before a full moderation check, which takes about 3 seconds.`, a: `Go back to <b>Ask</b>, where we chose a quick filter and later removal. That flips: the picker may only choose comments that passed the full check, so "removed" events become rare. Running a slow model on 1,000 comments a second is costly, so change the order: the picker first chooses about 30 candidates a second, the moderation service checks those, and the first 10 that pass are shown. Delay grows from about 1 second to about 4. The video is already 5 to 20 seconds behind, and the player holds comments by <code>videoTime</code>, so viewers barely notice. Saving every comment and the stream path stay.` },
    { q: `Now there are 2 million streams at the same time, most with about 5 viewers.`, a: `Go back to <b>Size</b>. There are only about 10 million viewers and 5,000 comments a second in total, but "one picker worker per video" now means 2 million workers that almost never have work, and 2 million short memories in Redis. That part flips. Small streams skip the picker: the comment service publishes each comment straight to the video's channel and appends it to a short list. A picker starts only when a stream passes, say, 10 comments a second. Keeping a stream's viewers on one server through [[consistent-hashing]] matters even more, so each comment goes to one server. SSE and buffers stay.` }
  ],
  pitch: `Viewers mostly read, so each one holds a server-sent event stream, and posting is a normal request. The comment service checks limits and a filter, saves the comment with its position in the video, and adds it to a log. For each video one worker collects for a second, chooses at most 10 comments, and publishes them as one package. That limit matters: 1,000 comments a second for 2 million viewers would be 2 billion deliveries. Small streams stay under the limit, so they show everything. Stream servers hold about 100,000 connections each and subscribe only to videos that their viewers watch. The last two minutes of packages stay in Redis, so someone who reconnects sends the last id and gets what they missed. Each connection has a small buffer, and slow viewers lose old packages instead of filling our memory. If all of this fails, the video continues. The main risk is many people reconnecting together, so they wait a random time.`,
  asks: [
    { q: `Isn't it wrong to hide most of the comments?`, a: `In a giant stream they are hidden by speed anyway, because they would scroll past in a fraction of a second. All of them are saved and appear with the recording. For the live view I would tell people that it is a selection. The host can also see a fuller list in a separate view.` },
    { q: `What is the largest stream this can carry?`, a: `Adding servers helps almost linearly, because each one needs only one copy of each package. At 20 million viewers that is 200 servers, and I would change the last step. I'd write each package as a small file and let viewers fetch it through the CDN each second. The video is delivered that way already.` },
    { q: `How do you keep the comments in order?`, a: `One worker per video creates the packages, so there is one order for everybody. Comments that were written in the same second may be swapped, and nobody can tell. I would not pay for anything stricter.` },
    { q: `What if one worker cannot handle the giant stream?`, a: `1,000 comments a second is little work. At 50,000 I'd split: ten workers each choose their best 10 from a tenth of the comments, and a final one chooses 10 out of those 100. It's the same method in two steps.` },
    { q: `How do you deploy new stream servers without dropping everyone?`, a: `One server at a time. It stops taking new viewers and closes its streams in small groups over some minutes. The browsers reconnect by themselves with the last id, so people see nothing. I'd also keep the logic out of these servers, so they rarely need a release.` },
    { q: `How would this work across several continents?`, a: `Viewers connect to the nearest region. Each video has a home region, where the worker chooses comments. The package is then sent once to each other region and published there. So an ocean is crossed once per package, and not once per viewer. It adds about 100 to 200 ms, which fits in our 2 seconds.` },
    { q: `What would you watch on a dashboard?`, a: `The time from posting to the arrival on a screen, measured by test viewers that we run ourselves. Then connections per server, dropped packages, reconnects per second, and how far the workers are behind the log. A jump in reconnects is usually the first sign of trouble.` }
  ],
  quiz: [
    { q: `The audience of a stream grows from 1,000 to 10,000, and all comments go to everybody. How do deliveries grow?`, o: ['10 times', '20 times', '100 times', 'They stay equal'], a: 2, why: `Ten times more people write ten times more comments, and each one goes to ten times more screens.` },
    { q: `Why do server-sent events fit better than a WebSocket here?`, o: ['Nearly all data goes from server to viewer, and reconnecting is built in', 'They are faster', 'They work without a server', 'They leave more bandwidth for the video, because comments are sent inside the video file'], a: 0, why: `The speed is the same. The gain is less to build and normal HTTP behaviour.` },
    { q: `A phone with a bad signal cannot read as fast as we send. What should the server do?`, o: ['Keep everything until the phone catches up', 'Slow down the comments for all viewers until the phone has caught up', 'Send smaller letters', 'Keep a small waiting line and drop the oldest packages'], a: 3, why: `Old live comments have no value, and unlimited waiting lines use up the memory that all viewers share.` },
    { q: `Redis Pub/Sub lost one package on its way to a stream server. How is that noticed?`, o: ['Viewers complain', 'The next package names the id before it, and that does not match', 'Redis sends it again', 'A nightly job compares the database with what each viewer has received'], a: 1, why: `A chain of ids makes a gap visible. The server then reads the missing part from the short memory.` },
    { q: `Why are viewers of the same small stream sent to the same server?`, o: ['So that the video is faster', 'Because SSE needs it', 'So that each comment goes to one server and not to fifty', 'To keep them in the right order'], a: 2, why: `50 viewers on 50 servers would make 50 servers subscribe for one viewer each. Together, they cost one subscription.` }
  ],
  recap: [`Multiply senders by receivers early. Live systems often grow with the square of the audience.`, `Ask how much a person can take in. That limit may be lower than any technical one.`, `Promise storage and live display separately, because they need different strictness.`, `Fast channels may forget, if a short memory can repair the gaps.`, `Put a hard limit on what you keep for each slow client.`, `Choose the protocol by the direction of the data and not by how modern it sounds.`, `Check that the same design is cheap when almost nobody is there.`],
  sources: [
    { t: 'Hello Interview: Design live comments', u: 'https://www.hellointerview.com/learn/system-design/problem-breakdowns/fb-live-comments' },
    { t: 'InfoQ talk: Streaming a million likes per second (LinkedIn)', u: 'https://www.infoq.com/presentations/linkedin-play-akka-distributed-systems/' },
    { t: 'Engineering at Meta: live commenting, behind the scenes', u: 'https://engineering.fb.com/2011/02/07/core-infra/live-commenting-behind-the-scenes/' },
    { t: 'Twitch: an overview of its engineering, including chat', u: 'https://blog.twitch.tv/en/2015/12/18/twitch-engineering-an-introduction-and-overview-a23917b71a25' },
    { t: 'MDN: using server-sent events', u: 'https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events/Using_server-sent_events' }
  ]
});
