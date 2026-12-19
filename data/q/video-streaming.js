SD.q({
  id: 'video-streaming',
  story: `Think of a bakery chain. One central kitchen bakes every kind of bread overnight, cuts it into slices and sends it to small shops all over the city before they open. In the morning you walk to the shop on your corner and take one slice at a time, white or brown, depending on how hungry you are. Video streaming works the same way: do the slow work once, cut the result into small pieces, and place the pieces close to the people who will want them.`,
  core: `Two very different problems share one product. Preparing a film is <b>slow, heavy computing</b> that happens once. Playing it is <b>a huge amount of data</b> sent to millions of people at the same moment, over connections whose speed changes every few seconds. The design keeps these two apart, so that neither can hurt the other.`,
  clarify: [
    { q: `Who uploads: a small number of studios, or anyone with a phone?`, a: `Studios and our own staff. A few hundred hours of new video a week.`, why: `With few uploads and many viewers, we can afford to spend a lot of computing on each title. If anyone could upload, as on YouTube, we would need speed, moderation and cheap encoding for videos that nobody watches.` },
    { q: `Is it recorded video or live events?`, a: `Recorded only.`, why: `Recorded video can be prepared and copied close to viewers hours ahead. Live video has seconds, which is a different design. See [[q:live-comments|live comments]] for the crowd side of live events.` },
    { q: `Which devices and connections must work?`, a: `Phones, browsers and televisions, from about 1 Mbit/s up to 4K.`, why: `One file cannot suit all of them. We must make several versions of each film and let the player choose.` },
    { q: `How soon after upload must a title be playable?`, a: `Within a few hours. Release dates are planned.`, why: `Hours of slack let us do encoding in the background with retries, instead of holding a web request open.` },
    { q: `What hurts more: a slow start, a pause in the middle, or a blurry picture?`, a: `A pause in the middle is worst. Blurry for a few seconds is acceptable.`, why: `It tells the player what to give up first. When the network slows down, lower the quality and keep playing.` },
    { q: `Must "continue watching" work across devices?`, a: `Yes. Being off by up to 30 seconds is fine.`, why: `The 30 seconds of slack decides how often each player reports its position, and that turns out to be our busiest write.` }
  ],
  fr: [`Upload a finished film and turn it into versions for every device.`, `Play a title smoothly and adapt to the connection while it plays.`, `Resume from the same position on another device.`, `Show a home page with rows of suggested titles.`],
  out: [`Live streaming`, `Billing and plans, and the rule on how many screens may play at once (see [[q:concurrent-streams|screen limits]])`, `How the suggestions are calculated (see [[q:recommendations|recommendations]])`, `The details of copy protection (DRM). We only mark where it fits.`],
  nfr: [
    { k: 'Start time', v: 'Picture within 2 seconds for 95% of plays', why: 'People close the app when nothing happens. The first few seconds must come from a nearby server.' },
    { k: 'Interruptions', v: 'Under 0.5% of viewing time spent waiting', why: 'A pause in the middle of a scene is the failure viewers remember.' },
    { k: 'Playback availability', v: '99.99%', why: 'About 52 minutes of downtime a year. A film that has already started should continue even if our own servers fail.' },
    { k: 'Upload durability', v: 'A finished upload is never lost', why: 'The master file can be hundreds of gigabytes. Asking a studio to send it again is expensive and embarrassing.' }
  ],
  est: {
    inputs: [
      { k: 'users', l: 'People watching per day', v: 1e8, min: 1e4, max: 5e8 },
      { k: 'hours', l: 'Hours watched per person per day', v: 2, min: 0.5, max: 6 },
      { k: 'mbps', l: 'Average video speed in Mbit/s', v: 5, min: 1, max: 20 },
      { k: 'cat', l: 'Hours of video in the catalogue', v: 50000, min: 1000, max: 1e6 },
      { k: 'ladder', l: 'All versions of one title added up, in Mbit/s', v: 60, min: 10, max: 200 }
    ],
    rows: [
      { l: 'People watching at the same time, average', f: v => v.users * v.hours / 24, n: 'Total hours watched in a day, spread over 24 hours.' },
      { l: 'People watching at the evening peak', f: v => v.users * v.hours / 24 * 3, n: 'Most people watch in the evening, so assume three times the average.' },
      { l: 'Data sent at peak', f: v => v.users * v.hours / 24 * 3 * v.mbps / 1e6, u: 'Tbit/s', n: 'This number shapes everything. No single data centre should send this much.' },
      { l: 'Edge servers needed at peak', f: v => v.users * v.hours / 24 * 3 * v.mbps / 1e5, u: 'servers', n: 'Assumes one server can send 100 Gbit/s. Real networks keep spare ones too.' },
      { l: 'Storage for the whole catalogue', f: v => v.cat * 3600 * v.ladder * 1e6 / 8, u: 'B', n: 'One full copy of every version. Megabits are divided by 8 to get megabytes.' },
      { l: 'Position updates per second at peak', f: v => v.users * v.hours / 24 * 3 / 30, n: 'Each player reports where it is every 30 seconds.' }
    ],
    so: `At the default numbers, 25 million people watch at once and pull 125 Tbit/s. <b>Storage is the easy part</b>: about 1.35 PB for the catalogue. Bandwidth is the hard part, and the only realistic answer is about 1,250 servers spread out close to viewers, which is a [[dns-cdn|CDN]]. The surprise is the last row: the tiny "where am I in the film" updates reach about 830,000 writes a second.`
  },
  api: [
    { sig: `POST /v1/titles/{titleId}/uploads\n{ "fileName": "film.mov", "bytes": 400000000000 }\n-> 201 { "uploadId": "u1", "partSize": 100000000, "partUrls": ["https://storage/...", ...] }`, d: `Starts an upload in parts. The client sends each part straight to [[blob-storage|object storage]] using a signed URL, so hundreds of gigabytes never pass through our app servers. A failed part is sent again alone.` },
    { sig: `POST /v1/uploads/{uploadId}/complete\n{ "parts": [{ "n": 1, "etag": "..." }, ...] }\n-> 202 { "status": "PROCESSING" }`, d: `<code>202 Accepted</code> means "I have it, and the work will happen later". Encoding takes far longer than any web request should live.` },
    { sig: `GET /v1/titles/{titleId}/play\n-> 200 { "manifestUrl": "https://cdn-7.../t42/master.m3u8?sig=...", "resumeAtSec": 1830 }`, d: `Checks that the user may watch this title in this country, then returns a signed link to a nearby edge server. Return <code>403</code> if the title is not allowed. This is the last call that the video itself needs from us.` },
    { sig: `PUT /v1/progress/{titleId}\n{ "positionSec": 1860, "watchedAt": "2026-12-17T19:04:30Z", "device": "tv-1" }\n-> 204`, d: `Saves the position. Sending it twice is harmless, because it sets a value and does not add to one ([[idempotency]]).` },
    { sig: `GET /v1/home\n-> 200 { "rows": [{ "title": "Because you watched...", "items": [...] }] }`, d: `Returns rows of titles that were calculated earlier. If the personal rows are missing, it returns the popular ones.` }
  ],
  data: [
    { t: 'titles', store: 'PostgreSQL', cols: [['title_id', 'bigint, primary key'], ['name', 'text'], ['status', 'varchar', 'UPLOADED, ENCODING, READY or FAILED'], ['countries', 'text[]', 'Where we have the rights to show it'], ['manifest_path', 'text, null', 'Filled in only when every version is ready']], why: `Small, important and rarely changed. A relational database suits it. Reads are easy to cache because a title hardly ever changes.` },
    { t: 'encode_jobs', store: 'PostgreSQL', cols: [['title_id, chunk_no, version', 'composite primary key', 'One row per piece of work, so the same job cannot be recorded twice'], ['status', 'varchar'], ['attempts', 'int'], ['output_path', 'text, null']], why: `This is the workflow's memory. After a crash it can look here and see which pieces are still missing.` },
    { t: 'progress', store: 'Cassandra or DynamoDB', cols: [['profile_id', 'bigint, partition key', 'Decides which machine holds the row'], ['title_id', 'bigint, sort key'], ['position_sec', 'int'], ['watched_at', 'timestamp', 'The newest one wins']], why: `Very many tiny writes, always found by profile. That is exactly what a store that is [[sharding|split by key]] does well. It also answers "show everything this profile has started" from one machine.` },
    { t: 'segments', store: 'Object storage, copied to the CDN', cols: [['path', 'string', '/t42/1080p/seg-00017.m4s'], ['bytes', 'a few megabytes']], why: `Segments never change after they are written. Files that never change are the easiest thing in the world to copy and cache.` }
  ],
  evolve: [
    { n: 'One server with one video file', how: `Put <code>film.mp4</code> on a web server and point a video tag at it. The browser downloads the file and plays it as it arrives.`, breaks: `It works for a family. But a 4K file stops all the time on a slow phone connection, and a small file looks terrible on a television. One quality cannot suit everyone.` },
    { n: 'Several qualities, cut into segments', how: `Encode the film at, say, eight qualities and cut each one into segments of about 6 seconds. A text file called the <b>manifest</b> lists them all. The player can switch quality at every segment.`, breaks: `Encoding one 2-hour film on one machine can take many hours for each version, and a crash at 95% starts again from zero.` },
    { n: 'Encode in parallel', how: `Split the master into chunks of about 3 minutes, put one job per chunk and version in a [[message-queues|queue]], and let hundreds of workers take jobs. A failed job is retried alone.`, breaks: `Films are ready quickly, but every viewer still downloads from one place. At 125 Tbit/s no data centre can keep up, and viewers far away see slow starts.` },
    { n: 'Put segments near the viewers', how: `Copy segments to edge servers in many cities and inside internet providers. Popular titles are copied during the night, before anyone asks. Our own servers now only answer small questions: may you watch, and where is the nearest copy?`, breaks: `This is the shape of a real large service. What remains is tuning: predicting which titles each city will want, and choosing another edge when one is unhealthy.` }
  ],
  diagram: {
    nodes: [
      { id: 'studio', l: 'Studio', kind: 'client', c: 0, r: 0, d: `Uploads the master file in parts of about 100 MB, directly to object storage.`, x: `The upload pauses. The parts already sent are safe, and the client continues with the missing ones.` },
      { id: 'raw', l: 'Master store', kind: 'blob', c: 1, r: 0, d: `Object storage that holds the original file. We keep it for years, because we will want to encode it again when better formats appear.`, x: `No new title can be processed. Films that are already encoded play as normal.` },
      { id: 'wf', l: 'Encode workflow', kind: 'service', c: 2, r: 0, d: `Splits a film into chunks, queues one job per chunk and version, tracks which are finished, and marks the title READY at the end. It stores every step in a database.`, x: `Work stops moving forward, but nothing is lost. Another copy reads the job table and continues.` },
      { id: 'enc', l: 'Encode workers', kind: 'worker', c: 4, r: 0, d: `Take a job, read that chunk of the master, encode it and save the result. They hold no state, so you can run ten or a thousand and use cheap machines that may be taken away.`, x: `The job is not confirmed, so the queue gives it to another worker. A few minutes of work are repeated.` },
      { id: 'seg', l: 'Segment store', kind: 'blob', c: 4, r: 2, d: `The complete set of finished segments and manifests. The CDN copies from here. It is called the origin.`, x: `Anything already at the edge still plays. Rare titles that are not at the edge fail, so keep a second copy in another region.` },
      { id: 'player', l: 'Video player', kind: 'client', c: 0, r: 2, d: `Downloads segments one after another, keeps a buffer of video ready, and chooses the quality of each next segment.`, x: `One viewer is affected. The last saved position is at most 30 seconds old.` },
      { id: 'api', l: 'Playback API', kind: 'service', c: 1, r: 2, d: `Checks rights, reads the resume position, and returns a signed link to a good nearby edge. It never touches video bytes.`, x: `New plays fail. Films already playing continue, because the player has the manifest and talks only to the CDN.` },
      { id: 'cat', l: 'Catalogue DB', kind: 'db', c: 2, r: 2, d: `Titles, countries, status and the path of each manifest. Small and cached heavily.`, x: `A standby takes over. The API can answer from its cache for popular titles during the gap.` },
      { id: 'prog', l: 'Progress store', kind: 'db', c: 2, r: 3, d: `One small row per profile and title with the last position. Split over many machines by profile.`, x: `Playback must not depend on it. Start from the beginning or use the position saved on the device.` },
      { id: 'rec', l: 'Recommender', kind: 'external', c: 1, r: 1, d: `A separate system that calculates rows of titles for each profile in the background and hands us ready lists.`, x: `The home page shows "popular in your country" instead. Most users will not notice for a day.` },
      { id: 'cdn', l: 'CDN edge server', kind: 'cache', c: 2, r: 4, d: `Stands in the viewer's city or inside their internet provider. It holds the segments that people there are likely to want.`, x: `The player has a list of other edges and asks the next one. The buffer hides the switch.` }
    ],
    edges: [['studio', 'raw', 'parts'], ['raw', 'wf', 'file ready', 1], ['wf', 'enc', 'chunk jobs', 1], ['enc', 'seg', 'save'], ['wf', 'cat', 'mark READY'], ['player', 'api', 'play, save'], ['api', 'cat', 'rights'], ['api', 'prog', 'position'], ['api', 'rec', 'home rows'], ['player', 'cdn', 'segments'], ['cdn', 'seg', 'fill', 1]],
    flows: [
      { n: 'Prepare a film', steps: [['studio', 'raw', 'The studio uploads the master in parts. Each part can be retried alone.'], ['raw', 'wf', 'When the last part is in, storage sends an event that starts the workflow.'], ['wf', 'enc', 'A 2-hour film becomes 40 chunks of 3 minutes. With 10 versions, that is 400 small jobs.'], ['enc', 'seg', 'Each worker encodes one chunk and saves it under a fixed name, so doing it twice gives the same result.'], ['wf', 'cat', 'Only when all 400 jobs are finished and checked does the title become READY.'], ['cdn', 'seg', 'During the quiet hours of the night, edges that expect demand copy the new segments.']] },
      { n: 'Press play', steps: [['player', 'api', 'The player asks to play title 42.'], ['api', 'cat', 'The API checks that the title is READY and allowed in this country.'], ['api', 'prog', 'It reads the saved position: 30 minutes and 30 seconds.'], ['player', 'api', 'The player receives a signed manifest link for a nearby edge, plus the position.'], ['player', 'cdn', 'It downloads the manifest, then the first segment at a modest quality so the picture appears quickly.'], ['player', 'cdn', 'The connection is good, so the next segments are requested in higher quality.']] },
      { n: 'A title the edge does not have', steps: [['player', 'cdn', 'Someone asks for an old documentary. The edge does not hold it.'], ['cdn', 'seg', 'The edge fetches the segment from the origin. If fifty people ask together, it fetches only once.'], ['cdn', 'player', 'It passes the segment on and keeps a copy for the next viewer.']] },
      { n: 'Continue on another device', steps: [['player', 'api', 'Every 30 seconds, and when you press pause, the player sends its position.'], ['api', 'prog', 'The row for this profile and title is overwritten if the new time is later.'], ['player', 'api', 'Later your phone asks to play the same title.'], ['api', 'prog', 'The API finds the position and the phone continues there.']] }
    ]
  },
  deep: [
    { t: 'Encoding a film in pieces', h: `<p><b>Encoding</b> (also called transcoding) means compressing the video again for a certain picture size, speed and format. It is slow. Suppose a good encoder needs 5 minutes of computing for 1 minute of video. A 2-hour film then takes 10 hours for <em>one</em> version.</p><p>Now cut the film into 40 chunks of 3 minutes. Each chunk takes 15 minutes. With 40 workers, the whole version is ready in about 15 minutes instead of 10 hours. The total computing is the same; we only spread it out.</p><p>Where you cut matters. Compressed video stores one full picture, called a <b>keyframe</b>, and then only the changes. A piece must start with a keyframe, or it cannot be decoded alone. All versions must also cut at the same times, so that the player can jump from one to another.</p><p>Two rules make this safe:</p><ul><li>Each job writes to a name built from title, version and chunk number. If a job runs twice, it overwrites the same file.</li><li>A final step checks the number of chunks and the total length before the title becomes READY. A film with a missing minute must never go live.</li></ul><p>Do not confuse the two sizes. <b>Chunks</b> of minutes are for our workers. <b>Segments</b> of about 6 seconds are for the player.</p>` },
    { t: 'How the player chooses quality (adaptive bitrate)', h: `<p>The server does not decide the quality. The player does, because only the player knows how fast its connection is right now.</p><p>First it downloads the main manifest, which lists the versions. <b>HLS</b> (from Apple) and <b>DASH</b> (an open standard) are two formats for this list. Both work over normal HTTP, which is why any CDN can serve them.</p><p>Then it repeats one loop: download a segment, measure how long that took, look at the buffer, choose the next quality. The buffer is the video already downloaded and waiting to be shown. A player with 40 seconds in its buffer can take a risk. A player with 4 seconds must choose something small at once.</p><p>Looking at the buffer matters more than you may expect. A study with Netflix viewers found that choosing mainly by buffer level gave 10 to 20% fewer interruptions than the method used before, which relied on speed estimates. Speed is still useful in the first seconds, when the buffer is empty.</p>`, code: `#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360\n360p/index.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080\n1080p/index.m3u8\n\n// The idea of the choice. Real players add smoothing so quality does not jump around.\n// versions: sorted from low to high, speeds in Mbit/s\nfunction nextVersion(bufferSec, measured, versions) {\n  if (bufferSec < 8) return versions[0];              // nearly empty: play safe\n  const safe = bufferSec > 30 ? 0.95 : 0.7;           // full buffer: take more risk\n  const ok = versions.filter(v => v.mbps <= measured * safe);\n  return ok.length ? ok[ok.length - 1] : versions[0];\n}` },
    { t: 'Which segments go to which edge', h: `<p>An ordinary CDN works on demand: the first viewer in a city causes a miss, the edge fetches the file from the origin, and later viewers get the copy. This is called <b>pull</b>.</p><p>A film service knows more than an ordinary website. It knows what will be released on Friday, and it can guess that a new season will be popular in Spain. So it can <b>push</b>: copy the files during the night, when the network is nearly empty. Netflix describes this for its own CDN, called Open Connect, which places servers inside internet providers and fills them in off-peak hours.</p><p>A mix is sensible for us. Push the titles we expect to be popular. Pull the rest. Because a small part of the catalogue gets most of the views, an edge with a fraction of the 1.35 PB can answer nearly everything.</p><p>The share of requests answered at the edge, the <b>hit rate</b>, is the number to watch. At 125 Tbit/s, going from 98% to 96% doubles the load on the origin, from 2.5 to 5 Tbit/s. Small drops at the edge are large events in the middle.</p>` },
    { t: 'Saving the position without drowning in writes', h: `<p>One position update is tiny, but 25 million players sending one every 30 seconds gives about 830,000 writes a second. Three decisions keep this cheap.</p><ul><li><b>Overwrite, do not append.</b> We need only the last position, so there is one row per profile and title.</li><li><b>Use a store split by profile.</b> No write needs to touch two machines, so adding machines adds capacity.</li><li><b>Accept small losses.</b> If one update is lost, the next arrives in 30 seconds. So there is no need for heavy guarantees on each write.</li></ul><p>What about two devices? You watch on the TV until minute 50. Your phone was offline and now sends an old update saying minute 20. If the last <em>arrival</em> wins, you lose 30 minutes. So each update carries <code>watchedAt</code>, and we keep the one that was watched last. Device clocks can be wrong, so the server should refuse times in the future. See [[clocks]].</p><p>The player also keeps the position on the device. If the progress store is down, resuming still works on the same device.</p>` },
    { t: 'Where recommendations plug in', h: `<p>The home page must open quickly, but choosing good titles for one person out of thousands takes time. So do not choose while the user is waiting.</p><p>Players and apps send events such as "started", "stopped after 4 minutes" and "finished". The events go into a [[streams|stream]]. The recommender reads them in the background, calculates rows for each profile, and stores ready lists of title ids. The home request reads one list by profile id, removes titles that are not allowed in this country, and returns.</p><p>Notice what this gives us. The recommender can be slow, can be replaced, and can fail, and the product still works. If a list is missing, we show popular titles. This is a good habit for every "nice to have" part: decide in advance what the page looks like without it.</p><p>The same predictions are useful a second time. A list of what people in a city will probably watch tomorrow is exactly what the CDN needs tonight.</p>` }
  ],
  decisions: [
    { q: `How does video reach the player?`, options: [{ n: 'One file, downloaded progressively', good: 'Very simple. Any web server can do it.', bad: 'One quality for the whole film. Each change in the network causes a pause.' }, { n: 'Segments with HLS or DASH', good: 'Changes quality every few seconds. Normal HTTP files, easy to cache.', bad: 'Many small files, and a pipeline to make them.' }, { n: 'WebRTC', good: 'Delay under a second.', bad: 'Made for calls. Each viewer is a live connection, so ordinary caches cannot help.' }], pick: 1, why: `Recorded film does not need sub-second delay. It needs cheap delivery to millions, and plain files over HTTP are the cheapest thing to deliver.`, flip: `For a video call or an auction, where half a second matters, choose WebRTC. For a few training videos on an internal site, one MP4 file is enough.` },
    { q: `How do edges get their content?`, options: [{ n: 'Pull on first request', good: 'Nothing to plan. Only stores what people ask for.', bad: 'The first viewers are slow, and a big release hits the origin everywhere at once.' }, { n: 'Push everything everywhere', good: 'Never a miss.', bad: 'Every edge needs space for the full catalogue, mostly for titles nobody there watches.' }, { n: 'Push the popular part, pull the rest', good: 'Fast for most views, reasonable disks.', bad: 'Needs a forecast of demand.' }], pick: 2, why: `Release dates are known and viewing is concentrated on few titles, so even a rough forecast catches most of the traffic.`, flip: `If users upload the videos, you cannot predict what will be popular. Then start with pull.` },
    { q: `Do we make all versions at upload, or when somebody asks?`, options: [{ n: 'All at upload', good: 'Playback is only file delivery. No computing while the user waits.', bad: 'You pay for versions nobody may watch.' }, { n: 'On demand', good: 'No waste for videos without viewers.', bad: 'The first viewer waits, and a popular release needs huge computing at once.' }], pick: 0, why: `We add few titles and each is watched very often. Computing once and delivering millions of times is clearly cheaper.`, flip: `With millions of user uploads that get three views each, make one or two basic versions first, and the expensive ones only after a video becomes popular.` },
    { q: `Our own CDN or a rented one?`, options: [{ n: 'Rent from a provider', good: 'Worldwide from the first day. No hardware.', bad: 'You pay for every gigabyte.' }, { n: 'Build our own', good: 'Cheaper per gigabyte at giant size, and full control.', bad: 'Years of work, contracts with internet providers, and a team to run it.' }], pick: 0, why: `Even a large company should start by renting. The player only needs URLs, so the provider can be changed later, or two can be used together.`, flip: `When the yearly delivery bill is much larger than the cost of a hardware and network team, building starts to make sense.` }
  ],
  failures: [
    { if: `An edge server dies while 20,000 people are watching from it.`, then: `The manifest response includes two or three alternative edges. The player's next download fails, and it tries another. With 20 to 40 seconds in the buffer, viewers see nothing. The neighbours must have spare capacity for this.` },
    { if: `A worker crashes halfway through a chunk.`, then: `It never confirmed the job, so the queue offers it to another worker after a time limit. The output name is the same, so a half-written result is replaced. We lose minutes, not the whole film.` },
    { if: `One chunk fails every time because the master is damaged at that point.`, then: `After, say, five attempts the job moves to a dead-letter queue, which is a separate place for jobs that need a person. The title stays in ENCODING and does not go live. Retrying for ever would only waste machines.` },
    { if: `The Playback API or its database is down.`, then: `Nobody new can start, but running films continue because they talk only to the CDN. Make sure signed links stay valid for longer than a film, or a short outage would stop people in the middle.` },
    { if: `A very popular episode appears at 20:00 and an edge does not have it.`, then: `Thousands of players miss in the same second. The edge must send one request to the origin and let the others wait for that answer. This is called request coalescing. See [[cache-invalidation]]. Pushing the episode the night before avoids the problem.` },
    { if: `The progress store is slow.`, then: `The API gives it a short time limit, for example 200 ms, and then answers without a position. The player uses the one saved on the device. A missing bookmark must never block a film.` }
  ],
  mistakes: [
    { m: `Sending the upload and the video through the application servers.`, fix: `App servers should handle small messages. Give the client a signed URL and let storage and the CDN move the bytes.` },
    { m: `Storing videos in the database.`, fix: `Databases are expensive and slow for files of many gigabytes. Put the files in object storage and keep only the path in the database.` },
    { m: `Letting the server choose the quality once, at the start.`, fix: `The connection changes while the person walks or the neighbours come home. The player must choose again for each segment.` },
    { m: `Marking a film as ready when the first version is finished, with no record of what is missing.`, fix: `Keep one row per job. The workflow can then say exactly which pieces are done, and can continue after a crash.` },
    { m: `Estimating only storage.`, fix: `Multiply viewers at the same time by the video speed. Bandwidth decides this design. Storage does not.` },
    { m: `Making the home page wait for a recommendation calculation.`, fix: `Read a list that was prepared earlier, and have popular titles ready when it is missing.` }
  ],
  lld: {
    zoom: `We open the <b>Encode workflow</b> box. The workers only run an encoder on one chunk, and the player's quality choice is already shown in a deep dive. The workflow is where the hard rules live: turn one film into 400 jobs, survive duplicate messages and crashes at any line, retry a broken chunk a few times and then stop, and switch the title to READY exactly once, only when every piece is checked. The queue, the <code>encode_jobs</code> and <code>titles</code> tables and the packaging step stay outside, behind interfaces.`,
    flow: [
      `Storage sends "master uploaded". The handler calls <code>EncodeWorkflow.start(42, path, 7200)</code>. It moves title 42 from UPLOADED to ENCODING with a compare-and-set update. If the event came twice, the second move simply does nothing.`,
      `<code>ChunkPlanner.plan</code> makes one <code>EncodeJob</code> per 3-minute chunk and version: 40 chunks times 10 versions is 400 jobs. Every version is cut at the same seconds.`,
      `<code>JobTable.insertMissing</code> inserts the rows and returns only those it really created; the composite primary key ignores the rest. Only those are given to <code>JobQueue.publish</code>.`,
      `A worker finishes a chunk, writes it to <code>JobKey.outputPath()</code>, and the workflow's <code>onJobDone</code> runs. <code>JobTable.markDone</code> changes the row only if it was not done yet.`,
      `Then <code>maybeFinish</code> asks <code>JobTable.allDone</code>. If even one job is missing, it stops. If all 400 are done, <code>Packager</code> checks lengths, cuts 6-second segments, writes the manifests, and <code>TitleRepository.markReady</code> switches the title, once.`,
      `If a chunk fails, <code>onJobFailed</code> counts the attempt. Attempts 1 to 4 are retried after 2, 4, 8 and 16 minutes. The fifth goes to the dead-letter queue, and the title stays in ENCODING for a person to look at.`
    ],
    classes: [
      { n: 'EncodeWorkflow', kind: 'class', role: `The conductor. It reacts to three events (uploaded, chunk done, chunk failed) and keeps all its memory in the database, so any copy can handle any event, and a crash loses nothing.`, has: ['ChunkPlanner planner', 'JobTable jobs', 'JobQueue queue', 'TitleRepository titles', 'Packager packager'], does: ['void start(long titleId, String masterPath, int durationSec)', 'void onJobDone(JobKey key)', 'void onJobFailed(EncodeJob job, String reason)'] },
      { n: 'TitleStatus', kind: 'enum', role: `The life of a title, with the allowed moves written in one place. READY never goes back, so a live film can never disappear by accident.`, has: ['UPLOADED', 'ENCODING', 'READY', 'FAILED'], does: ['boolean canMoveTo(TitleStatus next)'] },
      { n: 'JobKey', kind: 'record', role: `Names one piece of work. It is the primary key of <code>encode_jobs</code> and also decides the output file name, so a job that runs twice overwrites its own file.`, has: ['long titleId', 'int chunkNo', 'String version'], does: ['String outputPath()'] },
      { n: 'EncodeJob', kind: 'record', role: `Everything a worker needs, in one message: what to read, from which second to which, and which version to make.`, has: ['JobKey key', 'String masterPath', 'int startSec', 'int endSec'] },
      { n: 'ChunkPlanner', kind: 'class', role: `Turns a film length and the list of versions into jobs. Pure calculation, so it is trivial to test.`, has: ['List<String> ladder'], does: ['List<EncodeJob> plan(long titleId, String masterPath, int durationSec)'] },
      { n: 'JobTable', kind: 'interface', role: `The <code>encode_jobs</code> table. Every method is a single conditional SQL statement, which makes it safe when many workflow copies run at once.`, does: ['List<EncodeJob> insertMissing(List<EncodeJob> jobs)', 'boolean markDone(JobKey key, String outputPath)', 'int recordFailure(JobKey key)', 'void markDead(JobKey key)', 'boolean allDone(long titleId)'] },
      { n: 'JobQueue', kind: 'interface', role: `Hands jobs to the workers, delays a retry, or parks a job for a person.`, does: ['void publish(EncodeJob job)', 'void publishAfter(EncodeJob job, Duration delay)', 'void deadLetter(EncodeJob job, String reason)'] },
      { n: 'TitleRepository', kind: 'interface', role: `The <code>titles</code> table. Status changes are compare-and-set: <code>UPDATE ... WHERE status = :from</code>.`, does: ['boolean moveStatus(long titleId, TitleStatus from, TitleStatus to)', 'boolean markReady(long titleId, String manifestPath)  // only from ENCODING'] },
      { n: 'Packager', kind: 'interface', role: `Checks that all chunks exist and their lengths add up to the film, cuts 6-second segments and writes the HLS and DASH manifests to fixed paths.`, does: ['Optional<String> verifyAndWriteManifests(long titleId)'] }
    ],
    patterns: [
      { p: '[[state-machines|State machine]]', where: 'TitleStatus.canMoveTo, enforced again by the conditional UPDATE', why: `The rule "a film must never go live with a missing minute" is a rule about states. Writing the allowed moves in one enum, and making the database refuse a move from the wrong state, turns that rule into code instead of a hope.` },
      { p: '[[behavioural-patterns|Command]]', where: 'EncodeJob as the queue message', why: `Each job is a complete, self-contained instruction. Any worker can run it, at any time, any number of times. That is what lets us use cheap machines that may be taken away mid-job.` },
      { p: 'Idempotent consumer', where: 'onJobDone and start', why: `The queue delivers at least once. Fixed output names, a composite primary key and conditional updates make a second delivery change nothing. See [[idempotency]].` }
    ],
    code: { lang: 'Java 21', src: `public enum TitleStatus {
  UPLOADED, ENCODING, READY, FAILED;

  public boolean canMoveTo(TitleStatus next) {
    return switch (this) {
      case UPLOADED -> next == ENCODING;
      case ENCODING -> next == READY || next == FAILED;
      case FAILED   -> next == ENCODING;              // a person replaced the master and retries
      case READY    -> false;                         // a live title never goes back
    };
  }
}

public record JobKey(long titleId, int chunkNo, String version) {
  public String outputPath() {                        // fixed name: a second run overwrites the first
    return "t" + titleId + "/" + version + "/chunk-" + chunkNo + ".mp4";
  }
}

public final class ChunkPlanner {
  private static final int CHUNK_SEC = 180;
  private final List<String> ladder;                  // about ten versions, 240p to 2160p

  public ChunkPlanner(List<String> ladder) { this.ladder = List.copyOf(ladder); }

  public List<EncodeJob> plan(long titleId, String masterPath, int durationSec) {
    List<EncodeJob> out = new ArrayList<>();
    for (String version : ladder)                     // same cut points for every version
      for (int start = 0, n = 0; start < durationSec; start += CHUNK_SEC, n++)
        out.add(new EncodeJob(new JobKey(titleId, n, version), masterPath,
                              start, Math.min(start + CHUNK_SEC, durationSec)));
    return out;
  }
}

public final class EncodeWorkflow {
  private static final int MAX_ATTEMPTS = 5;
  private final ChunkPlanner planner;
  private final JobTable jobs;
  private final JobQueue queue;
  private final TitleRepository titles;
  private final Packager packager;

  public EncodeWorkflow(ChunkPlanner p, JobTable j, JobQueue q, TitleRepository t, Packager k) {
    this.planner = p; this.jobs = j; this.queue = q; this.titles = t; this.packager = k;
  }

  /** "Master uploaded". The event may arrive twice. */
  public void start(long titleId, String masterPath, int durationSec) {
    move(titleId, TitleStatus.UPLOADED, TitleStatus.ENCODING);       // false on a repeat: fine
    List<EncodeJob> fresh = jobs.insertMissing(planner.plan(titleId, masterPath, durationSec));
    fresh.forEach(queue::publish);                                   // only rows this call created
  }

  /** A worker saved its chunk. Delivered at least once. */
  public void onJobDone(JobKey key) {
    jobs.markDone(key, key.outputPath());     // conditional: a repeat changes nothing
    maybeFinish(key.titleId());               // check even on a repeat: the first try may have crashed here
  }

  public void onJobFailed(EncodeJob job, String reason) {
    int attempts = jobs.recordFailure(job.key());
    if (attempts >= MAX_ATTEMPTS) {
      jobs.markDead(job.key());
      queue.deadLetter(job, reason);          // the title stays ENCODING until a person acts
    } else {
      queue.publishAfter(job, Duration.ofMinutes(1L << attempts));   // 2, 4, 8, 16 minutes
    }
  }

  private void maybeFinish(long titleId) {
    if (!jobs.allDone(titleId)) return;       // 399 of 400 is not a film
    Optional<String> manifest = packager.verifyAndWriteManifests(titleId);  // fixed paths: safe twice
    if (manifest.isEmpty()) {
      move(titleId, TitleStatus.ENCODING, TitleStatus.FAILED);
      return;
    }
    titles.markReady(titleId, manifest.get());   // compare-and-set: one finisher wins, others no-op
  }

  private boolean move(long titleId, TitleStatus from, TitleStatus to) {
    if (!from.canMoveTo(to)) throw new IllegalStateException(from + " -> " + to);
    return titles.moveStatus(titleId, from, to); // UPDATE titles SET status = :to WHERE status = :from
  }
}` },
    conc: `<p>Several copies of the workflow run on different machines, and the last few of 400 workers often finish within the same second. So the workflow keeps <b>no state in memory</b>. All coordination happens in PostgreSQL, with statements that are safe on their own: the composite primary key stops a job being inserted twice, <code>markDone</code> is <code>UPDATE ... WHERE status &lt;&gt; 'DONE'</code>, and <code>markReady</code> is <code>UPDATE ... WHERE status = 'ENCODING'</code>.</p><p>Two finishers may both see "all done" and both run the packager. That is wasted work, not a bug: they write the same files to the same paths, and only one status update succeeds.</p><p>One gap remains: a crash after <code>insertMissing</code> and before <code>publish</code> leaves rows that no worker will ever see. A small sweep republishes jobs that are still queued after an hour. An [[outbox]] would close the gap completely.</p>`,
    extend: `<p>A new codec that saves 30%, from the "asks" section, is a new entry in the ladder and a re-run of <code>start</code> for old titles. That would need a separate "re-encode" path that keeps the title READY while new versions are made, because <code>TitleStatus</code> forbids READY going back. That rule is worth keeping.</p><p>The user-upload twist changes the ladder per title: two cheap versions now, the rest later. Make <code>ChunkPlanner</code> take the list of versions as an argument, and the workflow stays the same. Each class has one reason to change, which is the Single Responsibility idea from [[solid]].</p><p>We did not use a workflow engine such as Temporal or Step Functions. For three events and one table, plain code is easier to read. When the steps grow to ten, with human approvals, that flips.</p>`,
    test: `<p>Unit tests use in-memory fakes for the tables and a list for the queue. One behaviour each: a 2-hour film with 10 versions gives 400 jobs, and the last chunk ends at 7,200 seconds; <code>start</code> called twice publishes 400 jobs, not 800; 399 done jobs do not call the packager; the 400th does, and the title becomes READY; the same "done" message twice leaves one READY update; a failure on attempt 3 is republished after 8 minutes; the fifth goes to the dead letter; a packager that finds a missing chunk moves the title to FAILED.</p><p>For <code>TitleStatus</code>, test every pair of states. A concurrency test delivers the last 20 "done" messages from 20 threads and checks that <code>markReady</code> succeeded exactly once.</p>`
  },
  twists: [
    { q: `Now anyone with a phone can upload, and millions of new videos arrive each day.`, a: `Go back to <b>Ask</b>, because the first answer was "studios only". Two decisions take their flips. "Do we make all versions at upload?" becomes "one or two basic versions at once, the expensive ones only when a video gets popular", because most uploads get a handful of views. "How do edges get their content?" becomes pull on first request, because nobody can forecast which home video goes viral. Encoding now runs all day at a huge rate, so the queue and the workers grow far more than the CDN. New parts appear: checks for illegal content and copyright before a video goes public, and a counter that triggers the better versions. Segments, manifests and signed links stay the same.` },
    { q: `Now we must also show live football, with at most 10 seconds between the goal and the screen.`, a: `Go back to <b>Ask</b>: we had said "recorded only". Encoding in 3-minute chunks with hours of slack disappears. Each match needs a live encoder that makes all versions at once, in real time, with short segments of about 2 seconds. The manifest changes every few seconds, so it must be cached for only a second or so. Pushing popular titles to edges at night is impossible, because the content does not exist yet. Instead, every edge pulls each new segment once and holds back the thousands of viewers asking at the same moment. The decision "How does video reach the player?" still picks segments over HLS or DASH. WebRTC is only needed below about one second. Signed links and the playback API stay the same.` },
    { q: `Now the rented CDN provider can have a full outage, and films must keep playing.`, a: `Go back to <b>Break it</b>. Today a film that has started talks only to the CDN, so a CDN outage stops every viewer at once. The decision "Our own CDN or a rented one?" stays at renting, but now with two providers. The playback API returns edges from both in the manifest, and the player moves to the other provider when downloads fail. Popular titles must be pushed to both, so storage at the edges doubles. A new part appears: a small service that watches each provider's error rate and shifts the share of new plays. Signed links must work on both. Encoding, the progress store and adaptive quality stay the same. See [[failover]].` }
  ],
  pitch: `I would split this into preparing and playing. A studio uploads the master directly to object storage. A workflow cuts it into chunks of a few minutes and workers encode them in parallel into about ten versions, each made of 6-second segments listed in a manifest. When everything is checked, the title goes live. To play, the app asks our API, which checks rights and returns a signed link to a nearby CDN edge, plus the resume position. The player then talks only to the CDN and picks the quality of each segment from its buffer and its speed. At 25 million viewers we send about 125 Tbit/s, so edges near viewers are essential, and we copy popular titles to them at night. Positions go to a store split by profile, about 830,000 small writes a second. If our API fails, films that are running keep running.`,
  asks: [
    { q: `Why segments of 6 seconds? Why not one second or one minute?`, a: `It is a balance. Short segments let the player react faster, but each one needs a full picture at the start and its own request, so they compress worse. Long ones compress well but react slowly. About 6 seconds is what Apple suggests for HLS, and I would start there.` },
    { q: `What happens when a viewer jumps to the middle of the film?`, a: `The manifest tells the player which segment covers that time. It drops its buffer and asks for that segment directly. We do not download what was skipped. It usually starts at a lower quality so the picture comes quickly.` },
    { q: `How do you stop people from sharing the video link?`, a: `The link is signed and expires, so a copied link stops working. That does not stop a determined person from recording. For studio content we would encrypt the segments and have the player ask a licence server for the key, which is what DRM does.` },
    { q: `How do you choose the best edge for a viewer?`, a: `Start from the internet address, which tells us the provider and rough location. Then filter by three facts: is the edge healthy, does it have the title, and has it room. I return a few in order, so the player can move on without asking us again.` },
    { q: `A new format arrives that saves 30% of the data. What do you do?`, a: `We kept the masters, so we can encode again. I would begin with the most watched titles, because they give most of the saving, and run it on spare machines at night. The manifest lists both formats and old devices keep using the old one.` },
    { q: `Do you need exactly-once processing for encoding jobs?`, a: `No. At-least-once is enough, because each job writes to a fixed name and repeating it changes nothing. The cost is a little wasted computing now and then.` },
    { q: `Which metrics tell you that viewers are happy?`, a: `Measured in the player, not on our servers: time to first picture, share of time spent waiting, average quality, and failed starts. I would split them by internet provider and device, because problems are nearly always local.` }
  ],
  quiz: [
    { q: `The connection becomes slow in the middle of a film. Who reacts, and how?`, o: ['The CDN compresses the video more', 'The API sends a new manifest', 'The player asks for the next segments in a lower quality', 'The encoder makes a smaller version'], a: 2, why: `Only the player knows its own speed and buffer. All versions already exist, so it simply requests different files.` },
    { q: `The Playback API goes down for five minutes. What do people who are already watching notice?`, o: ['Nothing, or almost nothing', 'The film stops at once', 'The quality drops to the lowest', 'They are logged out'], a: 0, why: `They have the manifest and fetch segments from the CDN. Only the position updates fail, and those can be sent later.` },
    { q: `Why cut a film into chunks before encoding?`, o: ['It improves the picture', 'Many workers can run at once, and a failure costs only one chunk', 'CDNs cannot store long files', 'It saves storage for the master'], a: 1, why: `The total computing stays the same. Parallel work shortens the wait, and small pieces make retries cheap.` },
    { q: `The edge hit rate falls from 98% to 96%. How does the load on the origin change?`, o: ['It rises by 2%', 'It stays the same', 'It falls slightly', 'It doubles'], a: 3, why: `The origin serves the misses. They went from 2% to 4% of requests, which is twice as many.` },
    { q: `A phone was offline and now sends a position from yesterday. The TV sent a newer one an hour ago. What should happen?`, o: ['Keep the position with the latest watching time', 'Keep the one that arrived last', 'Keep the larger position', 'Ask the user every time'], a: 0, why: `Arrival order is an accident of the network. The largest position is also wrong, because the person may have gone back on purpose.` },
    { q: `Which number forces us to use many servers close to viewers?`, o: ['The size of the catalogue', 'The number of titles added each week', 'The bandwidth at the evening peak', 'The number of user accounts'], a: 2, why: `The catalogue fits in one storage system. 125 Tbit/s does not fit through one data centre.` }
  ],
  recap: [`Separate the slow work done once from the fast work done millions of times.`, `Cut big jobs into pieces with fixed names. Then parallel work and retries are both easy.`, `Files that never change are the easiest thing to cache. Give a new version a new name.`, `Let the side that has the information decide. Here the player knows its network.`, `A small drop in hit rate can double the load behind the cache.`, `Decide in advance what the product looks like when a nice-to-have part is missing.`, `Tiny messages from everyone can be your largest write load. Count them.`],
  sources: [
    { t: 'Netflix: Open Connect Overview (PDF)', u: 'https://openconnect.netflix.com/Open-Connect-Overview.pdf' },
    { t: 'Netflix engineers: The Making of VES, the Cosmos microservice for video encoding', u: 'https://noise.getoto.net/2024/04/10/the-making-of-ves-the-cosmos-microservice-for-netflix-video-encoding/' },
    { t: 'Huang and others: A Buffer-Based Approach to Rate Adaptation (SIGCOMM 2014)', u: 'https://web.stanford.edu/class/cs244/papers/sigcomm2014-video.pdf' },
    { t: 'Apple: HLS authoring specification', u: 'https://developer.apple.com/documentation/http-live-streaming/hls-authoring-specification-for-apple-devices' },
    { t: 'InfoQ talk: video encoding at Netflix', u: 'https://www.infoq.com/presentations/video-encoding-netflix' },
    { t: 'Hello Interview: Design YouTube', u: 'https://www.hellointerview.com/learn/system-design/problem-breakdowns/youtube' }
  ]
});
