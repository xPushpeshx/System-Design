SD.q({
  id: 'online-judge',
  story: `Think of a driving examiner. The learner brings their own car, and the examiner has no idea if it is safe. So the test happens on a <b>closed track</b> with a fence around it. There is a fixed course, a stopwatch, and only so much fuel in the tank. When it is over, the track is cleaned before the next car comes. An online judge is that track, for code written by strangers.`,
  core: `Every other system tries hard never to run code from its users. This one does it on purpose, thousands of times an hour. So the first problem is <b>safety</b>: assume that each program is hostile or broken, and make sure that it can hurt nobody. The second is <b>fairness</b>: the same code must get the same result, even when a contest ends and 30,000 people press "submit" in the same minute.`,
  clarify: [
    { q: `Which programming languages?`, a: `About ten, among them Python, Java, C++ and JavaScript.`, why: `Each needs its own compiler, its own start time and its own limits. A fixed image for each language, with everything inside, keeps this simple.` },
    { q: `Do we run many tests for each submission?`, a: `Yes, about 50, and they are hidden from the user.`, why: `The tests are the secret of the product. The expected answers must never enter the place where the user's code runs.` },
    { q: `How fast must the result come?`, a: `Usually within 5 seconds. In a contest, up to 30 seconds at the end.`, why: `It is too long for a normal web request and too short for an email. So: accept at once, work in the background, and push the result.` },
    { q: `Are there contests?`, a: `Yes, every week, with 50,000 people. Most submit in the last minutes.`, why: `The peak is 20 times the normal load, but we know the date. We can start machines before it and do not have to react in panic.` },
    { q: `How exact must the time limit be?`, a: `The same code should get the same verdict each time.`, why: `If "too slow" depends on what else runs on that machine, people rightly feel cheated. It forces us to keep CPU cores for one program only.` },
    { q: `May the code use the internet or files?`, a: `No network. A small temporary folder only.`, why: `A clear "no" removes most of the danger at once: no stolen data, no attacks on others, no downloading of answers.` }
  ],
  fr: [`Show problems, and let people write code in the browser.`, `Run code against the visible examples ("run").`, `Judge code against all hidden tests ("submit") and give a clear verdict.`, `Show the progress and the result live.`, `Run timed contests with a ranking.`],
  out: [`How the ranking is stored (see [[q:leaderboard|leaderboard]])`, `Finding copied solutions`, `The code editor in the browser`, `Payments and job offers`],
  nfr: [
    { k: 'Isolation', v: 'Code can never read other users\' data, the hidden answers, or our network', why: 'This is the one failure that could end the company. It comes before speed.' },
    { k: 'Time to verdict', v: 'Under 5 seconds for 95% on a normal day, under 30 seconds in a contest', why: 'People learn by trying again. Waiting breaks their concentration.' },
    { k: 'Repeatable', v: 'The measured time varies by less than about 5% between runs', why: 'A limit is fair only if the stopwatch is steady.' },
    { k: 'No lost submissions', v: 'Once we say "received", it will be judged', why: 'In a contest, a lost submission is a lost place in the ranking.' },
    { k: 'Availability', v: '99.9%, and contests above all', why: 'A bad Tuesday morning is forgotten. A broken final is in the news.' }
  ],
  est: {
    inputs: [
      { k: 'subs', l: 'Submissions per day', v: 2e6, min: 1000, max: 1e8 },
      { k: 'cpu', l: 'CPU seconds per submission (compile and all tests)', v: 3, min: 0.1, max: 60, u: 's' },
      { k: 'burst', l: 'Submissions in the busiest contest minute', v: 30000, min: 10, max: 1e6 },
      { k: 'base', l: 'CPU cores that always run', v: 300, min: 1, max: 100000 },
      { k: 'slots', l: 'Programs that one machine runs side by side', v: 16, min: 1, max: 128 },
      { k: 'size', l: 'Bytes kept per submission (code and result)', v: 5000, min: 500, max: 100000, u: 'B' }
    ],
    rows: [
      { l: 'Submissions per second, average', f: v => v.subs / 86400, n: 'Very little for a web service.' },
      { l: 'CPU cores busy on average', f: v => v.subs / 86400 * v.cpu, n: 'Each submission keeps one core busy for some seconds. This is a computing problem and not a traffic problem.' },
      { l: 'Submissions per second in the contest minute', f: v => v.burst / 60, n: 'More than 20 times the average.' },
      { l: 'Cores needed to keep up in that minute', f: v => v.burst / 60 * v.cpu, n: 'Expensive to keep all week, and cheap for two hours.' },
      { l: 'Machines for that', f: v => Math.ceil(v.burst / 60 * v.cpu / v.slots), u: 'machines', n: 'One program for each core, so that nobody disturbs the stopwatch.' },
      { l: 'Seconds to work off that minute with the usual cores only', f: v => v.burst * v.cpu / v.base, u: 's', n: 'What the last person in the queue would wait if we did nothing.' },
      { l: 'Storage per day', f: v => v.subs * v.size, u: 'B', n: 'Nothing to worry about.' }
    ],
    so: `The average day needs about 70 busy cores, so 300 are comfortable. The last contest minute needs 1,500, which is 94 machines. With only the usual 300, the last person would wait <b>300 seconds, that is 5 minutes</b>. So two things follow: a queue, because we cannot always keep up in the moment, and extra machines that we start <em>before</em> the contest, because we know the date.`
  },
  api: [
    { sig: `POST /v1/problems/{id}/submissions\nIdempotency-Key: 5f1c...\n{ "language": "python3", "code": "class Solution: ..." }\n-> 202 { "submissionId": "s_88", "status": "queued" }`, d: `Saves the code and answers at once. Limit the size, for example to 64 KB, and return <code>413</code> above it. Return <code>429</code> if this person sends too often.` },
    { sig: `GET /v1/submissions/{id}/events\nAccept: text/event-stream\n-> event: progress   data: { "passed": 23, "total": 50 }\n-> event: verdict    data: { "result": "WRONG_ANSWER", "test": 24, "cpuMs": 310, "memoryMb": 41 }`, d: `The live channel for one submission. The connection closes after the verdict. See [[realtime]].` },
    { sig: `GET /v1/submissions/{id}\n-> 200 { "status": "done", "result": "ACCEPTED", "cpuMs": 310, "memoryMb": 41 }`, d: `The same information on request. The page uses it when the live channel fails, so a broken connection never hides a verdict.` },
    { sig: `POST /v1/problems/{id}/runs\n{ "language": "python3", "code": "...", "input": "[2,7,11,15]\\n9" }\n-> 202 { "runId": "r_12" }`, d: `The "run" button: the visible examples or the user's own input. It is not saved for long and goes to a separate queue, so that experiments never delay real submissions.` },
    { sig: `POST /v1/internal/jobs/{jobId}/result\nAuthorization: one-time job token\n{ "attempt": 1, "result": "ACCEPTED", "cpuMs": 310 }\n-> 204   or   409 (a newer attempt exists)`, d: `Called by the runner machine, never by the user's code. The token is valid for this one job, and with it the runner also fetched the code. A runner has no password for any database.` }
  ],
  data: [
    { t: 'problems', store: 'PostgreSQL, cached', cols: [['id', 'bigint, primary key'], ['title, text', 'text'], ['cpu_limit_ms, memory_mb', 'int', 'One value per language'], ['test_set_version', 'int', 'Which tests are valid now']], why: `Only some thousand rows, read constantly and changed rarely. Ideal for [[caching|a cache]].` },
    { t: 'test sets', store: 'Object storage, with a copy on the disk of each runner', cols: [['problem_id / version', 'key'], ['inputs', 'files', 'The only part that enters the sandbox, one at a time'], ['expected', 'files', 'Stay outside the sandbox']], why: `Some have many megabytes. They never change under the same version number, so every runner can keep them without asking whether they are still valid.` },
    { t: 'submissions', store: 'PostgreSQL', cols: [['id', 'bigint, primary key'], ['user_id, problem_id, contest_id', 'bigint', 'Indexed for "my submissions"'], ['language, code', 'text'], ['status', 'text', 'queued, running, done'], ['result, cpu_ms, memory_mb', 'text, int, int'], ['attempt', 'int', 'Protects against late answers from an old runner'], ['test_set_version', 'int', 'What it was judged with']], why: `The source of truth. A submission is saved here <b>before</b> anybody is told "received".` },
    { t: 'judge queues', store: 'A message queue such as SQS or RabbitMQ', cols: [['job_id', 'text'], ['submission_id', 'bigint'], ['queue', 'text', 'contest, practice or run']], why: `Holds only ids and not the code. Separate queues mean that a crowd in one cannot block the others. See [[message-queues]].` }
  ],
  evolve: [
    { n: 'Run it on the web server', how: `The server writes the code to a file, starts it, compares the output and answers the request.`, breaks: `The program can read the server's passwords, call the database, delete files, or never end. Three endless loops and the website stands still. This must never exist, not even as a prototype on the internet.` },
    { n: 'A container with limits, on separate machines', how: `Code runs in a container without network, as a user without rights, with limits for time, memory and processes. These machines are separate from the website.`, breaks: `Much better. But the request waits until all tests are done. When 500 people submit each second, connections pile up and everything times out.` },
    { n: 'A queue between website and runners', how: `The website saves the submission, puts its id in a queue and answers "received". Runners take the next job when they have a free core. The result is pushed to the browser.`, breaks: `The spike is now just a long queue. But containers share one operating system kernel with the machine. One bug in that kernel, and the fence has a hole.` },
    { n: 'A stronger wall and a steady stopwatch', how: `Each submission gets its own tiny virtual machine with its own kernel, used once and thrown away. It has a CPU core for itself, and we measure CPU time and not the time on the clock.`, breaks: `Safe and fair. But on contest day the queue is five minutes long, and people who practise wait behind it.` },
    { n: 'Ready for contests', how: `Contests have their own queue and their own machines, started 30 minutes before the beginning and again before the end. A prepared pool of sandboxes removes the start time.`, breaks: `Good for a large site. Past this, let each contest problem first run on a few tests, and all the others after the end.` }
  ],
  diagram: {
    nodes: [
      { id: 'user', l: 'Browser', kind: 'client', c: 0, r: 1, d: `Holds the editor, sends the code, and listens for the verdict.`, x: `The submission is judged anyway. When the page is opened again, it shows the result.` },
      { id: 'push', l: 'Push servers', kind: 'service', c: 1, r: 0, d: `Keep a connection open for each person who is waiting, and forward progress and verdicts.`, x: `Browsers reconnect, or ask for the result every few seconds. No verdict is lost.` },
      { id: 'api', l: 'Judge API', kind: 'service', c: 1, r: 1, d: `Checks who you are, how big the code is and how often you submit. Saves the submission and answers at once.`, x: `Other copies take over. What was already accepted is in the database and will be judged.` },
      { id: 'db', l: 'Submissions\ndatabase', kind: 'db', c: 2, r: 1, d: `The source of truth for code, states and results, with an outbox for jobs that must be queued.`, x: `Nothing new can be accepted until the standby takes over. Runners finish their work and send the result again later.` },
      { id: 'queue', l: 'Judge queues', kind: 'queue', c: 2, r: 2, d: `Waiting jobs, with one queue each for contests, practice and test runs. It turns a spike into a waiting time.`, x: `Submissions are saved but not judged yet. When the queue is back, a job puts every "queued" row into it again.` },
      { id: 'runner', l: 'Runner machines', kind: 'worker', c: 3, r: 1, d: `A small trusted program takes a job, prepares a sandbox, starts the code, compares the output and reports. It lives in its own closed network.`, x: `Its jobs were not confirmed, so the queue gives them to another machine after a while.` },
      { id: 'box', l: 'Sandbox\n(one per job)', kind: 'worker', c: 4, r: 1, d: `A tiny virtual machine with the compiler, the user's code and one test input. No network, no secrets. Deleted after use.`, x: `That is normal. Programs crash all the time, and the verdict says "runtime error".` },
      { id: 'tests', l: 'Test storage', kind: 'blob', c: 4, r: 2, d: `All hidden tests by version. Runners keep copies on their own disk.`, x: `Runners continue with the tests that they already have. Only new problems cannot be judged.` },
      { id: 'scaler', l: 'Scaler', kind: 'service', c: 3, r: 2, d: `Starts and stops runner machines: before contests by the calendar, and at other times by the age of the oldest job.`, x: `The number of machines stays as it is. A person can change it by hand.` },
      { id: 'result', l: 'Job service', kind: 'service', c: 2, r: 0, d: `The only door through which runners may speak to the rest. It checks the job token, hands out the code of that one job, and saves the verdict once.`, x: `Runners wait and try again for some minutes. Judging pauses, and nothing is lost.` },
      { id: 'board', l: 'Leaderboard', kind: 'cache', c: 3, r: 0, d: `The ranking of the contest. It receives only final verdicts.`, x: `The ranking stands still. It can be calculated again from the submissions.` }
    ],
    edges: [['user', 'api', 'submit'], ['user', 'push', 'listen'], ['api', 'db', 'save first'], ['db', 'queue', 'outbox', 1], ['queue', 'runner', 'next job', 1], ['runner', 'box', 'start, feed'], ['runner', 'tests', 'get tests'], ['runner', 'result', 'verdict'], ['result', 'db', 'save once'], ['result', 'push', 'notify', 1], ['result', 'board', 'score', 1], ['scaler', 'queue', 'oldest job?'], ['scaler', 'runner', 'start, stop']],
    flows: [
      { n: 'Submit a solution', steps: [['user', 'api', 'The user presses "submit". The code has 2 KB.'], ['api', 'db', 'It is saved with the state "queued", together with an outbox row. Now we may say "received".'], ['db', 'queue', 'The id goes into the queue for practice or contest.'], ['queue', 'runner', 'A runner with a free core takes the job. The queue hides it from the others for two minutes.'], ['runner', 'result', 'With its one-time token, the runner fetches the code of this job. The tests are already on its disk.'], ['runner', 'box', 'A prepared sandbox gets the code, compiles it and runs it with one test input after the other.'], ['runner', 'result', 'The runner compares each output outside the sandbox, stops at the first wrong one, and reports.'], ['result', 'db', 'The verdict is saved, if no other attempt was faster.'], ['result', 'push', 'The push server of this user is told.'], ['push', 'user', '"Wrong answer, test 24 of 50." About two seconds have passed.']] },
      { n: 'A program that never ends', steps: [['runner', 'box', 'The code starts and runs in an endless loop.'], ['box', 'runner', 'At 2 seconds of CPU time, the kernel stops giving it time and the runner is informed. A second clock would stop it after 10 seconds in any case.'], ['runner', 'box', 'The runner kills the whole sandbox and not just the one process, so nothing can stay behind.'], ['runner', 'result', 'It reports "time limit exceeded". To the system, this is an ordinary result.']] },
      { n: 'Contest day', steps: [['scaler', 'runner', '30 minutes before the start, the scaler reads the calendar and starts 94 more machines.'], ['runner', 'tests', 'The new machines load the tests of the contest problems, so that no job has to wait for them.'], ['user', 'api', 'In the last minute, 30,000 submissions arrive.'], ['api', 'db', 'Each is saved with the time of arrival. This time counts for the ranking, not the time of the verdict.'], ['queue', 'runner', 'The contest queue has its own runners. People who practise do not notice the crowd.'], ['scaler', 'queue', 'The scaler watches the age of the oldest job and adds machines if it passes 10 seconds.'], ['result', 'board', 'Verdicts arrive in the ranking within half a minute.']] }
    ]
  },
  deep: [
    { t: 'Isolation: several walls, one behind the other', h: `<p>Each wall may have a hole that nobody knows yet. So we put several behind each other.</p><ol><li><b>A wall around the operating system.</b> Normal containers share the kernel of the machine. A <b>micro virtual machine</b> such as Firecracker gives each program its own small kernel, behind a wall that the processor itself supports. <b>gVisor</b> goes another way: it places its own program between the code and the real kernel and answers the system calls itself.</li><li><b>No network.</b> The sandbox has no network device.</li><li><b>Few system calls.</b> With <b>seccomp</b>, Linux allows only the calls on a list. Sorting numbers does not need the right to mount disks.</li><li><b>No rights.</b> A user without privileges, a read-only file system, and a small temporary folder with a size limit.</li><li><b>Limits on everything.</b> With <b>cgroups</b>, Linux limits the CPU, the memory and the number of processes. We also limit the length of the output.</li><li><b>Used once.</b> After the job, the sandbox is deleted.</li><li><b>Nothing worth stealing.</b> The runner machines are in a separate network and a separate cloud account. They have no database password.</li></ol><p>Compiling is also running someone's input. A few lines of C++ can keep a compiler busy for hours. So the compiler runs in the sandbox too, with limits of its own.</p><p>Then keep the walls up to date. Install security updates within days, and test regularly with a set of harmful sample programs that nothing gets out.</p>` },
    { t: 'A fair stopwatch', h: `<p>If the limit is 2 seconds and the same code needs 1.9 at one time and 2.1 at another, the verdict is a lottery. Where does the difference come from, and what helps?</p><ul><li><b>Measure CPU time, not clock time.</b> CPU time counts only when the program is really working. If the machine is busy with something else, clock time goes on and CPU time stands still. Keep a much longer clock limit as well, for programs that just sleep.</li><li><b>One program for each core.</b> Give a sandbox its own core and do not let Linux move it around. Two programs on one physical core slow each other down.</li><li><b>Steady speed.</b> Modern processors run faster for a short time and then slower. Switch this off on runners. The guide of the well-known sandbox "isolate" gives exactly this advice, along with fixed cores and no swapping.</li><li><b>The same processor type everywhere.</b> In the cloud, ask for one type and not "any with 16 cores".</li><li><b>Compare with a known program.</b> Each machine regularly runs a reference solution. If it is 10% slower than usual, take the machine out.</li><li><b>Generous limits.</b> Set the limit to two or three times the reference solution in each language. The aim is to separate a good method from a bad one, not 1.9 from 2.1 seconds.</li></ul><p>And a second look: if a program fails by less than 10%, run it once more alone and take the better time. This costs little, because it is rare.</p>` },
    { t: 'Judged once, even when machines die', h: `<p>A runner takes job 88 and its machine dies. What happens?</p><p>The queue does not delete a job when it is taken. It <b>hides</b> it, here for two minutes. If the runner confirms, the job is deleted. If not, it appears again, and another runner takes it. So no job is lost. See [[delivery-semantics]].</p><p>The price: a job can be judged twice. Maybe the first runner was only slow and reports later. So the result is saved with a condition, and only the first valid one counts. Judging itself changes nothing in the outside world, so doing it twice costs only some CPU time. The danger would be in the steps <em>after</em> it: points for the ranking or emails must depend on the row that really changed.</p><p><b>Three kinds of failure.</b> Keep them apart:</p><ul><li><b>The user's code failed</b>: wrong answer, too slow, crash. This is a result. Never repeat it automatically.</li><li><b>Our system failed</b>: test file missing, sandbox did not start. Repeat it on another machine and never show it as the user's mistake.</li><li><b>The same job breaks three machines in a row</b>: put it aside, tell the user "internal error", and wake somebody. It could be an attack. A job must not go round for ever and take down the whole fleet.</li></ul>`, code: `-- The result counts only if this submission is not finished yet.\nUPDATE submissions\n   SET status = 'done', result = 'ACCEPTED', cpu_ms = 310\n WHERE id = 88 AND attempt = 1 AND status <> 'done';\n-- 1 row changed: send the verdict and update the ranking.\n-- 0 rows changed: a late or repeated report. Ignore it.` },
    { t: 'From tests to a verdict', h: `<p>The trusted part outside the sandbox leads the game. For each test, it gives the input to the program, reads what comes out, and compares it with the expected answer. <b>The expected answer never goes inside.</b> A program cannot steal what is not there.</p><p><b>Order.</b> First the examples, then small tests, then the large ones. Stop at the first failure. Most wrong solutions fail early, and this saves a lot of computing.</p><p><b>Comparing is not always simple.</b> Ignore spaces at the end. For decimal numbers, allow a tiny difference. If several answers are right, as in "find any path", a small checking program decides. It is written by us, but it reads output from strangers, so run it in a sandbox too.</p><p><b>Starting a language costs time.</b> Java and Python need a moment before the first line runs. If you start anew for each of 50 tests, the start costs more than the tests. A small frame around the user's function can read many inputs in one run. The price: the user's code and the frame share one process, so <b>never trust a "passed" from inside</b>. The frame sends only the answers, and the comparison stays outside.</p><p><b>Clear verdicts.</b> Accepted, wrong answer, time limit, memory limit, runtime error, compile error. People learn from the difference. For a hidden test, show its number and not its content.</p><p><b>Wrong tests.</b> It happens that an author makes a mistake. Give the test set a new version and judge all affected submissions again, with low priority.</p>` },
    { t: 'The last minute of a contest', h: `<p>30,000 submissions in one minute, 3 CPU seconds each. That is 90,000 seconds of work. No design makes this disappear. You can only choose who waits and how long.</p><p><b>Plan for it.</b> Automatic scaling that starts when the queue is long comes too late: a machine needs minutes to start, and the contest is over. But the date is in the calendar. Start machines 30 minutes earlier and warm them up: images loaded, tests on the disk, a pool of sandboxes ready.</p><p><b>Separate.</b> Contests have their own queue and their own runners. If the contest drowns, practice goes on, and the other way round. It is the same idea as the walls inside a ship, see [[circuit-breaker]].</p><p><b>Be fair inside the queue.</b> Each person may have one waiting submission per problem. A new one replaces the old one if that has not started. So one person with a script cannot take a thousand places.</p><p><b>Do less.</b> During the contest, run about ten good tests and give a preliminary verdict. Run all the others after the end. Programming contests have done this for years. It cuts the work in the worst minute to a fraction.</p><p><b>Be honest.</b> Show "position 1,240 in the queue". And count the time of <em>arrival</em> for the ranking. Nobody should lose a place because our machines were busy.</p>` }
  ],
  decisions: [
    { q: `What is the wall around the code?`, options: [{ n: 'Ordinary container', good: 'Starts fast. Every team knows it.', bad: 'Shares the kernel. One kernel bug is enough to get out.' }, { n: 'gVisor', good: 'Much less contact with the real kernel. Works with normal container tools.', bad: 'Programs with many system calls become slower.' }, { n: 'Micro virtual machine', good: 'Own kernel behind a hardware wall. Starts in about an eighth of a second.', bad: 'Needs machines that allow virtualisation. More to operate.' }], pick: 2, why: `The code comes from complete strangers, so I want the strongest wall, and calculation runs at almost full speed in it. A pool of prepared machines hides the start time.`, flip: `If our cloud offered no virtualisation inside its machines, or if we already ran everything on Kubernetes, I would take gVisor. For code from my own colleagues, a container with strict limits is enough.` },
    { q: `How does the user get the result?`, options: [{ n: 'Keep the request open', good: 'Simplest for the browser.', bad: 'Minutes of waiting in a contest. Every restart breaks them.' }, { n: 'Ask every second', good: 'Very robust. No special servers.', bad: 'Up to a second late, with many empty answers in a contest.' }, { n: 'Push', good: 'At once. Can show progress.', bad: 'Long connections to look after.' }], pick: 2, why: `Seeing "23 of 50 passed" makes the waiting feel short. The page still asks on its own if the connection breaks, so we lose nothing.`, flip: `For a first version, I would ask every second. It is a perfectly good solution for a few thousand users, and much less work.` },
    { q: `One sandbox for each submission, or reuse it?`, options: [{ n: 'New for each submission', good: 'Nothing can be left behind for the next person.', bad: 'Start time each time.' }, { n: 'Reuse and clean', good: 'No start time.', bad: 'One forgotten file or process, and people influence each other.' }], pick: 0, why: `"We cleaned it" is hard to prove. "It did not exist before" is easy. The prepared pool takes away the waiting.`, flip: `For the "run" button I could keep one sandbox for the same person for a few minutes, since they can only harm themselves.` },
    { q: `Does the runner write to the database itself?`, options: [{ n: 'Directly', good: 'One part less.', bad: 'The most dangerous machines hold a database password.' }, { n: 'Through a small job service', good: 'A runner can touch only its own job.', bad: 'One more service.' }], pick: 1, why: `Runners are the machines most likely to be broken into. They should own nothing that is worth stealing.`, flip: `I would not change this for convenience. Even in a small version, I would at least use an account that can update one table.` }
  ],
  failures: [
    { if: `A submission escapes from its sandbox.`, then: `It lands on a machine without secrets, in a network that can reach only the queue, the test files and the job service. Unusual behaviour raises an alert. Throw the machine away, replace the fleet with a patched image, and judge again what ran on it.` },
    { if: `30,000 submissions arrive and only half of the machines started.`, then: `The queue grows and nothing breaks. With 750 cores it takes 2 minutes instead of 1. Switch to the short list of tests, show the position in the queue, and remember that the time of arrival counts.` },
    { if: `A runner dies in the middle of a job.`, then: `The job becomes visible again after two minutes. For contests this is long, so the runner sends a sign of life every few seconds, and the waiting time can then be shorter. See [[heartbeats]].` },
    { if: `One program crashes every runner that takes it.`, then: `After three attempts, the job is put aside and reported. Without this limit, one job would travel through the whole fleet and take it down, machine by machine.` },
    { if: `A test file is wrong, and 2,000 correct solutions are refused.`, then: `Correct the test set as a new version and judge those submissions again at low priority. This works because each submission stores its code and the version of the tests.` },
    { if: `The database is down for a minute during the contest.`, then: `We cannot honestly say "received", so the API answers with an error and the browser keeps the code and tries again. Judging goes on for jobs that are already in the queue, and runners send their results again.` }
  ],
  mistakes: [
    { m: `"We run it in Docker, so it is safe."`, fix: `Docker alone is one wall. Name the others: no network, few system calls, limits, no secrets nearby, and a kernel that is not shared.` },
    { m: `Setting only a time limit.`, fix: `A program can also eat memory, start thousands of processes, or write without end. Limit each of them.` },
    { m: `Measuring only the time on the clock.`, fix: `Use CPU time for the verdict, and a longer clock limit against programs that sleep.` },
    { m: `Putting the expected answers in the sandbox.`, fix: `Give the program one input at a time and compare outside.` },
    { m: `Starting new machines when the queue is already long.`, fix: `You know when the contest is. Start before it.` },
    { m: `Repeating a job because the user's program crashed.`, fix: `A crash of their code is a result. Repeat only if our own system failed.` }
  ],
  lld: {
    zoom: `We open the <b>Runner machines</b> box, and inside it the small trusted program that leads each job. The walls themselves (Firecracker, seccomp, cgroups) are configuration, and the deep dive covers them. The runner's code decides the things that make verdicts right and fair: only inputs go into the sandbox, the comparison happens outside, tests run in a fixed order and stop at the first failure, the sandbox is destroyed whatever happens, and "the user's code failed" is kept apart from "our machine failed". The queue, the job service and test storage stay outside behind interfaces.`,
    flow: [
      `A loop takes a job id and its one-time token from the queue and calls <code>JudgeRunner.handle(jobId, token)</code>. The queue hides the job until the runner confirms it.`,
      `<code>JobService.fetch</code> uses the token to get the <code>Submission</code>: code, language, limits, test version and checker name. The token opens this job and nothing else.`,
      `<code>TestStore.load(problemId, version)</code> reads the <code>TestCase</code>s from the local disk. If they are missing, that is <b>our</b> failure: <code>handle</code> throws, the job is not confirmed, and another runner gets it.`,
      `<code>sandboxes.apply(submission)</code> takes a prepared micro VM for that language from the pool and sets the submission's CPU and memory limits. It sits in a try-with-resources block, so it is destroyed even if something throws.`,
      `<code>Sandbox.compile</code> runs the compiler inside the walls. A failure here is <code>COMPILE_ERROR</code>, a normal result.`,
      `For each test, <code>Sandbox.run(input)</code> returns a <code>RunResult</code>. A hit limit or a crash becomes the verdict at once. Otherwise the <code>Checker</code> compares the expected answer, which never entered the sandbox, with the output. The first failure stops the loop.`,
      `Every five tests, <code>JobService.progress</code> sends "25 of 50" for the push channel. At the end, <code>report</code> sends the verdict with the attempt number. The job service saves it only if no other attempt was faster, and the loop confirms the job.`
    ],
    classes: [
      { n: 'JudgeRunner', kind: 'class', role: `Leads one job from code to verdict. Trusted code, outside the sandbox, on a machine with no database password.`, has: ['JobService jobs', 'TestStore tests', 'Function<Submission, Sandbox> sandboxes', 'Map<String, Checker> checkers'], does: ['void handle(String jobId, String token)'] },
      { n: 'Submission', kind: 'record', role: `What the job service hands over for one job. The limits come from the problem, per language.`, has: ['long id', 'int attempt', 'String language', 'String code', 'long problemId', 'int testVersion', 'long cpuLimitMs', 'int memoryLimitMb', 'String checker'] },
      { n: 'TestCase', kind: 'record', role: `One hidden test from the local cache. Only <code>input</code> is ever passed into the sandbox.`, has: ['byte[] input', 'byte[] expected'] },
      { n: 'Sandbox', kind: 'interface', role: `One fresh micro VM with no network, used for one submission and then destroyed. <code>close()</code> kills the whole VM, not one process.`, is: 'AutoCloseable', does: ['RunResult compile(String code)', 'RunResult run(byte[] stdin)', 'void close()'] },
      { n: 'RunResult', kind: 'record', role: `What one run did, measured by the host. <code>failure</code> is null when the program ended normally within its limits.`, has: ['Verdict failure', 'byte[] stdout', 'long cpuMs', 'int memoryMb'] },
      { n: 'Verdict', kind: 'enum', role: `The answers a person sees. Each one is a result of their code; our own failures never appear here.`, has: ['ACCEPTED, WRONG_ANSWER, TIME_LIMIT, MEMORY_LIMIT, RUNTIME_ERROR, OUTPUT_LIMIT, COMPILE_ERROR'] },
      { n: 'Checker', kind: 'interface', role: `Decides if an output is right. Exact words for most problems, a tolerance for decimals, a custom program for "find any path".`, does: ['boolean accepts(byte[] expected, byte[] actual)', 'static Checker tokens()', 'static Checker numbers(double eps)'] },
      { n: 'JobService', kind: 'interface', role: `The only door to the rest of the system, over HTTPS with the job token. Saves the verdict once, whatever the order of reports.`, does: ['Submission fetch(String jobId, String token)', 'void progress(String jobId, String token, int passed, int total)', 'void report(String jobId, String token, int attempt, Verdict verdict, int failedTest, long cpuMs, int memoryMb)'] },
      { n: 'TestStore', kind: 'interface', role: `Test sets on the runner's disk, filled from object storage. A version never changes, so no cache check is needed.`, does: ['List<TestCase> load(long problemId, int version)'] }
    ],
    patterns: [
      { p: '[[behavioural-patterns|Strategy]]', where: 'Checker, chosen by name per problem', why: `"Compare words", "compare numbers with a tolerance" and "run the author's checker" are different rules for the same question. A new problem type adds a checker; <code>JudgeRunner</code> does not change.` },
      { p: '[[error-handling|Try-with-resources]] for a dangerous resource', where: 'Sandbox is AutoCloseable', why: `"Used once, then deleted" from the deep dive must hold on every path: compile error, wrong answer, timeout, and an exception from our own code. The language guarantees <code>close()</code> runs.` },
      { p: '[[testable-code|Dependency injection]]', where: 'JobService, TestStore and the sandbox factory', why: `Tests run the runner with a fake sandbox that returns scripted results. Verdict rules can be checked in milliseconds, without a single VM.` }
    ],
    code: { lang: 'Java 21', src: `public final class JudgeRunner {
  private static final int PROGRESS_EVERY = 5;
  private final JobService jobs;
  private final TestStore tests;
  private final Function<Submission, Sandbox> sandboxes;   // a prepared, never-used VM with this job's limits
  private final Map<String, Checker> checkers;             // "tokens", "numbers-1e-6", ...

  public JudgeRunner(JobService jobs, TestStore tests, Function<Submission, Sandbox> sandboxes,
                     Map<String, Checker> checkers) {
    this.jobs = jobs; this.tests = tests; this.sandboxes = sandboxes; this.checkers = Map.copyOf(checkers);
  }

  /** Returns when a verdict was reported. Throws if OUR side failed: the job is not confirmed and goes elsewhere. */
  public void handle(String jobId, String token) {
    Submission s = jobs.fetch(jobId, token);               // the token opens this one job only
    List<TestCase> cases = tests.load(s.problemId(), s.testVersion());
    Checker checker = Objects.requireNonNull(checkers.get(s.checker()), "unknown checker");
    Verdict verdict = Verdict.ACCEPTED;
    int failedTest = 0, maxMemoryMb = 0;
    long maxCpuMs = 0;

    try (Sandbox box = sandboxes.apply(s)) {               // destroyed on every path out of this block
      RunResult compiled = box.compile(s.code());          // compilers run untrusted input too
      if (compiled.failure() != null) {
        jobs.report(jobId, token, s.attempt(), Verdict.COMPILE_ERROR, 0, 0, 0);
        return;
      }
      for (int i = 0; i < cases.size(); i++) {             // examples, then small, then large tests
        TestCase t = cases.get(i);
        RunResult r = box.run(t.input());                  // only the INPUT goes inside
        maxCpuMs = Math.max(maxCpuMs, r.cpuMs());
        maxMemoryMb = Math.max(maxMemoryMb, r.memoryMb());
        if (r.failure() != null) { verdict = r.failure(); failedTest = i + 1; break; }
        if (!checker.accepts(t.expected(), r.stdout())) {  // compared OUTSIDE the sandbox
          verdict = Verdict.WRONG_ANSWER; failedTest = i + 1; break;
        }
        if ((i + 1) % PROGRESS_EVERY == 0) jobs.progress(jobId, token, i + 1, cases.size());
      }
    }
    jobs.report(jobId, token, s.attempt(), verdict, failedTest, maxCpuMs, maxMemoryMb);
  }
}

@FunctionalInterface
public interface Checker {
  boolean accepts(byte[] expected, byte[] actual);

  /** Same words in the same order. Spaces and line endings do not matter. */
  static Checker tokens() {
    return (e, a) -> Arrays.equals(words(e), words(a));
  }

  /** Words must match, except numbers, which may differ by eps (relative for large values). */
  static Checker numbers(double eps) {
    return (e, a) -> {
      String[] x = words(e), y = words(a);
      if (x.length != y.length) return false;
      for (int i = 0; i < x.length; i++) {
        if (x[i].equals(y[i])) continue;
        try {
          double p = Double.parseDouble(x[i]), q = Double.parseDouble(y[i]);
          if (!(Math.abs(p - q) <= eps * Math.max(1.0, Math.abs(p)))) return false;  // "NaN" fails too
        } catch (NumberFormatException notANumber) {
          return false;
        }
      }
      return true;
    };
  }

  private static String[] words(byte[] bytes) {
    String s = new String(bytes, StandardCharsets.UTF_8).strip();
    return s.isEmpty() ? new String[0] : s.split("\\\\s+");
  }
}` },
    conc: `<p>A runner machine with 16 cores runs 16 jobs at once, one per reserved core, each in its own thread calling <code>handle</code>. They share the <code>JudgeRunner</code>, whose fields are <code>final</code> and whose checker map is an immutable copy; the checkers are stateless lambdas. Everything else, the submission, the tests and the counters, is local to one call. <code>TestStore</code> is read by many threads and must load a missing test set once, for example with <code>computeIfAbsent</code> on a <code>ConcurrentHashMap</code> of futures.</p><p>Between machines, nothing is shared on purpose. The queue may give the same job to two runners if one was slow. Both judge, which costs only CPU, and both report. The job service saves with <code>WHERE id = ? AND attempt = ? AND status &lt;&gt; 'done'</code>, so only the first report changes a row and only that one updates the ranking. The per-core rule is part of fairness, not only of safety: two sandboxes on one physical core would slow each other's stopwatch.</p>`,
    extend: `<p>New problem types arrive as new checkers: "any valid path" is a checker that runs the author's program, itself in a sandbox. The SQL twist adds a sandbox factory that prepares a VM plus a database, and a checker that compares database state. <code>JudgeRunner</code> stays closed for modification and open for extension through these two seams, the Open-Closed idea in [[solid]].</p><p>Two features we left out on purpose: running a near-limit timeout a second time alone, and the short test list during contests. Both are a few lines in <code>handle</code>, driven by a flag on the <code>Submission</code>. We kept them out of this version so the main loop stays readable for a security review.</p>`,
    test: `<p>Unit tests use a fake sandbox that returns scripted <code>RunResult</code>s and records whether <code>close()</code> was called. One behaviour per test: a compile failure reports <code>COMPILE_ERROR</code> and closes the sandbox; a timeout on test 24 reports test 24 and runs no test 25; a wrong answer stops the loop; all passing gives <code>ACCEPTED</code> with the largest CPU time; a missing test set throws and reports nothing; <code>close()</code> runs even when the fake throws.</p><p>Checker tests: trailing spaces are accepted, "1.0000001" matches "1.0" with 1e-6, "NaN" never matches. Integration tests run real sandboxes against a set of hostile programs (fork bomb, endless loop, huge output, network call) and assert each gets its verdict and that the host is unharmed.</p>`
  },
  twists: [
    { q: `Now one hiring contest has 1 million people, and 600,000 submit in the last minute.`, a: `Go back to <b>Size</b>. That is 10,000 submissions a second and about 30,000 busy cores, roughly 1,900 machines, for minutes. Cloud accounts have limits on how many machines you may start, so ask for them weeks before, and start the fleet an hour early. The short list of tests during the contest stops being an option and becomes the plan, with the full run after the end. Saving 10,000 rows a second is still fine for the database, but keep the code in object storage and only the id in the row. Arrival time for the ranking, separate queues and the sandbox walls stay.` },
    { q: `Now there are machine learning problems: each submission needs a GPU for up to 10 minutes.`, a: `Go back to <b>Size</b> and <b>Go deep</b>. One job now holds an expensive card for minutes, so the queue is no longer a short wait but a schedule. Give each person a quota per day and show an honest start time. The sandbox changes too: sharing a GPU between strangers is hard to make safe, so each job gets a whole machine, which is wiped and rebuilt after use. The fair stopwatch now needs the same GPU model everywhere, and limits much wider than 2 to 3 times. Test data is large, so it is cached on each machine. Saving first, the job service and "no network" stay.` },
    { q: `Now there are SQL and web API problems, where the code must talk to a database during the test.`, a: `Go back to <b>Ask</b>, where we said no network. That rule bends but does not break. Each job gets a tiny private network that contains only the sandbox and a fresh database or fake API, started from a prepared image for that problem. Nothing in it can reach the internet or our own systems, and both parts are thrown away after the job. Preparing two machines per job doubles the start time, so the pool now keeps ready pairs. Checking becomes "compare the database state" as well as the output, still done outside. Limits, the queue and saving each result once stay.` }
  ],
  pitch: `The API saves each submission and answers "received" at once. An outbox puts the id in a queue, with separate queues for contests, practice and test runs. Runner machines in a closed network take the jobs. For each one, they start a fresh micro virtual machine without network or secrets, with limits for CPU, memory, processes and output. The expected answers stay outside, and a trusted program compares the output. We measure CPU time on a reserved core, so the same code gets the same verdict. Runners report through one small service, and the result is saved only once, so a job that runs twice does no harm. The verdict is pushed to the browser. A normal day needs about 70 cores and the last contest minute 1,500, so we start machines before the contest and let the queue take the rest. The biggest risk is an escape, so there are several walls, and nothing worth stealing behind them.`,
  asks: [
    { q: `Is a container not enough?`, a: `For code from my own team, yes. For strangers I want a second wall, since all containers on a machine share its kernel. A micro virtual machine has its own. It starts in about an eighth of a second, and with a prepared pool nobody notices even that.` },
    { q: `How do you stop a program that creates endless new processes?`, a: `The kernel limits the number of processes for the group, for example to 64, and the memory too. New ones simply fail to start. At the end I kill the whole sandbox and not single processes. So the damage stays inside one core and one job.` },
    { q: `Why does Python get a longer limit than C++?`, a: `Because we want to test the method and not the language. The same good algorithm may need many times longer in Python. I measure a reference solution in each language and set the limit to two or three times its time. If nobody can solve it in Python in a fair time, we should say so on the page.` },
    { q: `How do you keep the hidden tests secret?`, a: `The expected answers never enter the sandbox, there is no network, and for a hidden test we show only its number. A user can still learn something, for example by crashing on purpose for certain inputs. I accept that for practice. I limit how often one can submit, and in contests I use fresh problems.` },
    { q: `Could you use serverless functions instead of your own runners?`, a: `For a small site, yes, and it would be a good start: isolation and scaling are included. I would check three things: steady timing, the time for the first start, and the limit on how many run at once, because that is exactly what we need on contest day. With constant load, own machines become cheaper.` },
    { q: `What do you watch?`, a: `The age of the oldest job in each queue, the time from submit to verdict, the share of internal errors, and the time of the reference solution on each machine. For safety: any attempt to open a network connection, and system calls that were refused. Single ones are normal, many from one account are not.` },
    { q: `How do you update a compiler without changing old results?`, a: `The image of each language has a version, and each submission stores which one it used. I judge a sample of old accepted solutions with the new image and compare. If the results agree, I switch new submissions to it. During a contest, I change nothing.` }
  ],
  quiz: [
    { q: `Which single rule prevents the most harm from unknown code?`, o: ['A short time limit', 'No network in the sandbox', 'A fast compiler', 'A login for users'], a: 1, why: `Without a network, code cannot send data out, attack others or fetch answers. The other walls are still necessary, but this one removes whole groups of problems.` },
    { q: `A program sleeps for an hour and uses no CPU. What ends it?`, o: ['The CPU time limit', 'The memory limit', 'The queue', 'The longer limit on clock time'], a: 3, why: `Sleeping costs no CPU time, so that limit is never reached. You need both: CPU time for fairness, clock time as a safety net.` },
    { q: `A user's program crashes with an error. What should the system do with the job?`, o: ['Report "runtime error" as the final result', 'Try again on another machine', 'Put it aside as dangerous', 'Wake the team'], a: 0, why: `The system worked well: it found that the program is wrong. Repeating is right only if our own part failed.` },
    { q: `The contest ends at 20:00. When should additional machines start?`, o: ['When the queue gets long', 'At 20:00', 'Well before, according to the calendar', 'Never, the queue is enough'], a: 2, why: `Machines need minutes to start, and the rush lasts only minutes. A known date lets you act before it.` },
    { q: `Two runners both report a result for submission 88. What keeps the ranking correct?`, o: ['The queue never gives out a job twice', 'The update works only if the submission is not done yet', 'The newer result always wins', 'The user chooses one'], a: 1, why: `Queues do deliver twice now and then. The condition makes the first report count, and the ranking changes only if a row changed.` },
    { q: `Why do runner machines have no database password?`, o: ['They are the most likely to be broken into', 'The database is too slow', 'To save connections', 'It is not supported'], a: 0, why: `They run strangers' code. If one falls, the attacker should find nothing that leads further.` }
  ],
  recap: [`Assume that each wall has a hole. Put several behind each other, and nothing valuable behind the last.`, `Limit every resource that a stranger can use: time, memory, processes, disk and output.`, `If work takes seconds, accept it, save it, queue it and push the result.`, `A queue turns "we are overloaded" into "please wait". Show people how long.`, `Scale before a spike that you can see in the calendar.`, `Separate the user's failure from your own. Only your own is worth repeating.`, `To be fair, measure what the program used and not how long the clock ran.`],
  sources: [
    { t: 'Hello Interview: Design LeetCode', u: 'https://www.hellointerview.com/learn/system-design/problem-breakdowns/leetcode' },
    { t: 'gVisor: security model', u: 'https://gvisor.dev/docs/architecture_guide/security/' },
    { t: 'Firecracker: micro virtual machines', u: 'https://firecracker-microvm.github.io/' },
    { t: 'isolate: manual of a contest sandbox (limits and timing)', u: 'https://www.ucw.cz/isolate/isolate.1.html' },
    { t: 'Docker documentation: seccomp profiles', u: 'https://docs.docker.com/engine/security/seccomp/' },
    { t: 'Olympiads in Informatics: a new contest sandbox (paper)', u: 'https://ioinformatics.org/journal/INFOL094.pdf' }
  ]
});
