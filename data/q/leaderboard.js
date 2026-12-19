SD.q({
  id: 'leaderboard',
  story: `Imagine a long line of people ordered by height. If someone asks "what is my place in line?", you could count everybody in front of them, one by one. That takes for ever in a line of a million. But suppose that flags stand along the line, and each one says "1,000 people from here to the next flag". Now you walk from flag to flag, add up a few numbers and count only the last few people. And when somebody new joins, you only correct a few flags. A leaderboard is this line with flags.`,
  core: `The top ten is the easy part, because any sorted index gives it to you. The hard question is <b>"what is my rank?"</b> for a player somewhere in the middle of 25 million, while thousands of scores change every second. A normal database must count everyone who is better. You need a data structure that keeps these counts ready.`,
  clarify: [
    { q: `What is the score: the best game, or the sum of all games?`, a: `The sum of points won in a season of one month.`, why: `A sum can only rise in normal play. This helps us later: when two updates arrive in the wrong order, the higher one is the newer one.` },
    { q: `Which boards do we need?`, a: `Today, this week and this season, worldwide. Also one with only my friends.`, why: `Each time window is a separate board. The friends board is small and can be built when it is asked for.` },
    { q: `Must every player see an exact rank?`, a: `Exact for the top 100,000. For the rest "top 5%" is fine.`, why: `Ask this early. If everyone needs an exact rank, splitting the data later becomes much harder.` },
    { q: `How quickly must a new score show?`, a: `The player sees the new rank right after the game, in under a second.`, why: `So we cannot rebuild the board every few minutes. Each score must update the order at once.` },
    { q: `What happens when two players have the same points?`, a: `Whoever reached that number first is ahead.`, why: `Redis would order them by name, which is unfair. We must build the time into the score.` },
    { q: `Are there prizes?`, a: `Yes, for the top 1,000 at the end of the season.`, why: `Then the final ranking must be correct and provable, and people will cheat. The source of truth must be a database, not only memory.` }
  ],
  fr: [`Add the points of a finished game to the player's score.`, `Show the top 100 of a board.`, `Show my own rank and the five players above and below me.`, `Show a board of my friends.`, `Close a season, keep the final result and start a new one.`],
  out: [`The game itself and how points are won`, `Finding players who cheat. We only make it possible to remove them.`, `Paying out the prizes`],
  nfr: [
    { k: 'Speed', v: 'Rank and top 100 in under 50 ms for 99% of requests', why: 'It is shown on the screen at the end of each game, when the player is waiting.' },
    { k: 'Freshness', v: 'Own new rank within 1 second', why: 'Seeing your rank jump is the fun part. A delay takes it away.' },
    { k: 'Correctness', v: 'No game lost or counted twice', why: 'Players notice missing points immediately, and prizes depend on them.' },
    { k: 'Availability', v: '99.9%, and the game never waits for it', why: 'If the board is down, people must still be able to play.' }
  ],
  est: {
    inputs: [
      { k: 'players', l: 'Players on the season board', v: 2.5e7, min: 1e4, max: 1e9 },
      { k: 'dau', l: 'Players per day', v: 5e6, min: 1e3, max: 5e8 },
      { k: 'games', l: 'Games per player per day', v: 10, min: 1, max: 100 },
      { k: 'reads', l: 'Board views per game', v: 3, min: 1, max: 20 },
      { k: 'bytes', l: 'Memory per player in a sorted set', v: 100, min: 50, max: 300, u: 'B' }
    ],
    rows: [
      { l: 'Finished games per second, average', f: v => v.dau * v.games / 86400, n: 'Each one is one small transaction in the database.' },
      { l: 'Finished games per second, at peak', f: v => v.dau * v.games / 86400 * 5, n: 'Evenings and weekends, so we use five times the average.' },
      { l: 'Board updates per second, at peak', f: v => v.dau * v.games / 86400 * 5 * 3, n: 'Each game changes three boards: day, week and season.' },
      { l: 'Board views per second, at peak', f: v => v.dau * v.games * v.reads / 86400 * 5, n: 'One Redis server can do about 100,000 simple commands a second.' },
      { l: 'Memory for the season board', f: v => v.players * v.bytes, u: 'B', n: 'Fits on one ordinary server. The week and day boards are smaller.' },
      { l: 'Rows to count for an average player in SQL', f: v => v.players / 2, n: 'Everyone who is better. This is why a plain query is too slow.' },
      { l: 'Steps to find the same rank in a sorted set', f: v => Math.log2(v.players), n: 'The flags from the story. It hardly grows when the number of players does.' }
    ],
    so: `About 600 games a second, 2,900 at peak, and 2.5 GB for the largest board. <b>One Redis server with a copy handles all of this.</b> The problem is not the amount of data. It is the question "what is my rank?", which costs 12.5 million rows in SQL and about 25 steps in a sorted set. Choosing the right structure saves you from building a distributed system.`
  },
  api: [
    { sig: `POST /internal/v1/games\n{ "gameId": "g-77f1", "playerId": 42, "points": 30, "endedAt": "..." }\n-> 200 { "seasonPoints": 4250, "rank": 1843 }`, d: `Called by the game server, never by the player's phone. <code>gameId</code> makes a repeated call harmless: the second one returns the same result and adds nothing. See [[idempotency]].` },
    { sig: `GET /v1/boards/season?limit=100\n-> 200 { "asOf": "...", "entries": [ { "rank": 1, "playerId": 7, "name": "Mia", "points": 91200 } ] }`, d: `The top of a board. The same for everyone, so it can be cached for a second or two.` },
    { sig: `GET /v1/boards/season/me?around=5\n-> 200 { "rank": 1843, "exact": true, "entries": [ ... 11 players ... ] }`, d: `My place and my neighbours. For players far down, <code>exact</code> is false and the app shows "top 5%".` },
    { sig: `GET /v1/boards/season/friends\n-> 200 { "entries": [ ... ] }`, d: `Built on request from the scores of at most 200 friends.` }
  ],
  data: [
    { t: 'game_results', store: 'PostgreSQL', cols: [['game_id', 'text', 'Together with player_id the primary key. Stops double counting.'], ['player_id', 'bigint'], ['season', 'text'], ['points', 'integer'], ['ended_at', 'timestamp']], why: `The proof. If a player complains, or cheating is found, we can add everything up again.` },
    { t: 'season_points', store: 'PostgreSQL', cols: [['season, player_id', 'primary key'], ['points', 'bigint', 'Sum of all games'], ['reached_at', 'timestamp', 'When this sum was reached, to break ties'], ['synced', 'boolean', 'False until Redis has it']], why: `The correct total for each player. Redis can be rebuilt from this table at any time.` },
    { t: 'board:season:2027-03', store: 'Redis sorted set', cols: [['member', 'player id'], ['score', 'number', 'Points, with the time hidden in the last digits']], why: `A sorted set keeps members in order and knows how many stand before each one. That is exactly our question.` },
    { t: 'player:{id}', store: 'Redis hash', cols: [['name', 'string'], ['avatar', 'string']], why: `Names are kept out of the sorted set, so that it stays small and a new name does not touch the order.` },
    { t: 'season_results', store: 'PostgreSQL', cols: [['season, player_id', 'primary key'], ['final_rank', 'integer'], ['points', 'bigint']], why: `The frozen final table, for prizes and for the profile page. It never changes after the season closes.` }
  ],
  evolve: [
    { n: 'One SQL table with an index on points', how: `The top 100 is <code>ORDER BY points DESC LIMIT 100</code>, which an index makes instant. My rank is <code>SELECT count(*) + 1 WHERE points > mine</code>.`, breaks: `For a player in the middle, the count reads 12.5 million index entries. This takes a second or more, and 8,700 people ask each second.` },
    { n: 'Compute all ranks every ten minutes', how: `A job sorts everybody and writes the rank into each row. Reading it is then one quick lookup.`, breaks: `Simple, and often good enough. But we promised the new rank within a second. And each run rewrites 25 million rows, mostly for people who did not play.` },
    { n: 'A Redis sorted set', how: `<code>ZADD</code> changes a score and <code>ZREVRANK</code> returns the place, both in about 25 steps. Top 100 and neighbours come from the same structure.`, breaks: `Redis keeps data in memory. If it fails, the last updates are gone, and nobody can prove who really won the season.` },
    { n: 'PostgreSQL as the truth, Redis as the board', how: `First save the game in the database, with the game id as protection against double counting. Then write the new <em>total</em> to Redis. A repair worker sends again what did not arrive.`, breaks: `Good for tens of millions of players on one server. With a billion players the memory and the updates need more than one.` },
    { n: 'Split the board, and estimate the rank of the many', how: `Spread players over several Redis servers. Keep an exact board only for the best 100,000, and work out "top 5%" for the others from a small table of counts per score range.`, breaks: `Only worth it for a really huge game. It adds work to each read and one more thing to explain.` }
  ],
  diagram: {
    nodes: [
      { id: 'phone', l: 'Game client', kind: 'client', c: 0, r: 1, d: `Shows the game and the boards. It never sends points itself, because players can change what their phone sends.`, x: `One player is affected. Nothing for you to do.` },
      { id: 'game', l: 'Game server', kind: 'service', c: 1, r: 0, d: `Runs the match and decides who won how many points. Its word is trusted.`, x: `The match on that server is lost. Other matches go on.` },
      { id: 'score', l: 'Score service', kind: 'service', c: 2, r: 0, d: `Saves the game, works out the new total, updates the boards and returns the new rank.`, x: `Other copies take over. The game server repeats the call with the same game id, so nothing is counted twice.` },
      { id: 'pg', l: 'Points database', kind: 'db', c: 3, r: 0, d: `Every game and the correct total per player. If Redis and this database disagree, the database is right.`, x: `A standby takes over within about a minute. Until then the game servers keep their results and try again.` },
      { id: 'close', l: 'Season closer', kind: 'worker', c: 4, r: 0, d: `At the end of the season it waits for late games, computes the final ranking in the database and freezes it.`, x: `Start it again. It writes the same result, because it reads only saved games.` },
      { id: 'redis', l: 'Redis boards', kind: 'cache', c: 3, r: 1, d: `One sorted set for each board: day, week and season. Answers "what is my rank?" in well under a millisecond.`, x: `The replica takes over. A few updates from the last second may be missing. The repair worker sends them again.` },
      { id: 'sync', l: 'Repair worker', kind: 'worker', c: 4, r: 1, d: `Looks for totals that have not reached Redis and writes them again. It can also rebuild a whole board.`, x: `Missing updates stay missing until the player's next game. Alert when old rows with synced = false pile up.` },
      { id: 'board', l: 'Board service', kind: 'service', c: 1, r: 1, d: `Reads top lists, own rank and neighbours. Keeps the top 100 in its own memory for one second.`, x: `It keeps no data. Another copy answers.` },
      { id: 'replica', l: 'Redis replica', kind: 'cache', c: 3, r: 2, d: `A copy that follows a moment later. It takes over in a failure, and can also serve the top lists.`, x: `We have no spare until a new one is built, which takes some minutes.` },
      { id: 'prof', l: 'Player names', kind: 'cache', c: 2, r: 2, d: `Name and picture for each player id, loaded for the few players on the screen.`, x: `Load names from the player database, which is slower, or show "Player 42" for a moment.` },
      { id: 'friends', l: 'Friends service', kind: 'external', c: 1, r: 2, d: `Belongs to another team. Returns the ids of a player's friends.`, x: `The friends board shows a message to try later. The world boards are not affected.` }
    ],
    edges: [['phone', 'game', 'play'], ['game', 'score', 'result'], ['score', 'pg', '1. save'], ['score', 'redis', '2. new total'], ['pg', 'sync', 'not synced', 1], ['sync', 'redis', 'send again', 1], ['pg', 'close', 'final sums'], ['phone', 'board', 'show board'], ['board', 'redis', 'rank, top'], ['redis', 'replica', 'copy', 1], ['board', 'prof', 'names'], ['board', 'friends', 'friend ids']],
    flows: [
      { n: 'A game ends', steps: [['phone', 'game', 'The player makes the last move of the match.'], ['game', 'score', 'The game server reports: game g-77f1, player 42, 30 points.'], ['score', 'pg', 'In one transaction it inserts the game and raises the total to 4,250. If the game id exists already, nothing changes.'], ['score', 'redis', 'It writes the new total to the three boards and asks for the rank, all in one trip.'], ['score', 'game', 'The answer is "4,250 points, rank 1,843". Then the row is marked as synced.'], ['game', 'phone', 'The player sees the rank jump.']] },
      { n: 'Look at my place', steps: [['phone', 'board', 'The player opens the season board.'], ['board', 'redis', 'It asks for my rank, then for the players from rank 1,838 to 1,848.'], ['board', 'prof', 'It loads the 11 names in one request.'], ['board', 'phone', 'The list appears, with the player in the middle.']] },
      { n: 'Friends board', steps: [['phone', 'board', 'The player opens the friends tab.'], ['board', 'friends', 'Which players are my friends? At most 200 ids come back.'], ['board', 'redis', 'One command returns the scores of all 200 players.'], ['board', 'phone', 'The service sorts 200 numbers itself, which takes no time.']] },
      { n: 'Redis missed an update', steps: [['score', 'pg', 'The game is saved, but the next call to Redis fails.'], ['pg', 'sync', 'A few seconds later the repair worker finds the row with synced = false.'], ['sync', 'redis', 'It writes the total. Because it is a total and not "+30", writing it twice does no harm.'], ['redis', 'replica', 'The copy follows a moment later.']] }
    ]
  },
  deep: [
    { t: 'How a sorted set finds a rank so quickly', h: `<p>A Redis sorted set is two structures in one. A dictionary finds the score of a player directly. A <b>skip list</b> keeps all players in order.</p><p>A skip list is a linked list with express lanes. The lowest lane visits every player. The lane above skips some, the next one skips more, like flags along the line. Each link also stores <b>how many players it jumps over</b>. To find a rank, start on the highest lane, go forward while the next stop is still before you, step down, and add up the jumps. With 25 million players this takes about 25 steps in place of 12.5 million.</p><p>This number on each link is the important detail. A normal database index is sorted as well, but most do not store counts. So they find your row fast, and must still count everyone before it.</p><p>The commands you need:</p><ul><li><code>ZADD</code>: set a score.</li><li><code>ZREVRANK</code>: my place, where 0 is the best.</li><li><code>ZRANGE ... REV</code>: the players from place a to place b.</li><li><code>ZCOUNT</code>: how many players have a score in a range.</li><li><code>ZMSCORE</code>: the scores of a list of players, for the friends board.</li></ul>` },
    { t: 'Ties: who is ahead with the same points?', h: `<p>When two scores are equal, Redis sorts by the member's name. So player "99" would always be placed before player "12" in a descending list, whoever was first. Players will find out and complain.</p><p>The trick is to put the time into the score. We want more points to win first, and an earlier time second:</p><p><code>score = points × 10,000,000 + seconds left until the season ends</code></p><p>A month has at most 2,678,400 seconds, so the second part is always smaller than 10 million and can never change the points. Someone who reaches 4,250 earlier has more seconds left, so a higher number, and stands ahead. To show the points, divide by 10 million and drop the rest.</p><p>Watch the limit. Redis stores scores as floating-point numbers with 64 bits, which are exact only up to about 9,007,000,000,000,000. With this formula, points may go up to 900 million. Check that before launch, because past it two players silently get the same number.</p><p>Some games want equal places instead: 1, 2, 2, 4. Then store only the points and compute the rank as the number of players with <em>more</em> points, plus one, using <code>ZCOUNT</code>.</p>`, code: `const TEN_M = 10_000_000;\nfunction pack(points, nowSec, seasonEndSec) {\n  return points * TEN_M + (seasonEndSec - nowSec);\n}\nconst pointsOf = score => Math.floor(score / TEN_M);\n\n// GT: only write if the new score is higher than the stored one.\n// An old update that arrives late can then do no harm.\nawait redis.zadd('board:season:2027-03', 'GT', pack(4250, now, end), '42');\nconst rank = await redis.zrevrank('board:season:2027-03', '42') + 1;` },
    { t: 'Two stores, one truth', h: `<p>We write to PostgreSQL and to Redis. What if the process dies between the two? This is the [[outbox|dual write]] problem, and you should bring it up yourself.</p><p>The order and the form of the write solve it:</p><ol><li><b>Database first.</b> Insert the game and update the total in one transaction, with <code>synced = false</code>. The primary key on game and player stops a repeated call.</li><li><b>Then Redis, with the total.</b> Send "player 42 now has 4,250", not "add 30". Adding twice gives a wrong number. Setting a total twice gives the same number.</li><li><b>Then mark it.</b> Set <code>synced = true</code>, but only if the total is still 4,250. If we crash before this, the repair worker sends the total again.</li></ol><p>Two games of one player can end at nearly the same time, and their updates can overtake each other. <code>ZADD ... GT</code> keeps the higher one, which is the newer one, because points only rise. When we remove points as a punishment, we must write without <code>GT</code>.</p><p>And if Redis loses everything? Read the totals from the database and write them in large groups. 25 million players take a few minutes. Build the new board under another name and rename it when it is complete, so that nobody sees half a board.</p>` },
    { t: 'When one server is not enough', h: `<p>Say the game has a billion players. The board now needs 100 GB. There are two ways to split it.</p><p><b>By score range.</b> Server 1 has scores above 10,000, server 2 those from 5,000 to 10,000, and so on. Your rank is your place on your server plus the number of players on the better servers. This is quick. But players move between servers as they win, and that move is a delete on one and an insert on another. The ranges also become uneven: at the start of a season everybody is in the lowest one.</p><p><b>By player.</b> A hash of the player id picks the server, so load is even and a player never moves. The top 100 is easy: ask each server for its top 100 and merge. This is correct, because each player's score is complete on one server. For your rank, ask each server how many players have a higher score than yours, add the numbers and add one. With 8 servers this is 8 small questions at once.</p><p>Choose by player first, because it is simpler and exact. Its weak point is that every rank question goes to all servers. That is what the next section removes.</p>` },
    { t: 'An approximate rank for the many', h: `<p>A player at rank 1,219,604 does not care about the last digits. "Top 5%" says more. So keep exact ranks only for the best 100,000, and estimate the others from a <b>histogram</b>: a small table with the number of players per score range.</p><p>Example with ranges of 100 points. I have 4,250. The table says that 1,200,000 players are in higher ranges, and 40,000 are in my range from 4,200 to 4,299. Scores from 4,251 to 4,299 are about 49% of my range. So about 19,600 of them are ahead of me, and my rank is about 1,219,600. Of 25 million players, that is the top 5%.</p><p>The table has only a few hundred rows. Each server computes its part every minute, and the board service keeps the sum in memory. A rank question then costs no network call at all.</p><p>The estimate assumes that players are spread evenly inside a range. This is wrong near popular scores, such as 0 after the first lost game. Make the ranges narrower where many players are.</p><p>Do not show a wrong number with false precision. Show "top 5%" or "about 1.2 million", and nobody will complain when it moves.</p>`, code: `// ranges: best first, each { low, high, players }\nfunction approxRank(points, ranges) {\n  let above = 0;\n  for (const r of ranges) {\n    if (points < r.low) { above += r.players; continue; }\n    const size = r.high - r.low + 1;\n    const better = (r.high - points) / size;   // share of my range\n    return Math.round(above + better * r.players) + 1;\n  }\n  return above + 1;\n}` }
  ],
  decisions: [
    { q: `Where do we compute the rank?`, options: [{ n: 'SQL count', good: 'One store and always correct.', bad: 'Reads millions of rows for an average player.' }, { n: 'Redis sorted set', good: 'Exact rank in about 25 steps, with instant updates.', bad: 'A second store that must be kept in step.' }, { n: 'Job every ten minutes', good: 'Very simple. Reads are one lookup.', bad: 'Ranks are old.' }], pick: 1, why: `We promised the new rank within a second, and the board fits in the memory of one server.`, flip: `With fewer than about 100,000 players, the SQL count is fast enough. Start there and skip Redis.` },
    { q: `What do we write to Redis?`, options: [{ n: 'The difference, with ZINCRBY', good: 'No need to know the total.', bad: 'A repeated message adds the points twice.' }, { n: 'The new total, with ZADD', good: 'Can be repeated safely, and repairs earlier mistakes.', bad: 'You need the total from the database first.' }], pick: 1, why: `Networks repeat and lose messages. A total makes both harmless.`, flip: `For a party game where a wrong score does not matter and there is no database, ZINCRBY alone is fine.` },
    { q: `How do we split the board if it grows?`, options: [{ n: 'By player', good: 'Even load, exact results, no moving.', bad: 'A rank question goes to every server.' }, { n: 'By score range', good: 'A rank question goes to one server.', bad: 'Players move, and ranges fill up unevenly.' }], pick: 0, why: `It is simpler and stays correct. Estimated ranks for most players then remove the cost of asking every server.`, flip: `If the game has fixed leagues, such as bronze, silver and gold, then the leagues are natural ranges. Give each its own board.` }
  ],
  failures: [
    { if: `Redis fails in the evening.`, then: `The replica becomes the main one in some seconds. Updates from the last moment can be lost. The repair worker writes all totals that changed in the last ten minutes again, and the board is right.` },
    { if: `The game server sends the same result twice because the first answer got lost.`, then: `The second insert hits the primary key. The service sees that the game is already saved, changes nothing, and returns the current total and rank.` },
    { if: `A game ends at 23:59:58 on the last day and arrives after midnight.`, then: `The time when the game ended decides the season, not the time of arrival. The season closer waits 30 minutes before it freezes the result, and the app shows "results are being checked".` },
    { if: `A cheater is found after the season.`, then: `Delete or mark the games, add up the total again and remove the player from the board. Because every game is saved, we can run the final ranking again before the prizes go out.` },
    { if: `A famous streamer shows the board and 200,000 people open it at once.`, then: `The top 100 is the same for all. Each board service copy keeps it in memory for one second, so Redis gets one request per copy and second, whatever the crowd.` }
  ],
  mistakes: [
    { m: `Believing that an index on points makes the rank fast.`, fix: `It makes the top 100 fast. Finding a rank means counting everybody above, and an ordinary index does not store counts.` },
    { m: `Letting the phone send the score.`, fix: `Anyone can change what their phone sends. Only the game server may report points.` },
    { m: `Using Redis as the only store.`, fix: `It can lose the last updates, and it cannot explain how a score came about. Keep the games in a database.` },
    { m: `Forgetting ties until a player complains.`, fix: `Ask early who wins with equal points, and put the time into the score.` },
    { m: `Clearing the board at midnight to start the new season.`, fix: `Use a new key for each season. The old one can then be checked and expires later by itself.` },
    { m: `Splitting over ten servers from the start.`, fix: `2.5 GB and a few thousand updates fit easily on one. Say at which number you would split.` }
  ],
  lld: {
    zoom: `We open the <b>Score service</b> box, together with the small <b>Repair worker</b> that shares its code. Here the page's rules meet: save the game once, work out the total for each board, pack points and time into one number, write the total and not the change, and mark it synced only if nothing newer arrived. The board service is mostly reads, and Redis does the clever sorting. PostgreSQL and Redis stay behind two interfaces, so the order of the steps can be tested without either.`,
    flow: [
      `The game server's call becomes a <code>GameResult</code> and reaches <code>ScoreService.recordGame</code>. Impossible points, or an end time in the future, are refused here, before anything is saved.`,
      `<code>PointsRepository.saveGame(result, windows)</code> runs one transaction: insert the game (the primary key on game and player stops a repeat), raise the totals for today, this week and this season, mark them unsynced, and return them as three <code>Total</code> records. A repeated call adds nothing and returns the current totals.`,
      `For each total, <code>BoardWindow</code> gives the Redis key, such as <code>board:season:2027-03</code>, and the end of that window. <code>ScoreCodec.pack</code> turns points and "seconds left in the window" into one exact number, so the earlier player wins a tie.`,
      `<code>BoardStore.setIfHigherAndRank</code> sends three <code>ZADD ... GT</code> and one <code>ZREVRANK</code> in a single round trip, and returns the season rank.`,
      `<code>PointsRepository.markSynced</code> sets <code>synced = true</code> only for rows whose total is still the one we sent. The service returns a <code>RankAnswer</code> to the game server.`,
      `If Redis does not answer, the game is still saved. The answer has the points but no rank, and a few seconds later <code>RepairWorker.syncOnce</code> finds the unsynced rows and writes the same totals with the same code.`
    ],
    classes: [
      { n: 'ScoreService', kind: 'class', role: `The order of the steps: check, save, pack, write, mark. Stateless, so any copy can take any game.`, has: ['PointsRepository points', 'BoardStore boards', 'ScoreCodec codec', 'Clock clock'], does: ['RankAnswer recordGame(GameResult g)', 'static Map<String, Double> scores(List<Total> totals, ScoreCodec codec)'] },
      { n: 'GameResult', kind: 'record', role: `What the trusted game server reports. The phone never creates one.`, has: ['String gameId', 'long playerId', 'int points', 'Instant endedAt'], does: [] },
      { n: 'Total', kind: 'record', role: `One player's sum on one board, as the database has it after the transaction.`, has: ['long playerId', 'BoardWindow window', 'String boardKey', 'long points', 'Instant reachedAt'], does: [] },
      { n: 'BoardWindow', kind: 'enum', role: `Day, week and season. Each knows its key and its end for a given moment, in UTC as the "Asks" section decided. The time the game <em>ended</em> picks the window, not the time it arrived.`, has: ['DAY', 'WEEK', 'SEASON'], does: ['String key(Instant t)', 'Instant end(Instant t)'] },
      { n: 'ScoreCodec', kind: 'class', role: `The tie-break formula from the deep dive, with the safety check it asks for: refuse a number that a 64-bit float cannot hold exactly.`, has: ['static final long TEN_M', 'static final long MAX_EXACT'], does: ['double pack(long points, Instant reachedAt, Instant windowEnd)', 'long pointsOf(double score)'] },
      { n: 'PointsRepository', kind: 'interface', role: `The PostgreSQL side: games, totals per window, and the synced flag. The source of truth.`, does: ['List<Total> saveGame(GameResult g, List<BoardWindow> windows)', 'void markSynced(long playerId, List<Total> sent)', 'List<Total> unsynced(Duration olderThan, int limit)'] },
      { n: 'BoardStore', kind: 'interface', role: `The Redis side. Both methods use <code>ZADD ... GT</code>, so a late, lower total can never overwrite a newer one.`, does: ['long setIfHigherAndRank(long playerId, Map<String, Double> scoreByKey, String rankKey)', 'void setIfHigher(long playerId, Map<String, Double> scoreByKey)'] },
      { n: 'RepairWorker', kind: 'class', role: `Runs every few seconds. Sends totals that did not reach Redis, using exactly the same packing as the service.`, has: ['PointsRepository points', 'BoardStore boards', 'ScoreCodec codec'], does: ['int syncOnce()'] },
      { n: 'RankAnswer', kind: 'record', role: `What the game server gets back. <code>rank</code> is empty when Redis was not reachable; the points are always right.`, has: ['long seasonPoints', 'OptionalLong rank'], does: [] }
    ],
    patterns: [
      { p: 'Repository', where: 'PointsRepository and BoardStore', why: `The service reads as the three steps from "Two stores, one truth". Which database and which Redis commands are used is hidden behind them, and a test can make the Redis side fail on purpose.` },
      { p: 'Idempotent writes', where: 'saveGame, setIfHigher and markSynced', why: `Every step can be repeated: the game id stops a second insert, a total set twice is the same total, and "mark synced only if unchanged" cannot hide a newer total. That is why the repair worker needs no special logic.` },
      { p: '[[behavioural-patterns|Strategy]] on an enum', where: 'BoardWindow', why: `Each window decides its own key and end. Adding a "this hour" board is one more constant, and the service loops over all of them.` },
      { p: '[[testable-code|Dependency injection]]', where: 'Constructors of ScoreService and RepairWorker', why: `A fixed <code>Clock</code> lets a test put a game at 23:59:58 on the last day of a season and check which board it lands on.` }
    ],
    code: { lang: 'Java 21', src: `public final class ScoreService {
  static final int MAX_POINTS_PER_GAME = 500;
  private final PointsRepository points;
  private final BoardStore boards;
  private final ScoreCodec codec;
  private final Clock clock;

  public ScoreService(PointsRepository p, BoardStore b, ScoreCodec c, Clock clock) {
    this.points = p; this.boards = b; this.codec = c; this.clock = clock;
  }

  public RankAnswer recordGame(GameResult g) {
    if (g.points() < 0 || g.points() > MAX_POINTS_PER_GAME)
      throw new IllegalArgumentException("impossible points: " + g.points());
    if (g.endedAt().isAfter(clock.instant().plusSeconds(60)))
      throw new IllegalArgumentException("game ends in the future");
    List<Total> totals = points.saveGame(g, List.of(BoardWindow.values())); // 1. one transaction, repeat-safe
    Total season = totals.stream().filter(t -> t.window() == BoardWindow.SEASON).findFirst().orElseThrow();
    try {
      long rank = boards.setIfHigherAndRank(g.playerId(), scores(totals, codec), season.boardKey()); // 2.
      points.markSynced(g.playerId(), totals);                       // 3. only if still these totals
      return new RankAnswer(season.points(), OptionalLong.of(rank));
    } catch (BoardUnavailableException e) {
      return new RankAnswer(season.points(), OptionalLong.empty()); // saved; the repair worker syncs it
    }
  }

  /** The new totals, never the change: writing them twice gives the same board. */
  static Map<String, Double> scores(List<Total> totals, ScoreCodec codec) {
    Map<String, Double> byKey = new LinkedHashMap<>();
    for (Total t : totals)
      byKey.put(t.boardKey(), codec.pack(t.points(), t.reachedAt(), t.window().end(t.reachedAt())));
    return byKey;
  }
}

public final class ScoreCodec {
  static final long TEN_M = 10_000_000L;                    // a month has under 2.7 million seconds
  static final long MAX_EXACT = 1L << 53;                   // doubles are exact only below this

  public double pack(long points, Instant reachedAt, Instant windowEnd) {
    long secondsLeft = Duration.between(reachedAt, windowEnd).getSeconds(); // earlier = more left = ahead
    if (secondsLeft < 0 || secondsLeft >= TEN_M) throw new IllegalArgumentException("outside the window");
    long packed = Math.addExact(Math.multiplyExact(points, TEN_M), secondsLeft);
    if (packed >= MAX_EXACT) throw new IllegalStateException("score too large to store exactly");
    return (double) packed;
  }

  public long pointsOf(double score) { return (long) score / TEN_M; }
}

public enum BoardWindow {
  DAY, WEEK, SEASON;

  public String key(Instant t) {
    LocalDate d = t.atZone(ZoneOffset.UTC).toLocalDate();
    return switch (this) {
      case DAY -> "board:day:" + d;                         // board:day:2027-03-02
      case WEEK -> "board:week:" + d.with(DayOfWeek.MONDAY);
      case SEASON -> "board:season:" + YearMonth.from(d);   // board:season:2027-03
    };
  }

  public Instant end(Instant t) {
    LocalDate d = t.atZone(ZoneOffset.UTC).toLocalDate();
    LocalDate next = switch (this) {
      case DAY -> d.plusDays(1);
      case WEEK -> d.with(DayOfWeek.MONDAY).plusWeeks(1);
      case SEASON -> YearMonth.from(d).plusMonths(1).atDay(1);
    };
    return next.atStartOfDay(ZoneOffset.UTC).toInstant();
  }
}

public final class RepairWorker {
  private final PointsRepository points;
  private final BoardStore boards;
  private final ScoreCodec codec;

  public RepairWorker(PointsRepository p, BoardStore b, ScoreCodec c) { this.points = p; this.boards = b; this.codec = c; }

  /** Runs every few seconds. Returns how many totals it sent. */
  public int syncOnce() {
    List<Total> stale = points.unsynced(Duration.ofSeconds(5), 1_000); // give the service time first
    Map<Long, List<Total>> byPlayer = stale.stream().collect(Collectors.groupingBy(Total::playerId));
    byPlayer.forEach((player, totals) -> {
      boards.setIfHigher(player, ScoreService.scores(totals, codec)); // same packing as the service
      points.markSynced(player, totals);
    });
    return stale.size();
  }
}` },
    conc: `<p>Many request threads call <code>recordGame</code> at once, and the service keeps nothing between calls. Its fields are <code>final</code>, and <code>GameResult</code>, <code>Total</code> and <code>RankAnswer</code> are immutable records. There is no Java lock anywhere.</p><p>The shared state lives in the two stores, and each has its own guard. Two games of the same player that end together both update the same total row: PostgreSQL's row lock makes the second <code>UPDATE ... SET points = points + 30</code> wait, so both are counted. Their Redis writes can then arrive in either order. <code>ZADD ... GT</code> keeps the higher total, which is the newer one, because points only rise.</p><p>The service and the repair worker may send the same total at the same moment. That is harmless, because both send a total, and <code>markSynced</code> compares the total before it sets the flag, so a newer unsynced total is never hidden.</p>`,
    extend: `<p>A new board window is a new <code>BoardWindow</code> constant, and the friends board needs no change here at all, because it reads the season board. The twist "a skill rating that can go down" breaks one rule this code relies on: <code>GT</code>. The change is contained in <code>BoardStore</code>, which would run a small Lua script that compares a version (the player's game count) instead. <code>ScoreService</code> keeps its three steps. That is the Single Responsibility idea from [[solid]]: the rule "which write wins" lives in one class.</p><p>We did not build a general "sync anything to Redis" framework. There is one table and one board type, and the repair worker is 15 lines.</p>`,
    test: `<p>Unit tests use an in-memory <code>PointsRepository</code>, a fake <code>BoardStore</code> backed by sorted maps that honours <code>GT</code>, and <code>Clock.fixed</code>. One behaviour per test: a game raises all three totals; the same game id twice changes nothing and returns the same points; with Redis failing, the answer has points and no rank and the rows stay unsynced, then <code>syncOnce</code> fixes the board; a late, lower total does not lower the board; two players with equal points are ordered by who reached them first.</p><p>For <code>ScoreCodec</code>: pack and <code>pointsOf</code> round-trip; one second earlier gives a higher score; a total near 900 million throws. For <code>BoardWindow</code>: 23:59:59 on 31 March is in the March season and 00:00:00 on 1 April is not. An integration test runs against real Redis to check the four commands go in one round trip.</p>`
  },
  twists: [
    { q: `Now the score is a skill rating that goes up after a win and down after a loss.`, a: `Go back to <b>Ask</b>. The first clarify answer said a sum only rises, and two parts of the design lean on that. <code>ZADD ... GT</code> no longer protects the board, because a lower score can now be the newer one. So each total gets a version, the player's game count, and a small Lua script in Redis writes only if the version is higher. The day and week boards lose their meaning, because a rating is not a sum over a window, so only one board remains. Writing the total and not the change stays, the database as the truth stays, and the repair worker stays. Tie-breaking by time still works.` },
    { q: `Now there are a billion players, and every one of them must see an exact rank.`, a: `Go back to <b>Ask</b> and <b>Size</b>. The board grows to about 100 GB, so one Redis server is no longer enough, and the histogram for "top 5%" is not allowed any more. Use the split "By player" from the decisions: a hash of the player id picks one of about eight servers. A rank question asks every server "how many are above this score?" in parallel and adds the answers, so each rank costs eight small calls instead of one. Board views now need more replicas per server. The game flow, totals, tie-breaking and PostgreSQL as the truth stay the same.` },
    { q: `Now players are in Europe, America and Asia, and each region needs answers in under 50 ms.`, a: `Go back to <b>Draw</b>. One Redis board in one region means a 150 ms round trip for players on another continent. Keep one main board for writes, because a rank needs every score in one place, and add a read replica of it in each region. The board service reads top lists and neighbours from the local replica, which may be a second behind. The player's own new rank still comes back in the answer to the game result, so the "within 1 second" promise holds. Game servers in far regions send results through a local queue, so a slow ocean link never blocks a match. See [[replication]].` }
  ],
  pitch: `The top ten is easy, but finding the rank of an average player among 25 million means counting 12 million rows in SQL. So I keep each board in a Redis sorted set, which knows how many players stand before each one and finds a rank in about 25 steps. PostgreSQL stays the source of truth. The game server reports a result, the score service saves it with the game id as protection against double counting, then writes the new total to Redis and returns the rank. If that second write fails, a repair worker sends it again. That is safe because it is a total and not an addition. Ties go to the player who was first, by hiding the time in the last digits of the score. The season board needs 2.5 gigabytes, so one server with a replica is enough.`,
  asks: [
    { q: `Why not just add an index in PostgreSQL?`, a: `The index helps for the top 100. For my own rank the database still has to walk over everyone above me. I would happily start that way with 50,000 players, because there it takes a few milliseconds.` },
    { q: `What happens if Redis and the database disagree?`, a: `The database is right. Totals that did not arrive are marked, and a worker sends them again. Once a night I would also compare a few thousand random players and alert if they differ.` },
    { q: `How do the day and week boards work?`, a: `Each has its own key with the date in it, for example <code>board:day:2027-03-02</code>. A game updates three keys. Day keys get an expiry of a few days, so they clean up themselves. The only question to settle is the time zone for "day". I would use UTC.` },
    { q: `How do you stop cheating?`, a: `The client never reports points. The service also rejects impossible values, like more points than one game can give. The rest is work for a fraud team, and my part is to make removal easy: all games are saved, so a total can be recomputed.` },
    { q: `How do you update the screen live?`, a: `For the own rank, the answer after the game is enough. For a top 10 on a big screen I would send changes over a [[realtime|WebSocket or SSE]], at most once a second. Pushing every change to everyone would be a lot of traffic for nothing.` },
    { q: `What if you need the exact rank for a billion players?`, a: `I would split by player over several servers, ask each one how many are above this score and add the numbers. It is exact and takes one parallel round. But first I would ask whether anybody needs to know that they are number 600,123,456.` },
    { q: `Could you use something other than Redis?`, a: `Yes. What matters is a sorted structure with counts in it. Some databases and search engines have one, and you can build a tree with counts in your own service. Redis is simply the version that most teams already run.` }
  ],
  quiz: [
    { q: `An index on points exists. Which question is still slow?`, o: ['Who are the best 100 players right now?', 'How many points does player 42 have?', 'What is the rank of an average player?', 'Which players have exactly 500 points?'], a: 2, why: `The database finds the player quickly, but then counts all entries above. For the middle player that is half of the table.` },
    { q: `Why do we write "total is 4,250" and not "add 30"?`, o: ['A repeated message does no harm', 'The message is shorter and quicker to send', 'Redis has no command to add points', 'It hides the points of one game from players'], a: 0, why: `Setting a value twice gives the same value. Adding twice gives 60 points for one game.` },
    { q: `Two players have 4,250 points. What does plain Redis do?`, o: ['Rejects the second write with an error', 'Puts the first to arrive ahead', 'Gives both players the same rank', 'Orders them by member name'], a: 3, why: `Equal scores are sorted by name. If you want the earlier one ahead, the time must be part of the score.` },
    { q: `Players are spread over 8 servers by player id. How do you get an exact rank?`, o: ['Ask only the server that holds this player', 'Add up how many are higher on each', 'It is not possible without one big server', 'Merge the top 100 of each server'], a: 1, why: `Each server knows its own part exactly. Counts can be added, so the sum is exact.` },
    { q: `How should a new season begin?`, o: ['Delete all scores at midnight in one command', 'Subtract the old points from each player', 'Write to a key for the new season', 'Restart Redis with an empty memory'], a: 2, why: `The old board stays for late games and for checking, and there is no moment in which the board is half empty.` },
    { q: `An update with total 4,220 arrives after the one with 4,250. What protects the board?`, o: ['The GT option of ZADD', 'The replica, which is a little behind', 'The player name cache', 'A longer timeout for slow updates'], a: 0, why: `Points only go up, so the higher total is the newer one. GT ignores a write that would lower the score.` }
  ],
  recap: [`"Show the top" and "what is my place" are different questions and need different structures.`, `A structure that stores counts can answer "how many are before me" without counting.`, `Keep the truth in a database. A fast store in memory should be something you can rebuild.`, `Send the new state, not the change. Then repeating a message is harmless.`, `Put all sorting rules, including ties, into the sort key itself.`, `Ask who needs an exact answer. An estimate for the many makes the system much simpler.`],
  sources: [
    { t: 'Redis docs: Leaderboard use case', u: 'https://redis.io/docs/latest/develop/use-cases/leaderboard/' },
    { t: 'Redis docs: Sorted sets', u: 'https://redis.io/docs/latest/develop/data-types/sorted-sets/' },
    { t: 'AWS: Building a real-time gaming leaderboard with ElastiCache for Redis', u: 'https://aws.amazon.com/blogs/database/building-a-real-time-gaming-leaderboard-with-amazon-elasticache-for-redis' }
  ]
});
