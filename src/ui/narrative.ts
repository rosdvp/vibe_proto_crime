import { publicAssetUrl } from "../assets.ts";

export type NarrativeKind = "intro" | "capture" | "shop-captured" | "boss-intro";
export type NarrativeSpeaker = "tyler" | "vince" | "sid";
export type NarrativeBackground = "airport-day" | "oklahoma-road";

export type NarrativeBeat =
  | { type: "action"; button: string }
  | {
      type: "dialogue";
      speaker: NarrativeSpeaker;
      name: string;
      text: string;
      background?: NarrativeBackground;
    };

export const INTRO_PENDING_KEY = "crime-prototype-intro-pending-v1";
export const CAPTURE_NARRATIVE_PENDING_KEY =
  "crime-prototype-capture-narrative-pending-v1";
export const SHOP_CAPTURED_NARRATIVE_PENDING_KEY =
  "crime-prototype-shop-captured-narrative-pending-v1";

const BACKGROUNDS: Record<NarrativeBackground, string> = {
  "airport-day": publicAssetUrl("assets/narrative/airport-day.webp"),
  "oklahoma-road": publicAssetUrl("assets/narrative/oklahoma-road.webp"),
};

const CHARACTERS: Record<
  NarrativeSpeaker,
  { name: string; image: string; side: "left" | "right" }
> = {
  tyler: {
    name: "Тайлер",
    image: publicAssetUrl("assets/narrative/tyler.webp"),
    side: "left",
  },
  vince: {
    name: "Винс",
    image: publicAssetUrl("assets/narrative/vince.webp"),
    side: "right",
  },
  sid: {
    name: "Сид",
    image: publicAssetUrl("assets/narrative/sid.webp"),
    side: "left",
  },
};

const SPEAKER_COLORS: Record<NarrativeSpeaker, string> = {
  vince: "#db873e",
  tyler: "#FFD166",
  sid: "#72b879",
};

const HIGHLIGHTS: Record<string, string> = {
  "не настолько": "#e35b52",
  дыра: "#e35b52",
  кондиционером: "#609bd2",
  Кондиционер: "#609bd2",
  травой: "#72b879",
  шериф: "#609bd2",
  "70% прибыли": "#72b879",
  "увеличим поставки": "#72b879",
  "уменьшить твою долю": "#e35b52",
  доверие: "#b978cb",
  ферма: "#72b879",
  кошелька: "#72b879",
  партнеры: "#b978cb",
  партнер: "#b978cb",
  Винсом: SPEAKER_COLORS.vince,
  Винса: SPEAKER_COLORS.vince,
  Винсу: SPEAKER_COLORS.vince,
  Винсе: SPEAKER_COLORS.vince,
  Винс: SPEAKER_COLORS.vince,
  Тайлером: SPEAKER_COLORS.tyler,
  Тайлера: SPEAKER_COLORS.tyler,
  Тайлеру: SPEAKER_COLORS.tyler,
  Тайлере: SPEAKER_COLORS.tyler,
  Тайлер: SPEAKER_COLORS.tyler,
  Сидом: SPEAKER_COLORS.sid,
  Сида: SPEAKER_COLORS.sid,
  Сиду: SPEAKER_COLORS.sid,
  Сиде: SPEAKER_COLORS.sid,
  Сид: SPEAKER_COLORS.sid,
};

const HIGHLIGHT_RULES = Object.entries(HIGHLIGHTS)
  .map(([phrase, color]) => ({ phrase, color }))
  .sort((a, b) => b.phrase.length - a.phrase.length);

export const INTRO_NARRATIVE: NarrativeBeat[] = [
  { type: "action", button: "Выйти из аэропорта" },
  { type: "dialogue", speaker: "tyler", name: "???", text: "Такси?", background: "airport-day" },
  { type: "dialogue", speaker: "vince", name: "Винс", text: "До Нью-Йорка доедем?", background: "airport-day" },
  { type: "dialogue", speaker: "tyler", name: "???", text: "Йоу, мужик, эта ласточка хороша, но не настолько.", background: "airport-day" },
  { type: "dialogue", speaker: "vince", name: "Винс", text: "Тогда в отель. Без лишних глаз. С кондиционером.", background: "airport-day" },
  { type: "dialogue", speaker: "tyler", name: "???", text: "Понял, Тайлер к вашим услугам.", background: "airport-day" },
  { type: "action", button: "Сесть в такси" },
  { type: "dialogue", speaker: "vince", name: "Винс", text: "Тайлер, тут кто-то зарабатывает кроме коров?", background: "oklahoma-road" },
  { type: "dialogue", speaker: "tyler", name: "Тайлер", text: "Психотерапевты для коров.", background: "oklahoma-road" },
  { type: "dialogue", speaker: "vince", name: "Винс", text: "А еще?", background: "oklahoma-road" },
  { type: "dialogue", speaker: "tyler", name: "Тайлер", text: "Вон на той заправке Сид барыжит травой.", background: "oklahoma-road" },
  { type: "dialogue", speaker: "vince", name: "Винс", text: "Давай заправимся.", background: "oklahoma-road" },
];

export const CAPTURE_NARRATIVE: NarrativeBeat[] = [
  { type: "dialogue", speaker: "tyler", name: "Тайлер", text: "Йоу, мужик, да ты настоящий гангстер! Это теперь твой магазин!" },
  { type: "dialogue", speaker: "vince", name: "Винс", text: "Не мой, мы с Сидом партнеры." },
  { type: "dialogue", speaker: "sid", name: "Сид", text: "Он забрал 70% прибыли и моё кресло." },
  { type: "dialogue", speaker: "vince", name: "Винс", text: "Кресло скрипело. Я спас тебе спину, партнер." },
];

export const BOSS_INTRO_NARRATIVE: NarrativeBeat[] = [
  { type: "dialogue", speaker: "vince", name: "Винс", text: "Это еще что за дыра, Тайлер?" },
  { type: "dialogue", speaker: "tyler", name: "Тайлер", text: "Ты просил уединенное место." },
  { type: "dialogue", speaker: "vince", name: "Винс", text: "Кондиционер был в приоритете." },
];

export const SHOP_CAPTURED_NARRATIVE: NarrativeBeat[] = [
  { type: "dialogue", speaker: "vince", name: "Винс", text: "Проблемы решили, теперь увеличим поставки." },
  { type: "dialogue", speaker: "sid", name: "Сид", text: "А обязательно сразу увеличивать?" },
  { type: "dialogue", speaker: "vince", name: "Винс", text: "Нет. Можем сначала уменьшить твою долю." },
  { type: "dialogue", speaker: "sid", name: "Сид", text: "..." },
  { type: "dialogue", speaker: "sid", name: "Сид", text: "Эх... Есть Куан. У него ферма за городом. Не уверен, что он захочет говорить." },
  { type: "dialogue", speaker: "tyler", name: "Тайлер", text: "Интроверт?" },
  { type: "dialogue", speaker: "sid", name: "Сид", text: "Он из Команчи, их доверие сложно заслужить." },
  { type: "dialogue", speaker: "vince", name: "Винс", text: "Значит, у нас есть что-то общее." },
  { type: "dialogue", speaker: "sid", name: "Сид", text: "Не берет трубку." },
  { type: "dialogue", speaker: "tyler", name: "Тайлер", text: "Отлично! Поедем без предупреждения — будет сюрприз." },
  { type: "dialogue", speaker: "sid", name: "Сид", text: "Для него или для скорой?" },
  { type: "dialogue", speaker: "vince", name: "Винс", text: "Для его кошелька, заводи машину, Тайлер." },
];

export function getNarrativeSequence(kind: NarrativeKind): NarrativeBeat[] {
  if (kind === "intro") return INTRO_NARRATIVE;
  if (kind === "capture") return CAPTURE_NARRATIVE;
  return kind === "shop-captured"
    ? SHOP_CAPTURED_NARRATIVE
    : BOSS_INTRO_NARRATIVE;
}

export function getNarrativeBackground(beat: NarrativeBeat | undefined): NarrativeBackground | undefined {
  return beat?.type === "dialogue" ? beat.background : undefined;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function renderNarrativeText(text: string, characterLimit = Number.POSITIVE_INFINITY): string {
  let index = 0;
  let remaining = characterLimit;
  let html = "";
  while (index < text.length && remaining > 0) {
    const rule = HIGHLIGHT_RULES.find(({ phrase }) => text.startsWith(phrase, index));
    if (rule) {
      const visible = rule.phrase.slice(0, remaining);
      html += `<span style="color:${rule.color}">${escapeHtml(visible)}</span>`;
      index += rule.phrase.length;
      remaining -= visible.length;
      continue;
    }
    html += escapeHtml(text[index] || "");
    index += 1;
    remaining -= 1;
  }
  return html;
}

export function renderNarrative(
  kind: NarrativeKind | null,
  step: number,
  visibleCharacters: number,
  transitioning: boolean,
  backgroundLeaving: boolean,
): string {
  if (!kind) return "";
  const beat = getNarrativeSequence(kind)[step];
  if (!beat) return "";
  const previousBeat = getNarrativeSequence(kind)[step - 1];
  const backgroundIsContinuous = Boolean(
    getNarrativeBackground(beat) &&
    getNarrativeBackground(beat) === getNarrativeBackground(previousBeat),
  );
  const classes = [
    "narrative-layer",
    kind === "intro" ? "narrative-layer--opaque" : "narrative-layer--overlay",
    transitioning ? "is-transitioning" : "",
    backgroundLeaving ? "is-background-leaving" : "",
    backgroundIsContinuous ? "narrative-layer--background-static" : "",
  ].filter(Boolean).join(" ");
  const background = beat.type === "dialogue" && beat.background
    ? `<div class="narrative-background" style="background-image:url('${BACKGROUNDS[beat.background]}')" aria-hidden="true"></div>`
    : "";
  const content = beat.type === "action"
    ? `<button class="narrative-action" data-action="narrative-continue" ${transitioning ? "disabled" : ""}>${beat.button}</button>`
    : (() => {
        const character = CHARACTERS[beat.speaker];
        return `<img class="narrative-character narrative-character--${character.side}" src="${character.image}" alt="${character.name}">
          <div class="narrative-dialogue narrative-dialogue--${character.side}" aria-live="polite">
            <span class="narrative-speaker" style="--narrative-speaker-color:${SPEAKER_COLORS[beat.speaker]}">${beat.name.toLocaleUpperCase("ru-RU")}</span>
            <div class="narrative-bubble">
              <span class="narrative-bubble__measure" aria-hidden="true">${renderNarrativeText(beat.text)}</span>
              <span class="narrative-bubble__typed" data-narrative-typed aria-label="${escapeHtml(beat.text)}">${renderNarrativeText(beat.text, visibleCharacters)}</span>
            </div>
          </div>
          <button class="narrative-continue" data-action="narrative-continue" ${transitioning ? "disabled" : ""}>Продолжить</button>`;
      })();
  const label = kind === "intro"
    ? "Вступление"
    : kind === "boss-intro"
      ? "Знакомство с убежищем"
      : kind === "shop-captured"
        ? "После захвата магазина"
        : "История";
  return `<section class="${classes}" role="dialog" aria-modal="true" aria-label="${label}">
    ${background}<div class="narrative-content">${content}</div>
  </section>`;
}
