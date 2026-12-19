SD.q({
  id: 'db-control-plane',
  story: `Think of a big hotel. The guests sleep, shower and eat, and all of that works at night when the manager is at home. The manager decides other things: open a new floor, replace a broken boiler, renovate rooms one by one without throwing everybody out. The rooms are the <b>data plane</b>, which does the daily work. The manager is the <b>control plane</b>, which builds, repairs and changes. A good hotel does not lose its water because the manager is ill.`,
  core: `Every task here takes minutes, has many steps, and can break in the middle: a machine is created, then the network fails, then our own program restarts. And the thing we operate on is <b>data that customers cannot lose</b>. So the system must be able to stop anywhere, continue later, and never do a dangerous step twice or at the same time as another one.`,
  clarify: [
    { q: `What kind of database, and how many?`, a: `10,000 clusters with about 6 machines each. Data is split into shards, and each shard has three copies in three zones. One copy is the leader and takes the writes.`, why: `60,000 machines mean that something breaks every hour. Nobody can repair this by hand.` },
    { q: `What can customers ask for?`, a: `Create, resize, upgrade, restore from a backup, delete.`, why: `Each of them takes minutes. So the API answers "accepted" at once, and the work goes on in the background.` },
    { q: `May queries fail while the control plane is down?`, a: `No. Not one.`, why: `This is the most important answer. It means that no query, login or leader change may need the control plane.` },
    { q: `How long may a shard be unable to write when its leader dies?`, a: `About 15 seconds.`, why: `Too fast for a central system that first has to notice and decide. The copies must choose a new leader among themselves.` },
    { q: `May we lose a write that was confirmed?`, a: `No.`, why: `So a write is confirmed only when two of three copies have it, and a new leader must be one that has every confirmed write. See [[quorum]].` },
    { q: `Who decides when an upgrade happens?`, a: `The customer picks a weekly time window. We decide the order.`, why: `It lets us go in waves and stop after the first bad sign, before most customers are touched.` }
  ],
  fr: [`Create, resize and delete clusters through an API.`, `Notice a broken machine and replace it without a person.`, `Upgrade the version with no downtime for the cluster.`, `Back up every cluster and restore from a backup.`, `Show the true state and the progress of each operation.`, `Let an operator pause all automation, for one cluster or for all.`],
  out: [`How the database executes a query`, `Billing`, `The web page for customers`, `Choosing a good schema for the customer`],
  nfr: [
    { k: 'Independence', v: '0 failed queries when the control plane is down for a day', why: 'It is the most complex part, so it will break more often than the databases. That must not matter.' },
    { k: 'Leader change', v: 'Under 15 seconds, and no confirmed write is lost', why: 'Applications can survive some seconds with [[retries]]. They cannot survive a hole in the data.' },
    { k: 'Repair', v: 'A broken machine is replaced within 2 hours', why: 'Until then, some shards have two copies. A second failure would stop their writes.' },
    { k: 'Blast radius', v: 'One mistake never touches more than 1% of the clusters before a check', why: 'A bug in automation is fast. The wave size decides how many customers feel it.' }
  ],
  est: {
    inputs: [
      { k: 'clusters', l: 'Clusters', v: 10000, min: 10, max: 1000000 },
      { k: 'nodes', l: 'Machines per cluster', v: 6, min: 3, max: 100 },
      { k: 'mtbf', l: 'Days between failures of one machine', v: 1000, min: 100, max: 3000 },
      { k: 'upg', l: 'Days for one upgrade of everything', v: 30, min: 1, max: 180 },
      { k: 'gb', l: 'Data on one machine', v: 5e11, min: 1e10, max: 1e13, u: 'B' },
      { k: 'rate', l: 'Copy speed to a new machine, per second', v: 2e8, min: 2e7, max: 2e9, u: 'B' }
    ],
    rows: [
      { l: 'Machines in total', f: v => v.clusters * v.nodes, n: 'This is the number that decides. The requests of customers do not.' },
      { l: 'Signs of life per second', f: v => v.clusters * v.nodes / 10, n: 'One small message every 10 seconds from each machine. Easy, if they do not all come in the same second.' },
      { l: 'Machines to replace per day', f: v => v.clusters * v.nodes / v.mtbf, n: 'Several every hour, at weekends too.' },
      { l: 'Minutes to fill one new machine', f: v => v.gb / v.rate / 60, n: 'During this time, its shards have one copy less.' },
      { l: 'Machines to upgrade per day', f: v => v.clusters * v.nodes / v.upg, n: 'Each one is a planned restart. Planned work is far more common than failure.' },
      { l: 'Upgrades that run at the same time', f: v => v.clusters * v.nodes / v.upg * 10 / 1440, n: 'With about 10 minutes for each machine, spread over the day.' }
    ],
    so: `At the default numbers, 60 machines must be replaced and 2,000 must be restarted <b>every day</b>. No team can do that by hand, so it must be automatic. But the load on the control plane is tiny: about 6,000 small messages a second and some dozens of running jobs. One good database is enough for it. The difficulty is correctness, and this is the rare "big" system where performance is almost boring.`
  },
  api: [
    { sig: `PUT /v1/clusters/orders-eu\nIdempotency-Key: 7f3a...\n{ "version": "16.4", "nodes": 6, "zones": 3, "diskGb": 1000, "window": "Sun 02:00 UTC" }\n-> 202 { "generation": 8, "operation": "op-551" }`, d: `The customer describes the <b>result</b>, and not the steps. Sending it twice changes nothing. <code>generation</code> goes up with every change, so everyone knows which wish is the newest.` },
    { sig: `GET /v1/clusters/orders-eu\n-> 200 { "spec":   { "version": "16.4", "nodes": 6 },\n         "status": { "ready": 5, "version": "16.3 and 16.4", "seenGeneration": 8,\n                     "doing": "upgrading node 3 of 6" } }`, d: `<code>spec</code> is what was asked for, <code>status</code> is what is true now. The difference between them is the work that is left.` },
    { sig: `DELETE /v1/clusters/orders-eu\n-> 202 { "deletedAfter": "2026-12-24T10:00:00Z" }\nPOST /v1/clusters/orders-eu/undelete\n-> 200`, d: `Stops the cluster, makes a last backup, and waits 7 days. The most useful feature on somebody's worst day.` },
    { sig: `GET /v1/node-plan/{nodeId}?have=41        (node agent)\n-> 304 Not Modified   |   200 { "rev": 42, "version": "16.4", "shards": [7, 12] }\nPOST /v1/node-status/{nodeId}\n{ "rev": 41, "version": "16.3", "shards": { "7": { "role": "leader", "epoch": 8, "lagMs": 0 } } }`, d: `The agent on each machine asks for its plan and reports the truth. It saves the last plan on its own disk, so it can work alone.` }
  ],
  data: [
    { t: 'clusters (wishes)', store: 'PostgreSQL with a synchronous copy', cols: [['cluster_id', 'uuid, primary key'], ['generation', 'bigint', 'Up by one at each change'], ['spec', 'json', 'Version, size, zones, window'], ['paused', 'boolean'], ['delete_after', 'timestamp, null']], why: `Small, precious, and changed by customers. It is separate from the reported state, so a wrong report can never overwrite what a customer wanted.` },
    { t: 'nodes (truth)', store: 'PostgreSQL', cols: [['node_id', 'uuid, primary key'], ['cluster_id, zone', 'uuid, text'], ['plan, plan_rev', 'json, bigint', 'What this machine should run'], ['status', 'json', 'What its agent reported, and when'], ['cloud_id', 'text', 'The name of the machine at the cloud provider']], why: `If this table were lost, we could rebuild most of it by asking the agents and the cloud. Knowing which data can be rebuilt is worth a lot.` },
    { t: 'workflows', store: 'PostgreSQL', cols: [['workflow_id', 'uuid, primary key'], ['cluster_id', 'uuid', 'Unique among those that run: one at a time'], ['kind', 'create, replace_node, upgrade, delete'], ['step', 'int'], ['results', 'json', 'For example the id of the new machine'], ['owner, lease_until, token', 'text, timestamp, bigint']], why: `The memory of a long job. Any worker can read this row and continue. The unique rule stops an upgrade and a repair from taking two machines out of one cluster.` }
  ],
  evolve: [
    { n: 'Scripts and a wiki page', how: `An engineer follows a list: create three machines, install, copy the config, join them, take a backup.`, breaks: `Good for five clusters. At fifty, each one is a little different, and nobody dares to touch the one that Peter built. The script stops at step 4 of 9, and nobody knows what exists.` },
    { n: 'An API that runs the script', how: `<code>POST /clusters</code> starts a job with all the steps.`, breaks: `A release restarts our service while 12 jobs are running. Twelve half-built clusters stay behind. Trying again creates the machines a second time.` },
    { n: 'Workflows that remember each step', how: `After every step, the result is saved. A new worker reads the row and continues at step 5. Each step can be repeated without harm.`, breaks: `It only works when somebody asks. A machine that dies at night is not a request, so nothing starts.` },
    { n: 'Compare the wish with the truth, again and again', how: `A loop looks at each cluster: 6 machines wanted, 5 healthy. So it starts the workflow "replace". A change by a customer and a failure at night now use the same road.`, breaks: `When this control plane fails for an hour, leaders that die are not replaced, and writes stop. Our own outage has become the outage of the customers.` },
    { n: 'Let the database look after the seconds', how: `The copies of each shard choose their leader by themselves. The control plane looks after the minutes and hours: new machines, upgrades, backups. Changes go out in waves.`, breaks: `Good for thousands of clusters. Later, split it into cells of about a thousand clusters, each with its own control plane, so that one bug stays in one cell.` }
  ],
  diagram: {
    nodes: [
      { id: 'user', l: 'Customer or\nTerraform', kind: 'client', c: 0, r: 0, d: `Describes the cluster that should exist, and looks at the progress.`, x: `No new wishes arrive. Everything that runs continues to run.` },
      { id: 'api', l: 'Control API', kind: 'service', c: 1, r: 0, d: `Checks the rights, the limits and the request, saves the wish, and answers 202. It starts nothing itself.`, x: `Customers cannot change or create clusters for a while. Their databases do not notice.` },
      { id: 'want', l: 'Wishes\n(desired state)', kind: 'db', c: 2, r: 0, d: `The single truth about what should exist. It runs on a small database with a synchronous copy, and not on the product that we operate.`, x: `No changes and no repairs until the copy takes over. The clusters serve queries as before.` },
      { id: 'rec', l: 'Reconcilers', kind: 'worker', c: 3, r: 0, d: `A loop that compares the wish with the truth for each cluster and starts one workflow if they differ. It keeps nothing in memory between two rounds.`, x: `Another copy continues. Because it compares full states, it does not matter what was missed.` },
      { id: 'wf', l: 'Workflow\nworkers', kind: 'worker', c: 3, r: 1, d: `Carry out long jobs step by step and save each result before the next step begins.`, x: `The lease on the job runs out, and another worker continues at the saved step.` },
      { id: 'cloud', l: 'Cloud API', kind: 'external', c: 4, r: 1, d: `Creates and deletes machines and disks. It is slow, has limits, and sometimes answers with an error although the work was done.`, x: `No new machines. Repairs wait. The clusters go on with two copies of some shards.` },
      { id: 'fleet', l: 'Plans, status,\njob steps', kind: 'db', c: 2, r: 1, d: `What each machine should run, what it reports, and how far each job has come.`, x: `Agents go on with the plan on their own disk. Jobs stand still and continue later.` },
      { id: 'agent', l: 'Node agents', kind: 'service', c: 2, r: 2, d: `A small program beside each database. It asks for its plan every 10 seconds, at a random offset, carries it out and reports.`, x: `That machine keeps serving queries. It cannot be upgraded, and after a while it counts as broken.` },
      { id: 'db', l: 'Database nodes,\n3 zones', kind: 'db', c: 2, r: 3, d: `The data plane. Three copies of every shard. They confirm writes by majority and choose their leader without any help.`, x: `The other two copies elect a new leader in about 10 seconds. Then the control plane replaces the machine without hurry.` },
      { id: 'app', l: 'Applications', kind: 'client', c: 1, r: 3, d: `The customers' programs. They know the addresses of all nodes of their cluster and talk to them directly.`, x: `Not our problem. Notice that no line goes from here to the control plane.` },
      { id: 'bak', l: 'Backups', kind: 'blob', c: 3, r: 3, d: `Full copies every night, plus the log of changes all day. In another account, where the control plane can write but not delete.`, x: `No new backups, so raise an alert. Running clusters are not affected.` }
    ],
    edges: [['user', 'api', 'PUT'], ['api', 'want', 'save wish'], ['rec', 'want', 'wanted?'], ['rec', 'fleet', 'what is true?'], ['rec', 'wf', 'start job', 1], ['wf', 'cloud', 'machines'], ['wf', 'fleet', 'steps, plans'], ['agent', 'fleet', 'ask, report'], ['agent', 'db', 'start, stop'], ['app', 'db', 'queries'], ['db', 'bak', 'backup', 1]],
    flows: [
      { n: 'Create a cluster', steps: [['user', 'api', 'The customer asks for "orders-eu": 6 machines, version 16.4.'], ['api', 'want', 'The wish is saved as generation 1, and the customer gets a 202.'], ['rec', 'want', 'The loop reads: 6 machines wanted.'], ['rec', 'fleet', 'It finds none. The difference is six.'], ['rec', 'wf', 'It starts one workflow for this cluster.'], ['wf', 'cloud', 'Step 1: create a machine, with a fixed request id. If the worker dies and asks again, the cloud returns the same machine.'], ['wf', 'fleet', 'The new id is saved, and then step 2 begins. At the end, each machine has a plan.'], ['agent', 'db', 'The agents read their plans and start the database.']] },
      { n: 'A leader dies at night', steps: [['app', 'db', 'Writes to shard 7 fail. The application tries again.'], ['agent', 'db', 'About 10 seconds later, the two other copies have elected a new leader with epoch 9. The control plane was not asked.'], ['app', 'db', 'The next attempt finds the new leader, and the write works.'], ['agent', 'fleet', 'The agents of the healthy machines report: node 3 is gone, shard 7 has two copies.'], ['rec', 'wf', 'Five minutes later it is still gone. The loop starts "replace node 3".'], ['wf', 'cloud', 'A new machine is created in the same zone. It is filled in about 42 minutes.']] },
      { n: 'Upgrade one cluster', steps: [['rec', 'wf', 'The window is open, and the wish says 16.4. The loop starts the upgrade.'], ['wf', 'fleet', 'It checks first: every shard has three healthy copies. Then the plan of node 1 is changed.'], ['agent', 'db', 'The agent hands its leaders to other nodes, stops the database, starts the new version and waits until it has caught up.'], ['agent', 'fleet', 'It reports: version 16.4, lag 0.'], ['wf', 'fleet', 'All three copies are healthy again, so node 2 is next. If not, the job stops here and calls a person.']] },
      { n: 'The control plane is down', steps: [['agent', 'fleet', 'The agents get no answer. They keep their last plan and wait longer before each new attempt.'], ['app', 'db', 'Queries go on as if nothing had happened.'], ['agent', 'db', 'A machine fails during this time. The database elects a new leader itself.'], ['agent', 'fleet', 'Two hours later the control plane is back, and the agents return at random moments. The loop sees five of six machines and starts the repair.']] }
    ]
  },
  deep: [
    { t: 'Reconciliation: compare, do not command', h: `<p>There are two ways to run something. You can give <b>commands</b>: "add a machine". Or you can write down the <b>desired state</b>: "there are six machines", and let a loop make it true. A thermostat is the second kind. You set 21 degrees, and do not say "burn gas for nine minutes".</p><p>The difference shows when something goes wrong. A command can be lost, or arrive twice, and then you have five or seven machines. The loop looks at the world, sees five, and adds one. It does not care <em>why</em> there are five. A crash, a customer, a lost message: all the same.</p><p>Three rules keep the loop healthy:</p><ul><li><b>Look at the complete state</b>, and not only at the event that woke you. Events make it fast, and a full round every few minutes makes it correct.</li><li><b>One change at a time per cluster.</b> Otherwise the repair and the upgrade each think that they take only one machine away.</li><li><b>"I do not know" is not "zero".</b> If the status store is empty after an accident, the loop must not conclude that 60,000 machines are missing. If the planned work is far more than usual, stop and ask a person.</li></ul>`, code: `async function reconcile(id) {\n  const want = await wishes.get(id), real = await fleet.status(id);\n  if (want.paused || await workflows.running(id)) return;      // one at a time\n  if (real.ageSeconds > 60) return;                            // old news, do not act\n  if (real.healthy < want.nodes) return start(id, 'replace_node');\n  if (real.version !== want.version && inWindow(want))\n    return start(id, 'upgrade');\n}                          // runs again soon, so it never has to be perfect` },
    { t: 'Jobs that can be continued', h: `<p>"Replace node 3" has many steps: create a machine, wait until it runs, install, join the cluster, copy 500 GB, check, remove the old one. Our own program is restarted many times a week. So each step must be safe to <b>repeat</b>, and its result must be saved.</p><p>The dangerous gap lies between doing something and writing it down. The worker creates a machine and dies before it saves the id. The next worker creates a second machine, and the first runs for a year without an owner.</p><p>The cure is to choose the name <b>before</b> acting. Send a fixed request id, made from the job id and the step number. If the cloud has seen it, it returns the same machine. This is [[idempotency]]. As a second net, a cleaning job looks for machines that carry our label and belong to nobody, and reports them.</p><p>A worker holds a job by a lease. If it hangs, the lease ends and another one takes over. But the first may wake up and continue. So each takeover raises a number, the <b>token</b>, and every save says "only if the token is still mine".</p><p>Plan the way back too. If step 5 fails for good, what do you do with the new machine? Usually: leave the old state alone, remove what you added, and tell a person.</p>`, code: `async function run(job) {                      // we hold the lease, token = 12\n  for (; job.step < STEPS.length; job.step++) {\n    const key = job.id + ':' + job.step;       // same key at every attempt\n    const result = await STEPS[job.step](job, key);\n    const ok = await saveStep(job.id, job.step + 1, result, job.token);\n    if (!ok) return;                           // someone has a newer token, stop\n  }\n}` },
    { t: 'Failover, and the old leader that comes back', h: `<p>Leader A answers nobody. Is it dead, or is only its network broken? Nobody can tell. If we simply make B the leader, and A is still alive, we have two leaders who both accept writes. This is called <b>split brain</b>, and repairing the data afterwards is horrible.</p><p>Two things prevent it:</p><ul><li><b>A majority.</b> A leader needs two of three votes, and every write needs two of three copies. If A is cut off, it can no longer confirm a single write. The other side can. Since a new leader needs a vote from someone who has the newest confirmed write, nothing is lost. See [[consensus]].</li><li><b>Fencing.</b> Each election raises a number, the epoch. B is leader in epoch 9. When A wakes up and sends something from epoch 8, the copies refuse it. An old leader is stopped by the <em>receiver</em>, and does not have to know that it was replaced.</li></ul><p>Reads need care as well. A cut-off A could still answer with old data from memory. So it may only answer while its lease is valid, and the lease ends before another leader can be elected.</p><p>With a database that has only one main copy and no majority, you need a harder kind of fence: cut off its power or its disk <b>first</b>, and promote the other one after that. If you cannot confirm this, do not promote.</p>` },
    { t: 'Static stability', h: `<p>A system is <b>statically stable</b> when it goes on doing what it did before, although something that it depends on is gone. It needs no new action to survive. Amazon describes this idea for its own zones and machines.</p><p>Check our data plane against it. Does a running cluster need the control plane for:</p><ul><li><b>finding its nodes?</b> No. The clients have the list, and each node knows the others.</li><li><b>checking a password?</b> No. Users are stored inside the cluster.</li><li><b>electing a leader?</b> No. The copies do it.</li><li><b>restarting?</b> No. The plan is on the local disk.</li><li><b>surviving a zone failure?</b> No. This is the subtle one. If we planned to <em>add</em> machines when a zone fails, we would need the cloud API in the same hour in which everyone else is asking it for machines. So each cluster is large enough to run on two zones from the beginning. We pay for that all year.</li></ul><p>There is also a trap in the other direction. Where does the control plane keep its own data? If it runs on the database product that it operates, then a bug can take both away, and neither can start without the other. Use something simple and separate. Then practise: switch the control plane off for an afternoon, and see who complains.</p>` },
    { t: 'Upgrading 60,000 machines without a bad day', h: `<p><b>Inside one cluster</b>, go node by node. First check that every shard has three healthy copies. Move the leaders away, which costs about a second for each, where a crash would cost ten. Stop, upgrade, start, and wait until the node has <em>caught up</em>, not only until it runs. Then check again. A shard must never have two copies down.</p><p>During that hour, old and new versions work together. So the new version must read the messages of the old one, and must not write a new file format yet. Only when all nodes are done, and perhaps some days later, a separate step switches the new format on. <b>Before this step you can go back. After it you cannot.</b> CockroachDB calls it finalising, and its documentation says the same about going back.</p><p><b>Over all clusters</b>, go in waves: our own test clusters, then 1%, then 10%, then the rest, with a day or more between them. Some bugs need a full day to show, such as a slow memory leak or the nightly backup. Compare error rate and latency with the clusters that were not upgraded, and stop by yourself if they get worse. See [[deployment]].</p><p>And think about the mix inside a wave. If the first 1% contains only tiny clusters, you have tested nothing that matters.</p>` },
    { t: 'Dangerous powers', h: `<p>This system can delete every customer's data in a few minutes. Design it as if one day it will try.</p><ul><li><b>Delete slowly.</b> Stop the cluster, take a last backup, wait 7 days, and only then remove the disks. Most wrong deletions are noticed within hours.</li><li><b>Backups out of reach.</b> Another account, where the control plane can add files but cannot remove them. A bug or a thief with our rights cannot reach the past.</li><li><b>Limits on speed.</b> Not more than, say, 20 machine replacements an hour without a person. On a normal day we need 60 in 24 hours, so this is enough. A bug that wants 5,000 stops at 20.</li><li><b>A brake.</b> One switch pauses all automation. Databases do not need it to live, so pausing is nearly always safe. That is a gift of static stability.</li><li><b>Restore for real.</b> Every day, pick some random backups, restore them, and count the rows. A backup that was never restored is only a hope.</li></ul><p>Finally, show your plan. "I will replace node 3, because it has been silent for 5 minutes" lets a person see a mistake before it happens, and helps everyone to trust the machine.</p>` }
  ],
  decisions: [
    { q: `Who chooses a new leader when one dies?`, options: [{ n: 'The control plane', good: 'One place with all the logic. Easy to see and to change.', bad: 'When it is down, writes stop. It sees the cluster through one network path.' }, { n: 'The copies of the shard', good: 'Works without anybody else. Fast.', bad: 'Consensus is hard to build correctly. Needs three copies.' }], pick: 1, why: `The answer "not one failed query" decides it. What must happen within seconds belongs into the data plane, next to the data.`, flip: `For a database without consensus inside, such as plain PostgreSQL, use an agent next to each copy together with a small lock service. Then plan for the failure of that lock service too.` },
    { q: `Commands or desired state?`, options: [{ n: 'A list of commands', good: 'Easy to follow. Each step is clear.', bad: 'Lost or repeated commands leave a wrong state, and nobody corrects it.' }, { n: 'Desired state and a loop', good: 'Repairs itself, whatever the reason.', bad: 'Harder to see why it does something. A wrong wish is carried out faithfully.' }], pick: 1, why: `Machines fail without a command. The same loop covers the wish of a customer and a failure at night. Inside the loop we still use workflows for the steps in order.`, flip: `A restore from a backup is a one-time action and not a state. Model it as a command, or as a new cluster that has "made from backup X" in its wish.` },
    { q: `Do the agents ask, or does the control plane call them?`, options: [{ n: 'Agents ask every 10 seconds', good: 'Simple. No list of open connections. Works through firewalls.', bad: '60,000 callers can flood us after an outage.' }, { n: 'We call the agents', good: 'We control the speed, so we cannot be flooded.', bad: 'We must know and reach each machine at every moment.' }], pick: 0, why: `Ten seconds of delay does not matter for work that takes minutes. We protect ourselves with random offsets, growing waits and the cheap answer "304, nothing new".`, flip: `With a small control plane and a hundred times more machines, let the small side call the large one, or put the plans into files in object storage.` },
    { q: `How fast do we replace a silent machine?`, options: [{ n: 'After 30 seconds', good: 'Short time with two copies.', bad: 'Each reboot starts a copy of 500 GB.' }, { n: 'After about 5 minutes', good: 'Reboots and short network problems go by.', bad: 'Slightly longer risk.' }], pick: 1, why: `The leader has changed already, so no customer is waiting. Filling a new machine takes 42 minutes anyway, so five more do not change much.`, flip: `If a shard has lost two of its three copies, every second counts. Then start at once, and call a person.` }
  ],
  failures: [
    { if: `A workflow worker dies after it created a machine and before it saved the id.`, then: `The next worker repeats the step with the same request id and gets the same machine. If the cloud does not support that, search by our label first. The cleaning job finds what is still left over.` },
    { if: `The complete control plane is down for six hours.`, then: `No query fails. Nobody can create or resize. About 15 machines break in this time, and their shards run with two copies. When it comes back, the loop finds all of them without any list.` },
    { if: `A new version loses data in a rare case.`, then: `It went to 1% of the clusters first, and daily checks compare the copies of a shard with each other. The waves stop. Those clusters are restored from backup plus the log. The other 99% never saw it.` },
    { if: `A whole zone fails.`, then: `Every shard still has two of three copies, and leaders move within seconds. 20,000 machines look broken, but the loop must not replace them. More than 5% broken at the same time means "stop and ask". See [[q:cluster-health|cluster health]].` },
    { if: `The old leader was only frozen for 30 seconds, and wakes up.`, then: `It still believes that it is the leader, with epoch 8. The others are at epoch 9 and refuse its writes. It sees the higher number, steps down and follows.` },
    { if: `The status table is emptied by mistake.`, then: `A naive loop would order 60,000 machines. Ours does nothing, because the reports are missing, and the limit per hour would stop it as well. Within a minute, the agents have reported again.` }
  ],
  mistakes: [
    { m: `Sending queries, or logins, through the control plane.`, fix: `Draw the path of a query. If any box on it belongs to the control plane, move that box.` },
    { m: `One long function with ten steps and no saved progress.`, fix: `Ask "what if it stops here?" after each line. Save the step, and make each step repeatable.` },
    { m: `Promoting a new leader because the old one does not answer.`, fix: `Silence proves nothing. Get a majority, and fence the old one with a higher number.` },
    { m: `Upgrading the next node as soon as the last one has started.`, fix: `Started is not caught up. Wait until every shard has three healthy copies again.` },
    { m: `Running an upgrade and a repair in the same cluster together.`, fix: `Each takes one machine away, and together they take two. Allow one running job per cluster.` },
    { m: `Planning to add capacity after a zone has failed.`, fix: `Everyone else does the same in that hour. Have the capacity before.` }
  ],
  lld: {
    zoom: `We open the <b>Workflow workers</b> box. The reconciler only decides <em>that</em> node 3 must be replaced; the worker has to do it through seven steps, across restarts, crashes and a slow cloud, without ever creating a machine twice. That is where the subtle code lives. The reconciler, the cloud API and the table of job steps stay outside, behind interfaces. The reconciler starts a workflow by inserting a row with inputs such as the zone; the unique rule "one running workflow per cluster" is a database constraint on that insert, so it is not in this code.`,
    flow: [
      `A worker thread calls <code>WorkflowRunner.runOnce()</code>. It asks <code>WorkflowStore.claim</code> for one workflow that is due and has no valid lease. The claim raises the workflow's <code>token</code> by one, so from now on this worker is the owner.`,
      `The runner looks up the list of <code>Step</code> objects for the workflow's <code>Kind</code>, for example REPLACE_NODE, and finds the step it saved last time.`,
      `It builds the step's key, <code>workflowId:stepNumber</code>, which is the same at every attempt, and calls <code>step.run(workflow, key)</code>. <code>CreateMachineStep</code> passes this key to <code>CloudClient.createMachine</code> as the request id, so asking twice returns the same machine.`,
      `The step answers with a <code>StepOutcome</code>. <b>Done</b>: the runner saves the next step number and the results, but only if its token is still the newest, then goes on. <b>Wait</b>: it parks the workflow with a "not before" time and frees itself, for example while 500 GB are copied.`,
      `<b>Failed, but may work later</b>: it parks with a growing pause, 15 seconds, then 30, up to 30 minutes. <b>Failed for good</b>, or failed 8 times: it undoes the steps newest first, marks the workflow failed, and a person is told.`,
      `Before every step it checks the pause switch for the cluster, and stops at that safe point if an operator pulled the brake.`
    ],
    classes: [
      { n: 'WorkflowRunner', kind: 'class', role: `The engine. It knows nothing about machines or databases; it only runs steps in order, saves after each one, and decides between go on, wait, retry and give up.`, has: ['WorkflowStore store', 'Map<Kind, List<Step>> plans', 'Clock clock', 'String workerId'], does: ['boolean runOnce()', 'private void giveUp(Workflow wf, List<Step> steps, String reason)'] },
      { n: 'Workflow', kind: 'record', role: `One long job as it is saved in the <code>workflows</code> table. Immutable: each change makes a new copy, which the store then saves.`, has: ['UUID id', 'UUID clusterId', 'Kind kind', 'int step', 'Map<String, String> results', 'int failures', 'long token'], does: ['Workflow advance(Map<String, String> more)', 'Workflow failedOnce()'] },
      { n: 'Kind', kind: 'enum', role: `The kinds of long job. Each one maps to its own list of steps.`, has: ['CREATE', 'REPLACE_NODE', 'UPGRADE', 'DELETE'] },
      { n: 'Step', kind: 'interface', role: `One small action that is safe to repeat with the same key, plus how to remove what it added. Long waits are not done inside a step; the step answers "Wait".`, does: ['String name()', 'StepOutcome run(Workflow wf, String key)', 'default void undo(Workflow wf, String key)'] },
      { n: 'StepOutcome', kind: 'interface', role: `A sealed interface: only these three records may implement it, so the compiler checks that the runner handles all three.`, has: ['record Done(Map<String, String> results)', 'record Wait(Duration delay, String why)', 'record Failed(String reason, boolean permanent)'] },
      { n: 'CreateMachineStep', kind: 'class', is: 'Step', role: `The step from the deep dive that must never run twice. It uses the key as the cloud's request id, and uses the same key to find the machine again when it has to undo.`, has: ['CloudClient cloud'], does: ['StepOutcome run(Workflow wf, String key)', 'void undo(Workflow wf, String key)'] },
      { n: 'WorkflowStore', kind: 'interface', role: `The <code>workflows</code> table. Every write ends with <code>WHERE token = ?</code>, so a worker that lost its lease changes nothing.`, does: ['Optional<Workflow> claim(String worker, Instant now, Duration lease)', 'boolean save(Workflow wf)  // also extends the lease', 'boolean park(Workflow wf, Instant notBefore)  // releases the lease', 'boolean finish(Workflow wf, boolean ok, String note)', 'boolean paused(UUID clusterId)'] },
      { n: 'CloudClient', kind: 'interface', role: `The cloud API behind our own small interface. <code>Machine</code> is a record of an id and a <code>MachineState</code>: PENDING, RUNNING or FAILED.`, does: ['Machine createMachine(String requestId, String zone, String type)', 'Optional<Machine> findByRequestId(String requestId)', 'void deleteMachine(String machineId)'] }
    ],
    patterns: [
      { p: '[[behavioural-patterns|Command]]', where: 'Step, with run and undo', why: `Each action is an object that can be stored in a list, run later by any worker, repeated, and undone. That is exactly what a job that survives restarts needs. A new kind of job is a new list, not new engine code.` },
      { p: '[[saga|Saga with compensation]]', where: 'giveUp, which calls undo newest first', why: `The steps touch the cloud and the cluster, which share no transaction. When step 5 fails for good, the deep dive says: remove what you added and tell a person. The undo methods do that, in reverse order.` },
      { p: '[[distributed-locks|Lease with a fencing token]]', where: 'Workflow.token and every WorkflowStore write', why: `A worker that hung and woke up still believes it owns the job. The token makes its saves fail, so it stops at the next step.` },
      { p: '[[testable-code|Dependency injection]]', where: 'Constructor of WorkflowRunner and of each Step', why: `The store, the cloud and the clock are passed in. A test can play a worker crash between "created" and "saved" without a single real machine.` }
    ],
    code: { lang: 'Java 21', src: `public final class WorkflowRunner {
  private static final Duration LEASE = Duration.ofMinutes(5);
  private static final int MAX_FAILURES = 8;
  private final WorkflowStore store;
  private final Map<Kind, List<Step>> plans;
  private final Clock clock;
  private final String workerId;

  public WorkflowRunner(WorkflowStore store, Map<Kind, List<Step>> plans, Clock clock, String workerId) {
    this.store = store; this.plans = plans; this.clock = clock; this.workerId = workerId;
  }

  /** Runs one workflow until it finishes, waits, or loses its lease. False: nothing to do. */
  public boolean runOnce() {
    Optional<Workflow> claimed = store.claim(workerId, clock.instant(), LEASE); // token + 1
    if (claimed.isEmpty()) return false;
    Workflow wf = claimed.get();
    List<Step> steps = plans.get(wf.kind());
    while (wf.step() < steps.size()) {
      if (store.paused(wf.clusterId())) {                 // the brake: stop at a safe point
        store.park(wf, clock.instant().plus(Duration.ofMinutes(5)));
        return true;
      }
      Step step = steps.get(wf.step());
      String key = wf.id() + ":" + wf.step();             // the same key at every attempt
      StepOutcome out;
      try {
        out = step.run(wf, key);
      } catch (RuntimeException e) {                      // timeouts, 500s: may work later
        out = new StepOutcome.Failed(step.name() + ": " + e.getMessage(), false);
      }
      int failures = wf.failures();                       // a guard may only read final locals
      switch (out) {
        case StepOutcome.Done d -> {
          Workflow next = wf.advance(d.results());
          if (!store.save(next)) return true;             // someone has a newer token: stop now
          wf = next;
        }
        case StepOutcome.Wait w -> {                      // e.g. 42 minutes of copying data
          store.park(wf, clock.instant().plus(w.delay()));
          return true;                                    // free this worker, come back later
        }
        case StepOutcome.Failed f when !f.permanent() && failures < MAX_FAILURES -> {
          long seconds = Math.min(1800, 15L << failures);  // 15 s, 30 s, 60 s ... 30 min
          store.park(wf.failedOnce(), clock.instant().plusSeconds(seconds));
          return true;
        }
        case StepOutcome.Failed f -> {
          giveUp(wf, steps, f.reason());
          return true;
        }
      }
    }
    store.finish(wf, true, "done");
    return true;
  }

  private void giveUp(Workflow wf, List<Step> steps, String reason) {
    if (!store.save(wf)) return;                          // only the owner may undo
    for (int i = wf.step(); i >= 0; i--)                  // newest first; each undo is repeatable
      steps.get(i).undo(wf, wf.id() + ":" + i);           // the key that run() used
    store.finish(wf, false, reason);                      // a person is told; the loop waits
  }
}

public sealed interface StepOutcome {
  record Done(Map<String, String> results) implements StepOutcome {}
  record Wait(Duration delay, String why) implements StepOutcome {}
  record Failed(String reason, boolean permanent) implements StepOutcome {}
}

public interface Step {
  String name();
  StepOutcome run(Workflow wf, String key);              // must be safe to repeat with the same key
  default void undo(Workflow wf, String key) {}          // remove what run() added, if anything
}

public final class CreateMachineStep implements Step {
  private final CloudClient cloud;
  public CreateMachineStep(CloudClient cloud) { this.cloud = cloud; }
  @Override public String name() { return "create-machine"; }

  @Override public StepOutcome run(Workflow wf, String key) {
    // The key is the request id: asking again returns the same machine, never a second one.
    Machine m = cloud.createMachine(key, wf.results().get("zone"), wf.results().get("type"));
    return switch (m.state()) {
      case RUNNING -> new StepOutcome.Done(Map.of("newMachine", m.id()));
      case PENDING -> new StepOutcome.Wait(Duration.ofSeconds(30), m.id() + " is starting");
      case FAILED  -> new StepOutcome.Failed("cloud gave up on " + m.id(), true);
    };
  }

  @Override public void undo(Workflow wf, String key) {
    // Found by the name we chose before acting, even if its id was never saved.
    cloud.findByRequestId(key).ifPresent(m -> cloud.deleteMachine(m.id()));
  }
}` },
    conc: `<p>Many workers on many machines run <code>runOnce</code> at the same time, but one workflow is only ever driven by one of them. The claim is one SQL update with <code>FOR UPDATE SKIP LOCKED</code> that raises the token, and every later write ends with <code>WHERE id = ? AND token = ?</code>. A worker that hung for ten minutes finds that <code>save</code> returns false, and stops.</p><p>The token protects our table, not the cloud. Between a takeover and the old worker's next save, both may call the cloud once. That is why the request id matters: two calls with one key give one machine. The same idea makes <code>undo</code> safe to repeat.</p><p><code>Workflow</code> is an immutable record and the runner keeps no fields that change, so there is nothing to lock in Java. The lease is 5 minutes, and steps must stay far shorter; anything long becomes a <code>Wait</code>. The rule "one running workflow per cluster" is a unique index, enforced where the reconciler inserts.</p>`,
    extend: `<p>"Restore from a backup" is a new <code>Kind</code> and a new list of steps. <code>WorkflowRunner</code> does not change: open for extension, closed for modification, from [[solid]]. A second cloud provider is a new <code>CloudClient</code>; the steps depend on the interface, not on an SDK. A safer delete, with the 7 days of waiting, is just a step that answers <code>Wait(7 days)</code>.</p><p>What we did not build: steps that run in parallel, branches, or a language to describe workflows. Our jobs are short straight lines. If they grow branches and timers everywhere, use an engine built for this, such as Temporal or AWS Step Functions, rather than growing our own.</p>`,
    test: `<p>Use an in-memory <code>WorkflowStore</code> that checks tokens like the real one, a fake <code>CloudClient</code> that counts machines per request id and can be told to throw or to answer PENDING, and a clock the test moves.</p><ul><li><b>The crash from the deep dive:</b> the cloud creates the machine, then the save fails as if the worker died. A second runner claims the job and runs again. Exactly one machine exists.</li><li>PENDING parks the job for 30 seconds and runs no further step.</li><li>A timeout parks for 15, then 30, then 60 seconds; after 8 failures the undos run newest first and <code>finish(false)</code> is called.</li><li>A newer token appears mid-job: the runner stops and runs no more steps.</li><li>Pause on: the job parks before its next step.</li></ul><p>Then a chaos test: crash the worker after every possible step of REPLACE_NODE, let another worker finish, and check the end state. Claim and token SQL get an integration test against a real PostgreSQL.</p>`
  },
  twists: [
    { q: `Now we run 1 million clusters, 100 times more.`, a: `Go back to Size. About 6,000 machines must now be replaced every day and 200,000 restarted for upgrades, and the agents send about 600,000 small messages a second. One PostgreSQL is no longer "almost boring". Two things change. The pick "agents ask every 10 seconds" moves to plans written as files to object storage, which serves any number of readers, as that decision's flip suggested. And the control plane splits into cells of about a thousand clusters, each with its own database, loop and workers, so a bug stays in one cell. A thin layer on top only knows which cell holds which cluster. The data plane, consensus inside each shard and static stability do not change.` },
    { q: `Now the database is plain PostgreSQL, which has no consensus between its copies.`, a: `Go back to Go deep. The pick "the copies of the shard choose the leader" is no longer available, which is the case that decision's flip named. A new part appears: an agent next to each copy, and a small lock service such as etcd in three zones. The leader's agent holds a lease there. If the lease ends, the agent of the most up-to-date copy takes it and promotes its database. A confirmed write must still be on two copies, so PostgreSQL waits for one synchronous replica before it confirms. The old leader must be fenced: its agent stops it the moment it loses the lease. The lock service is now part of the data plane, so plan for its failure too. Workflows and the loop stay.` },
    { q: `Now large customers want their databases to run inside their own cloud account, where we have no standing access.`, a: `Go back to Draw. Until now our workflows called the cloud API directly to create machines. In the customer's account we may only act through a role they grant us, and they can remove it at any moment. So workflows must treat "permission denied" as a normal answer and stop cleanly instead of retrying for ever. The agents now live in a network we do not control, which makes the pick "agents ask every 10 seconds" even more valuable: they call out to us, and nothing of ours has to reach in. Backups go to the customer's own storage. Static stability becomes a promise to the customer: if they cut us off, their databases keep running. The loop and leader election stay.` }
  ],
  pitch: `I split it in two. The data plane is the database nodes. They serve queries, confirm writes by majority, and elect their own leaders with a rising epoch, so an old leader is refused. The control plane looks after the slow things: creating, replacing, upgrading, backing up. Customers write down the state that they want. A loop compares it with what the agents report, and starts one workflow per cluster if they differ. Each workflow saves every step, and every step can be repeated, so any worker can continue after a crash. Upgrades go node by node, wait for three healthy copies, and roll out in waves from 1% upwards. The main rule is static stability: if the control plane is down for a day, no query fails. And since it has the power to delete everything, it has limits, a pause switch, and backups that it cannot remove.`,
  asks: [
    { q: `Why not let the control plane do the failover? It knows everything.`, a: `It knows everything a few seconds late, and over one network path. And then its availability would be part of the database's availability. I would rather have the copies decide, since they have to agree on each write anyway.` },
    { q: `What is the difference between your loop and your workflows?`, a: `The loop decides what should happen, and it has no memory. The workflow carries out one thing in the right order, and memory is its main job. If a workflow gives up, the loop sees the same difference again, perhaps with a longer wait, and after some attempts it calls a person.` },
    { q: `How do you know that a step is safe to repeat?`, a: `I ask what happens if it runs twice, at worst at the same time. Creating needs a fixed request id. Setting a value is safe by nature. Removing a node is safe if I name the node, and dangerous if I say "remove one". I test it by stopping the worker after every single step.` },
    { q: `Can you go back after an upgrade?`, a: `Yes, node by node, as long as the new file format is not switched on. That is why it is a separate step, some days later. After it, the only way back is to restore a backup, and that loses the newer writes. I want that decision to be visible.` },
    { q: `What happens when a customer changes their mind during an upgrade?`, a: `The wish gets a new generation. The running job ends at the next safe point, where all shards are healthy, and then the loop compares again. I would not break off in the middle of a node.` },
    { q: `Where does the control plane itself store data, and who operates that?`, a: `In a small, ordinary PostgreSQL with a synchronous copy, which is not one of the clusters we operate. It is boring on purpose. We also keep a tested way to rebuild the machine list from the agents and the cloud.` },
    { q: `Would you use Kubernetes for this?`, a: `It gives me the store, the loop and the machine handling, so an operator is a good start. I would check two things: that a failure of the cluster manager does not stop databases, and that its automatic pod moves respect my rule of one node at a time.` }
  ],
  quiz: [
    { q: `The control plane is down. Which of these must still work?`, o: ['Creating a cluster', 'Electing a new leader for a shard', 'Upgrading a version', 'Resizing a disk'], a: 1, why: `Everything that keeps existing clusters serving must work without it. Changes can wait.` },
    { q: `A worker creates a machine and crashes before it saves the id. How do you avoid a second machine?`, o: ['Save the id faster', 'Use only one worker', 'Send a fixed request id that was chosen before', 'Delete all machines without an id'], a: 2, why: `The gap between doing and saving cannot be closed. But if the request has a fixed name, repeating it returns the same machine.` },
    { q: `An old leader wakes up and sends a write with epoch 8. The shard is at epoch 9. What happens?`, o: ['The copies refuse it', 'It is accepted, as it was first', 'Both leaders share the work', 'The shard goes back to 8'], a: 0, why: `This is fencing. The receivers compare the numbers, so the old leader does not need to know that it was replaced.` },
    { q: `Why is each cluster large enough to run on two of three zones from the first day?`, o: ['It is cheaper', 'The database needs it', 'To make upgrades faster', 'In a zone failure, new machines may not be available'], a: 3, why: `Everybody asks the cloud for machines in that hour. A plan that needs no action is the one that works.` },
    { q: `The status store is suddenly empty. What should the loop do?`, o: ['Nothing, until there are fresh reports', 'Create all the machines again', 'Delete all wishes'], a: 0, why: `Missing information is not the same as missing machines. Acting on it would be a disaster made by our own automation.` },
    { q: `Why switch on the new file format days after the last node was upgraded?`, o: ['The disks need time', 'Until then, you can still return to the old version', 'Customers must agree', 'It saves space'], a: 1, why: `The old version cannot read the new format. Waiting keeps the way back open while problems show up.` }
  ],
  recap: [`Separate what must work every second from what may wait an hour, and never let the first depend on the second.`, `Write down the result you want and let a loop close the gap. It repairs what you did not foresee.`, `For long jobs: save after every step, make every step repeatable, and choose names before you act.`, `Silence does not prove death. A majority and a rising number protect you when you are wrong.`, `"Not known" must never be treated as "zero".`, `Have the spare capacity before the failure. A rescue that needs new resources may not get them.`, `Give automation limits, waves and a pause switch that match the damage it could do.`],
  sources: [
    { t: 'AWS: control planes and data planes', u: 'https://docs.aws.amazon.com/whitepapers/latest/aws-fault-isolation-boundaries/control-planes-and-data-planes.html' },
    { t: 'Amazon Builders\' Library: Static stability using Availability Zones', u: 'https://aws.amazon.com/builders-library/static-stability-using-availability-zones/' },
    { t: 'Kubernetes: controllers (desired state and the thermostat)', u: 'https://kubernetes.io/docs/concepts/architecture/controller/' },
    { t: 'Martin Kleppmann: How to do distributed locking (fencing tokens)', u: 'https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html' },
    { t: 'Patroni: what happens when the lock service is down (failsafe mode)', u: 'https://patroni.readthedocs.io/en/latest/dcs_failsafe_mode.html' },
    { t: 'CockroachDB: upgrading a cluster node by node', u: 'https://www.cockroachlabs.com/docs/stable/upgrade-cockroach-version' }
  ]
});
