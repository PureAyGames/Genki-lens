import { fsrs, generatorParameters, createEmptyCard } from "./fsrs.js";

const F = fsrs(generatorParameters({ enable_fuzz: true }));
const revive = (c) => ({ ...c, due: new Date(c.due), last_review: c.last_review ? new Date(c.last_review) : undefined });

export async function rateWord(key, grade, kanjiShown) {
  const { cards = {} } = await chrome.storage.local.get("cards");
  const now = new Date();
  const prev = cards[key];
  const card = prev?.fsrs ? revive(prev.fsrs) : createEmptyCard(now);
  const next = F.next(card, now, grade).card;
  cards[key] = {
    fsrs: { ...next, due: next.due.toISOString(), last_review: next.last_review ? next.last_review.toISOString() : undefined },
    due: next.due.getTime(),
    kanji: Boolean(prev?.kanji) || (kanjiShown && grade >= 3),
    last: grade,
    reviews: (prev?.reviews || 0) + 1,
  };
  await chrome.storage.local.set({ cards });
  return cards[key];
}
