/* node tests/parser.test.mjs : tags, half-arrived text, abbreviations, unknown words, notes to remember */
import {BeatParser} from '../src/brain.js'; let bad = 0;
const run = (text, size) => { const b = [], m = [], p = new BeatParser(x => b.push(x), f => m.push(f)); for (let i = 0; i < text.length; i += size) p.push(text.slice(i, i + size)); p.end(); return {b, m} };
const is = (name, got, want) => { const a = JSON.stringify(got), b = JSON.stringify(want); if (a !== b) bad++; console.log(a === b ? '✓' : '✗', name, a === b ? '' : `\n  got  ${a}\n  want ${b}`) };
const T = '[smile 0.8 wave] Hello there! How was it? [tender 0.6] Come here. [remember: likes rain]', want = [['smile', .8, 'wave', 'Hello there!'], ['smile', .8, '', 'How was it?'], ['tender', .6, '', 'Come here.']];
for (const n of [1, 3, 7, 999]) { const r = run(T, n); is(`pieces of ${n}`, r.b.map(x => [x.emotion, x.strength, x.gesture || '', x.text]), want); is(`  memory, pieces of ${n}`, r.m, ['likes rain']) }
is('Mr. and Dr. do not end a sentence', run('[happy 0.9] Dr. Monkey says hi to Mr. Tang. Bye!', 2).b.map(x => x.text), ['Dr. Monkey says hi to Mr. Tang.', 'Bye!']);
is('numbers stay whole', run('[neutral 0.5] It is 3.5 metres tall.', 1).b.map(x => x.text), ['It is 3.5 metres tall.']);
is('Chinese punctuation', run('[shy 0.7 away] 才没有呢！好吧，有一点。', 1).b.map(x => x.text), ['才没有呢！', '好吧，有一点。']);
for (const n of [1, 2, 50]) { is(`double marks stay together, pieces of ${n}`, run('[happy 1 bounce] You passed?! I am proud of you!" Go on.', n).b.map(x => x.text), ['You passed?!', 'I am proud of you!"', 'Go on.']); is(`short words join the next sentence, pieces of ${n}`, run('[happy 1] 哇！恭喜你呀！[shy 0.7] 也就……偶尔想一下。[smile 0.6] Wow. That is good.', n).b.map(x => x.text), ['哇！恭喜你呀！', '也就……偶尔想一下。', 'Wow. That is good.']) }
is('no tag at all', run('Just words.', 4).b.map(x => x.text), ['Just words.']);
is('unknown emotion falls back', run('[ecstatic 0.9 fly] Wow.', 4).b.map(x => [x.emotion, x.text]).map(x => x[1]), ['Wow.']);
is('no brackets leak out', run('[smile 0.8 nod] One. [bad tag here] Two.', 2).b.some(x => /[\[\]]/.test(x.text)), false);
if (bad) { console.log(bad + ' failed'); process.exit(1) } console.log('all passed');
