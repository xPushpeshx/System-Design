SD.q({
  id: 'cluster-health',
  story: `You phone a friend every evening at eight. One evening nobody answers. Is your friend ill, in the shower, or is your own phone broken? You would not call an ambulance. You would try again, then ask a neighbour to knock on the door, and only then worry. A cluster health monitor does exactly this, for thousands of machines, every few seconds.`,
  core: `From a distance, a dead machine, a slow machine and a broken network cable <b>look the same: silence</b>. So the monitor can never be certain. The hard part is to be quick about real failures and slow to believe false ones, and then to act on a guess without making things worse. A monitor that overreacts can break a healthy cluster by itself.`,
  clarify: [
    { q: `How many machines, and where are they?`, a: `5,000 machines in one region, spread over three zones. A zone is a separate building with its own power and network.`, why: `5,000 is small enough for a central monitor. The zones matter because a whole zone can go silent at once, and that needs a different reaction from 5,000 separate failures.` },
    { q: `How quickly must we know about a dead machine?`, a: `Within about 30 seconds.`, why: `This is the main dial. One second would force us to believe very little evidence, and we would be wrong all day. See [[heartbeats]].` },
    { q: `What happens when we say "dead"?`, a: `Traffic stops, its work moves elsewhere, and the machine may be rebooted or replaced.`, why: `The price of a false alarm depends on this. Removing a web server is cheap. Moving 10 TB of data for a machine that was only slow is very expensive.` },
    { q: `Is it only about dead or alive?`, a: `No. A machine can answer and still be useless, for example with a full disk.`, why: `So the heartbeat must carry some local checks, and we need a state between healthy and dead.` },
    { q: `May the system repair machines without a person?`, a: `Yes for single machines. No when many look sick at once.`, why: `Fifty machines failing in the same minute nearly always means one shared cause. Replacing them will not fix it.` },
    { q: `Who uses the answer?`, a: `The scheduler, the load balancers, a dashboard and the on-call person.`, why: `They need one shared answer. If each of them decides alone, one sends traffic to a machine that another is deleting.` }
  ],
  fr: [`Know for each machine whether it is healthy, suspect, unhealthy, dead or in maintenance.`, `Tell other systems within seconds when a state changes.`, `Include local checks: disk, memory, clock, important processes.`, `Repair or replace single bad machines automatically, within strict limits.`, `Let a person mark machines as "in maintenance" and stop all automatic repair with one switch.`],
  out: [`Graphs and long history of numbers (see [[q:metrics-system|metrics collection]])`, `Checking whether the applications give correct answers`, `Choosing whom to wake up (see [[q:oncall-escalation|on-call escalation]])`],
  nfr: [
    { k: 'Detection time', v: 'A crashed machine is marked dead within 30 seconds, 99% of the time', why: 'Until then, requests go to a machine that cannot answer. Callers need [[retries]] to survive those seconds.' },
    { k: 'False alarms', v: 'Fewer than one healthy machine a week declared dead', why: 'Each one moves work for nothing. If it happens daily, people switch the automation off.' },
    { k: 'Safety', v: 'Automation never has more than 1% of the machines in repair at once', why: 'It limits the damage when the monitor itself is wrong. With 5,000 machines, that is 50.' },
    { k: 'Availability', v: 'Survives the loss of one zone', why: 'A zone failure is exactly when the answer is needed.' }
  ],
  est: {
    inputs: [
      { k: 'n', l: 'Machines', v: 5000, min: 10, max: 100000 },
      { k: 'sec', l: 'Seconds between heartbeats', v: 5, min: 1, max: 60 },
      { k: 'miss', l: 'Missed heartbeats before we suspect', v: 3, min: 1, max: 6 },
      { k: 'loss', l: 'Heartbeats lost by the network', v: 1, min: 0.1, max: 10, u: '%' },
      { k: 'mtbf', l: 'Days between real failures of one machine', v: 1000, min: 30, max: 3000 }
    ],
    rows: [
      { l: 'Heartbeats per second at each monitor', f: v => v.n / v.sec, n: 'Tiny messages. One modest server can take this.' },
      { l: 'Messages per second if every machine told every other', f: v => v.n * (v.n - 1) / v.sec, n: 'It grows with the square of the cluster. This is why nobody does it at this size.' },
      { l: 'Time to notice silence', f: v => v.sec * v.miss, u: 's', n: 'Then add the time for a second opinion.' },
      { l: 'Real failures per day', f: v => v.n / v.mtbf, n: 'In a large cluster, something is broken every day. It is normal life.' },
      { l: 'False suspicions per day if one miss is enough', f: v => v.n * 86400 / v.sec * v.loss / 100, n: 'Even a small loss, multiplied by millions of heartbeats, is a flood.' },
      { l: 'False suspicions per day with your setting', f: v => v.n * 86400 / v.sec * Math.pow(v.loss / 100, v.miss), n: 'Assumes losses are independent. In reality they come in groups, so expect more.' },
      { l: 'False ones per year after three peers also fail to reach it', f: v => v.n * 86400 * 365 / v.sec * Math.pow(v.loss / 100, v.miss) * Math.pow(Math.min(1, 4 * v.loss / 100), 3), n: 'A check through a peer uses four messages, so about 4% of them fail. All three must fail.' }
    ],
    so: `The load is small: about 1,000 heartbeats a second. <b>The hard number is the number of wrong guesses.</b> With one missed heartbeat as the rule, there are 864,000 false suspicions a day against 5 real failures. With three misses it drops to about 86, still far more wrong than right. Asking three peers brings it, in theory, to about two a year. So the design effort goes into the second opinion, and hardly any into scale.`
  },
  api: [
    { sig: `POST /v1/heartbeat      (agent -> all three monitors, every 5 s)\n{ "machine": "m-0412", "boot": 17, "seq": 90211,\n  "checks": { "disk": "ok", "memory": "ok", "clockSkewMs": 3, "docker": "failed" } }\n-> 200`, d: `<code>boot</code> goes up at every restart, so an old message from before a reboot cannot confuse us. The monitor uses <b>its own</b> clock for "last seen" and never trusts the time in the message.` },
    { sig: `POST /v1/probe          (monitor -> a peer machine)\n{ "target": "10.2.4.18:7946", "timeoutMs": 500 }\n-> 200 { "reachable": true }`, d: `"Please knock on this door for me." It gives a second opinion over a different network path.` },
    { sig: `GET /v1/machines?state=dead,suspect&watch=true\n-> 200  (stream of changes)\n{ "machine": "m-0412", "state": "dead", "since": "...", "version": 5512 }`, d: `The scheduler and the load balancers keep this stream open. <code>version</code> only goes up, so a reader can continue after a disconnect without missing a change.` },
    { sig: `PUT /v1/machines/m-0412/maintenance\n{ "until": "2026-12-18T06:00:00Z", "reason": "replace disk", "by": "maria" }\n-> 200`, d: `Silence is expected, so nobody is alarmed. It always has an end time, because people forget.` },
    { sig: `POST /v1/remediation/pause\n{ "reason": "network incident in zone B", "by": "maria" }\n-> 200`, d: `The big red button. Detection continues, and every automatic repair stops.` }
  ],
  data: [
    { t: 'last_seen', store: 'Memory of each monitor', cols: [['machine_id', 'string, key'], ['boot, seq', 'bigint'], ['received_at', 'monotonic time', 'A clock that never jumps back'], ['checks', 'map']], why: `It changes 1,000 times a second and is worthless after a minute. If a monitor restarts, it fills again in one heartbeat period. Never write this to a database.` },
    { t: 'machine_state', store: 'Consensus store such as etcd', cols: [['machine_id', 'string, key'], ['zone, role', 'string'], ['state', 'healthy, suspect, unhealthy, dead, maintenance'], ['since', 'timestamp'], ['version', 'bigint', 'Goes up with every change']], why: `The single shared answer. Only <b>changes</b> are written, perhaps a few per minute, so a small store built on [[consensus]] is ideal and survives the loss of a zone.` },
    { t: 'repair_actions', store: 'PostgreSQL', cols: [['action_id', 'uuid, primary key'], ['machine_id', 'string'], ['action', 'drain, restart, reboot, replace'], ['status', 'planned, running, done, failed'], ['reason', 'text'], ['started_at', 'timestamp']], why: `It is used to count how many repairs are running and to explain later why a machine was rebooted at 3 a.m. Without this table, nobody will trust the automation.` }
  ],
  evolve: [
    { n: 'A script that pings every machine', how: `One server pings all machines each minute and sends an email when one does not answer.`, breaks: `A ping is answered by the operating system even when your program has crashed. One lost packet sends an email. And if this one server loses its network, it reports that all 5,000 machines are dead.` },
    { n: 'Machines report, and silence is counted', how: `An agent on each machine sends a heartbeat every 5 seconds with the result of its local checks. Three missed in a row makes a machine suspect.`, breaks: `There are still about 86 wrong suspicions a day, and one monitor sees the world through one network cable.` },
    { n: 'Three monitors and a second opinion', how: `One monitor per zone. Two of the three must agree on the silence, and then they ask three peer machines to try. Only then is the machine dead. The state lives in a replicated store.`, breaks: `The answer is good now, so we connect it to automatic repair. One day a switch fails, 1,600 machines go silent, and the automation starts to replace all of them.` },
    { n: 'Repair with brakes', how: `A separate controller repairs single machines, at most 50 at a time. When more than 10% of a zone looks bad, it stops and calls a person.`, breaks: `Some machines go bad, recover and go bad again, every ten minutes all day, and each change moves work around.` },
    { n: 'Memory for flapping', how: `Going back to healthy needs five quiet minutes. Machines that change state often collect penalty points and are taken out for inspection.`, breaks: `Good for tens of thousands of machines. Beyond that, split into cells of a few thousand, each with its own monitors.` }
  ],
  diagram: {
    nodes: [
      { id: 'node', l: 'Machines with\nan agent', kind: 'client', c: 0, r: 1, d: `Each one sends a small heartbeat every 5 seconds to all three monitors, with the results of its local checks.`, x: `That is the event we are built for. It should be noticed in about 30 seconds.` },
      { id: 'peer', l: 'Three random\npeers', kind: 'client', c: 1, r: 0, d: `Healthy machines that are asked to contact a silent one. They use other cables and switches than the monitor does.`, x: `The probe counts as "no answer". The choice is random each time, so one bad peer cannot keep giving wrong answers.` },
      { id: 'mon', l: 'Monitors, one\nper zone', kind: 'service', c: 2, r: 1, d: `Three copies. Each keeps "last seen" in memory. One of them is the leader and writes state changes, but only when at least two of the three agree.`, x: `With one gone, the other two continue. With two gone, no machine can be declared dead, and the last known state stays. That is the safe side.` },
      { id: 'state', l: 'Cluster state', kind: 'db', c: 3, r: 1, d: `The agreed answer for each machine. It is a small store that uses [[consensus]] over three zones.`, x: `Nobody can change a state. Readers keep their last copy and continue to work with it.` },
      { id: 'use', l: 'Scheduler, load\nbalancers', kind: 'service', c: 4, r: 1, d: `They watch for changes. They stop sending work to a suspect machine and move its work away when it is dead.`, x: `Work is not moved. The monitor is not affected, because it does not depend on them.` },
      { id: 'dash', l: 'Dashboard', kind: 'client', c: 3, r: 0, d: `Shows states, the reason for each one, and the repairs that are running. The pause button is here.`, x: `People use the API or the command line. Nothing else depends on it.` },
      { id: 'ctrl', l: 'Repair\ncontroller', kind: 'worker', c: 3, r: 2, d: `Reads the states and plans gentle steps: drain, restart, reboot, replace. It checks every limit before each step.`, x: `Bad machines wait for repair. They already receive no traffic, so this can wait until it restarts.` },
      { id: 'infra', l: 'Cloud or\nhardware API', kind: 'external', c: 4, r: 2, d: `Can switch a machine off and on, or supply a new one, without help from the machine itself.`, x: `No repairs are possible. The controller retries slowly and tells a person.` },
      { id: 'human', l: 'On-call person', kind: 'external', c: 2, r: 2, d: `Is called when a limit stops the automation, or when the monitor itself is silent.`, x: `The escalation system calls the next person.` },
      { id: 'dog', l: 'Outside\nwatchdog', kind: 'external', c: 1, r: 2, d: `Runs in another region. It checks every minute that the monitors answer and that they have seen fresh heartbeats.`, x: `We lose the check on the checker. It should send a daily sign of life, so that its silence is noticed too.` }
    ],
    edges: [['node', 'mon', 'every 5 s'], ['mon', 'peer', 'please check'], ['peer', 'node', 'knock'], ['mon', 'state', 'changes'], ['state', 'use', 'watch', 1], ['dash', 'state', 'read'], ['state', 'ctrl', 'watch', 1], ['ctrl', 'infra', 'repair'], ['ctrl', 'human', 'limit hit', 1], ['dog', 'mon', 'alive?'], ['dog', 'human', 'page', 1]],
    flows: [
      { n: 'A machine crashes', steps: [['node', 'mon', 'Machine m-0412 loses power. Its heartbeats stop at all three monitors.'], ['mon', 'state', 'After 15 seconds, two monitors agree on the silence. The state becomes "suspect", and new work stops going there.'], ['mon', 'peer', 'The leader asks three random machines: can you reach m-0412?'], ['peer', 'node', 'All three knock and get no answer.'], ['mon', 'state', 'Ten more seconds pass without a heartbeat. The state becomes "dead", about 27 seconds after the crash.'], ['state', 'use', 'The scheduler starts its work on other machines.']] },
      { n: 'A false alarm is stopped', steps: [['node', 'mon', 'A bad cable drops the heartbeats of m-0777 on the way to two of the monitors.'], ['mon', 'state', 'The state becomes "suspect". New work goes elsewhere, but nothing is moved yet.'], ['mon', 'peer', 'The leader asks three peers.'], ['peer', 'node', 'One peer uses a different path and gets an answer.'], ['peer', 'mon', '"It answers me." The machine is alive, and the problem is the network.'], ['mon', 'state', 'It is not declared dead. The state goes back to healthy after five good minutes.']] },
      { n: 'One sick machine is repaired', steps: [['node', 'mon', 'The heartbeat arrives, but it says that the disk check failed.'], ['mon', 'state', 'The state becomes "unhealthy", with the reason.'], ['state', 'ctrl', 'The controller sees it. Only 4 repairs are running, the limit is 50, so it may go on.'], ['ctrl', 'infra', 'It waits until the work has moved away, then reboots. If the check fails again, it asks for a new machine.']] },
      { n: 'A whole zone goes silent', steps: [['node', 'mon', 'A network fault cuts off 1,600 machines within a few seconds.'], ['mon', 'state', 'They become suspect. More than 10% of one zone is affected, so the leader marks "zone B unreachable" and declares no single deaths.'], ['state', 'ctrl', 'The controller sees the zone mark and starts no repairs at all.'], ['ctrl', 'human', 'It calls a person: "1,600 machines silent in zone B, automation is paused".']] }
    ]
  },
  deep: [
    { t: 'Choosing the timeout', h: `<p>There is no correct timeout. There is only a trade. A short one finds real failures fast and is wrong often. A long one is rarely wrong, and users suffer while you wait.</p><p>Start from what can make a <b>healthy</b> machine quiet: a lost packet (under a second), a garbage collection pause (sometimes several seconds), a virtual machine that is moved to other hardware (a few seconds), a very busy CPU that does not let the agent run. Your timeout should be longer than nearly all of these. 15 seconds is.</p><p>Then think about the price of each action, and give each its own waiting time:</p><ul><li><b>Stop new traffic</b> after 15 seconds. It is cheap and easy to undo.</li><li><b>Move its work</b> after about 30 seconds.</li><li><b>Copy its data to a new machine</b> after perhaps 10 minutes or more. Rebuilding terabytes because of a reboot is a waste, and it loads the network when the cluster is already weaker.</li></ul><p>So "dead" is not one decision. It is a ladder, and each step needs more evidence than the one before. Some systems replace the fixed limit by a score that learns the normal rhythm of each machine, but the ladder stays the same.</p>` },
    { t: 'Gossip and SWIM: health checks with no centre', h: `<p>What if there is no central monitor? Each machine could watch every other one, but the messages grow with the square of the group. The <b>SWIM</b> protocol solves this. Every second, each machine does the following:</p><ul><li>Pick <b>one</b> random member and ping it.</li><li>No answer? Ask a few others to ping it for you. This is the indirect probe, and our monitors borrow it.</li><li>Still nothing? Do not say "dead". Say <b>"suspect"</b>, and let the suspect defend itself for some seconds.</li></ul><p>News travels by [[heartbeats|gossip]]: it rides inside the pings that are sent anyway. Each machine tells a few, and those tell a few more, so even 5,000 machines know within some tens of rounds at most.</p><p>The load per machine stays the same at any cluster size, which is the beauty of it. The cost is that members can disagree for a few seconds, and nobody holds the official list.</p><p>A later improvement, Lifeguard, adds a humble idea: if <b>many</b> of my pings fail, maybe the sick one is me. Such a machine becomes slower to accuse others.</p>`, code: `async function round(me, members) {\n  const t = pickRandom(members);\n  if (await ping(t, 200)) return;               // answered within 200 ms\n  const helpers = pickRandom(members, 3);\n  const seen = await Promise.all(helpers.map(h => askToPing(h, t, 500)));\n  if (seen.some(ok => ok)) return;              // alive, my own path is bad\n  gossip({ type: 'suspect', who: t.id, inc: t.inc });\n  // t can answer: gossip({ type: 'alive', who: t.id, inc: t.inc + 1 })\n  // only t itself may raise its number, so old rumours always lose\n}` },
    { t: 'When the monitor is the one that is cut off', h: `<p>A monitor that loses its network sees 5,000 silent machines. From the inside, this looks exactly like the end of the world. Three rules protect us.</p><ul><li><b>Majority.</b> A state change needs two of three monitors, in different zones. A monitor that is alone cannot change anything, because the state store also needs a majority (see [[quorum]]). No majority means no new deaths. Being unable to decide is safer than deciding wrongly.</li><li><b>Self-doubt.</b> If a monitor loses more than 10% of its machines within a minute, it should suspect itself first.</li><li><b>A view from outside.</b> The watchdog in another region calls a person when the monitors are quiet.</li></ul><p>There is a second trap. A machine declared dead may still be running and still be <b>writing</b>. If its work was a database primary, starting a new one gives you two. So work that must exist only once needs more than a health check: it needs a lease that the old machine loses by itself when it is cut off, and a number that storage uses to refuse the old owner. See [[distributed-locks]]. A health monitor gives hints. It can never promise that a machine has stopped.</p>` },
    { t: 'Flapping', h: `<p>A machine with a loose cable is healthy, dead, healthy, dead. Each change moves work away and back. This can cost more than the fault itself.</p><p>The first tool is <b>hysteresis</b>: make the way back harder than the way out. Fifteen seconds of silence makes a machine suspect, but five minutes of perfect heartbeats are needed before it is healthy again. A heating thermostat works the same way: it switches on at 19 degrees and off at 21, so it does not click all day.</p><p>The second tool is <b>memory</b>. Each time the state turns bad, add a penalty point. The points fade, for example by half every 30 minutes. Above a limit, the machine goes to quarantine: no work, no automatic return, and a ticket for a person.</p><p>With half-lives, two failures in a month mean nothing, and four in an hour mean a lot. Ask what the flapping machines have in common too. Four of them behind one switch is one problem, not four.</p>`, code: `function onBad(m, now) {\n  const halves = (now - m.lastBad) / (30 * 60);   // seconds -> half-lives\n  m.penalty = m.penalty * Math.pow(0.5, halves) + 1;\n  m.lastBad = now;\n  if (m.penalty > 2.5) quarantine(m);             // a person must release it\n}` },
    { t: 'Repairing without causing the outage', h: `<p>Automatic repair is a machine that can switch off other machines. Treat it with respect.</p><ul><li><b>Gentle first.</b> Restart the process, then reboot, then replace. Try each step once, and wait to see whether it helped.</li><li><b>Limit the number.</b> At most 1% at once, at most two in the same role, and never the last healthy copy of some data.</li><li><b>Limit the speed.</b> If twenty repairs in an hour is unusual, stop at twenty and ask a person.</li><li><b>Stop on mass failure.</b> When many look bad, the cause is probably shared: a network fault, a bad release, or a bug in the health check. Repair cannot help, and it removes machines that may still be doing useful work.</li></ul><p>Amazon's article on health checks describes the same attitude: remove one bad server, but keep the traffic flowing when the whole fleet appears sick. Kubernetes does something similar: it slows or stops moving work when a large share of a zone is unhealthy.</p><p>Also test the health check itself. A new check that has a bug will fail on all 5,000 machines in the same second. Release a new check in "report only" mode first, then let it act.</p>` },
    { t: 'Alive but useless', h: `<p>The worst machines are those that send perfect heartbeats and fail every request. People call this a <b>grey failure</b>. The agent is a small separate program, so it can run happily beside a dead application.</p><p>Worse, a broken server is often <b>fast</b>. Returning an error takes 1 ms, so a load balancer that prefers quick servers sends it more and more traffic.</p><p>Use three kinds of evidence:</p><ul><li><b>Local checks</b> in the heartbeat: can I write to the disk, is the clock right, is the process there? They concern this machine only, so acting on them is fairly safe.</li><li><b>What callers see.</b> The error rate for each machine, compared with its neighbours. If one has 30% errors and the others 0.1%, it is that machine.</li><li><b>Shared dependencies</b>, such as the database. Report these, but do not remove a machine for them. When the database is down, every machine fails this check together, and removing all of them helps nobody.</li></ul>` }
  ],
  decisions: [
    { q: `Central monitors or pure gossip?`, options: [{ n: 'Central monitors', good: 'One clear answer. Easy to understand, limit and debug.', bad: 'Must itself be replicated and watched.' }, { n: 'Gossip between all machines (SWIM)', good: 'No centre to lose. The same load per machine at any size.', bad: 'Members disagree for seconds. Harder to see what happened.' }], pick: 0, why: `1,000 small messages a second need no clever protocol, and our users need one shared answer. We take the best idea from SWIM, the indirect probe, and leave the rest.`, flip: `If the machines themselves need to know each other, as in a distributed database or cache, or if there is no place to run a monitor, gossip is the natural fit.` },
    { q: `Do machines report, or does the monitor ask?`, options: [{ n: 'Machines send heartbeats', good: 'Can carry local checks. Works through firewalls.', bad: 'Silence is ambiguous. A broken agent looks like a broken machine.' }, { n: 'The monitor asks each machine', good: 'Tests the path that real traffic uses.', bad: 'The monitor must reach every machine.' }], pick: 0, why: `The local checks are worth a lot, and the load is even. We still ask actively, through peers, but only when a machine is silent.`, flip: `For web servers behind a load balancer, let the load balancer ask, because it tests exactly what the users need.` },
    { q: `What do we do when 30% of the machines look dead?`, options: [{ n: 'Repair them all, faster', good: 'Correct if they really died one by one.', bad: 'If the cause is shared, we destroy what still works.' }, { n: 'Freeze and call a person', good: 'Cannot make it worse.', bad: 'Recovery waits for a human, perhaps ten minutes.' }], pick: 1, why: `Independent failures do not arrive in groups of 1,500. A shared cause is far more likely, and our picture of the world is probably wrong at that moment.`, flip: `For machines without state that can be replaced in a minute, adding <em>extra</em> ones during the freeze is safe. Only deleting is dangerous.` },
    { q: `Where does "last seen" live?`, options: [{ n: 'In the database', good: 'Survives a restart of the monitor.', bad: '1,000 writes a second for data that is useless in a minute.' }, { n: 'In memory', good: 'Free and fast.', bad: 'After a restart we know nothing for some seconds.' }], pick: 1, why: `Heartbeats refill the memory in 5 seconds. A restarted monitor must wait for a full timeout before it accuses anyone, and that one rule removes the danger.`, flip: `With a heartbeat every hour, as for sensors on a battery, write it down, because you cannot wait for the next one.` }
  ],
  failures: [
    { if: `The leader among the monitors crashes.`, then: `Its lease runs out after about 10 seconds and another monitor takes over. It has the same heartbeats in its own memory, so it continues at once. Detection is late by those seconds.` },
    { if: `A monitor restarts with empty memory.`, then: `It has never seen anybody, which must not be read as "everybody is dead". It stays quiet until it has listened for one full timeout, and the other two keep the majority.` },
    { if: `The network is slow for everybody for 20 seconds.`, then: `Many machines become suspect together. The 10% rule stops all deaths and repairs. When heartbeats return, the suspicions clear, and the lesson is in the history.` },
    { if: `A new release of the agent crashes on every machine.`, then: `All heartbeats stop, while the machines work perfectly. The mass rule freezes repairs, and peers still reach the machines. Roll out agents in small steps (see [[deployment]]), because the agent runs everywhere.` },
    { if: `A repair does not help, and the controller tries again and again.`, then: `Each machine gets one try per step and then goes to quarantine. Without this rule, a broken image would be rebooted forever.` },
    { if: `The state store loses its majority.`, then: `No state can change, so nobody is declared dead and nothing is repaired. Load balancers keep their last list and their own quick checks, so traffic still avoids machines that refuse connections.` }
  ],
  mistakes: [
    { m: `Saying "if there is no heartbeat, the machine is dead".`, fix: `Say "it is suspect". Then list what else could explain the silence, and how you find out.` },
    { m: `One monitor in one place.`, fix: `Its own network fault looks like a total outage. Use several places and a majority.` },
    { m: `Choosing a very short timeout to be fast.`, fix: `Calculate the false alarms. 5,000 machines send 86 million heartbeats a day, so rare events happen all the time.` },
    { m: `Putting the database check in the health check of every web server.`, fix: `When the database is slow, all servers fail together and you lose the whole site. Act on local problems and report shared ones.` },
    { m: `Repair without a limit.`, fix: `Always name the maximum number, the maximum speed and the stop button.` },
    { m: `Using the timestamp from the machine to decide how old a heartbeat is.`, fix: `Its clock may be wrong. Use the moment of arrival on your own clock. See [[clocks]].` }
  ],
  lld: {
    zoom: `We open the <b>Monitors</b> box, and inside it the decision logic of the leader: the state machine that turns heartbeats, the other monitors' opinions and peer probes into "suspect", "dead" or "healthy again". Every rule on this page lives here: the ladder of waiting times, two of three monitors, the indirect probe, the zone brake, the five calm minutes and the listening period after a restart. The HTTP endpoint, etcd, the peer machines and the other monitors stay outside behind interfaces. The repair controller is a separate box with its own brakes.`,
    flow: [
      `Every 5 seconds a heartbeat arrives. <code>LastSeenTable.record(hb)</code> stores the arrival time from the monitor's own <b>monotonic</b> clock, ignores messages from an older boot or with an older sequence number, and restarts the "good since" time after any gap or failed check.`,
      `Once a second, the leader calls <code>HealthEvaluator.tick()</code>. If this monitor started less than 25 seconds ago, it does nothing: an empty memory is not evidence.`,
      `For each <code>MachineRecord</code> from <code>StateStore.current()</code>, <code>next(machine, now)</code> proposes at most one <code>Transition</code>. Silent for 15 seconds and <code>OtherMonitors.alsoSilent</code> agrees: suspect. A failed local check: unhealthy.`,
      `A suspect silent for 25 seconds needs one more piece of evidence: <code>PeerProber.resultFor</code> must report that three random peers also failed. If any peer reached it, the network is the problem and the machine stays suspect.`,
      `Before writing, the evaluator counts troubled machines per zone, including the planned changes. Above 10% of a zone, "suspect" is still written, but "dead" is not, and a zone alarm goes on instead.`,
      `Each change is written with <code>StateStore.compareAndSet</code> on the machine's version, so a change made by a person in the meantime always wins. The scheduler and load balancers see it through their watch.`
    ],
    classes: [
      { n: 'HealthEvaluator', kind: 'class', role: `The leader's brain. Proposes transitions from evidence, applies the zone brake, and writes changes. Holds no state of its own except its start time.`, has: ['LastSeenTable seen', 'OtherMonitors others', 'PeerProber peers', 'StateStore store', 'LongSupplier nanos  // System::nanoTime', 'long startedAt'], does: ['void tick()', 'Optional<Transition> next(MachineRecord m, long now)'] },
      { n: 'LastSeenTable', kind: 'class', role: `"Last seen" in memory, about 1,000 updates a second. Knows nothing about states; it only records evidence correctly.`, has: ['ConcurrentHashMap<String, Seen> table', 'record Seen(long boot, long seq, long receivedNanos, long goodSinceNanos, boolean checksOk)'], does: ['void record(Heartbeat hb)', 'Optional<Seen> get(String machineId)'] },
      { n: 'Heartbeat', kind: 'record', role: `What the agent sends. The machine's own timestamp is deliberately not part of it, because its clock may be wrong.`, has: ['String machineId', 'long boot', 'long seq', 'Map<String, String> checks'], does: ['boolean allChecksOk()  // disk, memory, clock skew under 500 ms, processes'] },
      { n: 'MachineState', kind: 'enum', role: `The five states from the requirements. Only <code>HealthEvaluator</code> moves a machine between the first four; people set maintenance.`, has: ['HEALTHY', 'SUSPECT', 'UNHEALTHY', 'DEAD', 'MAINTENANCE'] },
      { n: 'MachineRecord', kind: 'record', role: `One machine as stored in etcd, with the version that makes every write a compare-and-set.`, has: ['String id', 'String zone', 'MachineState state', 'long version'] },
      { n: 'Transition', kind: 'record', role: `A proposed change with its reason in words, so the dashboard and the 3 a.m. post-mortem can say why.`, has: ['String machineId', 'MachineState to', 'String reason'] },
      { n: 'OtherMonitors', kind: 'interface', role: `Asks the two monitors in the other zones whether they also miss this machine. True if at least one agrees, which makes two of three.`, does: ['boolean alsoSilent(String machineId, long forNanos)'] },
      { n: 'PeerProber', kind: 'interface', role: `The indirect probe. Starts a check through three random peers if none is running, and returns the result when it is known.`, does: ['Optional<Boolean> resultFor(String machineId)  // empty: still probing'] },
      { n: 'StateStore', kind: 'interface', role: `The consensus store. Writes only succeed with a majority, so a cut-off leader cannot change anything.`, does: ['Map<String, MachineRecord> current()', 'boolean compareAndSet(String id, long expectedVersion, MachineState to, String reason)', 'void setZoneAlarm(String zone, boolean on)'] }
    ],
    patterns: [
      { p: '[[state-machines|State machine]]', where: 'The switch over MachineState in next()', why: `Each state has its own exits and its own evidence: suspect needs two monitors, dead needs peers too, healthy again needs five calm minutes. Writing it as one switch makes the ladder from the deep dive visible, and the compiler checks every state is handled.` },
      { p: 'Optimistic concurrency (compare-and-set)', where: 'StateStore.compareAndSet with the version', why: `A person may put a machine into maintenance while the leader decides it is dead. The version check means the leader's older view loses, instead of overwriting the human.` },
      { p: '[[testable-code|Dependency injection]] of time', where: 'LongSupplier nanos', why: `Every rule here is about time. With an injected clock, a test can move 25 seconds forward in one line and check that a crashed machine becomes dead, without sleeping.` }
    ],
    code: { lang: 'Java 21', src: `// import static MachineState.*;   (HEALTHY, SUSPECT, ... are used unqualified below)

public final class LastSeenTable {
  public record Seen(long boot, long seq, long receivedNanos, long goodSinceNanos, boolean checksOk) {}
  private static final long QUIET_GAP = TimeUnit.SECONDS.toNanos(15);
  private final ConcurrentHashMap<String, Seen> table = new ConcurrentHashMap<>();
  private final LongSupplier nanos;                        // monotonic: never jumps back
  public LastSeenTable(LongSupplier nanos) { this.nanos = nanos; }

  public void record(Heartbeat hb) {
    long now = nanos.getAsLong();                          // OUR clock, not the machine's
    boolean ok = hb.allChecksOk();
    table.compute(hb.machineId(), (id, old) -> {           // atomic per machine
      if (old != null && (hb.boot() < old.boot() || (hb.boot() == old.boot() && hb.seq() <= old.seq())))
        return old;                                        // late message from before a reboot
      boolean steady = old != null && old.checksOk() && now - old.receivedNanos() < QUIET_GAP;
      return new Seen(hb.boot(), hb.seq(), now, ok && steady ? old.goodSinceNanos() : now, ok);
    });
  }
  public Optional<Seen> get(String id) { return Optional.ofNullable(table.get(id)); }
}

public final class HealthEvaluator {
  private static final long SUSPECT_AFTER = TimeUnit.SECONDS.toNanos(15);
  private static final long DEAD_AFTER = TimeUnit.SECONDS.toNanos(25);
  private static final long CALM_FOR = TimeUnit.MINUTES.toNanos(5);   // the hard way back
  private static final double ZONE_LIMIT = 0.10;
  private final LastSeenTable seen; private final OtherMonitors others;
  private final PeerProber peers;   private final StateStore store;
  private final LongSupplier nanos; private final long startedAt;

  public HealthEvaluator(LastSeenTable s, OtherMonitors o, PeerProber p, StateStore st, LongSupplier n) {
    seen = s; others = o; peers = p; store = st; nanos = n; startedAt = n.getAsLong();
  }

  /** Every second, on the leader only. */
  public void tick() {
    long now = nanos.getAsLong();
    if (now - startedAt < DEAD_AFTER) return;              // empty memory is not "everyone is dead"
    Map<String, MachineRecord> all = store.current();
    Map<String, Transition> planned = new HashMap<>();
    for (MachineRecord m : all.values()) next(m, now).ifPresent(t -> planned.put(m.id(), t));

    Map<String, Long> size = new HashMap<>(), troubled = new HashMap<>();
    for (MachineRecord m : all.values()) {                 // count zones AFTER the planned changes
      MachineState s = planned.containsKey(m.id()) ? planned.get(m.id()).to() : m.state();
      size.merge(m.zone(), 1L, Long::sum);
      if (s == SUSPECT || s == UNHEALTHY || s == DEAD) troubled.merge(m.zone(), 1L, Long::sum);
    }
    for (Transition t : planned.values()) {
      MachineRecord m = all.get(t.machineId());
      boolean mass = troubled.getOrDefault(m.zone(), 0L) > size.get(m.zone()) * ZONE_LIMIT;
      if (mass && t.to() == DEAD) continue;                // shared cause: suspect yes, dead no
      store.compareAndSet(m.id(), m.version(), t.to(), t.reason());   // a human's change wins
    }
    size.forEach((zone, n) -> store.setZoneAlarm(zone, troubled.getOrDefault(zone, 0L) > n * ZONE_LIMIT));
  }

  Optional<Transition> next(MachineRecord m, long now) {
    Optional<LastSeenTable.Seen> s = seen.get(m.id());
    long silent = s.map(x -> now - x.receivedNanos()).orElse(now - startedAt);
    boolean calm = s.isPresent() && s.get().checksOk() && silent < SUSPECT_AFTER
        && now - s.get().goodSinceNanos() > CALM_FOR;
    return switch (m.state()) {
      case MAINTENANCE -> Optional.empty();                // silence is expected
      case HEALTHY, UNHEALTHY -> {
        if (silent > SUSPECT_AFTER && others.alsoSilent(m.id(), SUSPECT_AFTER))   // two of three
          yield Optional.of(new Transition(m.id(), SUSPECT, "no heartbeat at two monitors"));
        if (m.state() == HEALTHY && s.isPresent() && !s.get().checksOk())
          yield Optional.of(new Transition(m.id(), UNHEALTHY, "a local check failed"));
        yield m.state() == UNHEALTHY && calm
            ? Optional.of(new Transition(m.id(), HEALTHY, "five calm minutes")) : Optional.empty();
      }
      case SUSPECT -> {
        if (calm) yield Optional.of(new Transition(m.id(), HEALTHY, "five calm minutes"));
        if (silent < DEAD_AFTER) yield Optional.empty();
        Optional<Boolean> reached = peers.resultFor(m.id());    // starts a probe if none is running
        yield reached.isPresent() && !reached.get()
            ? Optional.of(new Transition(m.id(), DEAD, "silent 25 s, three peers failed too"))
            : Optional.empty();                            // a peer got through: blame the network
      }
      case DEAD -> calm
          ? Optional.of(new Transition(m.id(), HEALTHY, "back for five calm minutes")) : Optional.empty();
    };
  }
}` },
    conc: `<p>Two kinds of threads meet in a monitor. HTTP threads call <code>record</code> about 1,000 times a second; one timer thread calls <code>tick</code>. They share only the <code>LastSeenTable</code>. <code>ConcurrentHashMap.compute</code> runs the update function atomically for one key, so two heartbeats from the same machine cannot interleave and lose the newer one. <code>Seen</code> is an immutable record, so <code>tick</code> always reads a complete entry.</p><p>All time comes from a <b>monotonic</b> clock (<code>System.nanoTime</code>), which never jumps when NTP corrects the wall clock. A jump of the wall clock by 30 seconds would otherwise mark the whole cluster silent at once.</p><p>Between machines, safety comes from the consensus store, not from Java. Only the leader writes, its lease ends if it is cut off, and every write is a compare-and-set on the version. Two monitors that briefly both think they lead cannot both apply a stale change. See [[distributed-locks]].</p>`,
    extend: `<p>New evidence fits without touching the state machine's shape. The "alive but useless" deep dive adds caller error rates: a new input to <code>next</code>, and one more reason for <code>UNHEALTHY</code>. Flapping penalties belong to the repair controller, which reads transitions; the evaluator does not need to know. For the twist with shop servers on bad internet lines, <code>LastSeenTable</code> gets a stored version, and the times become minutes instead of seconds: constants, not new classes. Each class keeps one job (Single Responsibility, from [[solid]]).</p><p>What we did not abstract: the time constants are plain constants, and the transitions are one switch, not a rules engine. There are few rules, they are safety rules, and a reviewer must be able to read all of them in one screen.</p>`,
    test: `<p>Every test injects a fake clock (a <code>long</code> the test moves) and fakes for the other monitors, the prober and the store. One behaviour each: a fresh evaluator changes nothing in its first 25 seconds; 16 seconds of silence with agreement gives <code>SUSPECT</code>, without agreement gives nothing; at 26 seconds with failed peers gives <code>DEAD</code>, with one successful peer stays <code>SUSPECT</code>; a heartbeat from boot 16 after boot 17 is ignored; a recovered machine becomes healthy only after five minutes, and a single new gap restarts that wait.</p><p>The zone test: 200 machines in zone B go silent together; all become suspect, none become dead, and the zone alarm is on. A compare-and-set failure test: the store rejects a write because a person set maintenance, and the next tick proposes nothing for that machine. In production, the weekly "switch off one machine" drill measures the real detection time.</p>`
  },
  twists: [
    { q: `Now a dead machine must be taken out of traffic within 3 seconds, not 30.`, a: `Go back to Size. With a heartbeat every 5 seconds this is impossible, and with one every second and one miss as the rule, the estimate gives hundreds of thousands of false suspicions a day. So split the answer in two. Stopping traffic is cheap and easy to undo, so the load balancers do it themselves with fast checks and real request errors, and take the machine back the moment it answers. This is the case the second decision's flip named. "Dead", with work moved and repairs, keeps its 30 seconds, its two monitors and its peer checks, because a mistake there costs terabytes of copying. The monitors, the state store and the brakes do not change.` },
    { q: `Now the machines are 20,000 small servers in shops, on ordinary internet lines that often fail at night.`, a: `Go back to Ask. A silent shop now usually means a broken line, not a broken server, and nobody can repair a line from here. Peer checks lose their value, because a peer in another shop sees the same internet as we do. Heartbeats drop to one a minute to save data, so the pick "last seen in memory" flips to storing it, as that decision's flip said for rare heartbeats. "Dead" is no longer a reason to move work: the shop's server must keep selling alone and sync later. Automatic repair shrinks to "restart the program at the next contact". The mass rule matters even more: 3,000 shops silent at once is a provider outage. Zones become internet providers and cities.` },
    { q: `Now we must watch rented machines on which we may not install any agent.`, a: `Go back to Contract. The pick "machines send heartbeats" flips to the other option, "the monitor asks". Each monitor now probes every machine on the ports its programs use. That tests the real path, but the local checks are lost: we no longer see a full disk or a wrong clock until a program fails. So two new sources appear. The provider's status API reports hardware faults and planned maintenance, and the programs themselves report errors through their own [[observability|metrics]]. Peers can still probe, so the second opinion stays. The load is still small: 5,000 machines checked every 5 seconds by three monitors is about 3,000 probes a second. The state store, the brakes and the flapping rules stay.` }
  ],
  pitch: `Each of the 5,000 machines runs a small agent that sends a heartbeat with local checks every 5 seconds to three monitors, one per zone. That is only a thousand messages a second, so scale is not the problem. Wrong guesses are. Three missed heartbeats make a machine suspect, and we stop giving it new work. Then two monitors must agree, and three random peers must also fail to reach it, before we call it dead, after about 30 seconds. State changes go to a small consensus store that the scheduler and the load balancers watch. A separate controller repairs single machines, gentle steps first, never more than 1% at once. If over 10% of a zone looks bad, it stops and calls a person, because that is a shared cause. The biggest risk is our own automation acting on a wrong picture, so most of the rules are brakes.`,
  asks: [
    { q: `Can you ever be sure that a machine is dead?`, a: `From the network alone, no. A slow machine and a dead one look the same. I can be sure only if I switch off its power through the hardware API. So for work that must not run twice, I rely on leases and fencing, and I treat the health state as a good hint.` },
    { q: `Why send heartbeats to three monitors and not one?`, a: `So that three places hold an opinion. If only one is deaf, the other two disagree with it and nothing happens. It triples a load that was tiny to begin with.` },
    { q: `How would it look with 100,000 machines?`, a: `I would split them into cells of a few thousand, each with its own three monitors, and a thin layer on top that only collects totals. The heartbeats are still affordable. What I want is that a bug in one monitor can only hurt one cell.` },
    { q: `What if the agent dies but the machine is fine?`, a: `The heartbeats stop, but the peers get an answer from the operating system. That combination tells us "agent problem". We restart the agent and do not move the work. A local supervisor should do this before we even notice.` },
    { q: `How do you test this safely?`, a: `We switch off single machines on purpose every week and measure the detection time. For the brakes, we run the controller in report-only mode and feed it a recorded zone failure. If it plans more than 50 repairs, the test fails.` },
    { q: `Who decides the 10% and the 1%?`, a: `They start as judgement. Then I look at history: what is the highest number of unrelated failures we ever had in one hour? The limit goes above that. A limit that trips every week will be ignored or removed.` },
    { q: `Is this not what Kubernetes does already?`, a: `A large part of it, yes: node heartbeats, a grace period, and slower eviction when a zone looks bad. If we run on Kubernetes, I would use that and only add hardware checks and repair. I would want to understand its limits before I rely on them.` }
  ],
  quiz: [
    { q: `One monitor suddenly reports all 5,000 machines as silent. What is the most likely cause?`, o: ['A power failure everywhere', 'The monitor has lost its own network', 'An attack', 'A bug in all the agents'], a: 1, why: `One fault close to the observer explains everything. That is why a majority of monitors in different places must agree.` },
    { q: `Why ask other machines to contact the silent one?`, o: ['They are faster', 'To share the load of the monitor', 'They use a different network path, so one bad link cannot cause a false alarm', 'The silent machine trusts them'], a: 2, why: `An indirect probe separates "the machine is down" from "my road to it is blocked".` },
    { q: `40% of one zone becomes unhealthy within a minute. What should the repair controller do?`, o: ['Stop and call a person', 'Replace the machines one by one, quickly', 'Reboot all of them together', 'Ignore it until tomorrow'], a: 0, why: `So many failures together have a shared cause. Repairs cannot fix it and may destroy machines that still work.` },
    { q: `A machine must be quiet for 15 s to become suspect, but good for 5 minutes to be healthy again. Why the difference?`, o: ['To save messages', 'Recovery takes five minutes to calculate', 'It is a mistake, they should be equal', 'So that an unstable machine does not move work back and forth'], a: 3, why: `This is hysteresis. An easy way out and a hard way back stops the flapping.` },
    { q: `A web server's health check also tests the shared database. The database gets slow. What happens?`, o: ['Only the slow servers are removed', 'All servers fail together and the site goes down completely', 'The database recovers faster', 'Nothing, the check is correct'], a: 1, why: `A shared dependency fails for everybody at once. Pages that did not even need the database are lost too.` },
    { q: `Two monitors of three are down. What should the last one do?`, o: ['Take over and decide alone', 'Declare the two other zones dead', 'Keep listening, but change no states', 'Restart all agents'], a: 2, why: `It cannot know whether the others died or whether it is alone. Keeping the last known state is the safe choice.` }
  ],
  recap: [`Silence is ambiguous. You can only collect evidence, never proof.`, `Multiply a rare error by the number of events before you call it rare.`, `A second opinion over a different path is worth more than a longer timeout.`, `Match the evidence to the price of the action: stopping traffic needs little, moving data needs a lot.`, `When many things fail together, look for one shared cause and stop the automation.`, `Make the way back harder than the way out, and flapping stops.`, `A monitor needs a majority, some self-doubt and somebody outside who watches it.`],
  sources: [
    { t: 'SWIM: Scalable Weakly-consistent Infection-style Process Group Membership Protocol (paper)', u: 'https://www.cs.cornell.edu/projects/Quicksilver/public_pdfs/SWIM.pdf' },
    { t: 'Lifeguard: Local Health Awareness for More Accurate Failure Detection (paper)', u: 'https://arxiv.org/abs/1707.00788' },
    { t: 'Amazon Builders\' Library: Implementing health checks', u: 'https://aws.amazon.com/builders-library/implementing-health-checks/' },
    { t: 'Kubernetes documentation: Nodes (heartbeats and rate limits on eviction)', u: 'https://kubernetes.io/docs/concepts/architecture/nodes/' },
    { t: 'HashiCorp memberlist: a gossip library based on SWIM', u: 'https://github.com/hashicorp/memberlist' }
  ]
});
