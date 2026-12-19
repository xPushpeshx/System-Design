SD.q({
  id: 'wire-transfer',
  story: `A village keeps everybody's money in one locked room, with a big book on the table. If Ana wants to give Ben 100, no coins move. The clerk writes two lines in the book: "Ana, minus 100" and "Ben, plus 100". He always writes both lines or none, and he never uses an eraser. If Ben lives in the next village, the clerk writes "Ana, minus 100" and "on the road, plus 100", and sends a rider. The money stays "on the road" in the book until the other village confirms. A transfer API is that clerk, with that book, and with many riders.`,
  core: `A transfer must change two accounts <b>together or not at all</b>, while thousands of other transfers touch the same accounts. Inside one bank, a database transaction does this. As soon as the money leaves for another bank, no transaction can cover both sides. Messages get lost, answers come days later, and a sent wire cannot be taken back. Never creating or losing a cent through all of that is the problem.`,
  clarify: [
    { q: `Do both accounts belong to our bank?`, a: `Sometimes. About 30% stay inside, 70% go to other banks.`, why: `Inside, one transaction finishes the job in milliseconds. Outside, it becomes a process that lasts minutes or days and needs states.` },
    { q: `May an account go below zero?`, a: `No.`, why: `So the check "is there enough?" and the subtraction must be one step. Otherwise two transfers can spend the same money.` },
    { q: `How fast must a transfer be?`, a: `Accepted in under a second. Inside the bank it is done at once. To other banks it depends on the network used.`, why: `The API answers "accepted", and the customer follows the status. We cannot promise a time that another company controls.` },
    { q: `Are there limits and legal checks?`, a: `Yes. A daily limit for each customer, and every transfer is compared with lists of sanctioned people.`, why: `Some transfers must stop and wait for a human. So there is a state that can last for hours, and the money must be safe during that time.` },
    { q: `Can a transfer be cancelled?`, a: `Until it is sent. Afterwards we can only ask for the money back.`, why: `The Federal Reserve describes Fedwire transfers as final and irrevocable once processed. So all checks must happen before sending.` },
    { q: `How many transfers?`, a: `5 million a day. On payday the peak is ten times the average.`, why: `About 580 a second at peak. One well-built database can do that. Correctness is the difficulty.` }
  ],
  fr: [`Send an amount from one account to another, inside or outside the bank.`, `Refuse when there is not enough money or a limit is reached.`, `Never carry out the same request twice.`, `Show the state of a transfer and its history.`, `Stop suspicious transfers for review by a person.`, `Handle returned transfers and correct mistakes.`],
  out: [`Opening accounts and checking identity`, `Card payments (see [[q:card-processing|card processing]])`, `Exchanging currencies`, `Scheduled and repeating transfers (see [[q:job-scheduler|job scheduler]])`],
  nfr: [
    { k: 'Conservation', v: 'The sum of all entries of a transfer is always zero', why: 'This one rule means that no money is created and none is lost. It can be checked by a machine at any time.' },
    { k: 'No double spending', v: 'A balance never falls below zero', why: 'Money that left the bank twice is very hard to get back.' },
    { k: 'Durability', v: 'An accepted transfer survives the loss of a data centre', why: 'We told the customer "accepted". The record is in two places before we say it.' },
    { k: 'Availability', v: '99.95%', why: 'If we are unsure, we refuse to transfer. A short "try again later" is better than wrong balances, so consistency comes first.' },
    { k: 'Auditability', v: 'Every change explained, kept for years', why: 'Who, when, why, and on whose request. Regulators ask for it, and so will angry customers.' }
  ],
  est: {
    inputs: [
      { k: 'tx', l: 'Transfers per day', v: 5e6, min: 1000, max: 5e8 },
      { k: 'peak', l: 'Peak compared with average', v: 10, min: 1, max: 50, u: 'times' },
      { k: 'inside', l: 'Transfers inside our bank', v: 30, min: 1, max: 100, u: '%' },
      { k: 'amt', l: 'Average amount, in euros', v: 500, min: 1, max: 100000 },
      { k: 'hit', l: 'Transfers stopped for review', v: 0.1, min: 0.01, max: 5, u: '%' },
      { k: 'min', l: 'Minutes a person needs for one review', v: 5, min: 1, max: 60 }
    ],
    rows: [
      { l: 'Transfers per second, average', f: v => v.tx / 86400, n: 'Salaries and rent make this very uneven over the month.' },
      { l: 'Transfers per second, at peak', f: v => v.tx / 86400 * v.peak, n: 'Each is one short transaction. One good database server can do it.' },
      { l: 'Ledger lines per day', f: v => v.tx * (v.inside / 100 * 2 + (1 - v.inside / 100) * 4), n: 'Two lines inside the bank. Four for other banks: two when it leaves the account, two when it is settled.' },
      { l: 'Ledger storage per year', f: v => v.tx * (v.inside / 100 * 2 + (1 - v.inside / 100) * 4) * 200 * 365, u: 'B', n: 'About 200 bytes a line. Split the table by month.' },
      { l: 'Euros moved per day', f: v => v.tx * v.amt, n: 'This is why nobody argues about an extra 5 ms for safety.' },
      { l: 'Transfers waiting for a person, per day', f: v => v.tx * v.hit / 100, n: 'Most will be false alarms: an honest person with a common name.' },
      { l: 'Reviewers needed', f: v => v.tx * v.hit / 100 * v.min / 60 / 8, n: 'Each works 8 hours. Better matching saves more money here than faster code.' }
    ],
    so: `58 transfers a second on average and about 580 at peak fit in <b>one strong relational database</b>, and that is good news, because one database means real transactions. The surprising number is the last one: stopping only 0.1% of transfers needs about 52 people every day. Two things deserve your time: the correctness of each step, and the quality of the checks.`
  },
  api: [
    { sig: `POST /v1/transfers\nIdempotency-Key: 5f0c...\n{ "from": "acc_42", "to": { "iban": "DE89..." , "name": "Ben Roth" },\n  "amount": "100.00", "currency": "EUR", "reference": "Rent May" }\n-> 202 { "id": "tr_700", "status": "PROCESSING" }`, d: `Accepts a transfer. The amount is a <em>string</em>, so no JSON library turns it into a floating-point number on the way. We convert it to whole cents at once. <code>422</code> means not enough money or limit reached.` },
    { sig: `GET /v1/transfers/{id}\n-> 200 { "status": "SETTLED", "history": [ { "status": "CREATED", "at": "..." } ] }`, d: `The state and every change. A client that lost our answer can also send the same POST again, with the same key.` },
    { sig: `POST /v1/transfers/{id}/cancel\n-> 200 { "status": "CANCELLED" }\n-> 409 { "error": "already_sent" }`, d: `Works only before the transfer is sent. The state decides, in one conditional update.` },
    { sig: `GET /v1/accounts/{id}/entries?before=...&limit=50\n-> 200 { "entries": [ { "amount": "-100.00", "transferId": "tr_700", "balanceAfter": "412.50" } ] }`, d: `The account statement. It is read straight from the ledger, so the statement and the balance cannot tell different stories.` },
    { sig: `POST /v1/internal/reviews/{transferId}\n{ "decision": "RELEASE" | "REJECT", "reason": "..." }\n-> 200`, d: `For the review team only. For large amounts two different people must decide. The decision, the person and the reason are stored.` }
  ],
  data: [
    { t: 'accounts', store: 'PostgreSQL', cols: [['id', 'bigint, primary key'], ['owner_id', 'bigint, null', 'Null for accounts of the bank itself'], ['currency', 'char(3)'], ['balance', 'bigint', 'In cents. CHECK: not below zero for customer accounts'], ['status', 'OPEN, BLOCKED or CLOSED']], why: `The balance is a running total of the entries. It is kept in the row because we have to lock and check it for each transfer.` },
    { t: 'entries', store: 'Same database, only inserts', cols: [['id', 'bigint, primary key'], ['transfer_id', 'bigint, indexed'], ['account_id', 'bigint, indexed'], ['amount', 'bigint', 'Plus or minus, in cents'], ['step', 'RESERVE, SETTLE or RETURN', 'Unique with transfer_id and account_id'], ['balance_after', 'bigint, null', 'Filled in for customer accounts']], why: `The double-entry book. For each transfer and step the amounts add up to zero. The unique rule means a repeated step cannot book twice.` },
    { t: 'transfers', store: 'Same database', cols: [['id', 'bigint, primary key'], ['customer_id, idempotency_key', 'unique together'], ['from_account, to_account, to_iban', 'the two sides'], ['amount, currency', 'bigint, char(3)'], ['status', 'see the state machine below'], ['rail, rail_reference', 'text', 'Which network, and the id used in the message'], ['next_check_at', 'timestamp', 'When a worker should look at it again']], why: `The record of the process. Entries say where the money is, and this row says how far we have come.` },
    { t: 'daily_usage', store: 'Same database', cols: [['customer_id, day', 'primary key'], ['sent_total', 'bigint']], why: `For the daily limit. It is changed in the same transaction as the balance, so ten transfers at the same moment cannot slip under the limit together.` },
    { t: 'outbox', store: 'Same database', cols: [['id', 'bigint, primary key'], ['event', 'jsonb', '"tr_700 is ready to be screened"'], ['published_at', 'timestamp, null']], why: `The next step is written down in the same transaction as this one. The process can stop, but it cannot forget. See [[outbox]].` }
  ],
  evolve: [
    { n: 'Two updates', how: `Read both balances, subtract in one, add to the other, save both.`, breaks: `If the server dies between the two updates, 100 euros have vanished. If two transfers read the same balance, the second overwrites the first.` },
    { n: 'One transaction, with locks and entries', how: `Lock both accounts, check the balance, write two entries, change both balances, commit. All or nothing.`, breaks: `Correct inside one bank. But Ana pays Ben while Ben pays Ana, each transaction locks its first account and waits for the other one, and both are stuck. And if the client repeats a request after a lost answer, the money moves twice.` },
    { n: 'Fixed lock order and idempotency keys', how: `Always lock the account with the smaller id first. Store the key of each request with a unique rule, in the same transaction.`, breaks: `This is a complete design for transfers inside the bank. For another bank, there is no row that we could update over there.` },
    { n: 'Money on the road', how: `The first transaction moves the amount from the customer to an internal account called "outgoing transfers". A worker then runs the checks, sends the message to the payment network, and books the second step when the answer arrives.`, breaks: `The network may not answer, or may return the money three days later. Someone must notice transfers that stopped moving.` },
    { n: 'Recovery, comparison and review', how: `Each unfinished transfer has a time for its next check. Every day our book is compared with the statement from the central bank or partner bank. Suspicious transfers wait for a person while the money stays safely on the road.`, breaks: `Everything now depends on one database. Later you can split it by account, and then a transfer between two splits works like a transfer to another bank.` }
  ],
  diagram: {
    nodes: [
      { id: 'cli', l: 'Customer app', kind: 'client', c: 0, r: 1, d: `Creates one idempotency key when the form opens, and uses it for every retry of this transfer.`, x: `The transfer continues. The customer sees the result when the app is open again.` },
      { id: 'api', l: 'Transfer API', kind: 'service', c: 1, r: 1, d: `Checks the login, the second factor and the form, then runs the first transaction.`, x: `Other copies answer. If it dies in the middle of a transaction, the database undoes the transaction.` },
      { id: 'db', l: 'Accounts and\nledger', kind: 'db', c: 2, r: 1, d: `Accounts, entries, transfers, limits and outbox in one relational database. This is what makes "all or nothing" possible.`, x: `No transfers for up to a minute until a standby takes over. The standby confirmed every write, so nothing accepted is lost.` },
      { id: 'q', l: 'Work queue', kind: 'queue', c: 3, r: 2, d: `Carries "tr_700 needs its next step". It is filled from the outbox and from answers of other banks.`, x: `Steps wait. A timer in the database also finds transfers that have not moved, so nothing depends on the queue alone.` },
      { id: 'work', l: 'Transfer worker', kind: 'worker', c: 2, r: 3, d: `Moves each transfer to its next state: check, send, settle or return. Every step can be repeated safely.`, x: `Another worker gets the message again and repeats the step. The state shows what was already done.` },
      { id: 'scr', l: 'Screening', kind: 'service', c: 1, r: 3, d: `Compares names and countries with sanction lists, and looks for unusual behaviour. Answers "clear" or "a person must look".`, x: `Nothing is sent to other banks, because sending an unchecked transfer can break the law. Transfers wait, and customers see "processing".` },
      { id: 'staff', l: 'Review team', kind: 'client', c: 0, r: 3, d: `People who look at transfers that were stopped, and release or reject them with a reason.`, x: `Outside office hours the list grows. The money is neither lost nor spendable meanwhile.` },
      { id: 'rail', l: 'Rail gateway', kind: 'service', c: 3, r: 3, d: `Speaks the language of each payment network: SEPA, Fedwire, instant payments. Keeps every message sent and received.`, x: `Sending stops. A transfer whose message may have left is marked "unknown" and is asked about, not sent again.` },
      { id: 'bank', l: 'Other banks', kind: 'external', c: 4, r: 3, d: `The networks that connect banks, and the bank of the receiver. A network of this kind is called a rail.`, x: `We queue the transfers, or use another rail if the customer agrees to its speed and price.` },
      { id: 'rec', l: 'Reconciliation', kind: 'worker', c: 4, r: 1, d: `Compares the bank statement of each day with our "outgoing transfers" account, line by line.`, x: `Errors stay hidden for longer. Alert when a day was not compared.` }
    ],
    edges: [['cli', 'api', 'HTTPS'], ['api', 'db', 'one commit'], ['db', 'q', 'outbox', 1], ['q', 'work', 'next step', 1], ['work', 'db', 'book, state'], ['work', 'scr', 'allowed?'], ['scr', 'staff', 'please look'], ['work', 'rail', 'send'], ['rail', 'bank', 'message'], ['rail', 'q', 'answers', 1], ['bank', 'rec', 'statement', 1], ['rec', 'db', 'compare']],
    flows: [
      { n: 'Inside the bank', steps: [['cli', 'api', 'Ana sends 100 euros to Ben, who uses the same bank.'], ['api', 'db', 'One transaction: save the key, lock accounts 17 and 42 in that order, check the balance and the limit, write two entries, change both balances.'], ['cli', 'api', 'After the commit the answer is COMPLETED. Ben has the money already.']] },
      { n: 'To another bank', steps: [['cli', 'api', 'Ana sends 100 euros to Germany.'], ['api', 'db', 'One transaction: 100 leaves Ana\'s account and goes to "outgoing transfers". The state is CREATED.'], ['db', 'q', 'The outbox publishes the next step.'], ['q', 'work', 'A worker takes it.'], ['work', 'scr', 'The names are checked and are clear.'], ['work', 'db', 'The state becomes SENDING, together with the reference for the message. This is saved first.'], ['work', 'rail', 'The message is sent.'], ['rail', 'bank', 'The network accepts it.'], ['rail', 'q', 'The confirmation comes back as a new piece of work.'], ['work', 'db', 'The second booking: from "outgoing transfers" to "our account at the central bank". The state is SETTLED.']] },
      { n: 'Stopped for review', steps: [['work', 'scr', 'The receiver\'s name is similar to one on a sanction list.'], ['scr', 'staff', 'A person gets the case. The state is IN_REVIEW and the money stays in "outgoing transfers".'], ['staff', 'scr', 'The birth date is different, so it is a false alarm. The person releases it and writes down why.'], ['work', 'db', 'The state moves on and the transfer is sent.']] },
      { n: 'Returned by the other bank', steps: [['bank', 'rail', 'Two days later the other bank says: account closed.'], ['rail', 'q', 'The message is stored and becomes a piece of work.'], ['q', 'work', 'A worker finds tr_700 by its reference.'], ['work', 'db', 'New entries put 100 euros back into Ana\'s account. The state becomes RETURNED. The old entries stay.']] }
    ]
  },
  deep: [
    { t: 'One transfer, two accounts, no deadlock', h: `<p>First, why lock at all? Ana has 100. Two transfers of 100 start together. Both read 100, both decide "enough", both subtract. One of them spent money that was not there. A lock makes the second one wait and then read 0.</p><p>Now the trap. Ana pays Ben while Ben pays Ana:</p><table><thead><tr><th>Time</th><th>Ana to Ben</th><th>Ben to Ana</th></tr></thead><tbody><tr><td>1</td><td>locks Ana</td><td>locks Ben</td></tr><tr><td>2</td><td>wants Ben, waits</td><td>wants Ana, waits</td></tr><tr><td>3</td><td colspan="2">both wait for ever: a <b>deadlock</b></td></tr></tbody></table><p>Databases notice this after a moment and stop one of the two, but at peak that means slow and failed transfers. The cure is a rule: <b>lock the smaller account id first, whoever is paying</b>. Then both want Ana's row first. One gets it, the other waits, and no circle can form. The PostgreSQL manual gives the same advice.</p><p>Notice what is not in the transaction: no call to another service, no screening, no email. It holds its locks for a few milliseconds. Keep the second line of defence too, the CHECK rule that a customer balance cannot be negative. See [[concurrency-control]].</p>`, code: `BEGIN;\nINSERT INTO transfers (id, customer_id, idempotency_key, from_account, to_account, amount, status)\nVALUES (700, 9, '5f0c...', 42, 17, 10000, 'COMPLETED')\nON CONFLICT (customer_id, idempotency_key) DO NOTHING;\n-- 0 rows? We did this already: ROLLBACK and return the first result\n\nSELECT id, balance, status FROM accounts\n WHERE id IN (42, 17)\n ORDER BY id            -- 17 first, always\n   FOR UPDATE;\n-- in code: both OPEN? balance of 42 at least 10000? limit ok? else ROLLBACK\n\nUPDATE accounts SET balance = balance - 10000 WHERE id = 42;\nUPDATE accounts SET balance = balance + 10000 WHERE id = 17;\nINSERT INTO entries (transfer_id, account_id, amount, step)\nVALUES (700, 42, -10000, 'SETTLE'), (700, 17, 10000, 'SETTLE');\nCOMMIT;                 -- all of it, or nothing` },
    { t: 'The state machine of an outside transfer', h: `<p>A transfer to another bank is a small [[saga]]. The states are few, and each answers two questions: what may happen next, and <b>where is the money now?</b></p><table><thead><tr><th>State</th><th>Money is in</th><th>Next</th></tr></thead><tbody><tr><td>CREATED</td><td>Outgoing transfers</td><td>SENDING, IN_REVIEW, CANCELLED</td></tr><tr><td>IN_REVIEW</td><td>Outgoing transfers</td><td>SENDING, REJECTED</td></tr><tr><td>SENDING</td><td>Outgoing transfers</td><td>SETTLED, REJECTED, UNKNOWN</td></tr><tr><td>UNKNOWN</td><td>Outgoing transfers</td><td>SETTLED, REJECTED</td></tr><tr><td>SETTLED</td><td>The other bank</td><td>RETURNED</td></tr><tr><td>REJECTED, CANCELLED, RETURNED</td><td>Back with the customer</td><td>none</td></tr></tbody></table><p>Why take the money from the customer <em>before</em> the checks? Because a review can last a day. If the money stayed in the account, the customer could spend it and the transfer would fail after it was approved.</p><p>Each change of state and its entries are one transaction, and the change names the state it expects. So "cancel" and "send" cannot both win: both want to leave CREATED, and only one update finds it.</p><p>The account "outgoing transfers" is a wonderful tool. Its balance must equal the sum of all transfers that are on the road. If it does not, something is wrong, and you know it the same day.</p>` },
    { t: 'Sending once over a network that may not answer', h: `<p>The worker sends a message to the payment network and the connection breaks. Has the message arrived? Sending it again may pay twice, and a wire is final. Not sending it may leave Ben without his rent.</p><p>The answer has three parts.</p><ol><li><b>Choose the reference first, and save it.</b> The state SENDING and the reference <code>tr_700</code> are committed before the first byte leaves. After a crash we know that this message may be out there.</li><li><b>Ask before repeating.</b> Payment networks can report the status of a message by its reference. While we do not know, the state is UNKNOWN. This is not an error, only an open question with a time for the next check.</li><li><b>If you must repeat, repeat the identical message</b> with the same reference, marked as a possible duplicate if the network supports that. Never a new reference.</li></ol><p>If the status cannot be found, the bank statement of the day decides. If the money left our account at the central bank, it was sent. A person may have to help with the last few cases, and the design should make this easy: show the message, the times, the statement lines and a button for each allowed next state.</p><p>The same idea protects our own API from its clients. See [[idempotency]].</p>` },
    { t: 'Limits and screening without holes', h: `<p><b>Limits.</b> "At most 10,000 euros a day" looks like a simple sum. But if ten requests calculate the sum at the same time, all of them see 0 and all pass. Keep the total of the day in its own row, and change it inside the transfer transaction: <code>UPDATE daily_usage SET sent_total = sent_total + 10000 WHERE ... AND sent_total + 10000 &lt;= 1000000</code>. No row changed means limit reached. If a transfer is cancelled, the same transaction gives the amount back.</p><p><b>Screening.</b> Banks must not send money to people and countries on sanction lists. The comparison is fuzzy, because names are spelled in many ways. So it finds too much: most matches are honest people with a similar name. The skill is in reducing false alarms with more data, such as birth date, country and earlier decisions about the same pair of names.</p><p>Two practical rules. If screening is down, do not send. Here the safe side is to stop, unlike the fraud score of a small card payment. And be careful with the text shown to the customer. Say "your transfer is being processed". In many countries staff may not tell somebody that they are under investigation, so ask your legal team for the exact words.</p><p>Transfers that were screened on Monday and wait until Wednesday must be checked again, because lists change every day.</p>` },
    { t: 'Undoing a transfer', h: `<p>You can never delete a transfer. You can only add another one in the opposite direction. There are four cases, and customers call all of them "cancel".</p><ul><li><b>Cancel</b>: not sent yet. Two new entries bring the money back from "outgoing transfers". Quick and certain.</li><li><b>Return</b>: the other bank sends it back, for example because the account is closed. We match it by the reference and pay the customer. It may be a smaller amount, if a bank on the way took a fee.</li><li><b>Recall</b>: the customer typed the wrong account number. We <em>ask</em> the other bank. If the receiver does not agree, the money stays there. Networks differ: ACH, the American batch network, allows reversals in certain cases, while Fedwire is final.</li><li><b>Correction</b>: <em>we</em> made the mistake. If we paid Ben twice, we book it back, but Ben may have spent it. Then his account needs a negative balance or a separate claim, and a person decides.</li></ul><p>Because taking back is so hard, invest before sending. Check that the number is valid (an IBAN contains check digits), compare the name with the account holder where the network offers it, warn about new receivers, and hold unusual transfers for a short time.</p>` }
  ],
  decisions: [
    { q: `How do we protect the balance?`, options: [{ n: 'Lock both rows', good: 'Easy to follow. Works well when transfers are short.', bad: 'Transfers on the same account wait for each other.' }, { n: 'Version number, retry on conflict', good: 'No waiting. Fine when conflicts are rare.', bad: 'Busy accounts retry again and again.' }, { n: 'Highest isolation level (serialisable)', good: 'The database finds all conflicts, even those you did not think of.', bad: 'Some transactions are stopped, so every one needs retry code.' }], pick: 0, why: `A transfer touches two known rows. Locking exactly these two in a fixed order is simple, quick and easy to review.`, flip: `If the rule depends on many rows, for example a limit over all accounts of a company, the serialisable level is safer than inventing a clever lock.` },
    { q: `Where is the truth: the balance or the entries?`, options: [{ n: 'Only a balance', good: 'One number, one update.', bad: 'Nobody can say why it has this value.' }, { n: 'Only entries', good: 'Nothing can disagree.', bad: 'Adding up years of entries for each transfer is slow.' }, { n: 'Entries, plus a balance updated in the same transaction', good: 'Fast and explainable.', bad: 'Two things to keep equal, so check them regularly.' }], pick: 2, why: `We need the balance in a row to lock and check it. We need the entries to explain it. One transaction keeps them equal.`, flip: `For internal accounts that receive a line from every transfer, skip the balance row. See the question about hot accounts below.` },
    { q: `When do we take the money from the customer?`, options: [{ n: 'At the start, into "outgoing transfers"', good: 'It cannot be spent twice. The state is clear at every moment.', bad: 'Must be given back if the transfer is rejected.' }, { n: 'When the network confirms', good: 'No give-back needed.', bad: 'The money may be gone by then, although we have already sent the wire.' }], pick: 0, why: `The bank must never send money that the customer no longer has. Giving back is easy because both accounts are ours.`, flip: `With trusted business customers who have a credit line, a bank may accept the risk and book later.` },
    { q: `One database, or one for each part of the process?`, options: [{ n: 'One relational database', good: 'Balance, limit, key and event change together.', bad: 'It grows large, and every team depends on it.' }, { n: 'Accounts, limits and transfers as separate services', good: 'Teams work alone.', bad: 'Each transfer becomes a distributed saga, even inside the bank.' }], pick: 0, why: `Things that must be correct together belong together. Screening, rails and notifications can be separate services, because they work in later steps.`, flip: `Beyond what one server can do, split by account and use an "on the road" account between the parts.` }
  ],
  failures: [
    { if: `The app sends the transfer again because the first answer was lost.`, then: `The key is the same, so the insert finds the existing row and the first result is returned. The customer sees one transfer. If the app created a new key for the retry, we could not help, so the key is created when the form opens.` },
    { if: `The worker crashes between saving SENDING and sending the message.`, then: `The next worker finds SENDING and does not know whether the message left. It asks the network for the status by reference. "Never seen" means that it can send now, with the same reference.` },
    { if: `The network is down on payday.`, then: `Transfers wait in CREATED, the money is on the road, and customers see "processing". When it is back, send at a controlled speed. A hundred thousand waiting messages at once could bring it down again. See [[backpressure]].` },
    { if: `The database fails just after a commit.`, then: `The standby had confirmed the write, so the transfer is there. If the only standby is down, stop accepting transfers. A bank chooses a short stop over the loss of accepted transfers.` },
    { if: `The daily comparison shows 300 euros more in "outgoing transfers" than expected.`, then: `List the transfers on the road, oldest first. Usually one was sent and its confirmation got lost. Book the second step with the statement line as proof. Do not change the balance by hand.` },
    { if: `Somebody steals a customer's password and sends money away.`, then: `A second factor for new receivers, a lower limit for the first 24 hours of a new device, and a short hold for unusual transfers. After sending, only a recall remains, and that often fails.` }
  ],
  mistakes: [
    { m: `Using double for money: 0.1 + 0.2 gives 0.30000000000000004.`, fix: `Use whole cents in an integer, or an exact decimal type. In JSON send amounts as strings or as whole cents.` },
    { m: `Locking the sender first and the receiver second.`, fix: `Two opposite transfers can then block each other. Lock by account id, smallest first.` },
    { m: `Reading the balance, comparing in code, then writing the new value.`, fix: `Lock the row before reading it, or put the condition in the UPDATE. Otherwise two transfers spend the same money.` },
    { m: `Calling the other bank inside the database transaction.`, fix: `The locks stay for seconds, and a rollback cannot call the wire back. Commit the intention, then send.` },
    { m: `Deleting or editing a wrong transfer.`, fix: `Add a transfer in the opposite direction. The history must show both.` },
    { m: `Treating "no answer" from the network as "failed" and giving the money back.`, fix: `If the wire did go out, we have paid twice. Keep it UNKNOWN until the network or the bank statement decides.` }
  ],
  lld: {
    zoom: `We open the <b>Transfer worker</b> box. The first transaction in the API is already shown as SQL in the deep dive. The worker is where a transfer to another bank lives for minutes or days: it screens, saves the reference before sending, asks instead of sending twice, settles, gives money back, and handles returns. The database, the screening service and the rail gateway stay outside, behind interfaces. Every step is one short database transaction that names the state it expects, so any worker may repeat any step.`,
    flow: [
      `The work queue (fed by the outbox) says "tr_700 needs its next step". A worker calls <code>TransferWorker.step(700)</code>, which loads the <code>Transfer</code> with <code>TransferStore.load</code>.`,
      `In CREATED, it asks <code>Screening.isClear</code>. If a person must look, <code>move</code> changes the state to IN_REVIEW and nothing else: the money stays in "outgoing transfers".`,
      `If clear, <code>send</code> first commits SENDING together with the reference <code>tr_700</code> using <code>TransferStore.markSending</code>. Only if that update succeeded does it call <code>RailGateway.send</code>. Two workers can never both pass this line.`,
      `An answer from the network arrives as <code>onAnswer(700, SETTLED)</code>. If none arrives, the next check finds SENDING and calls <code>RailGateway.status(reference)</code> instead of sending again.`,
      `<code>apply</code> turns the answer into a move. SETTLED books outgoing minus 100 and central bank plus 100. REJECTED books the money back to the customer. NOT_FOUND sends the <em>same</em> message again. No answer at all turns SENDING into UNKNOWN, with a time for the next check.`,
      `Every <code>move</code> checks <code>TransferState.canMoveTo</code>, checks that the <code>Entry</code> amounts add up to zero, and then runs one transaction: conditional state update, entries, outbox row.`
    ],
    classes: [
      { n: 'TransferWorker', kind: 'class', role: `Moves an outside transfer one step forward. It keeps nothing in memory between steps, so a crash at any line is repaired by running the step again.`, has: ['TransferStore store', 'Screening screening', 'RailGateway rail', 'InstantSource clock'], does: ['void step(long transferId)', 'void onAnswer(long transferId, RailStatus answer)', 'void release(long transferId)  // a reviewer said yes', 'boolean cancel(long transferId)', 'void onReturn(long transferId, long returnedMinor)'] },
      { n: 'TransferState', kind: 'enum', role: `The table from the deep dive, in code. Each state also says where the money is, and the allowed moves are listed in one place.`, has: ['CREATED', 'IN_REVIEW', 'SENDING', 'UNKNOWN', 'SETTLED', 'REJECTED', 'CANCELLED', 'RETURNED'], does: ['boolean canMoveTo(TransferState next)'] },
      { n: 'Transfer', kind: 'record', role: `A snapshot of the <code>transfers</code> row. The amount is a <code>long</code> of cents, never a <code>double</code>.`, has: ['long id', 'long fromAccount', 'String toIban', 'long amountMinor', 'String currency', 'TransferState state', 'String railReference'] },
      { n: 'Entry', kind: 'record', role: `One line of the double-entry book: an account and a signed amount in cents. The entries of one move must add up to zero.`, has: ['long accountId', 'long amountMinor'] },
      { n: 'TransferStore', kind: 'interface', role: `The database. <code>move</code> and <code>markSending</code> are each one transaction with <code>UPDATE transfers ... WHERE id = :id AND state = :from</code>; they return false if another worker already moved it.`, does: ['Transfer load(long id)', 'boolean move(long id, TransferState from, TransferState to, List<Entry> entries, Instant nextCheck)', 'boolean markSending(long id, TransferState from, String reference, Instant nextCheck)', 'void recheckAt(long id, Instant when)'] },
      { n: 'Screening', kind: 'interface', role: `Sanction lists and unusual behaviour. Throws if it is down, and then nothing is sent: here stopping is the safe side.`, does: ['boolean isClear(Transfer t)'] },
      { n: 'RailGateway', kind: 'interface', role: `Speaks SEPA, Fedwire or instant payments. Sending the same reference twice must produce the identical message.`, does: ['void send(Transfer t, String reference)', 'RailStatus status(String reference)'] },
      { n: 'RailStatus', kind: 'enum', role: `What the network can tell us about a reference. UNREACHABLE is not an answer about the money, only about the network.`, has: ['SETTLED', 'REJECTED', 'PENDING', 'NOT_FOUND', 'UNREACHABLE'] }
    ],
    patterns: [
      { p: '[[state-machines|State machine]]', where: 'TransferState.canMoveTo, and the conditional UPDATE in TransferStore', why: `"Cancel" and "send" can arrive in the same second. Both want to leave CREATED, and the database lets only one update find that state. The enum makes the rule readable; the database makes it true under concurrency.` },
      { p: '[[saga|Saga]] with compensating entries', where: 'apply, cancel and onReturn', why: `A wire cannot be rolled back, so each failure path books an opposite movement instead of deleting anything. The history keeps both the mistake and its correction.` },
      { p: '[[structural-patterns|Adapter]]', where: 'RailGateway', why: `SEPA, Fedwire and instant payments have very different message formats. The worker only knows "send this reference" and "what happened to it", so the instant-payment twist adds an adapter, not a new worker.` }
    ],
    code: { lang: 'Java 21', src: `public enum TransferState {
  CREATED, IN_REVIEW, SENDING, UNKNOWN, SETTLED, REJECTED, CANCELLED, RETURNED;

  public boolean canMoveTo(TransferState next) {
    return switch (this) {
      case CREATED   -> next == SENDING || next == IN_REVIEW || next == CANCELLED;
      case IN_REVIEW -> next == SENDING || next == REJECTED;
      case SENDING   -> next == SETTLED || next == REJECTED || next == UNKNOWN;
      case UNKNOWN   -> next == SETTLED || next == REJECTED;
      case SETTLED   -> next == RETURNED;
      case REJECTED, CANCELLED, RETURNED -> false;                // final
    };
  }
}

public final class TransferWorker {
  static final long OUTGOING = 1;        // internal account "outgoing transfers"
  static final long CENTRAL_BANK = 2;    // our account at the central bank
  private final TransferStore store;
  private final Screening screening;
  private final RailGateway rail;
  private final InstantSource clock;

  public TransferWorker(TransferStore s, Screening sc, RailGateway r, InstantSource clock) {
    this.store = s; this.screening = sc; this.rail = r; this.clock = clock;
  }

  public void step(long id) {                                     // safe to run twice
    Transfer t = store.load(id);
    switch (t.state()) {
      case CREATED -> {
        if (screening.isClear(t)) send(t);                        // throws if screening is down: nothing sent
        else move(t, TransferState.IN_REVIEW, List.of(), null);   // money stays on the road
      }
      case SENDING, UNKNOWN -> apply(t, rail.status(t.railReference()));   // ask, never resend blindly
      default -> { }                                              // IN_REVIEW waits for a person
    }
  }

  public void release(long id) { send(store.load(id)); }          // a reviewer said yes
  public void onAnswer(long id, RailStatus answer) { apply(store.load(id), answer); }

  public boolean cancel(long id) {                                // races with send(): one UPDATE wins
    Transfer t = store.load(id);
    return t.state() == TransferState.CREATED && move(t, TransferState.CANCELLED, giveBack(t, OUTGOING, t.amountMinor()), null);
  }

  public void onReturn(long id, long returnedMinor) {             // may be less: a bank on the way took a fee
    Transfer t = store.load(id);
    move(t, TransferState.RETURNED, giveBack(t, CENTRAL_BANK, returnedMinor), null);
  }

  private void send(Transfer t) {
    if (!t.state().canMoveTo(TransferState.SENDING)) throw new IllegalStateException(t.state() + " -> SENDING");
    String ref = "tr_" + t.id();
    Instant check = clock.instant().plusSeconds(60);
    if (store.markSending(t.id(), t.state(), ref, check))        // committed BEFORE the first byte leaves
      rail.send(t, ref);                                          // a crash here is found by the next check
  }

  private void apply(Transfer t, RailStatus answer) {
    Instant now = clock.instant();
    switch (answer) {
      case SETTLED -> move(t, TransferState.SETTLED,
          List.of(new Entry(OUTGOING, -t.amountMinor()), new Entry(CENTRAL_BANK, t.amountMinor())), null);
      case REJECTED -> move(t, TransferState.REJECTED, giveBack(t, OUTGOING, t.amountMinor()), null);
      case NOT_FOUND -> {                                         // it never left: same message, same reference
        rail.send(t, t.railReference());
        store.recheckAt(t.id(), now.plusSeconds(60));
      }
      case UNREACHABLE -> {                                       // an open question, not a failure
        if (t.state() == TransferState.SENDING) move(t, TransferState.UNKNOWN, List.of(), now.plusSeconds(300));
        else store.recheckAt(t.id(), now.plusSeconds(300));
      }
      case PENDING -> store.recheckAt(t.id(), now.plusSeconds(60));
    }
  }

  private static List<Entry> giveBack(Transfer t, long fromInternal, long minor) {
    return List.of(new Entry(fromInternal, -minor), new Entry(t.fromAccount(), minor));
  }

  private boolean move(Transfer t, TransferState to, List<Entry> entries, Instant nextCheck) {
    if (!t.state().canMoveTo(to)) throw new IllegalStateException(t.state() + " -> " + to);
    long sum = 0;
    for (Entry e : entries) sum = Math.addExact(sum, e.amountMinor());   // exact: overflow throws
    if (sum != 0) throw new IllegalStateException("entries must add up to zero");
    return store.move(t.id(), t.state(), to, entries, nextCheck);   // one transaction: state, entries, outbox
  }
}` },
    conc: `<p>Many workers run on many machines, and the same transfer can be in their hands twice: a redelivered queue message, a timer check, a push answer and a customer pressing "cancel", all at once. The worker therefore holds <b>no state and no Java locks</b>. Every change is a conditional update on the transfer row, <code>WHERE state = :expected</code>, inside the same transaction as its entries and its outbox row. The loser of a race updates zero rows and stops.</p><p>The unique rule on (transfer, account, step) in <code>entries</code> is a second guard: even a bug that tried the same move twice could not book twice.</p><p>Sending is the one action outside the database. It happens only after <code>markSending</code> committed, so at most one worker sends after a successful update. A repeated send after a crash uses the same reference, and the network treats it as the same message.</p>`,
    extend: `<p>Instant payments, the 10-second twist, add a new <code>RailGateway</code> and a much shorter recheck time. The states and the entries do not change. Currency exchange, the second twist, changes <code>giveBack</code> and settlement into four entries, two per currency, and the zero-sum check becomes "zero per currency". That is a change inside <code>move</code>, in one place. Both follow the Open/Closed idea from [[solid]]: new rails extend, the state machine stays closed.</p><p>We did not make each state a class with its own <code>next()</code> method (the classic State pattern). With eight states and one switch, the whole life of a transfer fits on one screen, which matters more to an auditor than to a compiler.</p>`,
    test: `<p>Fakes: an in-memory store that applies the conditional update and refuses a duplicate step, a screening fake that returns true, false or throws, and a rail fake that records sends and returns scripted statuses. One behaviour each: a clear transfer is marked SENDING before <code>send</code> is called; screening down sends nothing; review moves state without entries; SETTLED books outgoing minus and central bank plus; NOT_FOUND sends again with the same reference; UNREACHABLE in SENDING becomes UNKNOWN; cancel after SENDING returns false; a 9,850-cent return of a 10,000 transfer books 9,850 back.</p><p>Property test: run random sequences of steps, answers and cancels on 1,000 transfers, then check that every transfer's entries sum to zero and "outgoing transfers" equals the sum of transfers still on the road.</p>`
  },
  twists: [
    { q: `Now the bank handles 500 million transfers a day, a hundred times more.`, a: `Go back to <b>Size</b>. The peak becomes about 58,000 transfers a second, more than one database server should carry. This is the flip of "One database, or one for each part of the process?": [[sharding|split by account]]. A transfer between two accounts on one shard stays one transaction. A transfer between shards works like one to another bank: first move the money from Ana to an "on the road" account on her shard, then a worker books it into Ben's shard. The conservation rule still holds, but now across shards, so reconciliation compares the road accounts every day. Idempotency keys, the state machine and screening stay the same.` },
    { q: `Now customers can send euros and have the other side receive dollars.`, a: `Go back to <b>Contract</b> and <b>Go deep</b>. "All entries of a transfer add up to zero" is only true per currency now. A euro and a dollar cannot be added. So the bank needs its own accounts in each currency. Ana's 100 euros go to the bank's euro account, and the bank's dollar account pays about 108 dollars to Ben. Each currency balances on its own. The rate must be a saved promise with an id and an end time, so the customer pays what they saw, much like [[q:surge-pricing|a price quote]]. A new risk appears: the bank now holds money in two currencies, and someone must watch that position. Locks, keys and the outgoing state machine stay the same.` },
    { q: `Now transfers to other banks must arrive within 10 seconds, at any hour of any day.`, a: `Go back to <b>Ask</b>. On an instant payment network, the minutes and hours we had for each step are gone. Screening becomes the hard part: a transfer cannot wait for a person, so the automatic check must answer in about a second. Unclear cases are refused, with a message to the customer, instead of held. Reviewers then look at refusals afterwards. The worker and the rail gateway must answer in seconds, so the work queue cannot fall behind, even on payday. Reconciliation runs all day, not once after the bank statement. These networks also limit the amount, so large transfers keep the old path. The ledger, the outgoing account and the idempotency keys stay the same.` }
  ],
  pitch: `The heart is a double-entry ledger in one relational database. Every transfer writes entries that add up to zero, in whole cents. Inside the bank it is one transaction: save the idempotency key, lock both accounts with the smaller id first so there is no deadlock, check the balance and the daily limit, write two entries, commit. For another bank, the first transaction moves the money to an account called "outgoing transfers". Then a worker takes it through states: screening, sending, settled. Before sending, it saves the message reference, so after a crash it can ask instead of paying twice. No answer means unknown, and never failed. Mistakes are corrected with opposite entries, because a wire is usually final. Every day we compare "outgoing transfers" with the bank statement. At about 580 transfers a second at peak, one database with standbys is enough.`,
  asks: [
    { q: `What about an account that is in every transfer, such as "outgoing transfers"?`, a: `That is a hot account. If each transfer locked its balance row, all transfers would wait in one line. This account has no limit to check, so I only insert its entries and do not touch a balance row. A job adds them up every minute. I lock only the customer accounts.` },
    { q: `How would you split the database by account?`, a: `Each account lives on one shard. A transfer inside a shard stays one transaction. Between shards I do the same as with another bank: first from Ana to "on the road" on her shard, then from "on the road" to Ben on his. The second step is repeated until it works. The sum of all "on the road" accounts shows what is unfinished.` },
    { q: `Why not two-phase commit between the shards?`, a: `It would work inside our own system, and some databases do it for you. If I build it myself, a coordinator that dies leaves locked accounts behind. With "on the road", the money is always in a known place and nothing is locked while we wait. The price is that Ben sees the money a moment later.` },
    { q: `Are events a good way to store this, as in event sourcing?`, a: `The ledger is already a list of facts that only grows, so we have the most useful half. I would not build the whole system around events, because I need the current balance under a lock for each transfer. A normal table with entries gives me both.` },
    { q: `How do you prove that no money was lost?`, a: `In three ways. For each transfer the entries add up to zero. For each account the stored balance equals the sum of its entries. And our "outgoing transfers" matches the statement of the other side. The first two run all the time, the third once a day. If one fails, we are alerted before a customer calls.` },
    { q: `How do you choose the rail?`, a: `From the currency, the country, the amount and the speed the customer wants. Instant payments are quick but have a maximum amount. Batch networks are cheap and take a day or more. Wires are for large, urgent amounts. I keep these rules in a table, so that they can change without a release, and I show price and time before the customer confirms.` },
    { q: `What would you test hardest?`, a: `Concurrency and crashes. I would run thousands of random transfers among ten accounts at the same time, stop the workers at random moments, and afterwards check that the total is unchanged and no balance is negative. I would also send each request twice, always, in the test system.` }
  ],
  quiz: [
    { q: `Ana pays Ben while Ben pays Ana. Why does "lock the smaller id first" prevent a deadlock?`, o: ['It makes both transfers faster', 'Both want the same row first, so no circle of waiting can form', 'It avoids locks', 'It puts Ana before Ben in the statement'], a: 1, why: `A deadlock needs a circle: each holds what the other wants. With one fixed order, the second transfer waits before it holds anything.` },
    { q: `A transfer to another bank is in review for a day. Where is the money?`, o: ['Still in the customer\'s account', 'At the other bank', 'Nowhere until it is approved', 'In our internal account "outgoing transfers"'], a: 3, why: `It left the customer's account so that it cannot be spent, and it has not left the bank.` },
    { q: `The network does not answer after we sent the message. What is right?`, o: ['Keep the transfer as unknown and ask by reference', 'Give the money back to the customer', 'Send it again with a new reference', 'Mark it as settled'], a: 0, why: `The wire may have arrived. Giving the money back or sending a new message could both pay twice.` },
    { q: `Why is the daily limit updated in the same transaction as the balance?`, o: ['To save a network call', 'Because limits are secret', 'So that transfers at the same moment cannot all pass the check', 'To make reports easier'], a: 2, why: `If the check is separate, ten requests can read the same total and all of them see enough room.` },
    { q: `We discover that a transfer was booked to the wrong account. What do we do?`, o: ['Update the two entries', 'Add entries that reverse it, and then the right ones', 'Delete the transfer', 'Change the balances only'], a: 1, why: `The ledger is a history. The mistake and the correction must both stay visible.` },
    { q: `Why must the first transaction not include the call to the other bank?`, o: ['The call is encrypted', 'The other bank would see our tables', 'Transactions cannot last longer than a second', 'Locks would be held for seconds, and a rollback cannot undo a sent wire'], a: 3, why: `A database can undo its own changes only. So we save the intention, commit, and then send.` }
  ],
  recap: [`Double entry turns "did we lose money?" into a sum that must be zero.`, `Lock several rows in one fixed order.`, `Put everything that must be correct together into one short transaction, and everything else outside it.`, `Give money in motion its own account. Then it always has a place.`, `Save what you are about to send, with its reference, before you send it.`, `When something is final, put the checks in front of it.`, `Correct with opposite entries. Never edit the past.`],
  sources: [
    { t: 'Modern Treasury Docs: Design a ledger for concurrency', u: 'https://docs.moderntreasury.com/docs/handling-concurrency' },
    { t: 'Modern Treasury: How to scale a ledger, part III', u: 'https://www.moderntreasury.com/journal/how-to-scale-a-ledger-part-iii' },
    { t: 'PostgreSQL documentation: Explicit locking and deadlocks', u: 'https://www.postgresql.org/docs/current/explicit-locking.html' },
    { t: 'Federal Reserve: About the Fedwire Funds Service', u: 'https://www.federalreserve.gov/paymentsystems/fedfunds_about.htm' },
    { t: 'Plaid: ACH and wire transfers compared', u: 'https://plaid.com/resources/ach/ach-vs-wire-transfers/' },
    { t: 'Square: Books, an immutable double-entry accounting database service', u: 'https://developer.squareup.com/blog/books-an-immutable-double-entry-accounting-database-service/' }
  ]
});
