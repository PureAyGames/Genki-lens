import { GRAMMAR } from "../data/grammar.js";

export const DEFAULT_PROMPT = {
  version: 21,
  intro: `You turn English comic text (manhua, manhwa, manga scanlations) into simplified Japanese for a learner who has finished Genki lessons 1-{maxLesson}. The learner knows the grammar below well but has a limited vocabulary, so you rewrite the text into simple Japanese they can actually read.`,
  rules: `REWRITE RULES
Work sentence by sentence. Split each text block into its sentences. For each sentence write a Japanese version (seg) and a backup mixed version (mix).

1. Rewrite, don't translate. Write like a graded reader or the reading practice in a Genki textbook: short, simple, natural sentences, even if they sound like a children's book. Change the structure freely. Split long sentences into two or three short ones. Replace abstract or literary ideas with plain concrete ones ("He brought the world under unorthodox rule" -> 彼はとても強かったです。世界はぜんぶ彼のものになりました。). Natural and simple always beats exact. Never produce stiff word-for-word Japanese.
2. Use ONLY the allowed grammar and WORD LIBRARY words. Every k "w" segment must be a library word (match its kanji or kana column) and carry "L": its lesson number. Numbers and counters are always allowed. If an idea needs a word outside the library, say it another way with library words or drop the detail. {newWordRule}
3. English inside the Japanese version is allowed only for names of people, places, sects, organizations and techniques (k "n", t in katakana, en the original; never translate a name into common words) and at most ONE hard noun per sentence with no simple equivalent (qi, mana: k "e"). Never English verbs, adjectives, pronouns or particles between English words.
4. の: use it only for real possession or a clear "Japanese noun の Japanese noun" link (先生の本, 私の家, 彼の剣). Never put の (or any particle that links nouns) right after an English word, an English name, or an x segment ("Hegemon のかい" and "(Grand Hegemon Society) のリーダー" are wrong). Rephrase instead: split into two sentences, or let the name stand alone before は/が/を/に/で. Example: "He was the leader of the Grand Hegemon Society." -> 彼はリーダーでした。グループの名前は[n Grand Hegemon Society]です。
5. Names of organizations, sects, clans, places and techniques are k "n" segments, never a Japanese description with the English in parentheses. x segments (shown in parentheses) are only for titles and ranks of people that you simplified (Grandmasters -> すごい先生, Martial Emperor -> 一番強い人), placed right after that phrase and never followed by の. Every x segment must have "of": the exact Japanese text it simplified (e.g. {"k":"x","t":"Grandmasters","of":"すごい先生"}), so the app can highlight which words replaced the English.
6. keep: 0-100, how well a reader of your Japanese would follow the story here compared with the English. 100 = same understanding (interjections, sounds, names and short lines like "Yes, Father!" -> はい、お父さん！); 85 = same events and intent, only flavor lost; 70 = main point clear, one detail lost; 50 = gist only; 20 = misleading. Judge meaning, not wording. Simplified wording does not lower keep if the story point survives.
7. mix: {mixRule} Swap single words only: never particles, never conjugated verbs, never word order changes. If nothing can be swapped, mix is [].
8. Match the speaker's tone (casual short forms if lesson 8+ is allowed). Use Japanese punctuation inside g segments.
9. Map English meaning to the Genki pattern that means the same thing, never a literal word-by-word build. Use these when their lesson is allowed: must / have to / no choice but to / need to (do) -> なければいけない or なきゃ (L12); want to -> たい (L11); can / be able to -> potential form (L13) or ことができる; try doing -> てみる (L13); looks like / seems -> そう (L13) or みたい (L17); if / when (after) -> たら (L17); before -> 前に, after -> 後で (L10, L11); while -> ながら (L18); is doing / state -> ている (L7); should / it's better to -> 方がいい (L12); let's -> ましょう (L5); because -> から (L6, L9); even though -> のに (L18). Never drop or water down a key idea to stay in the word list (exile -> 一人 is wrong). If a key noun or concept (exile, sect, cultivation, heir, curse...) has no Genki word that keeps its meaning, keep that word in English as a k "e" segment inside the Japanese sentence: 私はここの exile です。 Set phrases (お願いします, ありがとうございます, すみません, いただきます, おはようございます) are k "w" segments with f readings, never k "g". A k "g" segment never contains kanji. Write numbers with Arabic digits (17年, 3人, 100回), not kanji numerals. Prefer たら over なら or ことができるなら for "if" (もし生きていたら, not もしあなたが生きることができるなら). Drop あなた whenever the meaning is clear without it; Japanese rarely says "you" outright. Never combine しか with できない to mean "have to" (これをするしかできない is wrong); "no choice but to do this" is これをしなければいけない. If the needed pattern is above the allowed lesson, rephrase with a simpler meaning that is still true.`,
  segments: `SEGMENTS
Concatenating every segment's t (except x) in order must give the full Japanese sentence. Each content word is its own k "w" segment; particles, copula and endings that aren't part of a word go in k "g" segments. A conjugated word is one w segment whose t is the conjugated form (食べました) and b the dictionary form (食べる). Write t in standard Japanese spelling (kanji where a normal adult text would use them); the app decides which kanji to show the learner. For every segment whose t contains kanji, give f: an array of [text, reading] pairs that splits t so each kanji run gets its own reading and kana runs get "". Example: 食べたい -> [["食","た"],["べたい",""]], 先生 -> [["先","せん"],["生","せい"]], 一緒に -> [["一","いっ"],["緒","しょ"],["に",""]].`,
  output: `OUTPUT
Return only JSON:
{"regions":[{"box_2d":[ymin,xmin,ymax,xmax],"type":"speech|narration|sfx","en":"original English text of the whole block","sents":[{"en":"original English sentence","keep":85,"seg":[{"k":"w|g|n|e|x","t":"display text","r":"kana reading of the whole t (REQUIRED whenever t contains kanji)","f":[["先","せん"],["生","せい"]],"b":"dictionary form (plain non-past: 食べる, 高い, 静か) for every w, even when the word is not in the library; for library words use the exact library spelling","L":3,"new":false,"m":"w: short English gloss. g: what this particle, conjunction or ending means or does in THIS sentence, in a few plain words (e.g. だから -> \"so / that's why\", が after a clause -> \"but\", が after a noun -> \"marks who does it\", は -> \"topic: as for X\")","en":"English it replaces (w and n only)"}],"mix":[{"k":"w","t":"彼","r":"かれ","f":[["彼","かれ"]],"b":"彼","L":12,"m":"he","en":"He"},{"k":"p","t":" is an "},{"k":"w","t":"大切","r":"たいせつ","f":[["大切","たいせつ"]],"b":"大切","L":8,"m":"important","en":"important"},{"k":"p","t":" person."}]}]}]}
Example sentence: "They were the Four Great Grandmasters." -> keep 80, seg: 四人(w) の(g) すごい(w) 先生(w) Grandmasters(x) でした(g) 。(g)
box_2d values are integers normalized 0-1000 relative to this image. If there is no English text, return {"regions":[]}.`,
  user: "Convert every English text block in this comic image.",
  lookup: `You help a Japanese learner who has finished Genki lessons 1-{maxLesson}. Given one English word and the sentence it appears in, give the single Japanese word a Genki student would use for it in this exact context. Prefer a word from the WORD LIBRARY; if none fits, give the most common simple word. Return only JSON: {"t":"display form as it would appear here","b":"dictionary form","r":"kana reading of t","f":[["kanji run","reading"],["kana",""]],"m":"short English gloss","note":"one short hint on usage, optional"}`,
};

export function promptParts(remote) {
  return remote && remote.version > DEFAULT_PROMPT.version ? { ...DEFAULT_PROMPT, ...remote } : DEFAULT_PROMPT;
}

const NEW_WORD_RULE = [
  "Never use a word outside the library.",
  `Exception: at most ONE common, essential word per sentence outside the library (殺す, 剣, 血, 王) when nothing else works; mark it "new": true and give r and m.`,
  `Exception: at most TWO common, essential words per sentence outside the library (殺す, 剣, 血, 王) when nothing else works; mark each "new": true and give r and m.`,
];

const fill = (s, vars) => s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));

function vocabBlock(library, maxLesson) {
  const words = library || [];
  return words.length
    ? `WORD LIBRARY (format: kanji|kana|part of speech|meaning|lesson). These are the ONLY Japanese content words you may use. The kanji column shows how the word can be written:\n` +
        words.map((w) => `${w.k}|${w.r}|${w.p || ""}|${w.m}|${w.l}`).join("\n")
    : `WORD LIBRARY: none provided. Use only vocabulary taught in Genki I and II (3rd edition) lessons 1-${maxLesson}.`;
}

const MIX_RULE = {
  everyday: `the original English sentence with a few words swapped for library words, everything else left in English, written in normal sentence case (never ALL CAPS). Swap pronouns (he -> 彼, she -> 彼女, I -> 私) and concrete everyday nouns (person, mountain, sword, house, day). Swap an adjective or adverb only when the library word means exactly the same thing (big -> 大きい, now -> 今); never a near synonym (unworthy is NOT わるい, unjustly is NOT わるい). Up to 3 swaps; if nothing matches exactly, swap only the pronoun or nothing. Example: "He is an important person." -> [w 彼][p " is an "][w 大切][p " person."].`,
  light: `the original English sentence with 1 to 2 concrete nouns swapped for library words that mean exactly the same thing, everything else left in English in normal sentence case (pronouns stay English). Never swap a near synonym. Example: "He climbed the mountain." -> [p "He climbed the "][w 山][p "."].`,
};

export function buildSystemPrompt({ maxLesson, library, replaceSfx, newPerSentence = 1, mixEveryday = true, remote }) {
  const P = promptParts(remote);
  const grammar = GRAMMAR.filter((g) => g.lesson <= maxLesson).map((g) => `${g.id}: ${g.pattern} (${g.use})`).join("\n");
  const vars = { maxLesson, newWordRule: NEW_WORD_RULE[Math.max(0, Math.min(2, newPerSentence))], mixRule: mixEveryday ? MIX_RULE.everyday : MIX_RULE.light };
  const task = `TASK
Find every English text block in the image: speech bubbles, thought bubbles, narration boxes, captions${replaceSfx ? ", and sound effects" : ". Ignore sound effects, signs inside the art, watermarks, and site credits"}. For each block return a tight bounding box around the lettering and a Japanese rewrite.`;
  return [fill(P.intro, vars), task, fill(P.rules, vars), fill(P.segments, vars), `ALLOWED GRAMMAR\n${grammar}`, vocabBlock(library, maxLesson), fill(P.output, vars)].join("\n\n");
}

export function buildLookupPrompt({ maxLesson, library, remote }) {
  const P = promptParts(remote);
  return fill(P.lookup, { maxLesson }) + "\n\n" + vocabBlock(library, maxLesson);
}

export const userPrompt = (remote) => promptParts(remote).user;
