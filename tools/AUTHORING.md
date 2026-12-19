# Writing a page for this course

One file per question: `data/q/<id>.js`, one call `SD.q({...})`. `data/q/url-shortener.js` is the model. Read it in full and match its depth, tone and shape.
Concepts live in `data/concepts-1.js`, `data/concepts-2.js` and `data/concepts-3.js`, one `SD.c({...})` per concept.

The titles, levels and concept ids are in `data/catalog.js`. Do not edit that file, or any file that is not yours.

## The reader

A software developer with three months of experience who works beside someone with twenty years. They know what a function, an HTTP request and a database table are. They do not yet know replication, idempotency or p99. They want to understand *how the thinking goes*, so they can follow senior conversations and join in.

## Voice

- Plain English, short sentences, second person. Teach; do not lecture or sell. English may be the reader's second language.
- Explain a term in a few words the first time it appears, or link it: `[[idempotency]]`, `[[caching|a cache]]`, `[[q:chat-app|the chat app]]`.
- Always say **why**. "Use a queue" is worthless. "The user is not waiting for the email, so put it in a queue" teaches.
- Concrete over abstract: name the table, the number, the status code, the exact failing sequence of events ("A reads 1, B reads 1, both write 0").
- Admit trade-offs. Never call anything perfect. Say when the simple version is enough.
- No emoji, no hype, no "in today's world", no "it's not X, it's Y" flourishes, no em dashes. Do not repeat the same fact in several sections.
- Spelling: British (colour, normalise, authorisation) in prose. Code and product names keep their own spelling.

## Being right

- Research first. Search the web for each question, read the strong sources (company engineering blogs, official docs, papers, hellointerview.com, system-design-primer), and base the design on them. Do not copy sentences. Write everything in your own words.
- `sources`: 3 to 6 pages that you actually found in search results or fetched, which a beginner can open and that support the page. Prefer primary sources. Never invent a URL. Check each with curl (a 403 from a site that blocks bots is acceptable if a search result showed the page).
- Numbers: either derive them from the estimate, or say "about", and make them consistent through the page. Recompute every figure in `so`, `pitch` and `asks` from the default inputs.
- Do not claim that a company does something unless a source says so.
- Check the logic of every flow and every failure: would this design really survive that event?

## Fields

All text fields accept simple HTML: `<b> <em> <code> <p> <ul><li> <ol> <br> <sup> <sub> <table>` (with thead and tbody). Write a literal `<` as `&lt;`. Strings are JS template literals, so escape backticks and `${`. In `api[].sig` and `deep[].code` the text is shown exactly as written, with no HTML.

| Field | What it is | Count |
|---|---|---|
| `story` | An everyday comparison that makes the idea click | 1 |
| `core` | What is actually hard about this problem | 1 |
| `clarify` | `{q, a, why}`: a question to ask first, the answer we assume, how it changes the design | 5-8 |
| `fr`, `out` | What it must do; what we leave out on purpose | 3-7, 2-6 |
| `nfr` | `{k, v, why}`: quality goals with a number | 3-6 |
| `est` | `inputs {k,l,v,min,max,u?}`, `rows {l,f:v=>number,u?,n}`, `so`. `u:'B'` means bytes. Other `u` is printed as a suffix such as `'s'`, `'%'`, `'servers'` (no leading slash needed for rates; put "per second" in the label). The reader drags the inputs. | 3-6, 3-7 |
| `noest` | Use instead of `est` only for a code-level question: say why estimating does not help, and what to measure instead | |
| `api` | `{sig, d}`: request and response, or class interface for a library | 2-8 |
| `data` | `{t, store, cols:[[name,type,note?]], why}` (for a library: the in-memory structures) | 1-7 |
| `evolve` | `{n, how, breaks}`: start naive, show what breaks, fix exactly that. The most important teaching part | 3-5 |
| `diagram` | see below | |
| `deep` | `{t, h, code?}`: the parts a senior would push on. 120 to 260 words each. Code is short, correct and commented, when it helps | 3-6 |
| `decisions` | `{q, options:[{n,good,bad}], pick, why, flip}`: `pick` is the index; `flip` says what would make you choose the other | 3-5 |
| `failures` | `{if, then}` | 4-8 |
| `mistakes` | `{m, fix}`: what beginners do here | 4-7 |
| `twists` | `{q, a}`: the interviewer changes a requirement halfway ("Now links must be private", "Now traffic is 100 times larger", "Now it must work in three regions"). `q` states the new rule in one sentence. `a` (60 to 140 words) says which earlier stop to go back to, which decision flips and why, what new part appears or disappears, and what stays the same. Pick twists that really change the design, not ones that add a feature | 2-4 |
| `lld` | The Code stop: low-level design of the most interesting box. See "Low-level design" below | 1 |
| `pitch` | How to explain the whole design aloud in about a minute, 110 to 170 words | 1 |
| `asks` | `{q, a}`: what a senior will ask next, and a good honest answer in spoken language | 5-8 |
| `quiz` | `{q, o:[3-4], a:index, why}`: tests understanding, not trivia. Spread the right answers over positions. Do not make the right answer the longest one | 5-8 |
| `recap` | Lessons that transfer to other designs | 5-8 |
| `sources` | `{t, u}` | 3-6 |

### Diagram

`nodes: {id, l, kind, c, r, d, x}`. The grid has columns 0-4 and rows 0-5; fractions such as 1.5 are allowed. Label `l`: at most 2 lines (`\n`) of 17 characters. `kind`: client, lb, service, worker, db, cache, queue, blob, external. `d`: what it does and why it is there. `x`: what happens if it dies.
`edges: [from, to, label?, async?]`: label at most 13 characters; `1` as fourth item draws a dashed line for asynchronous. One edge per pair. Lines are straight, so place nodes so that no line passes through another box. Keep edges from crossing each other where you can, and avoid two long near-parallel diagonals. 7 to 11 nodes is right.
`flows: {n, steps: [[from, to, text], ...]}`: 2 to 4 flows played step by step. Every step must use an existing edge, in either direction.

### Low-level design (`lld`)

High-level design (HLD) is the boxes and arrows. Low-level design (LLD) opens one box and decides its classes, interfaces, data structures and code. Every page has both. `data/q/url-shortener.js` has the model `lld`: match its depth.

- `zoom` (60 to 120 words): which box from the diagram we open, and why that one. Say what stays outside behind interfaces.
- `flow`: 4 to 8 steps, how one request moves through the objects, naming the classes and methods. Write it so a beginner can follow it without the code.
- `classes`: 5 to 9 entries `{ n, kind, is?, role, has, does }`. `kind` is one of `class`, `interface`, `enum`, `record`, `abstract class`. `is` names the interface it implements or the class it extends. `has` lists fields as `Type name`; `does` lists method signatures. These two are shown exactly as written, so `List<Seat>` is fine there. Include the domain objects (records and enums such as states), the main service, the interfaces at the edges (repository, client, publisher), and the strategy or state classes. Every class must earn its place; no "Manager" classes without a clear job.
- `patterns`: 2 to 4 `{ p, where, why }`. Only patterns that this design really uses. `why` ties it to this problem, ideally to a decision or twist on the page. Link the concept: `[[behavioural-patterns|Strategy]]`, `[[creational-patterns|Factory]]`, `[[structural-patterns|Adapter]]`, `[[state-machines|State]]`, `[[testable-code|Dependency injection]]`.
- `code`: `{ lang, src }`, Java 21 unless another language is clearly better. 40 to 110 lines of the logic that matters most: the race-free booking, the state transitions, the matching loop. Not getters, not boilerplate, not a whole program. It must compile in your head: imports may be omitted, but types, generics and method names must be consistent with `classes`. Comment the tricky lines briefly.
- `conc` (80 to 180 words): which state is shared between threads, how it is protected (immutability, `synchronized`, `ReentrantLock`, atomics, `ConcurrentHashMap`, database constraints), and what is left to the database or other machines.
- `extend` (70 to 160 words): how the design absorbs a likely change, naming the [[solid]] idea at work, and what you deliberately did not abstract.
- `test` (70 to 160 words): concrete unit tests with fakes, one behaviour each, plus any concurrency or integration test.

For pages that are already code-level (hash-map, lru-cache, parking-lot, elevator, di-framework, file-downloader), the `lld` is the full class model and its reasoning. Do not repeat the deep-dive code: show the part the deep dives leave out (the public interface and the main collaboration, or the class that ties the pieces together), and use `zoom` to say how this code sits inside a larger system.

### Concept


`SD.c({ id, short, picture, why, how, code?, use:[], avoid:[], confuse:[{m,fix}], senior:[{say,mean}], work, check:[{q,a}], sources:[{t,u}] })`
- `short`: one or two sentences, under 220 characters, plain text with no links. It is shown in a pop-up.
- `picture`: an everyday comparison. `why`: the problem that forced people to invent it. `how`: the mechanism with a concrete example, 150 to 300 words.
- `use` / `avoid`: when it helps, when it hurts. `confuse`: a common misunderstanding and the truth.
- `senior`: a sentence you would hear in a meeting, and what it means. `work`: how to spot or try this in the codebase at your job this week.
- `check`: recall questions with short answers. `sources`: 2 to 4.

## Check your work

From the project folder: `bash tools/check.sh "ids=pastebin,unique-id"` (or `"concepts=caching,sharding"`). Fix everything until it prints OK. Then read each page once as the beginner would, and once as the twenty-year engineer would.

## The story layer (`data/story/<id>.js`)

Every question also has a story file: `SD.t({ id, aim, ch, forks })`. `data/story/url-shortener.js` is the model. Read it in full, together with `data/q/url-shortener.js`, before writing one, and match its depth, voice and length.

The question file holds the reference material (cards, tables, sliders, quiz). The story file holds the **reasoning that connects it**: what we are trying to achieve, what we thought of first and why it was not enough, which options we weighed at every fork, why we took one path and not each of the others, and which number or requirement would change our mind. A reader who only reads the story file should understand the whole design and be able to defend it. A reader of the interactive page sees each chapter at the top of its stop, and the forks at the bottom of the stop they belong to. `#story-<id>` shows everything as one long read.

### Fields

- `aim` (180 to 350 words, `<p>` paragraphs): what we are trying to achieve with the whole design. Who uses it and what they want, what success means for each kind of user and for the operators, the one idea to hold through the whole story, and what the reader will be able to do by the end.
- `ch`: exactly **10 chapters**, one per stop, in order: Understand, Ask, Scope, Size, Contract, Draw, Go deep, Code, Break it, Explain. Each 250 to 550 words of `<p>` paragraphs. Each chapter:
  - opens by saying what we are trying to achieve at this stop, in this question;
  - thinks aloud the way a senior does: the first idea that comes to mind, why it is tempting, what is wrong with it, and what we do instead;
  - refers back to earlier stops and forward to later ones, so the design reads as one connected story (for example "we cut editing at the Scope stop, so links never change, so they are perfect to cache");
  - ends by pointing the reader at what to do with the material below (drag the sliders, play a flow, choose at the forks, name the earlier decision that saves us).
  - The chapter must not just repeat the cards below it. It explains why they say what they say. Numbers must match the question file exactly.
  - Draw tells the evolution as a story (version one, what breaks, version two...). Go deep frames the forks and the deep dives. Code explains the class design decisions in words (what is likely to change, why each interface exists, what we deliberately did not abstract). Break it walks failures and names the earlier decision that makes each one survivable. Explain shows how to compress the story into the one-minute pitch, how to handle twists, and the lessons that transfer.
- `forks`: **5 to 8** real decisions, spread over at least 3 different stops (typically Contract, Draw, Go deep, Code, Break it; Ask, Scope or Size when a real choice lives there). Include every decision from the question file's `decisions`, expanded, plus the other choices a senior would push on. Each fork:
  - `at`: the stop number, 0 to 9 (0 Understand, 1 Ask, 2 Scope, 3 Size, 4 Contract, 5 Draw, 6 Go deep, 7 Code, 8 Break it, 9 Explain).
  - `q`: the question, phrased as the choice we face.
  - `ctx` (40 to 120 words): why this choice exists here and what it affects.
  - `opts`: 3 or 4 real alternatives that a competent engineer might seriously propose, not straw men. Each `{ n, how, wins, hurts, fits }`: the name; how it works, concretely (20 to 80 words); where it shines; where it hurts; when you would pick it.
  - `pick`: the index of our choice.
  - `because` (150 to 320 words): why we chose it **and why not each of the others, by name**, tied to the requirements and numbers from earlier stops. Admit the cost of our choice.
  - `change` (30 to 110 words): what would make us choose differently, ideally with a number or a changed requirement. Keep it consistent with the twists in the question file.

Same voice rules as everything else: plain English, short sentences, British spelling, no em dashes, no emoji, no hype. Explain or link (`[[concept-id]]`) a term the first time it appears. Never invent company facts.

Check: `bash tools/check.sh "ids=<id>&story=need"`.
