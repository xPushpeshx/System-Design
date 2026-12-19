SD.q({
  id: 'job-scheduler',
  story: `Think of a hospital where medicine must be given at fixed times. A wall of small drawers is labelled by the minute: 14:00, 14:01, 14:02. When the clock reaches 14:00, a nurse opens only that drawer, takes a card, writes her name on it and goes. If she does not report back, another nurse gets the card. And because it is dangerous to give a medicine twice, the patient's chart is checked before every dose. A job scheduler needs the same three things: drawers by time, names on cards, and a chart.`,
  core: `Finding the jobs that are due <b>now</b>, among hundreds of millions that are not, is the first problem. The second is harder: running each job <b>once</b>, when machines crash in the middle, freeze for a minute, or wake up and believe that they are still in charge. "Exactly once" cannot be had for free. You build it from at least once, plus a check that makes the second time harmless.`,
  clarify: [
    { q: `What kinds of jobs are there?`, a: `One-time jobs ("send this reminder on Friday at 9:00") and repeating jobs ("every night at 2:00").`, why: `Repeating jobs can be treated as a rule that creates one-time runs. Then the rest of the system only knows runs.` },
    { q: `How many, and how punctual?`, a: `50 million runs a day. They should start within 5 seconds of their time.`, why: `A few seconds of slack means we can ask the database once a second. If you needed milliseconds, you would need timers in memory.` },
    { q: `If something breaks, is it worse to skip a run or to do it twice?`, a: `It depends on the job. By default: never skip, and the job must tolerate a second run.`, why: `A crash at the wrong moment forces this choice. A missed clean-up is harmless. A missed salary payment is not, and neither is a double one.` },
    { q: `How long do jobs run?`, a: `Usually 5 seconds, sometimes two hours.`, why: `We cannot use one fixed time limit to decide that a worker is dead. Workers must report that they are alive.` },
    { q: `The system was down from 1:00 to 4:00. What should happen to the runs of that time?`, a: `The owner decides for each job: run once now, run all of them, or skip.`, why: `This is called the misfire policy. Nobody thinks about it until the first long outage, so make it a required field.` },
    { q: `May a job start while its previous run is still going?`, a: `By default no.`, why: `A job that runs every minute and takes two minutes would otherwise pile up until the machines are full.` }
  ],
  fr: [`Create, change and cancel jobs, for one time or repeating by a cron rule with a time zone.`, `Start each run close to its planned time.`, `Try again after a failure, with growing pauses and a maximum.`, `Notice dead workers and give their runs to others.`, `Show the history: when it ran, how long it took, and what failed.`],
  out: [`Chains of jobs, where B starts after A (that is a workflow engine)`, `The code of the jobs themselves`, `Accuracy below one second`, `Starting and stopping machines`],
  nfr: [
    { k: 'Punctuality', v: '99% of runs start within 5 seconds of their time, outside big spikes', why: 'A reminder one minute late is annoying. An hour late is useless.' },
    { k: 'No lost runs', v: 'An accepted job is always started, or someone is told', why: 'A job that silently did not run is found out weeks later, usually by a customer.' },
    { k: 'Double effects', v: 'A second attempt may happen. A second effect may not', why: 'This tells us where to put the protection: at the place where the result is stored.' },
    { k: 'Availability', v: '99.95%', why: 'A short failure only causes delays, because the jobs are stored safely.' }
  ],
  est: {
    inputs: [
      { k: 'jobs', l: 'Runs per day', v: 5e7, min: 1000, max: 1e10 },
      { k: 'share', l: 'Share of runs planned for the busiest minute', v: 1, min: 0.1, max: 20, u: '%' },
      { k: 'spread', l: 'Minutes in which that spike may start', v: 5, min: 1, max: 60 },
      { k: 'dur', l: 'Average run time', v: 5, min: 0.1, max: 3600, u: 's' },
      { k: 'bytes', l: 'Bytes stored per run', v: 500, min: 100, max: 10000, u: 'B' },
      { k: 'days', l: 'Days of history', v: 30, min: 1, max: 365 }
    ],
    rows: [
      { l: 'Runs started per second, average', f: v => v.jobs / 86400, n: 'A day has 86,400 seconds.' },
      { l: 'Runs due in the busiest minute', f: v => v.jobs * v.share / 100, n: 'People love 00:00 and 09:00, so the work is never even.' },
      { l: 'Runs started per second in that spike', f: v => v.jobs * v.share / 100 / (v.spread * 60), n: 'After spreading the start over the allowed minutes.' },
      { l: 'Jobs running at once, average', f: v => v.jobs / 86400 * v.dur, n: 'Rate times duration gives the number of worker slots.' },
      { l: 'Jobs running at once, in the spike', f: v => v.jobs * v.share / 100 / (v.spread * 60) * v.dur, n: 'This decides how many workers you need. Change the allowed minutes and watch it.' },
      { l: 'Database writes per second, average', f: v => v.jobs / 86400 * 4, n: 'Create, queue, claim and finish. Heartbeats of long jobs come on top.' },
      { l: 'Storage for the history', f: v => v.jobs * v.days * v.bytes, u: 'B', n: 'Delete old days as whole partitions, not row by row.' }
    ],
    so: `At the default numbers we start about 580 runs a second on average, and about 1,700 a second in the spike. That spike needs about 8,300 slots, if it may spread over five minutes. If everything had to start within one minute, it would be about 42,000. <b>The cheapest way to save machines is to ask whether the job really must run at exactly midnight.</b> The database has about 2,300 writes a second, which one good server can do.`
  },
  api: [
    { sig: `POST /v1/jobs\n{ "type": "send-reminder", "runAt": "2027-06-04T09:00:00Z",\n  "payload": { "user": 42 }, "dedupeKey": "reminder-42-june" }\n-> 201 { "runId": "r-881" }`, d: `A one-time job. <code>dedupeKey</code> makes a repeated request safe: the same key returns the same run and does not create a second one.` },
    { sig: `PUT /v1/schedules/nightly-invoices\n{ "cron": "0 2 * * *", "timeZone": "Europe/Berlin",\n  "ifMissed": "run_once", "ifStillRunning": "skip", "maxAttempts": 5 }\n-> 200 { "nextRun": "2027-06-05T00:00:00Z" }`, d: `A repeating job. The answer shows the next time in UTC, so that the owner can see whether the rule was understood correctly.` },
    { sig: `claim(runId, worker)  -> { attempt: 3, leaseUntil }   or "not yours"\nheartbeat(runId, attempt)  -> { leaseUntil }          or "stop"\nfinish(runId, attempt, result) -> ok                   or "too late"`, d: `Used by workers. Every call carries the attempt number. An old attempt is refused, whatever it wants.` },
    { sig: `GET /v1/schedules/nightly-invoices/runs?limit=20`, d: `The history. This is the page that people open when something went wrong at night.` }
  ],
  data: [
    { t: 'schedules', store: 'PostgreSQL', cols: [['id', 'text, primary key'], ['cron, time_zone', 'text', 'Keep the rule as the person meant it'], ['next_run_at', 'timestamp, UTC'], ['if_missed', 'text', 'skip, run_once or run_all'], ['if_still_running', 'text', 'skip or allow'], ['enabled', 'boolean']], why: `The rule is stored in local time with a zone. The next run is stored in UTC. You need both, because the distance between them changes twice a year.` },
    { t: 'runs', store: 'PostgreSQL, one partition per day', cols: [['bucket', 'timestamp', 'run_at, rounded down to the minute'], ['shard', '0 to 63', 'From a hash of the id'], ['run_at', 'timestamp'], ['run_id', 'bigint'], ['status', 'waiting, queued, running, done, failed'], ['attempt', 'int', 'Goes up with each claim'], ['lease_until', 'timestamp, null'], ['schedule_id, scheduled_for', 'unique together', 'One planned time gives one run']], why: `The question "what is due in shard 17 now?" reads one small drawer, whether the table holds a thousand rows or a billion.` },
    { t: 'shard_owners', store: 'etcd, or a small table', cols: [['shard', '0 to 63'], ['dispatcher', 'text'], ['lease_until', 'timestamp']], why: `It spreads the work over the dispatchers. If two of them believe they own a shard for a moment, nothing bad happens, because the claim is checked again.` }
  ],
  evolve: [
    { n: 'cron on one server', how: `A line in the crontab file starts a script at 2:00. It is fifty years old and good enough for many small systems.`, breaks: `The server is down at 2:00, and nothing runs and nobody knows. If you copy the crontab to a second server for safety, everything runs twice.` },
    { n: 'A table with jobs, and one program that asks every second', how: `<code>SELECT ... WHERE run_at &lt;= now() AND status = 'waiting'</code>. Run the rows, then mark them as done.`, breaks: `A job of two hours blocks the loop. And this program is again a single point of failure.` },
    { n: 'Several workers that take rows with a lease', how: `Each worker claims a row: "mine until 14:00:30". It renews that while it works. If it dies, the time runs out and another worker takes the row. See [[distributed-locks]].`, breaks: `Hundreds of workers ask the same table every second, and all want the same first rows. The database spends its time on questions and not on work.` },
    { n: 'Separate finding from doing', how: `A few dispatchers look for due runs and put them in a [[message-queues|queue]]. Workers wait at the queue and touch the table only to claim and to finish. The table is cut into drawers by minute and shard, and each dispatcher has its own shards.`, breaks: `A worker freezes, loses its lease, wakes up and writes its result over the result of the new worker.` },
    { n: 'Number the attempts', how: `Each claim raises the attempt number. The result is accepted only from the newest attempt, and other systems receive the run id, so that they can ignore repeats.`, breaks: `Good for tens of millions of runs a day. Beyond that, move the runs to a store that is split over many machines. The drawers already have the right shape for it.` }
  ],
  diagram: {
    nodes: [
      { id: 'team', l: 'Team or service', kind: 'client', c: 0, r: 1, d: `Creates jobs, and looks at the history when something is missing.`, x: `Jobs that already exist are not affected.` },
      { id: 'api', l: 'Scheduler API', kind: 'service', c: 1, r: 1, d: `Checks the rule and the time zone, calculates the first run, and saves everything.`, x: `Other copies answer. If all are down, existing jobs still run, but nobody can create new ones.` },
      { id: 'db', l: 'Runs and\nschedules', kind: 'db', c: 2, r: 1, d: `The source of truth. Every change of state of a run is one careful update here.`, x: `Nothing new starts until the standby takes over, within about a minute. Then overdue runs start late, but they are not lost.` },
      { id: 'disp', l: 'Dispatchers', kind: 'worker', c: 2, r: 0, d: `Each looks once a second into its own shards, finds runs that are due and puts them in the queue. It also creates the next run of repeating jobs.`, x: `Its shards go to another dispatcher after about 15 seconds. The runs in them start a bit late.` },
      { id: 'coord', l: 'Lease store\n(etcd)', kind: 'db', c: 1, r: 0, d: `Remembers which dispatcher looks after which shard. It runs on three machines that agree by majority.`, x: `Dispatchers keep their last shards and continue. Double work is possible and harmless, because of the claim.` },
      { id: 'q', l: 'Ready queues,\nby priority', kind: 'queue', c: 3, r: 0, d: `Holds run ids that should start now. A spike at midnight waits here and not in the database.`, x: `Runs stay marked as "queued". The watcher sees them waiting too long and sends them again.` },
      { id: 'w', l: 'Workers', kind: 'worker', c: 4, r: 1, d: `Takes an id, claims the run, does the work, and reports every 10 seconds that it is alive.`, x: `Its lease ends after 30 seconds without a report. The run is given to another worker, with a higher attempt number.` },
      { id: 'st', l: 'Claim and\nheartbeat service', kind: 'service', c: 3, r: 1, d: `The only way for workers to change a run. It refuses every call with an old attempt number.`, x: `Other copies answer. If all are down for more than 30 seconds, workers stop themselves, since they can no longer prove that the job is theirs.` },
      { id: 'out', l: 'The system that\nthe job changes', kind: 'external', c: 4, r: 2, d: `For example a payment or email service. It gets the run id as an idempotency key.`, x: `The run fails and is tried again later, with growing pauses.` },
      { id: 'watch', l: 'Watcher', kind: 'worker', c: 2, r: 2, d: `Every few seconds it looks for leases that have ended and for runs that wait in the queue too long. It sets them back to "waiting".`, x: `Runs of dead workers hang until it is back. Run two of them. They do not disturb each other.` },
      { id: 'fail', l: 'Failed runs\nand alerts', kind: 'queue', c: 3, r: 2, d: `After the last attempt, the run is kept here and its owner is told. The owner also hears if a job did not start on time.`, x: `Runs still work, but failures stay silent. So watch this part from outside.` }
    ],
    edges: [['team', 'api', 'create'], ['api', 'db', 'save'], ['disp', 'db', 'what is due?'], ['coord', 'disp', 'your shards'], ['disp', 'q', 'run ids', 1], ['q', 'w', 'take', 1], ['w', 'st', 'claim, alive'], ['st', 'db', 'safe update'], ['w', 'out', 'do the work'], ['watch', 'db', 'lease ended?', 1], ['st', 'fail', 'gave up', 1]],
    flows: [
      { n: 'A job runs on time', steps: [['team', 'api', 'On Monday, a service asks for a reminder on Friday at 9:00.'], ['api', 'db', 'The run goes into the drawer "Friday 09:00", shard 17, with the status waiting.'], ['disp', 'db', 'On Friday at 9:00:01, the dispatcher of shard 17 opens this drawer and finds it.'], ['disp', 'q', 'It puts the run id in the queue and marks the run as queued.'], ['q', 'w', 'A free worker takes the id.'], ['w', 'st', 'It claims the run and gets attempt 1 and a lease of 30 seconds.'], ['w', 'out', 'It sends the reminder, with the run id as the idempotency key.'], ['w', 'st', 'It reports the end. The status is now done.']] },
      { n: 'A worker freezes', steps: [['w', 'st', 'Worker A has attempt 1. Then it freezes for a minute and stops reporting.'], ['watch', 'db', 'After 30 seconds the lease has ended. The watcher sets the run back to waiting.'], ['disp', 'q', 'A dispatcher puts it in the queue again.'], ['w', 'st', 'Worker B claims it and gets attempt 2. It finishes the job.'], ['w', 'st', 'Worker A wakes up and reports "done, attempt 1". The answer is "too late". Nothing is overwritten.']] },
      { n: 'A repeating job', steps: [['disp', 'db', 'The dispatcher sees that "nightly-invoices" is due at 2:00.'], ['disp', 'db', 'In one transaction, it creates the run for tonight and calculates the next time, tomorrow at 2:00.'], ['disp', 'db', 'A second dispatcher tries the same. The unique key on job and planned time refuses it.'], ['disp', 'q', 'The run goes into the queue like any other.']] }
    ]
  },
  deep: [
    { t: 'Drawers by time: finding what is due', h: `<p>The table holds hundreds of millions of runs. Once a second you ask for the few hundred that are due. You never want to look at the rest.</p><p>So each run is stored under a <b>bucket</b>, its time rounded to the minute, and a <b>shard</b>, a number from 0 to 63. Why the shard? Without it, all 500,000 runs of midnight are in a single drawer. In a store that is split over machines, one machine would do all the work while the others sleep. See [[sharding]]. With 64 shards, it is about 8,000 runs per drawer.</p><p>A detail that many designs forget: do not only open the drawer of <em>this</em> minute. If the dispatcher was down for ten minutes, ten old drawers still have runs in them. So each shard remembers its oldest drawer that is not empty and starts there.</p><p>In PostgreSQL, the same effect comes from an index on <code>(shard, run_at)</code> that contains only waiting runs. The index stays small, because finished runs leave it.</p><p><code>SKIP LOCKED</code> lets two dispatchers work on the same shard without waiting for each other: each takes the rows that the other has not locked.</p>`, code: `CREATE INDEX due ON runs (shard, run_at) WHERE status = 'waiting';

-- once a second, for each shard that I own
BEGIN;
SELECT run_id FROM runs
 WHERE shard = 17 AND status = 'waiting' AND run_at <= now()
 ORDER BY run_at
 LIMIT 500
 FOR UPDATE SKIP LOCKED;
-- send these ids to the queue, then:
UPDATE runs SET status = 'queued', queued_at = now()
 WHERE run_id = ANY(:ids);
COMMIT;` },
    { t: 'Leases: "mine until 14:00:30"', h: `<p>A normal lock is dangerous here. If the owner dies, the lock stays closed for ever. A <b>lease</b> is a lock with an end time. The worker extends it every 10 seconds. If it stops, the lease ends by itself after 30 seconds.</p><p>How long should it be? Short leases find dead workers quickly, but a short network problem then takes jobs away from healthy ones. A good rule is three missed reports. Dropbox describes the same idea for its task system: the worker process stops itself after three failed heartbeats, before anyone else can get the job.</p><p>That last part deserves attention. <b>A worker that cannot renew its lease must stop working.</b> It can no longer know whether the job is still its own.</p><p>Who decides that the time is over? Only one clock: the database's <code>now()</code>. If every worker used its own clock, one that is 40 seconds ahead would steal jobs from healthy workers. See [[clocks]].</p><p>Still, a lease is not a guarantee. A program can freeze right after checking "is it still mine? yes" and do the work a minute later. This is why the next section exists. See [[distributed-locks]].</p>` },
    { t: 'Attempt numbers: stopping a worker that is too late', h: `<p>Follow the events. Worker A claims run 881, then its machine freezes for a minute. The lease ends, and B claims the run and finishes it. A wakes up. It does not know that time has passed, and continues as if nothing had happened.</p><p>The cure is a number that only goes up, called a <b>fencing token</b>. Each claim adds one to <code>attempt</code>. Every later write must show its number, and an old one is refused. A has 1, the table says 2, so A changes nothing.</p><p>This protects <em>our</em> table. What about a system outside, such as a bank? Two tools help, and they are often confused:</p><ul><li>The <b>idempotency key</b> is the run id. It is <em>the same</em> for every attempt. It tells the bank: "if you have seen this already, do not do it again".</li><li>The <b>fencing token</b> is the attempt number. It is <em>different</em> each time. It tells a storage system: "ignore everyone with a smaller number".</li></ul><p>Use the first for actions such as paying or sending. Use the second for overwriting, such as writing a report file. If the other system supports neither, a double effect is possible in rare cases. Tell the owner of the job.</p>`, code: `-- claim: only one worker can win
UPDATE runs
   SET status = 'running', attempt = attempt + 1,
       lease_until = now() + interval '30 seconds'
 WHERE run_id = 881 AND status = 'queued'
RETURNING attempt;                       -- for example 2

-- finish: only the newest attempt is accepted
UPDATE runs SET status = 'done', lease_until = NULL
 WHERE run_id = 881 AND status = 'running' AND attempt = 2;
-- 0 rows changed means: you are too late, throw your result away` },
    { t: 'Cron rules, time zones and missed runs', h: `<p>"Every day at 2:30 in Berlin" sounds exact. Twice a year it is not. In spring, the clock jumps from 2:00 to 3:00, so 2:30 does not exist that day. In autumn, 2:30 happens twice. If you store the rule as "every 24 hours", it drifts by an hour. If you calculate it in UTC only, people complain every March.</p><p>So keep the rule with its zone and calculate the next run in UTC, one at a time, after each run. Decide and write down what happens on the strange days, for example "run at 3:00 in spring and once in autumn". For jobs that must never be missed, recommend UTC, or a time that is not between 1:00 and 3:00.</p><p>Then there are <b>misfires</b>: the system was down at the planned time. A job that runs every minute and missed three hours has 180 open runs. The choices are:</p><ul><li><b>Skip</b>: wait for the next time. Right for cleaning up.</li><li><b>Run once</b>: right for "send the latest report". A good default.</li><li><b>Run all</b>: right for "calculate the bill of each hour", where each one is different work.</li></ul><p>Google's book on reliability says that its cron service prefers to skip a run rather than risk doing it twice, because a skipped run is easier to repair. Kubernetes openly warns that a job may start twice or not at all, and asks you to write jobs that tolerate it.</p>` },
    { t: 'The midnight spike', h: `<p>People write "0 0 * * *" without thinking. At midnight, 500,000 jobs are due, and at 00:07 nothing happens. Worse, all of them call the same three systems in the same second.</p><p>Tools, in order of cost:</p><ol><li><b>Spread.</b> If the owner allows it, add a fixed delay from a hash of the job's name, between 0 and 5 minutes. It is fixed, so the job runs every night at the same time, for example at 00:03:12. This needs no machines at all.</li><li><b>Priorities.</b> A password email goes to the fast queue, with its own workers. A clean-up goes to the slow one. Without separate workers, 500,000 clean-ups stand in front of the password email.</li><li><b>Limits per job type.</b> "At most 200 invoice jobs at once", because the invoice database cannot do more. See [[backpressure]].</li><li><b>More workers shortly before the time.</b> We know the future: the drawers show at 23:50 how much will be due. Few systems have such a gift. Start machines before the rush and not after it.</li></ol><p>Retries make it worse. If the mail server fails at midnight, 100,000 jobs try again after exactly one minute. Add a random part to every pause. See [[retries]].</p>` }
  ],
  decisions: [
    { q: `How do due runs reach the workers?`, options: [{ n: 'Workers ask the table', good: 'One part less. Simple and correct.', bad: 'Hundreds of workers put load on the database.' }, { n: 'Dispatchers fill a queue', good: 'A spike waits in the queue. Workers start at once.', bad: 'More parts, and a run can be in the queue twice.' }], pick: 1, why: `We need thousands of slots. If each asked the table every second, the questions alone would be more load than the work.`, flip: `Below about 100 jobs a second, let workers ask the table with <code>SKIP LOCKED</code>. Many companies never need more.` },
    { q: `Skip or run twice, when we are not sure?`, options: [{ n: 'Run again', good: 'Nothing is lost.', bad: 'Every job must tolerate a second run.' }, { n: 'Skip', good: 'No double effects.', bad: 'Someone has to notice and repair it.' }], pick: 0, why: `With the run id as an idempotency key, a second run is harmless for most jobs. A lost run is silent, and that is worse.`, flip: `For a newsletter to a million people through a system without idempotency keys, skip and call a person.` },
    { q: `How do we share the dispatcher's work?`, options: [{ n: 'One active leader', good: 'Easy to understand.', bad: 'One machine does it all, and a failover stops everything for a moment.' }, { n: 'Shards with leases', good: 'All dispatchers work. One failure delays only its shards.', bad: 'Needs a place to agree on who has what.' }], pick: 1, why: `64 shards over four dispatchers means a crash delays a quarter of the jobs by some seconds and not all of them.`, flip: `At a few hundred jobs a second, one leader with a standby is enough. Google's cron service, described in its book, works with one leader.` },
    { q: `Which store for the runs?`, options: [{ n: 'PostgreSQL', good: 'Transactions, unique keys, easy questions about the history.', bad: 'One machine takes all writes.' }, { n: 'Cassandra or DynamoDB', good: 'Grows with more machines.', bad: 'Claims need special conditional writes, and history is harder to search.' }], pick: 0, why: `About 2,300 writes a second on average fits one server. The claim and the unique key are easiest to get right here.`, flip: `At ten times this volume, the drawers by minute and shard fit well as the key of a distributed store.` }
  ],
  failures: [
    { if: `A dispatcher dies after putting ids in the queue and before marking them as queued.`, then: `The transaction is undone, so the runs are still "waiting" and go into the queue a second time. Two workers get the same id. Only one claim succeeds, because the status must be "queued". If a worker is faster than the mark, its claim fails and it tries again a moment later.` },
    { if: `The queue loses its content.`, then: `The runs are still in the table as "queued". The watcher finds those that have waited over two minutes and sets them back. The queue is only a fast copy and never the truth.` },
    { if: `The database is down for ten minutes.`, then: `Nothing new starts. Running workers cannot renew their leases and must stop. Afterwards, about 350,000 runs are overdue. Start them at a limited speed, the important ones first, or the recovery becomes the next outage.` },
    { if: `One job always crashes its worker, for example by using too much memory.`, then: `Each attempt kills one worker, and every other job on it. Count an attempt at the <em>claim</em> and not at the failure, so that the limit of five also works for crashes. Run jobs in separate processes with a memory limit.` },
    { if: `A job runs every minute, and today it takes three minutes.`, then: `With the rule "skip if still running", some minutes are left out and the owner sees a warning. Without it, runs pile up until no worker is free for anybody.` },
    { if: `The scheduler itself stops on a Sunday.`, then: `There are no errors, because nothing runs. Use a dead man's switch: a small job reports to an <em>outside</em> service every minute, and that service raises the alarm when the report is missing.` }
  ],
  mistakes: [
    { m: `Promising that each job runs exactly once.`, fix: `Say: started at least once, and the effect happens once, because repeats are recognised by the run id.` },
    { m: `Holding a database transaction open while the job runs.`, fix: `A job of two hours would block cleaning and use a connection. Claim, commit, work, and then finish in a new transaction.` },
    { m: `Marking the run as done before doing the work.`, fix: `A crash then loses it without a trace. Use the states running and done, with a lease in between.` },
    { m: `Using the clock of each worker to decide about leases.`, fix: `Clocks differ. Let the database compare the times.` },
    { m: `Storing "2:00 every day" without a time zone.`, fix: `Store the zone with the rule, and show the owner the next five run times.` },
    { m: `Only alerting when a job fails.`, fix: `A job that never started does not fail. Alert also when a run is late.` }
  ],
  lld: {
    zoom: `We open the <b>Workers</b> box. The SQL for claiming and finishing is already in the deep dives, and the claim service around it is thin. The hard part is on the other side of that call: a worker process that runs many jobs at once, sends a heartbeat for each, and <b>stops a job by itself</b> when it can no longer prove that the run is its own. It must also hand each job the run id and the attempt number, so that outside systems can ignore repeats. The queue, the claim service and the job code itself stay behind interfaces.`,
    flow: [
      `<code>RunWorker.start(slots)</code> starts one virtual thread per slot. Each loops over <code>processOne()</code> until the worker is told to drain.`,
      `<code>processOne</code> takes a run id from <code>ReadyQueue</code>, notes the local time, and calls <code>RunStateClient.claim(runId, name)</code>. The database raises the attempt number and sets a 30 second lease. Then the message is acknowledged: the table is the truth. If the claim is empty, another worker won and nothing happens.`,
      `<code>run(claim)</code> finds the <code>JobHandler</code> for the job type in <code>JobHandlers</code>, builds a <code>JobContext</code> with the run id and attempt, and submits the job to its own virtual thread. It gets back a <code>Future</code>.`,
      `Every 10 seconds, <code>renew</code> calls <code>heartbeat(runId, attempt)</code>. On <code>RENEWED</code>, the job's <code>safeUntil</code> becomes "the moment we <em>sent</em> this request, plus 30 seconds". On <code>STOP</code>, the job is cancelled at once.`,
      `If the claim service cannot be reached, <code>renew</code> checks the time. When the next heartbeat could no longer arrive before <code>safeUntil</code>, it cancels the job, which interrupts its thread. That is the rule "a worker that cannot renew its lease must stop working".`,
      `When the job ends, the slot calls <code>finish(runId, attempt, outcome)</code>. The service refuses it if a newer attempt exists. A cancelled job reports nothing; the watcher will hand the run on. Retries with growing pauses are decided by the service, from the <code>Outcome</code>.`
    ],
    classes: [
      { n: 'RunWorker', kind: 'class', role: `One worker process. Takes runs, claims them, runs each job on its own thread, keeps its lease alive, and cuts it off when the lease cannot be proven.`, has: ['String name', 'ReadyQueue queue', 'RunStateClient state', 'JobHandlers handlers', 'ExecutorService jobs', 'ScheduledExecutorService beats', 'LongSupplier nanos', 'volatile boolean draining'], does: ['void start(int slots)', 'void drain()', 'void processOne()', 'void run(Claim c, long sentAt)'] },
      { n: 'Claim', kind: 'record', role: `What a won claim returns. The attempt number is the fencing token for everything this worker does with the run.`, has: ['long runId', 'int attempt', 'String jobType', 'String payload'], does: [] },
      { n: 'JobContext', kind: 'record', role: `What the job code sees. It gives the two keys from the deep dive and makes them hard to confuse.`, has: ['long runId', 'int attempt', 'String payload'], does: ['String idempotencyKey()  // same for every attempt', 'long fencingToken()  // higher for every attempt'] },
      { n: 'JobHandler', kind: 'interface', role: `The code of one job type, written by the team that owns the job. Its contract: stop soon when the thread is interrupted, and send <code>idempotencyKey()</code> to outside systems.`, does: ['Outcome run(JobContext ctx) throws Exception'] },
      { n: 'Outcome', kind: 'interface', role: `A sealed interface with two records, <code>Succeeded</code> and <code>Failed(reason, retryable)</code>. The service turns a retryable failure into a new waiting run with a pause.`, has: ['record Succeeded()', 'record Failed(String reason, boolean retryable)'], does: [] },
      { n: 'RunStateClient', kind: 'interface', role: `The claim and heartbeat service. Every call carries the attempt number, and the database clock decides about leases.`, does: ['Optional<Claim> claim(long runId, String worker)', 'HeartbeatReply heartbeat(long runId, int attempt)', 'boolean finish(long runId, int attempt, Outcome o)  // false: too late'] },
      { n: 'HeartbeatReply', kind: 'enum', role: `<code>RENEWED</code>: the lease is extended. <code>STOP</code>: a newer attempt exists, or the owner cancelled the run.`, has: ['RENEWED', 'STOP'], does: [] },
      { n: 'ReadyQueue', kind: 'interface', role: `The ready queue of run ids. It may deliver an id twice or lose one; the claim and the watcher make both harmless.`, does: ['OptionalLong take(Duration wait)', 'void ack(long runId)'] },
      { n: 'JobHandlers', kind: 'class', role: `A registry from job type to handler, filled at start-up. An unknown type is a permanent failure, not a crash of the slot.`, has: ['Map<String, JobHandler> byType'], does: ['Optional<JobHandler> forType(String type)'] }
    ],
    patterns: [
      { p: '[[behavioural-patterns|Command]]', where: 'JobHandler with JobContext', why: `A job is a small object with one method, picked by its type at run time. The worker does not know what a reminder or an invoice is, so a new job type never touches the lease logic, the part that is easiest to break.` },
      { p: 'Lease with fencing token', where: 'RunWorker.renew and the attempt in every call', why: `This is the deep dive's idea turned into code: the lease decides when to stop, and the attempt number makes a late worker harmless if it did not stop in time.` },
      { p: 'Sealed result type', where: 'Outcome', why: `"Failed, try again" and "failed for good" are normal answers, so they are values the service can store, not exceptions lost in a log.` },
      { p: '[[testable-code|Dependency injection]]', where: 'Constructor of RunWorker, including LongSupplier nanos', why: `With a fake clock and a fake state client, a test can play "the claim service disappears for 25 seconds" in a millisecond and check that the job was interrupted.` }
    ],
    code: { lang: 'Java 21', src: `public final class RunWorker {
  static final Duration BEAT = Duration.ofSeconds(10);
  static final Duration LEASE = Duration.ofSeconds(30);       // must match the claim service
  private final String name;
  private final ReadyQueue queue;
  private final RunStateClient state;
  private final JobHandlers handlers;
  private final ExecutorService jobs = Executors.newVirtualThreadPerTaskExecutor();
  private final ScheduledExecutorService beats = Executors.newScheduledThreadPool(2);
  private final LongSupplier nanos;                            // monotonic: System::nanoTime in production
  private volatile boolean draining;                           // set on deploy: finish, take nothing new

  public RunWorker(String name, ReadyQueue q, RunStateClient s, JobHandlers h, LongSupplier nanos) {
    this.name = name; this.queue = q; this.state = s; this.handlers = h; this.nanos = nanos;
  }

  public void start(int slots) {
    for (int i = 0; i < slots; i++)
      Thread.ofVirtual().name(name + "-slot-" + i).start(() -> {
        while (!draining) {
          try { processOne(); }
          catch (RuntimeException e) { LockSupport.parkNanos(1_000_000_000L); } // keep the slot alive
        }
      });
  }

  public void drain() { draining = true; }

  void processOne() {
    OptionalLong id = queue.take(Duration.ofSeconds(1));
    if (id.isEmpty()) return;
    long sentAt = nanos.getAsLong();                           // the lease starts no earlier than this
    Optional<Claim> claim = state.claim(id.getAsLong(), name);  // attempt + 1, lease by database time
    queue.ack(id.getAsLong());                                 // the table is the truth now
    claim.ifPresent(c -> run(c, sentAt));                      // empty: another worker won
  }

  void run(Claim c, long sentAt) {
    Optional<JobHandler> handler = handlers.forType(c.jobType());
    if (handler.isEmpty()) {
      state.finish(c.runId(), c.attempt(), new Outcome.Failed("unknown type " + c.jobType(), false));
      return;
    }
    JobContext ctx = new JobContext(c.runId(), c.attempt(), c.payload());
    AtomicLong safeUntil = new AtomicLong(sentAt + LEASE.toNanos());
    Future<Outcome> work = jobs.submit(() -> handler.get().run(ctx));
    ScheduledFuture<?> beat = beats.scheduleAtFixedRate(
        () -> renew(c, work, safeUntil), BEAT.toNanos(), BEAT.toNanos(), TimeUnit.NANOSECONDS);
    try {
      state.finish(c.runId(), c.attempt(), work.get());        // refused if a newer attempt exists
    } catch (CancellationException e) {
      // not provably ours any more: report nothing, the watcher hands the run on
    } catch (ExecutionException e) {
      state.finish(c.runId(), c.attempt(), new Outcome.Failed(String.valueOf(e.getCause()), true));
    } catch (InterruptedException e) {                         // this slot is being shut down
      work.cancel(true);
      Thread.currentThread().interrupt();
    } finally {
      beat.cancel(false);
    }
  }

  private void renew(Claim c, Future<Outcome> work, AtomicLong safeUntil) {
    long sentAt = nanos.getAsLong();
    try {
      if (state.heartbeat(c.runId(), c.attempt()) == HeartbeatReply.RENEWED)
        safeUntil.set(sentAt + LEASE.toNanos());               // from sending, never from the answer
      else work.cancel(true);                                  // STOP: newer attempt, or cancelled
    } catch (RuntimeException unreachable) {
      if (nanos.getAsLong() >= safeUntil.get() - BEAT.toNanos())
        work.cancel(true);                                     // the next beat would be too late: stop now
    }
  }
}

public record JobContext(long runId, int attempt, String payload) {
  public String idempotencyKey() { return "run-" + runId; }   // for payments and emails
  public long fencingToken() { return attempt; }               // for overwriting stored results
}

public sealed interface Outcome {
  record Succeeded() implements Outcome {}
  record Failed(String reason, boolean retryable) implements Outcome {}
}` },
    conc: `<p>One worker process runs many jobs at once, each on its own virtual thread, so a job that waits two hours on the network costs almost nothing. Three threads touch one running job: the slot thread waiting in <code>work.get()</code>, a heartbeat thread in <code>renew</code>, and the job's own thread. They share only two objects. <code>safeUntil</code> is an <code>AtomicLong</code>, because the heartbeat writes it and may run on a different thread each time. The <code>Future</code> is already thread-safe, and <code>cancel(true)</code> interrupts the job's thread. <code>draining</code> is <code>volatile</code>, so every slot sees the change.</p><p>Cancelling is cooperative: Java cannot kill a thread, it can only ask. A job that ignores interrupts keeps running after its lease, and then only the attempt number protects our table. That is why the fencing token exists.</p><p>All decisions about <em>who</em> owns a run are made by the database, with its own clock. The worker's monotonic clock only decides when to give up.</p>`,
    extend: `<p>A new job type is a new <code>JobHandler</code> in the registry. <code>RunWorker</code> does not change: open for extension, closed for modification, from [[solid]]. Progress notes for two-hour jobs (from "Asks") would add <code>void saveProgress(String note)</code> to <code>JobContext</code>, sent with the next heartbeat. The twist "never twice" adds a <code>markSending()</code> call that the handler makes before its outside call; the worker still needs no change.</p><p>We did <em>not</em> let handlers renew their own lease or choose their own lease length. Every worker following one rule is what makes the watcher simple.</p>`,
    test: `<p>Unit tests use a fake <code>ReadyQueue</code>, a scripted <code>RunStateClient</code>, a <code>LongSupplier</code> the test moves by hand, and handlers that wait on a latch. One behaviour per test: a won claim runs the handler and calls <code>finish</code> with the same attempt; a lost claim runs nothing; <code>STOP</code> interrupts the handler; an unreachable service is tolerated at 10 seconds and the job is cancelled at 20; a cancelled job never calls <code>finish</code>; an unknown type is reported as a permanent failure; a throwing handler gives a retryable failure.</p><p>An integration test runs two workers against real PostgreSQL: freeze worker A (block its heartbeat), let B take the run, then let A finish, and assert that A's result is refused and B's is stored.</p>`
  },
  twists: [
    { q: `Now jobs must start within 100 milliseconds of their planned time, not within 5 seconds.`, a: `Go back to <b>Ask</b> and <b>Size</b>. Asking the table once a second can no longer meet this, so the polling loop flips to timers in memory. Each dispatcher loads the next minute of its shards into a heap sorted by time and sleeps until the first run is due. A run created for the current minute must also be pushed straight into its owner's heap, not only saved. The fixed spread of 0 to 5 minutes disappears for these jobs, because it breaks the promise, so the midnight spike needs workers started in advance. The drawers, leases, attempt numbers and PostgreSQL as the truth all stay. If a dispatcher dies, the next owner rebuilds its heap from the same drawers.` },
    { q: `Now there are 5 billion runs a day, 100 times more than before.`, a: `Go back to <b>Size</b>. The average becomes about 58,000 runs started a second and about 230,000 database writes a second. One PostgreSQL server cannot take that, so the decision "Which store for the runs?" flips to Cassandra or DynamoDB. The drawers by minute and shard become the partition key, and the shards grow from 64 to a few thousand so that one busy minute spreads over many machines. Claims become conditional writes: "set attempt to 3 only if it is still 2". The history page moves to a separate store built for searching. Dispatchers, the queue, leases and attempt numbers stay as they are. See [[sql-nosql]] and [[sharding]].` },
    { q: `Now some jobs must never run twice, and the system they call has no idempotency key.`, a: `Go back to <b>Ask</b>. For these jobs the decision "Skip or run twice, when we are not sure?" flips to skip, which is at-most-once delivery (see [[delivery-semantics]]). The worker writes "sending" to the run before it calls the outside system, and "sent" after. If the lease ends between the two, nobody knows whether the effect happened. So the watcher must not put such a run back in the queue. It moves it to the failed runs and alerts a person, who checks by hand. A new state, "unknown", appears, and automatic retries disappear for this job type. Normal jobs keep at-least-once with the run id. Drawers, dispatchers and attempt numbers stay the same.` }
  ],
  pitch: `Every job becomes a run with a planned time. Runs are stored in drawers by minute and by one of 64 shards, so finding what is due never means searching the whole table. Each dispatcher owns some shards. Once a second it puts due runs in a queue, and workers take them from there. A worker first claims the run in the database and gets a lease of 30 seconds and an attempt number. It renews the lease while it works. If it dies, the lease ends and another worker gets the run with a higher number. Results from old attempts are refused. Outside systems receive the run id, so a second attempt has no second effect. Repeating jobs keep their rule with a time zone and create one run at a time. My biggest worry is midnight, when half a million jobs are due, so we spread them over five minutes and give urgent jobs their own workers.`,
  asks: [
    { q: `Why not use the delay function of a message queue?`, a: `For short delays, I would. But many queues have limits, for example 15 minutes in Amazon SQS. You also cannot easily list, change or cancel a delayed message. For "in three weeks, unless the customer cancels", I want a row in a table.` },
    { q: `How would you support a precision of 100 milliseconds?`, a: `Asking once a second is then too slow. The dispatcher would load the next minute into memory, in a heap sorted by time, and sleep until the first one is due. If it crashes, the next owner loads the same drawer. A run that is added for the current minute must also reach that memory.` },
    { q: `How do you cancel a job that is already running?`, a: `I set a flag on the run. The worker sees it with its next heartbeat, at most 10 seconds later, and stops at a safe point. I cannot undo what it has done. Killing it hard is possible too, but then the job must be able to clean up.` },
    { q: `What if a job takes two hours and fails at the end?`, a: `It starts from zero, unless the job saves its progress. I would ask the team to split it into steps, or to store "finished up to customer 70,000" so that the next attempt continues there. The scheduler can keep that small note in the run.` },
    { q: `How do you deploy new worker versions without killing jobs?`, a: `The worker stops taking new runs, finishes what it has, and then exits. Jobs of two hours are the problem. After a limit, say 10 minutes, we stop them, and they start again elsewhere. That is one more reason to save progress.` },
    { q: `How do you stop one team from using all workers?`, a: `Each team or job type gets a maximum of parallel runs, and urgent work has its own queue and workers. When the system is full, I take from each team's queue in turn, so that a small team does not wait behind 100,000 jobs of a large one.` },
    { q: `Why not just use an existing tool?`, a: `I would. For a few hundred jobs: Kubernetes CronJobs or the scheduler of the cloud. For long workflows with many steps: Temporal or Airflow. I would build this only if the numbers or the special rules of our product force me to.` }
  ],
  quiz: [
    { q: `Why are runs stored by minute <em>and</em> by shard?`, o: ['To make the history easier to read', 'To keep all the runs of one team close together', 'So that the runs of a busy minute are spread out', 'Because timestamps are not unique'], a: 2, why: `With the minute alone, all 500,000 midnight runs would be in one place. The shard spreads them over 64 drawers.` },
    { q: `Worker A's lease ended, and B finished the run with attempt 2. A now reports "done, attempt 1". What happens?`, o: ['Nothing, because attempt 1 is too old', 'It overwrites the result that B has stored', 'The run starts a third time', 'B has to confirm it'], a: 0, why: `The update only matches a row with attempt 1 and status running. There is none, so zero rows change.` },
    { q: `What should be sent to the bank as the idempotency key?`, o: ['The attempt number', 'The worker\'s name', 'The current time', 'The run id'], a: 3, why: `It must be the same for each attempt, so that the bank can recognise a repeat. The attempt number changes each time.` },
    { q: `A job runs "every hour" and creates the bill for that hour. The system was down for five hours. Which rule fits?`, o: ['Skip the missed runs', 'Run all missed runs', 'Run once', 'Delete the schedule'], a: 1, why: `Each run does different work: a different hour. Skipping or running once would leave hours without a bill.` },
    { q: `A worker cannot reach the heartbeat service for 30 seconds, but its job is going well. What should it do?`, o: ['Stop the job', 'Continue and report later', 'Extend the lease by itself', 'Start the job again'], a: 0, why: `It must assume that another worker has the run by now. Only the database can extend a lease.` },
    { q: `Which problem does an alert on "job failed" not find?`, o: ['A wrong password', 'A job that ran out of memory', 'A job that was never started', 'A timeout'], a: 2, why: `If nothing runs, nothing fails. You need an alert for "expected, but not seen".` }
  ],
  recap: [`Store work by the time it is due, and you never search through the rest.`, `A lock needs an end time, and a worker that cannot renew it must stop.`, `Time limits can be wrong, so number the attempts and refuse old ones.`, `The same key for every attempt stops double effects. A rising number stops late writers.`, `Keep the truth in the database and treat the queue as a fast copy.`, `Ask whether it must be exactly midnight. Spreading work costs nothing.`, `Also raise an alarm for things that did not happen.`],
  sources: [
    { t: 'Google SRE book: Distributed periodic scheduling with cron', u: 'https://sre.google/sre-book/distributed-periodic-scheduling/' },
    { t: 'Dropbox: How we designed our async task framework', u: 'https://dropbox.tech/infrastructure/asynchronous-task-scheduling-at-dropbox' },
    { t: 'Martin Kleppmann: How to do distributed locking', u: 'https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html' },
    { t: 'Kubernetes docs: CronJob, including its limits', u: 'https://kubernetes.io/docs/concepts/workloads/controllers/cron-jobs/' },
    { t: 'Hello Interview: Design a job scheduler', u: 'https://www.hellointerview.com/learn/system-design/problem-breakdowns/job-scheduler' }
  ]
});
