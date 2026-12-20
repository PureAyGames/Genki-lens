import { getSettings } from "../lib/settings.js";

const $ = (id) => document.getElementById(id);
const set = (o) => chrome.storage.local.set(o);

export async function bindReading() {
  if (!$("maxLesson")) return;
  const s = await getSettings();
  $("maxLesson").value = s.maxLesson; $("maxLessonVal").textContent = s.maxLesson;
  $("kanjiLesson").value = s.kanjiLesson; $("kanjiLessonVal").textContent = s.kanjiLesson < 3 ? "none" : s.kanjiLesson;
  $("newPerSentence").value = s.newPerSentence; $("newPerSentenceVal").textContent = s.newPerSentence;
  $("mixEveryday").checked = s.mixEveryday;
  $("minKeep").value = s.minKeep; $("minKeepVal").textContent = s.minKeep + "%";
  $("script").value = s.script;
  $("names").value = s.names;
  $("maxLesson").addEventListener("input", (e) => { $("maxLessonVal").textContent = e.target.value; });
  $("maxLesson").addEventListener("change", (e) => set({ maxLesson: +e.target.value }));
  $("kanjiLesson").addEventListener("input", (e) => { $("kanjiLessonVal").textContent = e.target.value < 3 ? "none" : e.target.value; set({ kanjiLesson: +e.target.value }); });
  $("newPerSentence").addEventListener("input", (e) => { $("newPerSentenceVal").textContent = e.target.value; });
  $("newPerSentence").addEventListener("change", (e) => set({ newPerSentence: +e.target.value }));
  $("mixEveryday").addEventListener("change", (e) => set({ mixEveryday: e.target.checked }));
  $("minKeep").addEventListener("input", (e) => { $("minKeepVal").textContent = e.target.value + "%"; set({ minKeep: +e.target.value }); });
  $("script").addEventListener("change", (e) => set({ script: e.target.value }));
  $("names").addEventListener("change", (e) => set({ names: e.target.value }));
}
