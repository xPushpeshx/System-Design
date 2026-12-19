SD.q({
  id: 'login-system',
  story: `Think of a music festival. At the gate, somebody checks your ticket and your face carefully. This takes a minute. Then they put a band on your wrist. From now on, nobody asks for the ticket again. Each stage only looks at the band, which takes a second. If you lose the band, the office can cut it off and give you a new one. A login system has the same two parts: a slow and careful check once, and a quick check many times after it.`,
  core: `Comparing a password is one line of code. The hard part is <b>everything that attackers do around it</b>. They steal your database and guess at home. They try passwords that leaked from other websites. They build a page that looks exactly like yours. They use your "forgot password" link. The design must hold when one of these succeeds, and it must stay easy enough for an honest person who is in a hurry.`,
  clarify: [
    { q: `Must we build this ourselves?`, a: `For this page, yes, so that we understand it. In real life, look first at a hosted service or a tested open source product.`, why: `A mistake here opens every account. Knowing how it works is needed even if you buy it, because you still have to configure it and judge it.` },
    { q: `Who logs in, and from where?`, a: `10 million customers, with a website and a mobile app.`, why: `A browser and an app keep secrets in different places. A browser has protected cookies. An app has the secure storage of the phone. So they get slightly different answers.` },
    { q: `How bad is a stolen account?`, a: `Bad. There are saved addresses and orders, but no bank transfers.`, why: `This decides how hard we push a second factor, and for which actions we ask again. A bank would make the second factor a must for all.` },
    { q: `Do passwords have to exist at all?`, a: `Yes, but we also offer passkeys and want people to move to them.`, why: `Passkeys cannot be guessed, reused or given to a fake page. Every account that moves to one is an account you no longer have to worry about so much.` },
    { q: `When somebody clicks "log out everywhere", how fast must it work?`, a: `At once on the website. Within 10 minutes for the app.`, why: `This one answer decides between sessions, which we can delete, and signed tokens, which stay valid until they expire.` },
    { q: `How many services behind the login need to know who is asking?`, a: `About 15.`, why: `If every one of them asks the login service at each request, the login service becomes the busiest and most critical part of the company.` }
  ],
  fr: [`Create an account and confirm the email address.`, `Log in with a password or a passkey.`, `Add a second factor, and recover if the phone is lost.`, `Stay logged in, see all devices, and log out one or all of them.`, `Reset a forgotten password.`],
  out: [`What each user is allowed to do inside the product (authorisation)`, `Login with Google or with a company account`, `Checking a passport or a real name`],
  nfr: [
    { k: 'If the database is stolen', v: 'No password, session or reset link can be used directly', why: 'Plan for the theft. People use the same password elsewhere, so your leak hurts them in other places too.' },
    { k: 'Login time', v: 'Under 1 second for 99% of logins', why: 'A part of this second is spent on purpose, on slow password hashing.' },
    { k: 'Session check', v: 'Under 5 ms', why: 'It happens at every request of every page, about 100 times more often than a login.' },
    { k: 'Availability', v: '99.99%', why: 'If login is down, the whole product is down for everyone who is not logged in yet. This allows about 52 minutes a year.' },
    { k: 'Guessing', v: 'At most 100 wrong passwords in a row for one account', why: 'This is the upper limit in the NIST guideline. We start to slow down much earlier.' }
  ],
  est: {
    inputs: [
      { k: 'users', l: 'Accounts', v: 1e7, min: 1000, max: 1e9 },
      { k: 'active', l: 'Use the product on a given day', v: 20, min: 1, max: 100, u: '%' },
      { k: 'logins', l: 'Logins per active person per day', v: 0.5, min: 0.01, max: 10 },
      { k: 'req', l: 'Requests per active person per day', v: 50, min: 1, max: 1000 },
      { k: 'ms', l: 'Processor time to check one password', v: 100, min: 1, max: 1000, u: 'ms' },
      { k: 'attack', l: 'Login attempts per second in an attack', v: 5000, min: 10, max: 100000 }
    ],
    rows: [
      { l: 'Logins per second, at the busy moment', f: v => v.users * v.active / 100 * v.logins / 86400 * 5, n: 'We take 5 times the average for the busy moment.' },
      { l: 'Processor cores for real logins', f: v => v.users * v.active / 100 * v.logins / 86400 * 5 * v.ms / 1000, u: 'cores', n: 'One small server, plus a spare.' },
      { l: 'Processor cores if we check every password of an attacker', f: v => v.attack * v.ms / 1000, u: 'cores', n: 'So the limits must come before the hashing. Otherwise an attacker can use our own protection to stop us.' },
      { l: 'Session checks per second, at the busy moment', f: v => v.users * v.active / 100 * v.req / 86400 * 5, n: 'A lookup by key in memory. One Redis server handles this easily.' },
      { l: 'Memory for sessions', f: v => v.users * 2 * 300, u: 'B', n: 'Upper limit: two devices per account, 300 bytes each.' }
    ],
    so: `Real logins are rare, about 58 a second at the busy moment, and need about 6 processor cores. Session checks are 100 times more frequent, about 5,800 a second. An attack with 5,000 attempts a second would need 500 cores if we hashed every attempt. <b>The normal load is small. The design is shaped by the attackers.</b>`
  },
  api: [
    { sig: `POST /v1/login\n{ "email": "ana@example.com", "password": "..." }\n-> 200 Set-Cookie: __Host-session=...; Path=/; Secure; HttpOnly; SameSite=Lax\n-> 200 { "next": "second_factor", "loginId": "..." }\n-> 401 { "error": "Email or password is not correct" }`, d: `The error is the same for "no such account" and for "wrong password". Otherwise an attacker can find out who has an account here.` },
    { sig: `POST /v1/login/second-factor\n{ "loginId": "...", "code": "492 817" }\n-> 200 Set-Cookie: __Host-session=...`, d: `Finishes a login that needs a second step. The <code>loginId</code> works for 5 minutes and only for this step. It is not a session, so it opens nothing else.` },
    { sig: `POST /v1/passkeys/login/start    -> { "challenge": "random bytes" }\nPOST /v1/passkeys/login/finish   { signed answer } -> 200 Set-Cookie: ...`, d: `The server sends a random question, and the device signs it. No secret travels over the network.` },
    { sig: `POST /v1/token/refresh          (mobile app)\n{ "refreshToken": "r2..." }\n-> 200 { "accessToken": "...10 minutes...", "refreshToken": "r3..." }`, d: `The app changes its long-lived token for a new pair. The old refresh token stops working at that moment.` },
    { sig: `GET /v1/sessions\nDELETE /v1/sessions/{id}\nDELETE /v1/sessions`, d: `Shows the devices, and logs out one or all of them. This page lets people find out by themselves that someone else is in their account.` },
    { sig: `POST /v1/password/forgot  { "email": "..." }              -> 202, always\nPOST /v1/password/reset   { "token": "...", "password": "..." } -> 204`, d: `The first answer never says whether the account exists. The text on the page is: "If there is an account, we have sent an email".` }
  ],
  data: [
    { t: 'users', store: 'PostgreSQL', cols: [['id', 'bigint, primary key'], ['email', 'text, unique', 'Stored in lower case'], ['email_verified_at', 'timestamp, null'], ['password_hash', 'text, null', 'Contains the method, its settings and the salt. Null for people who only use passkeys']], why: `There is no column for the password. If the data needed to compute it existed anywhere, sooner or later someone would find it.` },
    { t: 'passkeys', store: 'PostgreSQL', cols: [['credential_id', 'bytea, primary key'], ['user_id', 'bigint'], ['public_key', 'bytea', 'Not a secret. It can only check signatures and not make them'], ['name', 'text', 'Such as "Ana\'s phone"']], why: `If this table is stolen, the thief gets nothing that helps to log in. No password table can say that.` },
    { t: 'sessions', store: 'Redis for speed, PostgreSQL as the source of truth', cols: [['token_hash', 'bytea, primary key', 'SHA-256 of the random value in the cookie'], ['user_id', 'bigint'], ['created_at, last_seen_at', 'timestamp'], ['expires_at', 'timestamp'], ['device', 'text', 'Shown on the list of devices']], why: `We store a hash, so a person who can read this table cannot put on somebody's wristband. A quick hash is fine here, because the value is 32 random bytes and nobody can guess it.` },
    { t: 'refresh_tokens', store: 'PostgreSQL', cols: [['token_hash', 'bytea, primary key'], ['family_id', 'uuid', 'All tokens that come from one login'], ['user_id', 'bigint'], ['used_at', 'timestamp, null', 'Set when it is exchanged'], ['revoked_at', 'timestamp, null'], ['expires_at', 'timestamp']], why: `Used tokens are kept for a while on purpose. If one comes back, we know that two people have it.` },
    { t: 'reset_tokens', store: 'PostgreSQL', cols: [['token_hash', 'bytea, primary key'], ['user_id', 'bigint'], ['expires_at', 'timestamp', '30 minutes'], ['used_at', 'timestamp, null']], why: `A reset link is as powerful as a password. So it is random, short-lived, stored as a hash, and works once.` }
  ],
  evolve: [
    { n: 'Compare passwords, remember the user in memory', how: `Save the password with a quick hash such as SHA-256. At login, hash what was typed and compare. Keep "this browser is user 42" in the memory of the server.`, breaks: `A backup of the database leaks. SHA-256 was made to be fast, so one graphics card can try billions of guesses a second. Weak and common passwords are known within hours. Also, each restart of the server logs everybody out.` },
    { n: 'Slow hashing and shared sessions', how: `Use a hash that is slow on purpose and needs memory, called Argon2id, with a different random salt for each user. Put the sessions into Redis and PostgreSQL, so that the servers are [[stateless]].`, breaks: `The attackers do not need your database. They take a list with a billion emails and passwords that leaked from other websites, and try them here. About 1 in 1,000 may fit, because people use the same password everywhere. This is called credential stuffing.` },
    { n: 'Limits, and no known passwords', how: `Count failed attempts for each account and each address, and slow down before hashing. When someone chooses a password, refuse it if it is on the public lists of leaked ones. Warn the user by email about a login from a new device.`, breaks: `A fake page at <code>examp1e.com</code> asks Ana for her password, and she types it. It is a good and unique password, and all our limits see only one correct login.` },
    { n: 'A second factor, and passkeys', how: `Ask for a second proof, such as a code from an app. Better, offer a passkey: the phone holds a private key and signs a question from our server. The browser gives the key only to the real website, so a fake page gets nothing.`, breaks: `We now have a mobile app and 15 services. They all ask the session store about each request. When Redis has a bad minute, all 15 stop at once.` },
    { n: 'Short tokens for the app and for services', how: `After login, the app gets a signed access token that is valid for 10 minutes, and a refresh token to get the next one. A service checks the signature by itself, without asking anyone. The browser keeps its cookie and its session.`, breaks: `A signed token cannot be taken back. Someone who is logged out or blocked keeps access for up to 10 minutes. We accept this and ask again for the password or the passkey before dangerous actions, such as changing the email address.` }
  ],
  diagram: {
    nodes: [
      { id: 'mail', l: 'Mail worker', kind: 'worker', c: 0, r: 0, d: `Sends the links for confirming an email and resetting a password, and warnings about new devices.`, x: `Emails come late. Logging in works. People who forgot the password must wait.` },
      { id: 'q', l: 'Mail queue', kind: 'queue', c: 1, r: 0, d: `Lets the answer to "forgot password" take the same time whether an account exists or not. The work happens later.`, x: `No reset emails can be requested. Show an honest error and not "email sent".` },
      { id: 'auth', l: 'Login service', kind: 'service', c: 2, r: 0, d: `The only program that sees passwords. It checks them, creates sessions and tokens, and holds the key that signs tokens.`, x: `Nobody can log in, but people who are logged in can go on. Run several copies in different buildings.` },
      { id: 'db', l: 'Accounts\ndatabase', kind: 'db', c: 3, r: 0, d: `Holds users, password hashes, public keys of passkeys and a lasting copy of the sessions.`, x: `No new logins until the standby takes over, in about a minute. Sessions in Redis are still found.` },
      { id: 'user', l: 'Browser or app', kind: 'client', c: 0, r: 1, d: `The browser keeps the session in a cookie that scripts cannot read. The app keeps its tokens in the secure storage of the phone.`, x: `A lost phone is a lost key. The user logs it out from another device.` },
      { id: 'gw', l: 'Gateway', kind: 'lb', c: 1, r: 1, d: `The front door. It counts attempts, stops those that are too many, and checks the session of each request.`, x: `Everything is down, so run several copies behind a managed load balancer.` },
      { id: 'redis', l: 'Redis: sessions\nand counters', kind: 'cache', c: 3, r: 1, d: `Answers "whose session is this?" in under a millisecond. It also holds the counters of failed attempts.`, x: `Sessions are read from the database, which is slower but correct. Counters start again at zero, so use a simple limit in each gateway until it is back.` },
      { id: 'svc', l: 'Product services\n(15)', kind: 'service', c: 2, r: 2, d: `Orders, profiles and so on. They get a signed token with the request and check the signature themselves.`, x: `One part of the product fails. The login is not involved.` },
      { id: 'leak', l: 'List of leaked\npasswords', kind: 'external', c: 4, r: 1, d: `Tells us if a new password is already known to attackers. Such a list can be asked with only a small part of a hash, so the password is not revealed.`, x: `Accept the password after checking a small local list of the most common ones, and check again at the next login.` }
    ],
    edges: [['user', 'gw', 'HTTPS'], ['gw', 'auth', 'log in'], ['gw', 'redis', 'session?'], ['gw', 'svc', 'signed token'], ['auth', 'db', 'accounts'], ['auth', 'redis', 'new session'], ['auth', 'leak', 'is it leaked?'], ['auth', 'q', 'send an email', 1], ['q', 'mail', 'take', 1], ['mail', 'user', 'email', 1], ['svc', 'auth', 'public key', 1]],
    flows: [
      { n: 'Log in with a password', steps: [['user', 'gw', 'Ana sends her email and password.'], ['gw', 'redis', 'The gateway looks at the counters for this account and this address. There are only a few failures, so she may try.'], ['gw', 'auth', 'The login service gets the request.'], ['auth', 'db', 'It reads the hash and compares. If there is no such account, it compares with a fake hash, so that both cases take the same time.'], ['user', 'gw', 'Her account has a second factor, so she types the code from her app.'], ['auth', 'db', 'The service saves a new session with the hash of a fresh random value.'], ['auth', 'redis', 'It puts a copy in Redis. The browser gets the random value in a cookie.']] },
      { n: 'Any request after that', steps: [['user', 'gw', 'The browser asks for the list of orders and sends the cookie by itself.'], ['gw', 'redis', 'The gateway hashes the value and finds the session of user 42. It has not expired.'], ['gw', 'svc', 'It sends the request on with a signed token for user 42, valid for a short time.'], ['svc', 'auth', 'The order service knows the public key already. It asked for it once and keeps it for some hours.']] },
      { n: 'Forgot password', steps: [['user', 'gw', 'Ana types her email on the "forgot password" page.'], ['gw', 'auth', 'The limits are fine, so the request goes on.'], ['auth', 'q', 'The service adds a note to the queue and answers "if there is an account, we have sent an email". It did not look anything up yet.'], ['q', 'mail', 'The worker takes the note. Only now does it look for the account, and it creates a link if there is one.'], ['mail', 'user', 'Ana gets a link that works once, for 30 minutes.']] }
    ]
  },
  deep: [
    { t: 'Storing a password so that a thief cannot use it', h: `<p>A <b>hash</b> is a calculation that goes in one direction only. From the password you get the hash, and not the other way round. So a thief has to guess: hash "summer2024", compare, try the next one. The whole defence is to make each guess expensive.</p><ul><li><b>Slow on purpose.</b> OWASP recommends Argon2id with at least 19 MiB of memory and 2 rounds. The memory matters, because it takes away the advantage of graphics cards. Measure on your server and raise the settings until one check takes about 100 ms.</li><li><b>A salt</b>, which is a random value stored next to the hash. It makes two equal passwords look different, so the thief must attack each account separately. Libraries add it for you.</li><li><b>Never encryption.</b> Encrypted passwords can be decrypted by anyone who finds the key.</li></ul><p>You can raise the settings later. At login you have the real password for a moment, so check the old hash and store a new, stronger one.</p><p>The code also shows how to treat an unknown email: do the same slow work with a fake hash. If unknown accounts answered in 5 ms and known ones in 100 ms, a stopwatch would tell an attacker who has an account.</p>`, code: `const argon2 = require('argon2');
const { randomBytes } = require('node:crypto');
const OPTS = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 };
// The hash of a random value that nobody knows. Used when there is no account.
const FAKE = argon2.hash(randomBytes(32).toString('hex'), OPTS);

async function checkPassword(email, password) {
  const user = await db.userByEmail(email.trim().toLowerCase());
  const stored = user?.password_hash ?? await FAKE;
  const ok = await argon2.verify(stored, password);   // the same work in both cases
  if (!ok || !user?.password_hash) return null;
  if (argon2.needsRehash(stored, OPTS)) {             // the settings were raised
    await db.setPasswordHash(user.id, await argon2.hash(password, OPTS));
  }
  return user;
}` },
    { t: 'Which rules for passwords really help', h: `<p>You know the old rules: a capital letter, a number, a symbol, and a new password every 90 days. The current NIST guideline (SP 800-63B, revision 4) <b>forbids</b> them. People answer such rules with <code>Summer2024!</code>, and then with <code>Summer2025!</code>. Attackers know this pattern very well.</p><p>What the guideline asks for:</p><ul><li><b>Length.</b> At least 15 characters if the password is the only protection. At least 8 if there is always a second factor.</li><li><b>Compare with a list</b> of common and leaked passwords, and refuse a match with a clear reason.</li><li><b>Allow long ones.</b> Up to at least 64 characters, with spaces and letters of any language. Check all of it and never cut it off silently.</li><li><b>No regular change.</b> Force a new password only if there is a sign that it was stolen.</li><li><b>No security questions.</b> The name of your first pet is on the internet.</li></ul><p>Also let people paste. Password managers need it, and they are the reason why someone can have a long and different password for each website.</p><p>One technical trap: the older hash <b>bcrypt</b> looks only at the first 72 bytes. If you have to use it, refuse longer passwords, so that nobody believes the rest is checked.</p>` },
    { t: 'Credential stuffing: the attack you will really see', h: `<p>An attacker has a million pairs of email and password from other websites. A program tries each pair once, from thousands of different addresses. Nobody is "guessing". Each account sees only one attempt.</p><p>So a simple rule such as "block an account after 5 errors" misses it completely. The rule also has a nasty side: anyone can lock Ana out by typing five wrong passwords for her.</p><p>Use several thin layers:</p><ul><li><b>For each account:</b> after some failures, add a growing wait, and ask for a proof of being human. Do not lock for good.</li><li><b>For each address and network:</b> a limit on failures over many accounts. Be generous, because a whole school may share one address.</li><li><b>For the whole site:</b> watch the share of failed logins. It is normally stable. When it jumps from 10% to 60%, you are under attack, and all limits get stricter by themselves.</li><li><b>Known devices:</b> a browser that logged in to this account before gets more patience. So Ana can come in while an attacker is being slowed down.</li></ul><p>All of this happens <b>before</b> the hashing, or the attack eats your processors. See [[rate-limiting]].</p><p>The layer that matters most is still a second factor, because then a correct password is not enough. And when a correct password comes from a strange place but the second step fails, tell the user. Their password is known to someone.</p>` },
    { t: 'Sessions and tokens: who remembers?', h: `<p>After the login you need a wristband. There are two kinds.</p><p><b>A session</b> is a random value that means nothing. The server has a table that says whose it is. To end it, delete the row. Each request costs one lookup.</p><p><b>A signed token</b>, such as a JWT, is a small note that says "user 42, valid until 10:40", with a signature. Anyone with the public key can check it without a lookup. But nobody can take it back before 10:40.</p><p>For the browser we choose the session. It goes into a cookie with protections: <code>HttpOnly</code> (scripts cannot read it), <code>Secure</code> (only sent over HTTPS) and <code>SameSite=Lax</code> (not sent with most requests that another website starts). Do not put tokens in <code>localStorage</code>. Any script on the page can read that, including one that came with a bad advertisement.</p><p>Always create a <b>new</b> value at login. If you keep the one from before the login, an attacker can plant a known value in Ana's browser and wait until she logs in. This is called session fixation.</p><p>For the 15 services we use signed tokens that live for minutes. When checking one, fix the signature method in your code and do not trust the one named inside the token. Also check who made it, for whom, and until when.</p>` },
    { t: 'Refresh tokens, and how to notice a theft', h: `<p>The app wants to stay logged in for months, but an access token lives only 10 minutes. So it also gets a <b>refresh token</b>, which it can exchange for a new access token.</p><p>This long-lived token is valuable. To limit the damage, each one works <b>once</b>. With every exchange the app gets a new one. Now follow a theft:</p><ol><li>The app has token R1. A thief copies it.</li><li>The thief exchanges R1 and gets R2.</li><li>Later, the app sends R1. But R1 is already used.</li></ol><p>We now know that two parties hold tokens from the same login. We cannot tell which one is honest, so we end the whole family: R1, R2 and everything after. The user logs in again and the thief is out.</p><p>One problem in practice: a train enters a tunnel. The app sent R1, we answered with R2, and the answer was lost. The app tries R1 again and looks like a thief. So accept a repeat within a few seconds and give out a new token of the same family. And inside the app, let only one request refresh at a time.</p>`, code: `-- Exchange a refresh token. One statement, so two requests cannot both win.
UPDATE refresh_tokens SET used_at = now()
 WHERE token_hash = $1
   AND used_at IS NULL AND revoked_at IS NULL AND expires_at > now()
RETURNING user_id, family_id;
-- 1 row:  insert a new token with the same family_id, and answer.
-- 0 rows: look the token up. If it was used more than 10 seconds ago,
--         somebody is replaying it. End the whole family:
UPDATE refresh_tokens SET revoked_at = now()
 WHERE family_id = $2 AND revoked_at IS NULL;` },
    { t: 'Second factors, passkeys and the back door', h: `<p>Not all second factors are equal. <b>SMS</b> stops most mass attacks, but a phone number can be moved to another SIM card by tricking the phone company. <b>An app with 6-digit codes</b> is better. Still, a fake page can ask Ana for the code and use it on the real page within seconds.</p><p><b>A passkey</b> does not have this weakness. When it is created, the device makes a pair of keys and gives us the public one. At login we send a random question, and the device signs it after a fingerprint or a PIN. The browser adds the address of the page to what is signed, and it offers the key only to the website that created it. A fake page gets nothing that it can use. Use a tested library on the server to check the question, the address and the signature.</p><p>Then look at the back door, which is recovery. All this strength is useless if "I lost my phone" needs only an email. Give out one-time recovery codes when the second factor is set up, and encourage people to add a second passkey. The reset link follows strict rules too:</p><ul><li>32 random bytes, stored as a hash, valid for 30 minutes and only once.</li><li>The link is built from your own configured address, and never from the host name in the request, which an attacker can change.</li><li>A reset ends all sessions, informs the user by email, and does not switch off the second factor.</li></ul>` }
  ],
  decisions: [
    { q: `How does the browser stay logged in?`, options: [{ n: 'A session in a cookie', good: 'Can be ended at once. Scripts cannot read it.', bad: 'One lookup for each request.' }, { n: 'A signed token in the browser', good: 'No lookup.', bad: 'Cannot be taken back. Often stored where scripts can read it.' }], pick: 0, why: `The lookup costs about a millisecond. "Log out everywhere" must work at once on the website.`, flip: `If many services in different regions must check users without a shared store, use signed tokens with a short life, as we do for the app.` },
    { q: `Which hash for passwords?`, options: [{ n: 'Argon2id', good: 'Slow and needs memory. The first choice of OWASP.', bad: 'Needs a library in some languages.' }, { n: 'bcrypt', good: 'Old, well tested, everywhere.', bad: 'Looks at 72 bytes only, and uses little memory.' }, { n: 'SHA-256', good: 'Built in and fast.', bad: 'Fast is exactly what helps the attacker.' }], pick: 0, why: `It makes each guess expensive in time and in memory, so special hardware helps the attacker much less.`, flip: `If you already have bcrypt with a factor of 10 or more, there is no emergency. Move each user at the next login. If a rule demands FIPS-approved methods, use PBKDF2 with 600,000 rounds.` },
    { q: `Do we build or buy?`, options: [{ n: 'Build it', good: 'Full control. No cost per user.', bad: 'You own every mistake, for ever.' }, { n: 'A hosted service or a tested product', good: 'Attacks, passkeys and updates are their daily work.', bad: 'Cost per user, and moving away is hard.' }], pick: 1, why: `For most teams, login is not what makes the product special. This page teaches you what to look for when you choose and configure one.`, flip: `If identity is your product, or the law says the data must stay in your own building, build it with people who have done it before.` },
    { q: `Who must use a second factor?`, options: [{ n: 'Nobody has to', good: 'No one is annoyed.', bad: 'Few people turn it on.' }, { n: 'Only when something looks risky', good: 'Most logins stay easy.', bad: 'You must judge the risk, and sometimes you are wrong.' }, { n: 'Everyone', good: 'Stops nearly all attacks with stolen passwords.', bad: 'More support calls, and some people leave.' }], pick: 1, why: `For a shop, we ask on a new device and before changing the email or the password. Staff accounts always need it.`, flip: `For money, health data or administrators, make it a must for everyone.` }
  ],
  failures: [
    { if: `The accounts database is stolen.`, then: `The thief gets Argon2id hashes, public keys and hashes of sessions. None of them opens an account directly. Weak passwords will be guessed with time, so end all sessions, ask everyone to choose a new password, and tell people quickly and honestly.` },
    { if: `Redis goes down.`, then: `The gateway reads sessions from the database, about 5,800 simple lookups a second at the busy moment. Test that it can do this. Nobody is logged out. The counters for failed logins are gone, so each gateway uses a small limit in its own memory.` },
    { if: `The private key that signs tokens leaks.`, then: `An attacker can create a token for any user. Publish a new public key, remove the old one, and all tokens stop working. Services must fetch the keys again within minutes. Practise this change every few months, so that it is not new on the bad day. See [[encryption]].` },
    { if: `An attacker asks for 10,000 reset emails for Ana.`, then: `Limit it to a few per hour and account. The old password still works, because asking for a reset changes nothing until the link is used. Otherwise anyone could lock her out.` },
    { if: `Support is called: "I am Ana, I lost my phone, please turn off the second factor".`, then: `This is a common way to steal accounts. Support staff need a fixed procedure: recovery codes or another proof, a waiting time of a day, and a message to all known addresses. No single person should be able to do it alone.` },
    { if: `A bug writes full requests to the log, including passwords.`, then: `The log is now a list of passwords in plain text, and many people can read it. Remove fields like <code>password</code> and <code>token</code> in the logging library itself, and test for it. If it happens, treat it like a stolen database.` }
  ],
  mistakes: [
    { m: `Writing your own encryption or your own token format.`, fix: `Use well-known libraries with their default settings. Your work is to put them together correctly.` },
    { m: `Answering "this email does not exist".`, fix: `Use one message for both cases, and take the same time. The registration page leaks it as well: say "check your email" there too.` },
    { m: `Limiting attempts per account only.`, fix: `Credential stuffing tries each account once. Count per address and for the whole site as well.` },
    { m: `Putting a JWT into localStorage and calling it secure because it is signed.`, fix: `The signature stops changes. It does not stop theft. Use an HttpOnly cookie in the browser.` },
    { m: `Making tokens valid for 30 days, so that people stay logged in.`, fix: `Keep the access token short and use a refresh token that changes each time.` },
    { m: `Confusing "who are you?" with "may you do this?".`, fix: `A valid session for user 42 does not allow reading the order of user 43. Each service must check the owner. See [[authn-authz]].` }
  ],
  lld: {
    zoom: `We open the <b>Login service</b> box from the diagram, and inside it the password login. This is where the dangerous logic lives: the cheap limit check that must come before the slow hash, the same work for a known and an unknown email, the upgrade of old hashes, the choice between "done" and "second factor needed", and a fresh random session. Redis, PostgreSQL and the hashing library stay outside behind small interfaces. Passkeys, refresh tokens and the reset link are separate classes that reuse the same session code.`,
    flow: [
      `The gateway sends email, password, address and device name to <code>LoginService.login(...)</code>. The service puts the email in lower case first, so <code>Ana@x.com</code> and <code>ana@x.com</code> are one account.`,
      `It asks <code>AttemptLimiter.waitFor(email, ip)</code>. If there were too many failures, it answers <code>Slowed</code> at once. No hashing has happened yet, so an attack costs us almost nothing.`,
      `It reads the <code>User</code> through <code>UserRepository.byEmail</code>. If there is no user, or the user has only passkeys, it takes a fake hash instead.`,
      `<code>PasswordHasher.verify</code> runs Argon2id on the typed password. The real hash and the fake hash cost the same 100 ms, so a stopwatch learns nothing. A failure is counted and returns one <code>Failed</code> answer for both cases.`,
      `On success it asks <code>needsRehash</code>. If the settings were raised since this hash was made, it stores a new hash now, because only now do we have the real password.`,
      `If the user has a second factor, it creates a random login id, stores only its hash for 5 minutes with <code>SessionStore.savePending</code>, and returns <code>NeedSecondFactor</code>.`,
      `Otherwise <code>startSession</code> makes 32 new random bytes, stores their SHA-256 in a <code>Session</code> with <code>SessionStore.save</code>, and returns the raw value. The controller puts it in the <code>__Host-session</code> cookie.`
    ],
    classes: [
      { n: 'LoginService', kind: 'class', role: `Holds the order of the rules: limit, look up, verify, rehash, second factor, session. It knows no SQL, no Redis and no hashing details.`, has: ['UserRepository users', 'PasswordHasher hasher', 'AttemptLimiter limiter', 'SessionStore sessions', 'Clock clock', 'SecureRandom random', 'String fakeHash'], does: ['LoginResult login(String email, String password, String ip, String device)', 'String startSession(long userId, String device)'] },
      { n: 'User', kind: 'record', role: `What login needs to know about an account. Immutable.`, has: ['long id', 'String email', 'String passwordHash (null for passkey-only users)', 'boolean secondFactorOn'] },
      { n: 'LoginResult', kind: 'interface', role: `A sealed interface with four records: <code>Success(sessionValue)</code>, <code>NeedSecondFactor(loginId)</code>, <code>Slowed(retryAfter)</code> and <code>Failed()</code>. The compiler makes the controller handle every case, and <code>Failed</code> carries no reason, so the controller cannot leak one.`, does: ['record Success(String sessionValue)', 'record NeedSecondFactor(String loginId)', 'record Slowed(Duration retryAfter)', 'record Failed()'] },
      { n: 'Session', kind: 'record', role: `One logged-in device. It holds the hash of the cookie value, never the value itself.`, has: ['byte[] tokenHash', 'long userId', 'Instant createdAt', 'Instant expiresAt', 'String device'] },
      { n: 'PasswordHasher', kind: 'interface', role: `"Make a hash, check a password, tell me if a hash is outdated." The service does not know which algorithm sits behind it.`, does: ['String hash(String password)', 'boolean verify(String password, String stored)', 'boolean needsRehash(String stored)'] },
      { n: 'Argon2idHasher', kind: 'class', is: 'PasswordHasher', role: `Wraps Spring Security's <code>Argon2PasswordEncoder</code> with the OWASP settings: Argon2id, 19 MiB, 2 iterations, 1 lane, 16-byte salt. The stored string carries the settings and the salt, so old hashes can still be checked after a change.`, has: ['Argon2PasswordEncoder encoder'], does: ['String hash(String password)', 'boolean verify(String password, String stored)', 'boolean needsRehash(String stored)'] },
      { n: 'UserRepository', kind: 'interface', role: `Reads users and stores a new password hash. The real one uses PostgreSQL.`, does: ['Optional<User> byEmail(String normalisedEmail)', 'void updatePasswordHash(long userId, String hash)'] },
      { n: 'AttemptLimiter', kind: 'interface', role: `The counters per account and per address in Redis. It answers before any hashing.`, does: ['Optional<Duration> waitFor(String email, String ip)', 'void recordFailure(String email, String ip)', 'void recordSuccess(String email, String ip)'] },
      { n: 'SessionStore', kind: 'interface', role: `Writes sessions to PostgreSQL and Redis, and keeps the short-lived "password was right, second factor missing" entries.`, does: ['void save(Session session)', 'void savePending(byte[] loginIdHash, long userId, Instant expiresAt)'] }
    ],
    patterns: [
      { p: '[[behavioural-patterns|Strategy]]', where: 'PasswordHasher, with Argon2idHasher today', why: `The decision "Which hash for passwords?" can flip to PBKDF2 if a rule demands FIPS. That becomes a new class and one line of wiring. Because <code>needsRehash</code> is part of the interface, users move to the new method one login at a time.` },
      { p: '[[structural-patterns|Adapter]]', where: 'Argon2idHasher around Spring\'s Argon2PasswordEncoder', why: `We never write our own crypto. The adapter turns the library's names (<code>encode</code>, <code>matches</code>, <code>upgradeEncoding</code>) into our three words and fixes the settings in one place.` },
      { p: '[[testable-code|Dependency injection]]', where: 'Constructor of LoginService', why: `Limiter, stores, hasher and clock come in from outside. A test can use a fast fake hasher and a fixed clock, and check the order of the rules without Redis or a 100 ms hash.` }
    ],
    code: { lang: 'Java 21', src: `public final class LoginService {
  private static final Duration SESSION_LIFE = Duration.ofDays(30);
  private static final Duration PENDING_LIFE = Duration.ofMinutes(5);
  private static final int MAX_PASSWORD = 256;            // NIST asks for at least 64; this only stops absurd input
  private final UserRepository users;
  private final PasswordHasher hasher;
  private final AttemptLimiter limiter;
  private final SessionStore sessions;
  private final Clock clock;
  private final SecureRandom random = new SecureRandom();
  private final String fakeHash;                          // hash of a value nobody knows

  public LoginService(UserRepository u, PasswordHasher h, AttemptLimiter l, SessionStore s, Clock clock) {
    this.users = u; this.hasher = h; this.limiter = l; this.sessions = s; this.clock = clock;
    this.fakeHash = h.hash(newSecret());                  // same settings as real hashes, so same cost
  }

  public LoginResult login(String email, String password, String ip, String device) {
    String key = email.trim().toLowerCase(Locale.ROOT);
    Optional<Duration> wait = limiter.waitFor(key, ip);   // cheap check BEFORE the 100 ms hash
    if (wait.isPresent()) return new LoginResult.Slowed(wait.get());
    if (password.length() > MAX_PASSWORD) return new LoginResult.Failed();

    Optional<User> user = users.byEmail(key);
    String stored = user.map(User::passwordHash).orElse(null);
    boolean ok = hasher.verify(password, stored != null ? stored : fakeHash); // same work in both cases
    if (!ok || stored == null) {
      limiter.recordFailure(key, ip);
      return new LoginResult.Failed();                    // one answer: unknown email or wrong password
    }
    User u = user.get();
    limiter.recordSuccess(key, ip);
    if (hasher.needsRehash(stored))                       // settings were raised since this hash was made
      users.updatePasswordHash(u.id(), hasher.hash(password));

    if (u.secondFactorOn()) {
      String loginId = newSecret();
      sessions.savePending(sha256(loginId), u.id(), clock.instant().plus(PENDING_LIFE));
      return new LoginResult.NeedSecondFactor(loginId);   // opens nothing except the code step
    }
    return new LoginResult.Success(startSession(u.id(), device));
  }

  /** Also called after a correct second factor or a passkey login. */
  public String startSession(long userId, String device) {
    String value = newSecret();                           // always NEW: this stops session fixation
    Instant now = clock.instant();
    sessions.save(new Session(sha256(value), userId, now, now.plus(SESSION_LIFE), device));
    return value;                                         // goes into the cookie, never into storage
  }

  private String newSecret() {                            // 32 random bytes = 256 bits, cannot be guessed
    byte[] b = new byte[32];
    random.nextBytes(b);
    return Base64.getUrlEncoder().withoutPadding().encodeToString(b);
  }

  static byte[] sha256(String s) {                        // fast hash is fine: the input is random, not a password
    try {
      return MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8));
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }
}

public sealed interface LoginResult {
  record Success(String sessionValue) implements LoginResult {}
  record NeedSecondFactor(String loginId) implements LoginResult {}
  record Slowed(Duration retryAfter) implements LoginResult {}
  record Failed() implements LoginResult {}
}

public final class Argon2idHasher implements PasswordHasher {
  // OWASP minimum for Argon2id: 19 MiB memory, 2 iterations, 1 lane. Raise until one check takes about 100 ms.
  private final Argon2PasswordEncoder encoder =
      new Argon2PasswordEncoder(16, 32, 1, 19_456, 2);    // salt bytes, hash bytes, lanes, KiB, iterations

  @Override public String hash(String password) { return encoder.encode(password); } // new salt every time
  @Override public boolean verify(String password, String stored) { return encoder.matches(password, stored); }
  @Override public boolean needsRehash(String stored) { return encoder.upgradeEncoding(stored); }
}` },
    conc: `<p>Hundreds of request threads share one <code>LoginService</code>. Its fields are <code>final</code> and it keeps no changing state. <code>SecureRandom</code> is safe to share between threads. <code>MessageDigest</code> is not, so <code>sha256</code> asks for a new one on every call. Spring's encoder creates its Argon2 generator per call, so it is safe too.</p><p>The real shared resource is the processor. Each hash takes about 100 ms of one core and 19 MiB of memory. Run hashing on a bounded pool, for example one thread per core, so a burst cannot use all memory. The limiter in front decides who may wait for that pool.</p><p>Two logins of the same user may both rehash at the same moment. Both new hashes are valid, the last write wins, and nothing breaks. The failure counters live in Redis and use an atomic <code>INCR</code> with an expiry, so two gateways never lose a count.</p>`,
    extend: `<p>Each rule has one home, which is the Single Responsibility idea from [[solid]]. To raise the Argon2 memory next year, change one number: <code>needsRehash</code> upgrades each user at their next login. To switch to PBKDF2 for a FIPS rule, add a new <code>PasswordHasher</code> (open for extension, closed for modification). A <b>pepper</b>, a secret key kept outside the database, would be a decorator around the hasher. Passkey login reuses <code>startSession</code>, so a session looks the same whatever the proof was.</p><p>What we did not abstract: the order of the checks. It is written plainly in one method, because a security reviewer must be able to read it top to bottom.</p>`,
    test: `<p>Unit tests use a fake hasher (a plain map from password to hash, plus a counter of calls), in-memory stores and <code>Clock.fixed</code>. One behaviour per test: an unknown email calls <code>verify</code> exactly once, like a known one; a slowed account never reaches <code>verify</code>; a wrong password and an unknown email return the same <code>Failed()</code>; an outdated hash is replaced; a user with a second factor gets no session; two logins give two different session values; the stored <code>Session</code> never contains the raw value.</p><p>Separately, test <code>Argon2idHasher</code> for real: a hash made with old, weaker settings must report <code>needsRehash</code> true. A timing test should show that known and unknown emails take about the same time.</p>`
  },
  twists: [
    { q: `Now the product is a bank, and a logged-in person can send money.`, a: `Go back to <b>Ask</b>, to "How bad is a stolen account?". The answer changes from "bad" to "the money is gone", so the decision "Who must use a second factor?" flips to "Everyone", with passkeys or an app, and SMS only as a last resort. Sessions end after a few minutes without use instead of 30 days. A new part appears: each transfer needs a fresh signature from the device, and what is signed includes the amount and the recipient, so a stolen session cannot change them. Recovery and support get even stricter, with waiting times. Argon2id, the limits before hashing and the HttpOnly session cookie stay.` },
    { q: `Now "log out everywhere" must work at once in the mobile app too, not within 10 minutes.`, a: `Go back to <b>Ask</b>, where we accepted 10 minutes. A signed access token cannot be taken back, so something must change. Shortening it to one minute means ten times more refreshes, and still is not "at once". Better: a new revocation channel. When Ana logs out everywhere, the login service publishes "user 42: refuse tokens issued before 10:31". The 15 services and the gateway keep these small notes in memory and check each token's issue time against them. The note can be deleted after 10 minutes, when all older tokens have expired anyway. Refresh tokens, sessions in the browser and passkeys stay.` },
    { q: `Now a law says the accounts of European customers must be stored only in Europe.`, a: `Go back to <b>Draw</b>. One accounts database and one Redis become one per region. The tricky moment is the login itself: the gateway sees only an email and does not know where that account lives. So a new part appears: a small global directory that maps a keyed hash of the email to a home region, holding no personal data. The gateway asks it, then sends the login to the home region. The session value gets a region prefix, so later requests go straight there. Signed tokens for the 15 services still work everywhere, because checking needs only the public key. Hashing, limits and recovery rules stay.` }
  ],
  pitch: `Login has a slow careful check and then a quick check on every request. Passwords are stored with Argon2id and a salt, and new ones are compared with lists of leaked passwords. Before any hashing, the gateway limits attempts per account, per address and for the whole site, because the real threat is people who try passwords from other leaks. After login, a browser gets a random session in an HttpOnly cookie. We store only its hash, in Redis and in the database, so we can end it at once. The mobile app gets a 10-minute access token and a refresh token that changes at every use, so we notice a theft. I push passkeys, because a fake page cannot steal them, and I ask for a second step when something looks unusual. The reset link is random, works once and ends all sessions. And honestly, I would buy this part unless identity is our business.`,
  asks: [
    { q: `Why not JWT for everything?`, a: `Because I cannot take one back. If Ana clicks "log out everywhere", she expects it to work now. A list of blocked tokens would fix that, but then I have a lookup for each request again, and a session is simpler.` },
    { q: `How do you move ten million users from MD5 to Argon2id?`, a: `I do not wait for them to log in. In one job I wrap each old hash: Argon2id of the MD5 value. Now the weak hashes are gone from the database. When a user logs in, I have the real password and replace the wrapped hash with a direct one.` },
    { q: `Does the second factor stop phishing?`, a: `Codes do not. A fake page can pass the code on within seconds. Passkeys do, because the browser gives a signature only to the address that created the key. That is why NIST asks services at the middle security level to offer an option like this.` },
    { q: `Can an attacker lock a user out on purpose?`, a: `With a hard lock, yes, so I do not use one for normal failures. I add a waiting time and an extra check, and a browser that has been used before gets more attempts.` },
    { q: `How long should a session live?`, a: `For a shop, perhaps 30 days without use and 90 days at most, with a fresh login before dangerous actions. For a bank it would be minutes without use. It is a product decision, and the table of sessions lets me change it at any time.` },
    { q: `What do you watch?`, a: `The share of failed logins, the number of new devices per hour, the number of reset requests, how often an old refresh token comes back, and the time of a login. The first one usually tells me about an attack within minutes.` },
    { q: `What about "log in with Google"?`, a: `It is a good option, because Google handles the password. It uses a standard called OpenID Connect. I would link the account by Google's fixed user id and not by the email, and I still create my own session after it.` }
  ],
  quiz: [
    { q: `Why is SHA-256 a bad choice for passwords?`, o: ['It can be decrypted', 'It is very fast, so a thief can try billions of guesses a second', 'It gives the same length for all inputs', 'It is no longer supported'], a: 1, why: `Speed is good for checking files and bad for storing passwords. Each guess should cost the thief time and memory.` },
    { q: `An attacker tries one million different accounts with one password each. Which rule notices?`, o: ['Block an account after 5 errors', 'Ask for a symbol in the password', 'Change passwords every 90 days', 'Watch failures per address and for the whole site'], a: 3, why: `Each account sees a single attempt. You can see the pattern only when you look across accounts.` },
    { q: `A refresh token that was used an hour ago is sent again. What do you do?`, o: ['End all tokens that come from the same login', 'Give out a new token, as always', 'Answer with an error and nothing else', 'Delete the account'], a: 0, why: `Two parties have the same token, and one is a thief. You cannot tell which, so both must log in again.` },
    { q: `What does "HttpOnly" on a cookie do?`, o: ['It allows the cookie only without HTTPS', 'It encrypts the cookie', 'It stops scripts on the page from reading the cookie', 'It ends the session when the browser closes'], a: 2, why: `If a bad script runs on your page, it cannot copy the session and send it away. The flag for HTTPS is called Secure.` },
    { q: `Someone asks to reset the password for an email that we do not know. What does the page say?`, o: ['"There is no account with this email"', '"If there is an account, we have sent an email"', '"Please register first"', '"Error 404"'], a: 1, why: `Every other answer tells a stranger who has an account here and who does not.` },
    { q: `Why can a fake website not use a passkey?`, o: ['The browser offers the key only to the real address', 'Fake sites have no HTTPS', 'The fingerprint is sent to the server', 'Passkeys change every 30 seconds'], a: 0, why: `The key belongs to one website, and the browser checks this, not the person. Fake websites often do have HTTPS.` }
  ],
  recap: [`Check slowly once, then quickly many times.`, `Plan for the day your database is stolen. Store nothing that can be used directly.`, `Put cheap limits in front of expensive work.`, `Attackers act across accounts, so look across accounts too.`, `What you can look up, you can take back. What you sign stays valid until it expires.`, `The strength of a login is the strength of its recovery.`, `Same answer, same time: do not tell strangers who your users are.`],
  sources: [
    { t: 'NIST SP 800-63B, revision 4: Authentication', u: 'https://pages.nist.gov/800-63-4/sp800-63b.html' },
    { t: 'OWASP: Password storage cheat sheet', u: 'https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html' },
    { t: 'OWASP: Credential stuffing prevention cheat sheet', u: 'https://cheatsheetseries.owasp.org/cheatsheets/Credential_Stuffing_Prevention_Cheat_Sheet.html' },
    { t: 'OWASP: Session management cheat sheet', u: 'https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html' },
    { t: 'OWASP: Forgot password cheat sheet', u: 'https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html' },
    { t: 'RFC 9700: Security best practice for OAuth 2.0, section 4.14 on refresh tokens', u: 'https://www.rfc-editor.org/rfc/rfc9700.html' },
    { t: 'MDN: Passkeys', u: 'https://developer.mozilla.org/en-US/docs/Web/Security/Authentication/Passkeys' }
  ]
});
