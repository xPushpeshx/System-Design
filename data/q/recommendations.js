SD.q({
  id: 'recommendations',
  story: `You ask a bookseller for something to read. She cannot think about all 100,000 books in the shop. First she walks past a few shelves and quickly pulls out thirty that might suit you: one shelf because you loved a similar book, one because it is popular now. Then she looks at these thirty with care and puts them in order. At last she checks the top five: not five crime novels in a row, and nothing that you bought last month. A recommendation system does exactly these three rounds, in a fifth of a second.`,
  core: `There are 100 million videos and 200 milliseconds. You cannot score every video with a good model, and a simple rule is not good enough to choose the final twenty. The way out is a <b>funnel</b>: cheap steps remove nearly everything, expensive steps look at the few that are left. The second difficulty is hidden: the system learns from what people click, but people can only click what the system showed them.`,
  clarify: [
    { q: `What do we recommend, and where?`, a: `Twenty videos on the home page of a video app.`, why: `A home page has no search words. The user and the moment are our only input.` },
    { q: `What is success: clicks, watch time or people coming back?`, a: `People who keep coming back. Day to day we measure minutes watched with satisfaction.`, why: `The model will do exactly what you reward. Reward clicks, and you get misleading titles.` },
    { q: `How many users and videos?`, a: `50 million people a day and 100 million videos.`, why: `The number of videos makes it impossible to score all of them for each visit. That forces the funnel.` },
    { q: `How quickly must it react to what I just did?`, a: `Within a minute or so.`, why: `So a list computed last night is not enough. Recent actions must reach the next request.` },
    { q: `What do we show to someone new?`, a: `Popular videos in their country, and it should improve after a few clicks.`, why: `New users decide in the first minutes whether to stay. New videos have the same problem: nobody has watched them.` },
    { q: `What must never be shown?`, a: `Blocked or removed videos, videos not for the user's age, and things they have marked as "not interested".`, why: `These are hard rules, not preferences. They belong in code that always runs, not in a model that usually gets it right.` }
  ],
  fr: [`Show twenty videos that suit the user, each time the home page opens.`, `React to recent actions within about a minute.`, `Give good results to new users and a fair chance to new videos.`, `Apply hard rules: age, country, removed, already seen, not interested.`, `Record what was shown and what happened, for learning.`],
  out: [`Search by words (see [[q:search-engine|search engine]])`, `Storing and playing the video (see [[q:video-streaming|video streaming]])`, `Adverts between the videos (see [[q:ads-system|ads system]])`],
  nfr: [
    { k: 'Speed', v: 'Under 200 ms for 99% of requests', why: 'It is the first screen of the app. A slow first screen makes people leave.' },
    { k: 'Availability', v: '99.95%, with simpler results in an emergency', why: 'An empty home page is the worst result. A list of popular videos is always possible.' },
    { k: 'Freshness', v: 'User actions in 1 minute, new videos in 1 hour', why: 'If I hide a video and it appears again, I stop trusting the app.' },
    { k: 'Measurable', v: 'Every change is tested against the old version', why: 'Nobody can judge by looking whether a list is better for 50 million people.' }
  ],
  est: {
    inputs: [
      { k: 'users', l: 'People per day', v: 5e7, min: 1e4, max: 2e9 },
      { k: 'opens', l: 'Home page opens per person', v: 10, min: 1, max: 100 },
      { k: 'videos', l: 'Videos', v: 1e8, min: 1e4, max: 1e10 },
      { k: 'dims', l: 'Numbers per video vector', v: 256, min: 16, max: 2048 },
      { k: 'cand', l: 'Candidates that get a careful score', v: 500, min: 20, max: 5000 },
      { k: 'speed', l: 'Candidates one server scores per second', v: 2e5, min: 1e3, max: 1e7 }
    ],
    rows: [
      { l: 'Requests per second, average', f: v => v.users * v.opens / 86400, n: 'Ordinary. The work behind each request is the issue.' },
      { l: 'Requests per second, at peak', f: v => v.users * v.opens / 86400 * 3, n: 'Three times the average, in the evening.' },
      { l: 'Multiplications to compare one user with every video', f: v => v.videos * v.dims, n: 'Billions per request. So we need an index that looks only at promising ones.' },
      { l: 'Memory for the vector index', f: v => 1.1 * (4 * v.dims + 8 * 16) * v.videos, u: 'B', n: 'For a graph index (HNSW) with 16 links per video. This is the formula from the OpenSearch guide by AWS.' },
      { l: 'Careful scores per second, at peak', f: v => v.users * v.opens / 86400 * 3 * v.cand, n: 'Requests times candidates. Double the candidates, double the bill.' },
      { l: 'Servers for ranking', f: v => Math.ceil(v.users * v.opens / 86400 * 3 * v.cand / v.speed), n: 'Without spare capacity. Plan at least half more.' },
      { l: 'A ready list of 100 for every user', f: v => v.users * 100 * 8, u: 'B', n: '8 bytes for a video id. Small, and useful as a fallback.' }
    ],
    so: `6,000 requests a second, 17,000 at peak, is not special. But comparing a user with every video needs 26 billion multiplications per request. An index of 127 GB cuts that to a few thousand comparisons. Careful scoring of 500 candidates needs about 44 servers. <b>If we scored all 100 million that way, we would need 200,000 times more.</b> That is why every large recommender is a funnel.`
  },
  api: [
    { sig: `GET /v1/home?limit=20\nAuthorization: Bearer ...\n-> 200 {\n  "requestId": "r-9d2",\n  "items": [ { "videoId": "v81", "position": 1, "reason": "because you watched v12" } ]\n}`, d: `The only call that the app waits for. <code>requestId</code> connects later clicks with this exact list.` },
    { sig: `POST /v1/events\n{ "requestId": "r-9d2", "videoId": "v81", "type": "impression" | "click" | "watched" | "hide",\n  "position": 1, "seconds": 340 }\n-> 202 Accepted`, d: `What the user saw and did. An impression means the video was really visible on the screen, not only sent.` },
    { sig: `// inside\ncandidates(userId, source, n) -> [ { videoId, source } ]\nrank(userId, videoIds) -> [ { videoId, score } ]`, d: `Each source of candidates has the same form, so teams can add a new one without touching the rest.` }
  ],
  data: [
    { t: 'user_features', store: 'Key-value store in memory', cols: [['user_id', 'key'], ['vector', 'float[256]', 'The taste of the user as numbers'], ['last_watched', 'list of 50 video ids'], ['minutes_by_topic', 'map', 'Over 7 and 30 days'], ['updated_at', 'timestamp']], why: `One read gives everything about a user. Slow facts come from a nightly job and quick ones from a stream.` },
    { t: 'video_features', store: 'Key-value store in memory', cols: [['video_id', 'key'], ['topic, language, length, age_limit', 'various'], ['completion_rate', 'float', 'How often it is watched to the end'], ['views_last_hour', 'integer'], ['uploaded_at', 'timestamp']], why: `500 of these are read for each request, in one group. That is why they are in memory.` },
    { t: 'vector_index', store: 'Nearest-neighbour index', cols: [['video_id', 'key'], ['vector', 'float[256]'], ['language, age_limit', 'filter']], why: `Finds videos whose numbers are close to those of the user without comparing with all of them.` },
    { t: 'impressions', store: 'Event log, then files in object storage', cols: [['request_id, video_id', 'key'], ['user_id', 'bigint'], ['position', 'integer'], ['features', 'json', 'The exact values that the model saw'], ['model_version', 'string'], ['clicked, seconds', 'integer', 'Added when the result is known']], why: `The school book of the model. It must contain the shown videos that nobody clicked, because "no" is as useful as "yes".` }
  ],
  evolve: [
    { n: 'The most popular videos', how: `Every hour, compute the most watched videos per country and show them to everyone. See [[q:top-k|top K]].`, breaks: `A good start and a fallback for ever. But it is the same for all, and 99.9% of the videos never appear.` },
    { n: 'A list per user, computed at night', how: `"People who watched this also watched that." A batch job compares histories and stores 100 ids for each user.`, breaks: `Reading is trivial. But it knows nothing about today, new users have no list, and we compute lists for millions who do not come.` },
    { n: 'Two rounds at request time', how: `Several quick sources suggest about 500 videos. A model then scores each one for this user now.`, breaks: `Much better. But the list can show five videos of one channel, and the model only learns from what it chose itself.` },
    { n: 'A third round, and fresh signals', how: `Rules after the model mix topics, remove what was seen, and give new videos some places. A stream updates user features within a minute.`, breaks: `The offline numbers look great, and still users watch less. Nobody can explain why.` },
    { n: 'Log, test, compare', how: `Store exactly what the model saw, use the same code for features in training and in service, and release each change as an A/B test.`, breaks: `This is how large products work. The next level is optimising for long-term satisfaction, which is slow to measure.` }
  ],
  diagram: {
    nodes: [
      { id: 'pop', l: 'Popular and\nfollowed lists', kind: 'cache', c: 1, r: 0, d: `Ready lists: trending per country, and new videos from channels that the user follows. Filled by separate jobs.`, x: `Other sources still give candidates. New users suffer most, so keep a copy in the service.` },
      { id: 'ann', l: 'Vector index', kind: 'db', c: 2, r: 0, d: `Finds about 300 videos whose vectors are closest to the user's vector. Several copies, all in memory.`, x: `Candidates come from the other sources, so the lists are less personal. Limit the wait to 30 ms.` },
      { id: 'embed', l: 'Video vector job', kind: 'worker', c: 3, r: 0, d: `Turns each new video into a vector, from its title, picture and sound, and later from who watches it.`, x: `New videos cannot be found by similarity until it is back. Old ones are fine.` },
      { id: 'app', l: 'Video app', kind: 'client', c: 0, r: 1, d: `Shows the home page and reports what was visible and what was watched.`, x: `One user is affected. Nothing for you to do.` },
      { id: 'reco', l: 'Recommendation\nservice', kind: 'service', c: 1, r: 1, d: `Runs the funnel: collect candidates, remove forbidden ones, get scores, mix the final list.`, x: `Other copies take over. If all fail, the app gateway returns the list of popular videos.` },
      { id: 'rank', l: 'Ranking model', kind: 'service', c: 2, r: 1, d: `Predicts for each candidate how likely a click is and how long the user would watch.`, x: `The service sorts by a simple rule: source score and popularity. Worse, but not empty.` },
      { id: 'feat', l: 'Feature store', kind: 'cache', c: 1, r: 2, d: `Ready facts about users and videos, such as "minutes of sport in the last 7 days".`, x: `Without facts the model guesses badly. Use default values, and fall back to popular lists when too many are missing.` },
      { id: 'train', l: 'Training', kind: 'worker', c: 3, r: 2, d: `Learns a new model every day from the last weeks of data and compares it with the old one before release.`, x: `The old model keeps working and slowly gets worse. A day without training is not urgent.` },
      { id: 'log', l: 'Event log', kind: 'queue', c: 0, r: 3, d: `Impressions, clicks and watch time, in order, kept for several days.`, x: `The home page works, but we stop learning and reacting. Events wait in the app for a while.` },
      { id: 'join', l: 'Stream worker', kind: 'worker', c: 1, r: 3, d: `Updates quick features such as "last 50 videos", and connects each impression with what followed.`, x: `Recommendations do not react to the latest actions. It catches up from the log.` },
      { id: 'hist', l: 'Training data', kind: 'blob', c: 2, r: 3, d: `One row for each video shown: what the model saw, the position, and whether the user watched.`, x: `Training pauses. The log keeps the events until it is back.` }
    ],
    edges: [['app', 'reco', 'open home'], ['reco', 'pop', 'popular'], ['reco', 'ann', 'similar'], ['reco', 'feat', 'user facts'], ['reco', 'rank', '500 videos'], ['app', 'log', 'seen, watched', 1], ['log', 'join', 'read', 1], ['join', 'feat', 'fresh facts'], ['join', 'hist', 'rows', 1], ['hist', 'train', 'weeks of data', 1], ['train', 'rank', 'new model', 1], ['train', 'embed', 'new model', 1], ['embed', 'ann', 'vectors', 1]],
    flows: [
      { n: 'Open the home page', steps: [['app', 'reco', 'The user opens the app.'], ['reco', 'feat', 'The service loads the user\'s vector and last actions.'], ['reco', 'ann', 'Which videos are close to this vector? About 300 come back.'], ['reco', 'pop', 'At the same time it takes about 200 from trending and followed channels.'], ['reco', 'rank', 'Forbidden and seen videos are removed. The rest get a careful score.'], ['reco', 'app', 'Rules mix topics and channels, add a new video, and twenty go out. About 150 ms in total.']] },
      { n: 'React to a click', steps: [['app', 'log', 'The user watches a video about sourdough to the end.'], ['log', 'join', 'A few seconds later the worker reads the event.'], ['join', 'feat', 'It updates the last videos and the user\'s vector.'], ['reco', 'feat', 'The next home page is built with these new facts and contains more bread.']] },
      { n: 'Train a new model', steps: [['join', 'hist', 'Each shown video becomes a row, with "watched 340 seconds" or "ignored".'], ['hist', 'train', 'Training reads the last four weeks and keeps the last day back for a test.'], ['train', 'rank', 'If the test is better, 1% of users get the new model first.'], ['train', 'embed', 'If the vectors changed, all videos get new ones, and a new index is built beside the old one.']] }
    ]
  },
  deep: [
    { t: 'Embeddings: turning taste into coordinates', h: `<p>An <b>embedding</b> is a list of numbers that places a thing on a map, so that similar things are near each other. Real ones have 256 numbers. Let us use two: how much sport, how much cooking.</p><table><thead><tr><th></th><th>Sport</th><th>Cooking</th><th>Match with you</th></tr></thead><tbody><tr><td>You</td><td>0.9</td><td>0.1</td><td></td></tr><tr><td>Football final</td><td>0.8</td><td>0.1</td><td>0.9×0.8 + 0.1×0.1 = <b>0.73</b></td></tr><tr><td>Pasta at home</td><td>0.1</td><td>0.9</td><td>0.9×0.1 + 0.1×0.9 = <b>0.18</b></td></tr></tbody></table><p>Multiply pair by pair and add up. A higher result means a better match. In a real system nobody chooses the meaning of the numbers. A model learns them from history: it pulls a user and the watched videos together and pushes the ignored ones away.</p><p>A common form is the <b>two-tower model</b>. One network turns a user into a vector, another turns a video into a vector. They meet only in the final multiplication. This is what makes it quick: all video vectors can be computed in advance, and at request time you compute only one, for the user.</p><p>One warning. Vectors from two versions of the model do not fit together, like coordinates from two different maps. When you release a new version, user vectors, video vectors and the index must change at the same moment.</p>` },
    { t: 'Finding neighbours without looking at everyone', h: `<p>The exact way is to compare the user's vector with all 100 million. Too slow. <b>Approximate nearest neighbour</b> search (ANN) finds most of the closest ones and looks at only a few thousand.</p><ul><li><b>Graph (HNSW).</b> Each video has links to about 16 similar ones. Start somewhere, go to the neighbour that is closest to the target, and repeat. It works like asking for directions from person to person. Very quick and accurate, but it must be in memory, here 127 GB.</li><li><b>Groups (IVF).</b> Sort all videos into some thousand groups in advance. Search only the few groups near the user. It needs less memory, and misses more at the edges of groups.</li></ul><p>The quality measure is <b>recall</b>: of the true 300 closest, how many did we find? 95% is fine here. The missing 5% are replaced by others that are nearly as good, and a careful ranking follows anyway.</p><p>Filters are a trap. Suppose you fetch 300 neighbours and then remove all that are not in the user's language. Perhaps 10 are left. Either fetch more, or use an index that can filter during the search.</p><p>With fewer than about 100,000 items, compare with all of them. It takes a few milliseconds and there is nothing to maintain.</p>` },
    { t: 'Why several sources, and one ranking', h: `<p>One source of candidates always has blind spots. Similar vectors give more of the same. So ask several, in parallel:</p><ul><li>videos close to the user's taste, about 300;</li><li>new ones from followed channels, about 50;</li><li>trending in the country, about 100;</li><li>new videos that need a chance, about 50.</li></ul><p>The scores of these sources cannot be compared: "similarity 0.73" and "900,000 views" are different units. So throw the scores away and let <b>one ranking model</b> judge everyone by the same measure.</p><p>What does it predict? Not just the click. A title like "You will not believe this" gets clicks and disappoints. The YouTube team described ranking by expected watch time for this reason. A simple combination:</p><p><code>score = P(click) × expected minutes − 20 × P(user hides it)</code></p><p>Video A: 10% click, 2 minutes, 1% hide, so 0.2 − 0.2 = 0. Video B: 5% click, 8 minutes, 0.1% hide, so 0.4 − 0.02 = 0.38. B wins with half the clicks. The number 20 is a product decision, so let product people and data decide it together.</p><p>The third round applies rules: at most two per channel, not more than three of one topic in a row, hard limits for age. Keep these in code. A model is right most of the time, and a legal rule needs "always".</p>`, code: `async function home(user) {\n  const u = await features.user(user.id);\n  const lists = await Promise.all([          // each has its own time limit\n    within(30, ann.near(u.vector, 300)),\n    within(30, followed.newest(user.id, 50)),\n    within(30, trending.forCountry(user.country, 100)),\n    within(30, freshVideos.sample(50)),\n  ]);                                        // a late source returns []\n  const ids = [...new Set(lists.flat())].filter(id => allowed(id, user, u));\n  const scored = await within(60, ranker.score(u, ids), null);\n  const sorted = scored ? sortByScore(scored) : sortByPopularity(ids);\n  return mix(sorted, { perChannel: 2, perTopicRun: 3, newSlots: 1 }).slice(0, 20);\n}` },
    { t: 'The feature store: one fact, two places', h: `<p>A <b>feature</b> is a fact that the model uses, such as "minutes of sport in the last 7 days". It is needed twice: when the model learns, over weeks of history, and when it works, in 20 ms.</p><p>The classic bug is to compute it in two ways. The data team writes SQL for training. The backend team writes Java for the live system. One counts finished videos, the other counts started ones. The model works perfectly in the test and badly in reality, and no error appears anywhere. This is called <b>training-serving skew</b>.</p><p>A feature store helps with one definition and two outputs: files for training and a quick key-value store for requests. The most robust trick is simpler. Write down the exact values that the live model saw, next to the result, and train on those. Google's guide to machine learning recommends this and says that YouTube's home page improved a lot by it.</p><p>The second trap is <b>knowing the future</b>. To learn from a click on 3 March at 10:00, you may use only facts from before 10:00. If you join today's "total views" to a click from three weeks ago, the model learns from something it could not have known. Values logged at request time avoid this by design.</p>` },
    { t: 'New users and new videos', h: `<p>This is called the <b>cold start</b>. Learning from behaviour needs behaviour, and here there is none.</p><p><b>New user.</b> Use what you have: country, language, device, time of day, and the page they came from. Show a <em>mixed</em> list of popular videos from different topics, because each click on a mixed list tells you more than a click on ten football videos. Some apps ask for three interests at the start. After five or ten actions the user's vector becomes useful, if it is updated within a minute.</p><p><b>New video.</b> Nobody has watched it, so its completion rate is empty and the ranking model avoids it. Then nobody ever sees it, and it stays empty. Two things break the circle:</p><ul><li>Compute its first vector from the content: title, picture, speech, channel. A new cooking video of a known cook lands near her other ones.</li><li>Reserve places. One of twenty is for videos with fewer than, say, 1,000 impressions, shown to people who probably like the topic. Those that do well rise by themselves.</li></ul><p>The reserved place costs a little watch time today. It is an investment, and you should say so, because someone will propose to remove it after seeing the test result.</p>` },
    { t: 'Feedback loops, and how to know if it is better', h: `<p>The model decides what is shown. People click on what is shown. The model learns from the clicks. So it mostly learns to repeat itself. What it never shows can never prove that it is good.</p><p>Position makes it worse. The first place gets many clicks simply because it is first. Give the position to the model during training, so that it can learn "this click came from the place". At request time set it to the same value for all candidates. And show a small share of random or rarely shown videos, about 1%, so that you have data that the model did not choose.</p><p>There are two kinds of tests, and you need both:</p><ul><li><b>Offline.</b> Train on four weeks, predict the next day. "Were the watched videos in our top 500?" is recall, good for the candidate round. It takes hours and costs no users. But it judges new ideas by clicks that the <em>old</em> system collected.</li><li><b>Online.</b> An [[q:ab-testing|A/B test]] with real users. It takes one or two weeks and it decides. Watch the main number and the warning numbers: hides, reports, share of new channels, and whether people come back in a month.</li></ul><p>The two often disagree. The YouTube authors wrote that live results did not always match the offline ones. When they differ, trust the online test.</p>` }
  ],
  decisions: [
    { q: `When do we compute the list?`, options: [{ n: 'At night, for every user', good: 'Cheap reads, and expensive models are possible.', bad: 'Does not know today, and wastes work on people who do not come.' }, { n: 'At request time', good: 'Uses the last minute, and the device and time of day.', bad: 'A strict time limit and many servers.' }, { n: 'Both: prepare vectors, decide live', good: 'Heavy work is done early, the final choice is fresh.', bad: 'Two systems that must fit together.' }], pick: 2, why: `A video hardly changes from hour to hour, so prepare it. The mood of a user does change, so decide that late.`, flip: `For a weekly email with ten tips, or a shop with few visits per user, the nightly list is all you need.` },
    { q: `What should the ranking model predict?`, options: [{ n: 'The click', good: 'Lots of data, known at once.', bad: 'Rewards misleading titles.' }, { n: 'Watch time with a penalty for hiding', good: 'Closer to what users value.', bad: 'Known only later, and long videos get an advantage.' }], pick: 1, why: `The goal was people who come back. A click that disappoints works against that.`, flip: `For short items such as news headlines or products, the click, or the purchase, is the better signal.` },
    { q: `How do we search for similar vectors?`, options: [{ n: 'Compare with all', good: 'Exact and trivial.', bad: '26 billion multiplications per request.' }, { n: 'Graph index (HNSW)', good: 'Quick, and finds nearly all true neighbours.', bad: 'Needs a lot of memory, and changes are slow.' }, { n: 'Group index (IVF)', good: 'Less memory, quick to build.', bad: 'Misses more near the borders of groups.' }], pick: 1, why: `127 GB of memory is affordable, and this index is on the path of every request, so speed and recall come first.`, flip: `With several billion items the memory becomes too expensive. Then use groups with compressed vectors.` }
  ],
  failures: [
    { if: `The ranking model does not answer within 60 ms.`, then: `The service does not wait. It sorts the candidates by popularity and marks the answer as "simple". If this happens often, a [[circuit-breaker|circuit breaker]] stops calling the model for a while.` },
    { if: `A new model is much worse, for example because a feature was always zero.`, then: `It starts with 1% of users. Alarms compare clicks, watch time and the share of empty features with the old model. One switch brings the old model back within a minute.` },
    { if: `The feature store loses data and returns empty values.`, then: `The model treats everyone as new, and all get similar lists. Count the share of missing values in each request. Above 20%, use the stored nightly list for known users.` },
    { if: `A video is removed for legal reasons.`, then: `It can still be in the vector index, in trending lists and in nightly lists. So the last step of the service checks each of the twenty videos against a small list of removed ids that is updated in seconds.` },
    { if: `A robot network watches one video a million times.`, then: `Count only plausible views in the features: one per user and day, and accounts older than some days. The reserved places for new videos need the same check, because they attract this kind of abuse.` }
  ],
  mistakes: [
    { m: `Starting with "we use a neural network".`, fix: `Start with popular videos and simple rules. They give you data, a fallback and something to compare with.` },
    { m: `Scoring all videos with the good model.`, fix: `Do the sum: 100 million scores per request. Say "funnel" and give the number for each step.` },
    { m: `Optimising for clicks because they are easy to count.`, fix: `Choose a goal close to satisfaction, and watch numbers that would show harm.` },
    { m: `Saving only the clicks.`, fix: `The model also needs what was shown and ignored. Save impressions, with position.` },
    { m: `Computing features twice, in two languages.`, fix: `Use one definition, or train on the values that the live system logged.` },
    { m: `Believing a good offline result.`, fix: `It is a filter for bad ideas. Only a test with real users says that the idea is good.` }
  ],
  lld: {
    zoom: `We open the <b>Recommendation service</b> box: the code that runs the funnel inside 200 ms. The models are someone else's problem; this box is ordinary engineering with hard edges. It must ask four sources in parallel with a time limit each, merge them without losing which source suggested what, apply hard rules that a model may never overrule, fall back to popularity if ranking is late, mix the final twenty, and log exactly what was shown. The feature store, the vector index, the ranking model and the event log stay outside behind interfaces.`,
    flow: [
      `The app calls <code>HomeService.home(userId)</code>. The service makes a <code>requestId</code> and reads <code>UserFeatures</code> (vector, age, country, recent and hidden videos) from <code>FeatureStore</code> in one call.`,
      `It starts every <code>CandidateSource</code> at once on virtual threads: similar vectors (300), followed channels (50), trending (100), new videos (50). Each call gets 30 ms; a late or broken source simply returns an empty list.`,
      `It merges the lists by video id, keeping the first source that suggested each one, so the app can later say "because you watched v12".`,
      `It reads <code>VideoInfo</code> for all ids in one call and drops everything <code>HardRules.allowed</code> refuses: removed, too old for the user, blocked in the country, hidden, already watched.`,
      `It asks the <code>Ranker</code> for scores with a 60 ms limit. If the answer is late or fails, it sorts by views in the last hour instead and marks the page as "simple".`,
      `<code>Mixer.mix</code> walks the sorted list and keeps at most two videos per channel and at most three of one topic in a row, then puts one new video in the reserved fifth place.`,
      `<code>ImpressionLog.shown</code> records the request id, the twenty videos with positions and sources, and the model version, so later clicks can be joined to this exact list. The page goes back to the app.`
    ],
    classes: [
      { n: 'HomeService', kind: 'class', role: `Runs the funnel and owns every time limit and fallback. It holds no state between requests.`, has: ['FeatureStore features', 'List<CandidateSource> sources', 'HardRules rules', 'Ranker ranker', 'Mixer mixer', 'ImpressionLog log', 'ExecutorService pool  (virtual threads)'], does: ['HomePage home(long userId)'] },
      { n: 'CandidateSource', kind: 'interface', role: `One way to suggest videos. All sources have the same shape, so a team can add one without touching the rest.`, does: ['String name()', 'int quota()', 'List<Candidate> fetch(UserFeatures u, int n)'] },
      { n: 'Candidate, Scored, HomePage', kind: 'record', role: `A suggested video with the source that suggested it; the same with a score; and the answer with its request id.`, has: ['long videoId, String source  (Candidate)', 'Candidate candidate, double score  (Scored)', 'String requestId, List<Scored> items, boolean simple  (HomePage)'] },
      { n: 'UserFeatures, VideoInfo', kind: 'record', role: `Ready facts from the feature store, read once per request.`, has: ['long userId, float[] vector, int age, String country, Set<Long> recent, Set<Long> hidden  (UserFeatures)', 'long videoId, long channelId, String topic, int ageLimit, Set<String> blockedIn, long viewsLastHour  (VideoInfo)'] },
      { n: 'FeatureStore', kind: 'interface', role: `The in-memory key-value store. Video facts are read in one batch, because 500 single reads would eat the time budget.`, does: ['UserFeatures user(long userId)', 'Map<Long, VideoInfo> videos(Collection<Long> ids)'] },
      { n: 'HardRules', kind: 'class', role: `The rules that must hold always, not usually. Plain code, so they can be read and tested line by line.`, has: ['volatile Set<Long> removed  (refreshed every few seconds)'], does: ['boolean allowed(VideoInfo v, UserFeatures u)'] },
      { n: 'Ranker', kind: 'interface', role: `The ranking model behind a network call. It predicts click, watch time and hide, and combines them into one score.`, does: ['List<Scored> score(UserFeatures u, List<Candidate> candidates)', 'String version()'] },
      { n: 'Mixer', kind: 'class', role: `The third round of the funnel: variety and the reserved place for new videos. A product decision, kept out of the model.`, does: ['List<Scored> mix(List<Scored> sorted, Map<Long, VideoInfo> info, int size)'] },
      { n: 'ImpressionLog', kind: 'interface', role: `Sends "these twenty were shown" to the event log without waiting. This is the training data of tomorrow.`, does: ['void shown(String requestId, long userId, List<Scored> items, String modelVersion)'] }
    ],
    patterns: [
      { p: '[[behavioural-patterns|Strategy]]', where: 'CandidateSource, one class per source', why: `The deep dive asks for several sources with blind spots that cancel out. Each is a small class with the same method; the personalisation twist simply removes the vector source from the list.` },
      { p: 'Graceful degradation', where: 'completeOnTimeout in HomeService', why: `Every optional step has a time limit and a simpler answer: a late source gives nothing, a late ranker gives popularity order. The home page is never empty, which was the availability goal.` },
      { p: 'Pipeline of small steps', where: 'collect, filter, rank, mix, log', why: `Each round of the funnel is one class or one interface, so each can be measured, tested and replaced alone, such as a cheaper ranker for the 50 ms twist.` },
      { p: '[[testable-code|Dependency injection]]', where: 'Constructor of HomeService', why: `Tests pass sources that sleep, rankers that throw, and a fixed feature store, and check that the time limits and fallbacks really work.` }
    ],
    code: { lang: 'Java 21', src: `public final class HomeService {
  private final FeatureStore features;
  private final List<CandidateSource> sources;
  private final HardRules rules;
  private final Ranker ranker;
  private final Mixer mixer;
  private final ImpressionLog log;
  private final ExecutorService pool = Executors.newVirtualThreadPerTaskExecutor();

  public HomeService(FeatureStore f, List<CandidateSource> s, HardRules r, Ranker k, Mixer m, ImpressionLog l) {
    this.features = f; this.sources = List.copyOf(s); this.rules = r; this.ranker = k; this.mixer = m; this.log = l;
  }

  public HomePage home(long userId) {
    String requestId = UUID.randomUUID().toString();
    UserFeatures u = features.user(userId);
    List<CompletableFuture<List<Candidate>>> calls = sources.stream()      // all sources at once
        .map(src -> CompletableFuture.supplyAsync(() -> src.fetch(u, src.quota()), pool)
            .completeOnTimeout(List.of(), 30, TimeUnit.MILLISECONDS)      // late source: empty
            .exceptionally(e -> List.of()))                              // broken source: empty
        .toList();
    Map<Long, Candidate> unique = new LinkedHashMap<>();
    for (CompletableFuture<List<Candidate>> call : calls)
      for (Candidate c : call.join()) unique.putIfAbsent(c.videoId(), c); // first source keeps the credit

    Map<Long, VideoInfo> info = features.videos(unique.keySet());         // one batch read
    List<Candidate> allowed = unique.values().stream()
        .filter(c -> info.containsKey(c.videoId()) && rules.allowed(info.get(c.videoId()), u))
        .toList();

    List<Scored> scored = CompletableFuture.supplyAsync(() -> ranker.score(u, allowed), pool)
        .completeOnTimeout(null, 60, TimeUnit.MILLISECONDS)
        .exceptionally(e -> null)
        .join();
    boolean simple = scored == null;                                      // worse, but never empty
    List<Scored> sorted = (simple
        ? allowed.stream().map(c -> new Scored(c, info.get(c.videoId()).viewsLastHour()))
        : scored.stream())
        .sorted(Comparator.comparingDouble(Scored::score).reversed())
        .toList();

    List<Scored> page = mixer.mix(sorted, info, 20);
    log.shown(requestId, userId, page, simple ? "popularity" : ranker.version());  // never blocks
    return new HomePage(requestId, page, simple);
  }
}

public final class HardRules {
  private volatile Set<Long> removed = Set.of();                          // swapped every few seconds
  void replaceRemoved(Set<Long> fresh) { removed = Set.copyOf(fresh); }

  boolean allowed(VideoInfo v, UserFeatures u) {
    return !removed.contains(v.videoId())
        && v.ageLimit() <= u.age()
        && !v.blockedIn().contains(u.country())
        && !u.hidden().contains(v.videoId())                              // "not interested" is final
        && !u.recent().contains(v.videoId());
  }
}

public final class Mixer {
  static final int MAX_PER_CHANNEL = 2, MAX_TOPIC_RUN = 3, FRESH_SLOT = 4;  // index 4 = fifth place

  List<Scored> mix(List<Scored> sorted, Map<Long, VideoInfo> info, int size) {
    Scored fresh = sorted.stream().filter(s -> s.candidate().source().equals("fresh")).findFirst().orElse(null);
    List<Scored> out = new ArrayList<>(size);
    Map<Long, Integer> perChannel = new HashMap<>();
    for (Scored s : sorted) {
      if (out.size() == size) break;
      if (s == fresh) continue;                                          // placed below, in its own slot
      VideoInfo v = info.get(s.candidate().videoId());
      if (perChannel.getOrDefault(v.channelId(), 0) >= MAX_PER_CHANNEL) continue;
      if (wouldExtendRun(out, info, v.topic())) continue;                 // a 4th of one topic in a row
      out.add(s);
      perChannel.merge(v.channelId(), 1, Integer::sum);
    }
    if (fresh != null) {
      if (out.size() == size) out.remove(size - 1);                       // the reserved place costs the last one
      out.add(Math.min(FRESH_SLOT, out.size()), fresh);
    }
    return out;
  }

  private static boolean wouldExtendRun(List<Scored> out, Map<Long, VideoInfo> info, String topic) {
    if (out.size() < MAX_TOPIC_RUN) return false;
    for (int i = out.size() - MAX_TOPIC_RUN; i < out.size(); i++)
      if (!info.get(out.get(i).candidate().videoId()).topic().equals(topic)) return false;
    return true;
  }
}` },
    conc: `<p>One request fans out into five parallel calls, so the threading model matters. Java 21 virtual threads make each blocking call cheap: thousands can wait for the network without thousands of operating-system threads. Each call writes only to its own future; the merge happens afterwards on the request thread, so <code>unique</code>, <code>out</code> and <code>perChannel</code> are never shared and need no locks.</p><p><code>completeOnTimeout</code> stops <em>waiting</em>, but the late call keeps running in the background. The source clients therefore need their own network timeouts too, or a slow vector index would pile up abandoned calls.</p><p>Shared state is read-mostly. <code>HardRules.removed</code> is an immutable set behind a <code>volatile</code> reference, swapped by a refresher thread. The records from the feature store are treated as immutable; the <code>float[]</code> in <code>UserFeatures</code> is never written after it is read. <code>ImpressionLog.shown</code> must hand the event to a buffer and return, so logging can never slow the page.</p>`,
    extend: `<p>A new source of candidates, such as "videos your friends shared", is a new <code>CandidateSource</code> in the list. A new variety rule is a few lines in <code>Mixer</code>. A new model only changes what <code>Ranker</code> returns. Each change touches one class, which is the Single Responsibility idea from [[solid]], and <code>HomeService</code> depends only on interfaces (Dependency Inversion).</p><p>The first twist (no personalisation) is wiring: build a second <code>HomeService</code> without the vector source and with a ranker that ignores user facts. The 50 ms twist replaces the four sources with one that reads a precomputed shortlist. What we did not abstract: the time limits. They are constants here; if A/B tests start tuning them per country, they become configuration then, not before.</p>`,
    test: `<p>Unit tests build the service with fake sources that return fixed lists, one that sleeps 100 ms, and one that throws; a fake ranker; and an in-memory feature store. One behaviour per test: the sleeping and throwing sources do not break the page; a video suggested by two sources keeps the first source; a hidden or age-restricted video never appears even with the top score; a ranker that times out gives a page sorted by views with <code>simple = true</code>; the impression log receives exactly the twenty that were returned.</p><p>Test <code>Mixer</code> alone with a table: three videos from one channel at the top give only two; four cooking videos in a row become three; the fresh video lands in fifth place. A load test checks that 200 ms holds at 17,000 requests a second.</p>`
  },
  twists: [
    { q: `Now a new law says users in one region may switch off personalisation, and then their watch history must not be used.`, a: `Go back to <b>Ask</b>: which data counts as personal, and do followed channels still count as the user's own choice? The funnel stays. For these users the vector source disappears, because the user vector is built from history, and the feature store must not keep their recent actions. Candidates come from the popular and followed lists, and the ranking model gets only facts about the video, the country and the device. The event log still records impressions for counting, but without the user id, so those rows never reach the training data. The rules step, the time limits and the popular fallback stay the same. A bonus: lists that are not personal are the same for many people, so they can be [[caching|cached]] per country.` },
    { q: `Now the catalogue grows from 100 million to 10 billion videos.`, a: `Go back to <b>Size</b>. The vector index grows a hundred times, from about 127 GB to about 12.7 TB of memory. That is the flip of the decision "How do we search for similar vectors?": the graph index (HNSW) is now too expensive. Switch to a group index (IVF) with compressed vectors, and [[sharding|split it]] over many machines. Each request asks all parts at once and merges the best 300, so the slowest part sets the speed. The video vector job also has a hundred times more work, so vectors are rebuilt less often. What stays: the ranking step still scores about 500 candidates, so the 44 ranking servers do not change. Only the first round of the funnel gets harder.` },
    { q: `Now the list is shown after every video in an autoplay feed, so the whole answer must come in 50 ms, not 200 ms.`, a: `Go back to <b>Size</b> and <b>Go deep</b>. Collecting candidates from four sources and scoring 500 of them does not fit in 50 ms with network calls in between. The decision "When do we compute the list?" moves towards earlier work. While a user is active, a background job uses the stream of their actions to rebuild a shortlist of about 200 scored candidates every few minutes, and stores it in the feature store. At request time the service only reads that shortlist, adjusts it with the last few actions using a small cheap model, and applies the rules. The vector index leaves the request path. The cost is freshness: a shortlist can be a few minutes old. The event log, training and the rules step stay the same.` }
  ],
  pitch: `We have 100 million videos and 200 milliseconds, so I use a funnel. First, several quick sources suggest about 500 videos: the nearest neighbours of the user's vector, channels they follow, what is trending, and some new videos. Second, a ranking model predicts for each one how likely a click is and how long the user will watch, using ready facts from a feature store. Third, rules mix topics, remove what is seen or forbidden, and keep a place for new videos. Clicks and impressions go into a log. A stream worker updates the user's facts within a minute, and training uses exactly the values that the live model saw. Every step has a time limit and a simpler fallback, down to a popular list. I would begin with that list, and release each improvement as an A/B test.`,
  asks: [
    { q: `Why not rank everything with the good model?`, a: `It costs too much. One server scores about 200,000 candidates a second, so 100 million would take more than eight minutes for a single request. The first round only has to make sure that good videos are among the 500. The second puts them in order.` },
    { q: `How do you avoid showing people only more of the same?`, a: `In three places. The sources include things outside their taste, the final rules limit topics and channels, and a small share of places is for exploration. I would also watch how many different topics people see per week, because clicks alone do not show the problem.` },
    { q: `How would you start in a small company?`, a: `With "most popular this week" and "people who bought this also bought", computed at night with SQL. No model and no vector index. That may be enough for a year. I would save impressions from the first day, because I cannot get them back later.` },
    { q: `How do you explain a recommendation to a user?`, a: `I keep the source of each candidate. If it came from the neighbours of a video they watched, I can say "because you watched this". That is honest about the first round, though the order comes from the model, which is harder to explain.` },
    { q: `How often do you retrain?`, a: `Daily for ranking, because trends change. The vectors less often, maybe weekly, since all videos must be computed again and the index rebuilt. I would check how fast quality drops with an old model, and choose from that.` },
    { q: `What happens when users delete their history?`, a: `The features are cleared at once, so the next home page treats them as new. Training rows with their id are deleted within our promised time. The model itself is trained again every day on the data that is left, so their influence goes away too.` },
    { q: `How do you scale the ranking step?`, a: `It has no state, so I add servers. Before that I would reduce candidates from 500 to 300 and measure if anyone notices. Or I put a small, cheap model in between. Cutting work is usually better than adding machines.` }
  ],
  quiz: [
    { q: `Why are there separate rounds for candidates and ranking?`, o: ['Two teams can then work on it separately', 'The careful model is too slow for all', 'It saves disk space for the old videos', 'Ranking needs the vectors to be sorted'], a: 1, why: `Cheap for many, expensive for few. The first round limits how often the good model must run.` },
    { q: `A model is excellent in tests and bad in the live app. No errors. What do you check first?`, o: ['Whether both compute features alike', 'The network between the model and the app', 'The number of servers for ranking', 'The size of the training data'], a: 0, why: `Different code for training and service gives different values for the same fact. The model then works with input that it never learned.` },
    { q: `Why save the videos that were shown but not clicked?`, o: ['They are needed to calculate the invoice', 'To show them again on the next day', 'They use so little space that it costs nothing', 'The model must also learn from "no"'], a: 3, why: `If you keep only clicks, every row says "yes". The model needs both answers to tell them apart.` },
    { q: `A brand new video never gets impressions. What helps?`, o: ['A larger vector index with more links', 'Training the ranking model more often', 'Some reserved places in the list', 'Removing old videos to make room'], a: 2, why: `The content tells us where it belongs, and the reserved places give it the first reactions. More training does not help, because there is no data about it.` },
    { q: `You train with the position as an input. What do you set at request time?`, o: ['The same value for all candidates', 'The position that the video had last time', 'A random number for each candidate', 'The number of views so far'], a: 0, why: `The place is not known yet. A fixed value lets the model compare the videos themselves, without the advantage of the first place.` },
    { q: `Offline results are better, but the A/B test shows less watch time. What do you do?`, o: ['Release it, the data is larger', 'Take the average', 'Trust the live test and keep the old model', 'Run the offline test again until they agree'], a: 2, why: `Offline data was collected by the old system and cannot show how people react to new choices. Real users decide.` }
  ],
  recap: [`Use a funnel: cheap steps for many, expensive steps for few. Search, ads and fraud checks work the same way.`, `Prepare what changes slowly, decide late what changes quickly.`, `A system that learns from its own output needs some data that it did not choose.`, `You get what you measure. Choose the goal before the model.`, `Compute each fact in one place, or log what was used.`, `Give every optional step a time limit and a simpler replacement. The last one should always work.`],
  sources: [
    { t: 'Google paper: Deep Neural Networks for YouTube Recommendations', u: 'https://research.google/pubs/deep-neural-networks-for-youtube-recommendations/' },
    { t: 'Google course: Recommendation systems overview', u: 'https://developers.google.com/machine-learning/recommendation/overview/types' },
    { t: 'Google: Rules of Machine Learning', u: 'https://developers.google.com/machine-learning/guides/rules-of-ml' },
    { t: 'AWS: Choose the k-NN algorithm for your billion-scale use case', u: 'https://aws.amazon.com/blogs/big-data/choose-the-k-nn-algorithm-for-your-billion-scale-use-case-with-opensearch' }
  ]
});
