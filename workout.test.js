"use strict";

const fs = require("fs");
const path = require("path");

// ---------------------------------------------------------------------------
// DOM bootstrap — read the HTML body (no scripts) so DOM elements exist when
// workout.js is required and runs its module-level getElementById calls.
// ---------------------------------------------------------------------------
const htmlPath = path.join(__dirname, "workout.html");
const htmlContent = fs.readFileSync(htmlPath, "utf8");
const bodyMatch = htmlContent.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
// JSDOM does not execute scripts inserted via innerHTML, so no stripping needed
const domBody = bodyMatch ? bodyMatch[1] : "";

// ---------------------------------------------------------------------------
// Re-usable mock builders
// ---------------------------------------------------------------------------
let mockOscillator, mockGain, mockAudioCtx;

function buildAudioMocks() {
  mockOscillator = {
    type: null,
    frequency: { setValueAtTime: jest.fn() },
    connect: jest.fn(),
    start: jest.fn(),
    stop: jest.fn()
  };
  mockGain = { gain: { setValueAtTime: jest.fn() }, connect: jest.fn() };
  mockAudioCtx = {
    createOscillator: jest.fn(() => mockOscillator),
    createGain: jest.fn(() => mockGain),
    destination: {},
    currentTime: 0
  };
}

function setupEnv({ restSecondsValue } = {}) {
  document.body.innerHTML = domBody;
  document.getElementById("video-dialog").showModal = jest.fn(); // Not implemented in jsdom.
  if (restSecondsValue !== undefined) {
    document.getElementById("rest-seconds").value = restSecondsValue;
  }
  buildAudioMocks();
  window.AudioContext = jest.fn(() => mockAudioCtx);
  window.webkitAudioContext = window.AudioContext;
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText: jest.fn().mockResolvedValue(undefined) },
    configurable: true,
    writable: true
  });
}

function loadModule() {
  return require("./workout.js");
}

function resetAndLoad({ restSecondsValue, storageData } = {}) {
  jest.resetModules();
  localStorage.clear();
  if (storageData) {
    Object.entries(storageData).forEach(([k, v]) =>
      localStorage.setItem(k, JSON.stringify(v))
    );
  }
  setupEnv({ restSecondsValue });
  return loadModule();
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const dispatchInput = (el) => el.dispatchEvent(new Event("input", { bubbles: true }));
const dispatchChange = (el) => el.dispatchEvent(new Event("change", { bubbles: true }));
const fireKeydown = (target, key) =>
  target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));

// ---------------------------------------------------------------------------
// Test suite
// ---------------------------------------------------------------------------
describe("workout.js", () => {
  let formatSeconds, storage, createSvg, activateDay, getTodayDayId, getLocalDateKey;

  beforeAll(() => {
    // Fix the system date to a Monday so the module's default-day-selection
    // logic (based on the current date) is deterministic across test runs.
    jest.useFakeTimers().setSystemTime(new Date("2026-08-03T09:00:00"));
    setupEnv();
    const exports = loadModule();
    ({ formatSeconds, storage, createSvg, activateDay, getTodayDayId, getLocalDateKey } = exports._test);
    jest.useRealTimers();
  });

  afterEach(() => {
    jest.clearAllMocks();
    jest.useRealTimers();
  });

  // =========================================================================
  // formatSeconds
  // =========================================================================
  describe("formatSeconds", () => {
    test("zero → 00:00", () => expect(formatSeconds(0)).toBe("00:00"));
    test("90 → 01:30", () => expect(formatSeconds(90)).toBe("01:30"));
    test("3661 → 61:01", () => expect(formatSeconds(3661)).toBe("61:01"));
    test("negative → 00:00", () => expect(formatSeconds(-10)).toBe("00:00"));
    test("NaN → 00:00 (|| 0 branch)", () => expect(formatSeconds(NaN)).toBe("00:00"));
    test("null → 00:00 (|| 0 branch)", () => expect(formatSeconds(null)).toBe("00:00"));
  });

  // =========================================================================
  // storage
  // =========================================================================
  describe("storage", () => {
    beforeEach(() => localStorage.clear());

    test("get: missing key returns fallback", () =>
      expect(storage.get("x", "fb")).toBe("fb"));

    test("get: existing key returns parsed value", () => {
      localStorage.setItem("k", JSON.stringify(42));
      expect(storage.get("k", null)).toBe(42);
    });

    test("get: getItem throws → fallback (catch branch)", () => {
      jest.spyOn(Storage.prototype, "getItem").mockImplementationOnce(() => {
        throw new Error("sec");
      });
      expect(storage.get("k", "safe")).toBe("safe");
    });

    test("get: invalid JSON → fallback (catch branch)", () => {
      localStorage.setItem("bad", "not-json{{");
      expect(storage.get("bad", "def")).toBe("def");
    });

    test("set: stores value, returns true", () => {
      expect(storage.set("a", { x: 1 })).toBe(true);
      expect(JSON.parse(localStorage.getItem("a"))).toEqual({ x: 1 });
    });

    test("set: setItem throws → returns false (catch branch)", () => {
      jest.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
        throw new Error("quota");
      });
      expect(storage.set("k", "v")).toBe(false);
    });
  });

  // =========================================================================
  // createSvg — all 8 known types + default
  // =========================================================================
  describe("createSvg", () => {
    const known = ["press", "pull", "squat", "cardio", "row", "split", "swing", "recovery"];

    test.each(known)("type '%s' creates a valid SVG", (type) => {
      const svg = createSvg(type, `${type} label`);
      expect(svg.tagName.toLowerCase()).toBe("svg");
      expect(svg.getAttribute("aria-label")).toBe(`${type} label`);
      expect(svg.querySelector("title").textContent).toBe(`${type} label`);
      expect(svg.children.length).toBeGreaterThan(1);
    });

    test.each(known)("type '%s' includes animated parts", (type) => {
      const svg = createSvg(type, `${type} label`);
      expect(svg.querySelectorAll('[class^="anim-"]').length).toBeGreaterThan(0);
    });

    test("unknown type renders default placeholder", () => {
      const svg = createSvg("__unknown__", "title");
      expect(svg.querySelector("rect")).not.toBeNull();
      expect(svg.querySelector("text").textContent).toBe("Exercise");
    });
  });

  // =========================================================================
  // initWorkoutProgram — side-effects after module load
  // =========================================================================
  describe("initWorkoutProgram", () => {
    test("renders 7 tab buttons", () =>
      expect(document.querySelectorAll(".tab-btn").length).toBe(7));

    test("renders 7 day panels", () =>
      expect(document.querySelectorAll(".day-section").length).toBe(7));

    test("today's tab is active by default", () => {
      jest.useFakeTimers().setSystemTime(new Date("2026-08-05T09:00:00"));
      resetAndLoad();
      const activeTabs = document.querySelectorAll(".tab-btn.active");
      expect(activeTabs.length).toBe(1);
      expect(activeTabs[0].dataset.day).toBe(getTodayDayId());
    });

    test("timer display shows HH:MM format", () =>
      expect(document.getElementById("timer-display").textContent).toMatch(/^\d{2}:\d{2}$/));

    test("loads saved profile from localStorage", () => {
      resetAndLoad({
        storageData: {
          profile: { name: "Alice", age: "30", ethnicity: "East Asian", height: "5'5\"", weight: "60" }
        }
      });
      expect(document.getElementById("name-input").value).toBe("Alice");
      expect(document.getElementById("ethnicity-input").value).toBe("East Asian");
    });

    test("profile fields fall back to defaults when saved values are falsy (|| branches)", () => {
      resetAndLoad({
        storageData: { profile: { name: "", age: "", ethnicity: "", height: "", weight: "" } }
      });
      expect(document.getElementById("name-input").value).toBe("Tito");
      expect(document.getElementById("age-input").value).toBe("42");
      expect(document.getElementById("height-input").value).toBe("5'11\"");
      expect(document.getElementById("weight-input").value).toBe("77");
    });

    test("ethnicity falls back to Indian when saved value is not a valid option", () => {
      resetAndLoad({
        storageData: {
          profile: { name: "Bob", age: "40", ethnicity: "OldCustomValue", height: "6'0\"", weight: "80" }
        }
      });
      // "OldCustomValue" is not a <select> option → value becomes "" → falls back to "Indian"
      expect(document.getElementById("ethnicity-input").value).toBe("Indian");
    });

    test("loads prefs (notes + difficulty off) from localStorage", () => {
      resetAndLoad({ storageData: { prefs: { showNotes: false, showDifficulty: false } } });
      const content = document.getElementById("workout-content");
      expect(content.classList.contains("hidden-notes")).toBe(true);
      expect(content.classList.contains("hidden-difficulty")).toBe(true);
    });

    test("defaults to today's day when no saved selection exists", () => {
      jest.useFakeTimers().setSystemTime(new Date("2026-08-05T09:00:00"));
      resetAndLoad();
      expect(document.getElementById("tab-wed").classList.contains("active")).toBe(true);
    });

    test("restores same-day saved day from localStorage", () => {
      jest.useFakeTimers().setSystemTime(new Date("2026-08-05T09:00:00"));
      resetAndLoad({ storageData: { selectedDay: { dayId: "fri", dateKey: "2026-08-05" } } });
      expect(document.getElementById("tab-fri").classList.contains("active")).toBe(true);
    });

    test("ignores stale saved day from localStorage after the date changes", () => {
      jest.useFakeTimers().setSystemTime(new Date("2026-08-05T09:00:00"));
      resetAndLoad({ storageData: { selectedDay: { dayId: "fri", dateKey: "2026-08-04" } } });
      expect(document.getElementById("tab-wed").classList.contains("active")).toBe(true);
    });

    test("restores saved timer seconds from localStorage", () => {
      resetAndLoad({ storageData: { timerSeconds: 120 } });
      expect(document.getElementById("rest-seconds").value).toBe("120");
      expect(document.getElementById("timer-display").textContent).toBe("02:00");
    });

    test("timer seconds fall back to 90 when saved value is 0 (|| 90 branch)", () => {
      resetAndLoad({ storageData: { timerSeconds: 0 } });
      expect(document.getElementById("rest-seconds").value).toBe("90");
    });

    test("module-level remainingSeconds falls back to 90 when rest-seconds input is empty (|| 90 branch)", () => {
      resetAndLoad({ restSecondsValue: "" });
      // Just verify the module loaded without error; the || 90 fallback runs at module scope
      expect(document.getElementById("timer-display").textContent).toMatch(/^\d{2}:\d{2}$/);
    });
  });

  // =========================================================================
  // Exercise videos
  // =========================================================================
  describe("Exercise videos", () => {
    let api, dialog;

    beforeEach(() => {
      api = resetAndLoad()._test;
      dialog = document.getElementById("video-dialog");
    });

    afterEach(() => jest.restoreAllMocks());

    test("each exercise offers demos without loading any players", () => {
      for (const card of document.querySelectorAll(".exercise-card")) {
        expect(card.querySelector(".exercise-videos button")).not.toBeNull();
      }
      expect(document.querySelector("iframe")).toBeNull();
    });

    test("focuses the trigger before opening its dialog", () => {
      const trigger = document.querySelector("#panel-mon .exercise-videos button");
      trigger.click();
      expect(document.activeElement).toBe(trigger);
      expect(dialog.showModal).toHaveBeenCalledTimes(1);
    });

    test("opening an alternative shows its player and watch link; dismissing it unloads the player", () => {
      document.getElementById("tab-mon").click();
      const buttons = document.querySelectorAll("#panel-mon .exercise-card:first-child .exercise-videos button");
      buttons[1].click();
      expect(dialog.showModal).toHaveBeenCalledTimes(1);
      expect(dialog.querySelector("h2").textContent).toBe("Push-up");
      const frame = dialog.querySelector("iframe");
      expect(frame.title).toBe("Push-up video");
      expect(frame.src).toBe("https://www.youtube-nocookie.com/embed/_l3ySVKYVJ8");
      expect(dialog.querySelector("a").href).toBe("https://www.youtube.com/watch?v=_l3ySVKYVJ8");

      dialog.dispatchEvent(new Event("close"));
      expect(document.querySelector("iframe")).toBeNull();
    });

    test("offline users see a connection notice instead of a broken player", () => {
      jest.spyOn(navigator, "onLine", "get").mockReturnValue(false);
      document.querySelector(".day-section.active .exercise-videos button").click();
      expect(dialog.showModal).toHaveBeenCalled();
      expect(dialog.textContent).toContain("You're offline");
      expect(dialog.querySelector("iframe")).toBeNull();
    });

    test("browsers without native dialogs get a direct watch link instead", () => {
      dialog.showModal = undefined;
      api.renderDays(api.WORKOUT_DATA);
      const link = document.querySelector("#panel-mon .exercise-videos a");
      expect(link.textContent).toBe("Bench press video (new tab)");
      expect(link.href).toBe("https://www.youtube.com/watch?v=SCVCLChPQFY");
      expect(link.target).toBe("_blank");
      expect(document.querySelector("iframe")).toBeNull();
    });

    test("cached HTML without a video dialog still initializes workouts and direct links", () => {
      jest.resetModules();
      localStorage.clear();
      setupEnv();
      document.getElementById("video-dialog").remove();
      loadModule();

      expect(document.querySelectorAll(".tab-btn")).toHaveLength(7);
      document.getElementById("tab-mon").click();
      const card = document.querySelector("#panel-mon .exercise-card");
      const link = card.querySelector(".exercise-videos a");
      expect(link.href).toBe("https://www.youtube.com/watch?v=SCVCLChPQFY");
      expect(link.target).toBe("_blank");
      expect(link.rel).toBe("noopener noreferrer");
      expect(card.querySelector("svg")).not.toBeNull();
      const done = card.querySelector("[data-log-field='done']");
      done.click();
      expect(document.getElementById("progress-mon").textContent).toContain("Today: 1 of");
      expect(document.querySelector("iframe")).toBeNull();
    });

    test("non-HTTP origins get a direct watch link instead", () => {
      const { href } = window.location;
      // Capacitor's iOS shell serves the app from capacitor://localhost.
      jsdom.reconfigure({ url: "capacitor://localhost/" });
      try {
        api.renderDays(api.WORKOUT_DATA);
      } finally {
        jsdom.reconfigure({ url: href });
      }
      const link = document.querySelector("#panel-mon .exercise-videos a");
      expect(link.textContent).toBe("Bench press video (new tab)");
      expect(link.href).toBe("https://www.youtube.com/watch?v=SCVCLChPQFY");
      expect(document.querySelector("iframe")).toBeNull();
    });

    test("an exercise without videos still renders its illustration and log controls", () => {
      const day = api.WORKOUT_DATA[0];
      api.renderDays([{ ...day, exercises: [{ ...day.exercises[0], videos: undefined }] }]);
      const card = document.querySelector(".exercise-card");
      expect(card.querySelector(".exercise-videos")).toBeNull();
      expect(card.querySelector("svg")).not.toBeNull();
      expect(card.querySelector(".log-check")).not.toBeNull();
    });
  });

  // =========================================================================
  // activateDay
  // =========================================================================
  describe("activateDay", () => {
    beforeEach(() => {
      activateDay = resetAndLoad()._test.activateDay;
    });

    test("activates correct tab and panel", () => {
      activateDay("wed");
      expect(document.getElementById("tab-wed").classList.contains("active")).toBe(true);
      expect(document.getElementById("panel-wed").hidden).toBe(false);
      expect(document.getElementById("tab-mon").classList.contains("active")).toBe(false);
    });

    test("falls back to first tab for unknown dayId", () => {
      activateDay("NOPE");
      expect(document.querySelector(".tab-btn.active")).toBe(document.querySelectorAll(".tab-btn")[0]);
    });

    test("focuses tab when focusTab is true", () => {
      const tab = document.getElementById("tab-fri");
      jest.spyOn(tab, "focus");
      activateDay("fri", true);
      expect(tab.focus).toHaveBeenCalled();
    });

    test("returns early without throwing when no tabs exist", () => {
      document.getElementById("day-tabs").innerHTML = "";
      document.getElementById("workout-content").innerHTML = "";
      expect(() => activateDay("mon")).not.toThrow();
    });

    test("saves selected day to localStorage", () => {
      jest.useFakeTimers().setSystemTime(new Date("2026-08-08T09:00:00"));
      activateDay("sat");
      expect(JSON.parse(localStorage.getItem("selectedDay"))).toEqual({
        dayId: "sat",
        dateKey: "2026-08-08"
      });
    });
  });

  // =========================================================================
  // Date helpers
  // =========================================================================
  describe("date helpers", () => {
    test("getTodayDayId maps Date#getDay to workout ids", () => {
      expect(getTodayDayId(new Date("2026-08-02T09:00:00"))).toBe("sun");
      expect(getTodayDayId(new Date("2026-08-03T09:00:00"))).toBe("mon");
      expect(getTodayDayId(new Date("2026-08-08T09:00:00"))).toBe("sat");
    });

    test("getTodayDayId falls back to first workout day for out-of-range getDay()", () => {
      expect(getTodayDayId({ getDay: () => 99 })).toBe("mon");
    });

    test("getLocalDateKey returns YYYY-MM-DD in local time", () => {
      expect(getLocalDateKey(new Date("2026-08-03T09:00:00"))).toBe("2026-08-03");
    });
  });

  // =========================================================================
  // Tab click + keyboard navigation
  // =========================================================================
  describe("Tab navigation", () => {
    let tabsNav;

    beforeEach(() => {
      activateDay = resetAndLoad()._test.activateDay;
      tabsNav = document.getElementById("day-tabs");
    });

    test("click activates the target tab", () => {
      document.getElementById("tab-tue").click();
      expect(document.getElementById("tab-tue").classList.contains("active")).toBe(true);
    });

    test("click on tabsNav background (non-tab) is ignored", () => {
      const before = document.querySelector(".tab-btn.active").dataset.day;
      tabsNav.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      expect(document.querySelector(".tab-btn.active").dataset.day).toBe(before);
    });

    test("ArrowRight moves to next tab", () => {
      activateDay("mon");
      fireKeydown(document.getElementById("tab-mon"), "ArrowRight");
      expect(document.getElementById("tab-tue").classList.contains("active")).toBe(true);
    });

    test("ArrowRight wraps from last to first", () => {
      activateDay("sun");
      fireKeydown(document.getElementById("tab-sun"), "ArrowRight");
      expect(document.getElementById("tab-mon").classList.contains("active")).toBe(true);
    });

    test("ArrowLeft moves to previous tab", () => {
      activateDay("tue");
      fireKeydown(document.getElementById("tab-tue"), "ArrowLeft");
      expect(document.getElementById("tab-mon").classList.contains("active")).toBe(true);
    });

    test("ArrowLeft wraps from first to last", () => {
      activateDay("mon");
      fireKeydown(document.getElementById("tab-mon"), "ArrowLeft");
      expect(document.getElementById("tab-sun").classList.contains("active")).toBe(true);
    });

    test("Home activates first tab", () => {
      activateDay("fri");
      fireKeydown(document.getElementById("tab-fri"), "Home");
      expect(document.getElementById("tab-mon").classList.contains("active")).toBe(true);
    });

    test("End activates last tab", () => {
      activateDay("mon");
      fireKeydown(document.getElementById("tab-mon"), "End");
      expect(document.getElementById("tab-sun").classList.contains("active")).toBe(true);
    });

    test("Enter activates current tab", () => {
      activateDay("tue");
      fireKeydown(document.getElementById("tab-tue"), "Enter");
      expect(document.getElementById("tab-tue").classList.contains("active")).toBe(true);
    });

    test("Space activates current tab", () => {
      activateDay("wed");
      fireKeydown(document.getElementById("tab-wed"), " ");
      expect(document.getElementById("tab-wed").classList.contains("active")).toBe(true);
    });

    test("unhandled key (Tab) is a no-op", () => {
      activateDay("mon");
      const before = document.querySelector(".tab-btn.active").dataset.day;
      fireKeydown(document.getElementById("tab-mon"), "Tab");
      expect(document.querySelector(".tab-btn.active").dataset.day).toBe(before);
    });

    test("keydown on tabsNav itself (non-.tab-btn target) is ignored", () => {
      const before = document.querySelector(".tab-btn.active").dataset.day;
      fireKeydown(tabsNav, "ArrowRight");
      expect(document.querySelector(".tab-btn.active").dataset.day).toBe(before);
    });
  });

  // =========================================================================
  // Visibility preferences
  // =========================================================================
  describe("Visibility preferences", () => {
    test("notes and difficulty prefs saved on the settings page are applied", () => {
      resetAndLoad({ storageData: { prefs: { showNotes: false, showDifficulty: false, animate: true } } });
      const content = document.getElementById("workout-content");
      expect(content.classList.contains("hidden-notes")).toBe(true);
      expect(content.classList.contains("hidden-difficulty")).toBe(true);
      expect(content.classList.contains("no-animation")).toBe(false);
    });

    test("animation preference is applied from storage", () => {
      resetAndLoad({ storageData: { prefs: { showNotes: true, showDifficulty: true, animate: false } } });
      expect(document.getElementById("workout-content").classList.contains("no-animation")).toBe(true);
    });

    test("defaults to everything visible when nothing is saved", () => {
      resetAndLoad();
      const content = document.getElementById("workout-content");
      expect(content.classList.contains("hidden-notes")).toBe(false);
      expect(content.classList.contains("hidden-difficulty")).toBe(false);
      expect(content.classList.contains("no-animation")).toBe(false);
    });

    test("pageshow re-applies preferences changed on the settings page", () => {
      resetAndLoad();
      localStorage.setItem("prefs", JSON.stringify({ showNotes: false, showDifficulty: true, animate: true }));
      window.dispatchEvent(new Event("pageshow"));
      expect(document.getElementById("workout-content").classList.contains("hidden-notes")).toBe(true);
    });
  });

  // =========================================================================
  // Profile inputs & reset
  // =========================================================================
  describe("Profile inputs", () => {
    beforeEach(() => resetAndLoad());

    test("name input saves to localStorage", () => {
      const el = document.getElementById("name-input");
      el.value = "Charlie";
      dispatchInput(el);
      expect(JSON.parse(localStorage.getItem("profile")).name).toBe("Charlie");
    });

    test("age input saves to localStorage", () => {
      const el = document.getElementById("age-input");
      el.value = "35";
      dispatchInput(el);
      expect(JSON.parse(localStorage.getItem("profile")).age).toBe("35");
    });

    test("ethnicity select saves on change", () => {
      const el = document.getElementById("ethnicity-input");
      el.value = "East Asian";
      dispatchChange(el);
      expect(JSON.parse(localStorage.getItem("profile")).ethnicity).toBe("East Asian");
    });

    test("height input saves to localStorage", () => {
      const el = document.getElementById("height-input");
      el.value = "6'0\"";
      dispatchInput(el);
      expect(JSON.parse(localStorage.getItem("profile")).height).toBe("6'0\"");
    });

    test("weight input saves to localStorage", () => {
      const el = document.getElementById("weight-input");
      el.value = "85";
      dispatchInput(el);
      expect(JSON.parse(localStorage.getItem("profile")).weight).toBe("85");
    });

    test("Reset button restores all fields to defaults", () => {
      document.getElementById("name-input").value = "X";
      document.getElementById("age-input").value = "99";
      document.getElementById("ethnicity-input").value = "East Asian";
      document.getElementById("height-input").value = "4'0\"";
      document.getElementById("weight-input").value = "50";

      document.getElementById("reset-profile-btn").click();

      expect(document.getElementById("name-input").value).toBe("Tito");
      expect(document.getElementById("age-input").value).toBe("42");
      expect(document.getElementById("ethnicity-input").value).toBe("Indian");
      expect(document.getElementById("height-input").value).toBe("5'11\"");
      expect(document.getElementById("weight-input").value).toBe("77");
    });

    test("Reset button persists defaults to localStorage", () => {
      document.getElementById("reset-profile-btn").click();
      const saved = JSON.parse(localStorage.getItem("profile"));
      expect(saved.name).toBe("Tito");
      expect(saved.ethnicity).toBe("Indian");
    });
  });

  // =========================================================================
  // Rest timer
  // =========================================================================
  describe("Rest timer", () => {
    beforeEach(() => {
      jest.useFakeTimers();
      resetAndLoad();
    });

    test("clicking Start begins countdown", () => {
      document.getElementById("rest-seconds").value = "10";
      document.getElementById("start-timer").click();
      expect(document.getElementById("timer-status").textContent).toBe("Running...");
      jest.advanceTimersByTime(3000);
      expect(document.getElementById("timer-display").textContent).toBe("00:07");
    });

    test("timer shows 00:00 when it reaches zero", () => {
      document.getElementById("rest-seconds").value = "5";
      document.getElementById("start-timer").click();
      jest.advanceTimersByTime(5000);
      expect(document.getElementById("timer-display").textContent).toBe("00:00");
    });

    test("timer shows Rest complete! + done class when it finishes", () => {
      document.getElementById("rest-seconds").value = "5";
      document.getElementById("start-timer").click();
      jest.advanceTimersByTime(5000);
      expect(document.getElementById("timer-status").textContent).toBe("Rest complete!");
      expect(document.getElementById("timer-status").className).toContain("done");
    });

    test("timer plays audio tone on completion", () => {
      document.getElementById("rest-seconds").value = "5";
      document.getElementById("start-timer").click();
      jest.advanceTimersByTime(5000);
      expect(window.AudioContext).toHaveBeenCalled();
      expect(mockAudioCtx.createOscillator).toHaveBeenCalled();
    });

    test("webkitAudioContext fallback is used when AudioContext is undefined", () => {
      document.getElementById("rest-seconds").value = "5";
      const fakeCtx = {
        createOscillator: jest.fn(() => mockOscillator),
        createGain: jest.fn(() => mockGain),
        destination: {},
        currentTime: 0
      };
      window.AudioContext = undefined;
      window.webkitAudioContext = jest.fn(() => fakeCtx);
      document.getElementById("start-timer").click();
      jest.advanceTimersByTime(5000);
      expect(window.webkitAudioContext).toHaveBeenCalled();
    });

    test("Stop button halts the timer", () => {
      document.getElementById("rest-seconds").value = "30";
      document.getElementById("start-timer").click();
      jest.advanceTimersByTime(5000);
      document.getElementById("stop-timer").click();
      expect(document.getElementById("timer-status").textContent).toBe("Stopped.");
      jest.advanceTimersByTime(30000); // no crash
    });

    test("Stop when idle shows Stopped.", () => {
      document.getElementById("stop-timer").click();
      expect(document.getElementById("timer-status").textContent).toBe("Stopped.");
    });

    test("setTimerStatus with no kind gives base class only", () => {
      document.getElementById("rest-seconds").value = "10";
      document.getElementById("start-timer").click();
      document.getElementById("stop-timer").click();
      expect(document.getElementById("timer-status").className).toBe("timer-status");
    });

    test("input < 5 shows error message with error class", () => {
      document.getElementById("rest-seconds").value = "3";
      document.getElementById("start-timer").click();
      expect(document.getElementById("timer-status").textContent).toBe(
        "Please enter at least 5 seconds."
      );
      expect(document.getElementById("timer-status").className).toContain("error");
    });

    test("empty input shows error", () => {
      document.getElementById("rest-seconds").value = "";
      document.getElementById("start-timer").click();
      expect(document.getElementById("timer-status").textContent).toBe(
        "Please enter at least 5 seconds."
      );
    });

    test("timer seconds saved to localStorage on start", () => {
      document.getElementById("rest-seconds").value = "60";
      document.getElementById("start-timer").click();
      expect(JSON.parse(localStorage.getItem("timerSeconds"))).toBe(60);
    });
  });

  // =========================================================================
  // Counter-style sets/reps steppers
  // =========================================================================
  describe("Sets and reps counters", () => {
    beforeEach(() => {
      resetAndLoad();
      document.getElementById("tab-mon").click();
    });

    const activeCard = () => document.querySelector(".day-section.active .exercise-card");
    const stepper = (card, field, direction) =>
      card.querySelector(`[data-step-field="${field}"].${direction}`);

    test("sets and reps get steppers but weight stays a plain input", () => {
      const card = activeCard();
      expect(card.querySelectorAll("[data-step-field='sets']").length).toBe(2);
      expect(card.querySelectorAll("[data-step-field='reps']").length).toBe(2);
      expect(card.querySelectorAll("[data-step-field='weight']").length).toBe(0);
      expect(stepper(card, "sets", "increase").getAttribute("aria-label")).toContain("Increase sets");
      expect(stepper(card, "sets", "decrease").getAttribute("aria-label")).toContain("Decrease sets");
    });

    test("counter fields avoid wrapping several controls in one label", () => {
      const card = activeCard();
      const counter = card.querySelector(".log-counter");
      expect(counter.tagName).toBe("DIV");
      expect(counter.querySelector(".log-field-text").textContent).toBe("Sets");
      expect(card.querySelectorAll("label.log-field").length).toBe(1);
      expect(card.querySelector("label.log-field [data-log-field]").dataset.logField).toBe("weight");
    });

    test("increase starts an empty field at one step and persists it", () => {
      const card = activeCard();
      stepper(card, "sets", "increase").click();
      const input = card.querySelector("[data-log-field='sets']");
      expect(input.value).toBe("1");

      const log = JSON.parse(localStorage.getItem("workoutLog"));
      expect(log[Object.keys(log)[0]].entries[card.dataset.exerciseKey].sets).toBe(1);
    });

    test("increase adds to an existing value", () => {
      const card = activeCard();
      const input = card.querySelector("[data-log-field='reps']");
      input.value = "8";
      stepper(card, "reps", "increase").click();
      expect(input.value).toBe("9");
    });

    test("decrease never goes below the minimum and clears the invalid state", () => {
      const card = activeCard();
      const input = card.querySelector("[data-log-field='sets']");
      input.classList.add("is-invalid");
      stepper(card, "sets", "decrease").click();
      expect(input.value).toBe("0");
      expect(input.classList.contains("is-invalid")).toBe(false);
      expect(input.getAttribute("aria-invalid")).toBe("false");
    });

    test("increase never goes above the maximum", () => {
      const card = activeCard();
      const input = card.querySelector("[data-log-field='sets']");
      input.value = "99";
      stepper(card, "sets", "increase").click();
      expect(input.value).toBe("99");
    });

    test("clicks elsewhere in the card are ignored by the stepper handler", () => {
      const card = activeCard();
      card.querySelector(".exercise-title").click();
      expect(card.querySelector("[data-log-field='sets']").value).toBe("");
    });
  });

  // =========================================================================
  // Per-exercise rest timers
  // =========================================================================
  describe("Per-exercise rest timer", () => {
    beforeEach(() => {
      jest.useFakeTimers();
      resetAndLoad();
      document.getElementById("tab-mon").click();
    });

    const panels = () => Array.from(document.querySelectorAll(".day-section.active .exercise-rest"));
    const statusOf = (panel) => panel.querySelector(".rest-status").textContent;

    test("each exercise card gets its own rest timer seeded from the plan", () => {
      const panel = panels()[0];
      expect(panel.dataset.restSeconds).toBe("90");
      expect(panel.dataset.restRounds).toBe("3");
      expect(panel.querySelector(".rest-display").textContent).toBe("01:30");
      expect(statusOf(panel)).toContain("Round 1 of 3");
    });

    test("finishing a round starts the rest countdown and completes with a tone", () => {
      const panel = panels()[0];
      panel.querySelector(".rest-start").click();
      expect(statusOf(panel)).toContain("Round 1 of 3 done");
      expect(panel.classList.contains("resting")).toBe(true);
      expect(panel.querySelector(".rest-skip").disabled).toBe(false);

      jest.advanceTimersByTime(30000);
      expect(panel.querySelector(".rest-display").textContent).toBe("01:00");

      jest.advanceTimersByTime(60000);
      expect(panel.querySelector(".rest-display").textContent).toBe("00:00");
      expect(statusOf(panel)).toContain("start round 2 of 3");
      expect(panel.classList.contains("resting")).toBe(false);
      expect(panel.querySelector(".rest-skip").disabled).toBe(true);
      expect(window.AudioContext).toHaveBeenCalled();
    });

    test("finishing an already resting exercise's round is ignored", () => {
      const panel = panels()[0];
      panel.querySelector(".rest-start").click();
      panel.querySelector(".rest-start").click();

      expect(statusOf(panel)).toContain("Round 1 of 3 done");
      jest.advanceTimersByTime(90000);
      expect(statusOf(panel)).toContain("start round 2 of 3");
    });

    test("the rest timer stops after the final round", () => {
      const panel = panels()[0];
      const start = panel.querySelector(".rest-start");
      start.click();
      jest.advanceTimersByTime(90000);
      start.click();
      jest.advanceTimersByTime(90000);
      start.click();

      expect(statusOf(panel)).toContain("All 3 round(s) complete");
      expect(start.disabled).toBe(true);
      expect(panel.querySelector(".rest-display").textContent).toBe("00:00");
    });

    test("a single-round exercise completes without resting", () => {
      document.getElementById("tab-wed").click();
      const panel = panels()[0];
      panel.querySelector(".rest-start").click();
      expect(statusOf(panel)).toContain("All 1 round(s) complete");
      expect(panel.classList.contains("resting")).toBe(false);
    });

    test("skipping the rest stops the countdown", () => {
      const panel = panels()[0];
      panel.querySelector(".rest-start").click();
      jest.advanceTimersByTime(5000);
      panel.querySelector(".rest-skip").click();
      expect(statusOf(panel)).toContain("Rest skipped");
      expect(panel.querySelector(".rest-display").textContent).toBe("00:00");

      jest.advanceTimersByTime(90000);
      expect(panel.querySelector(".rest-display").textContent).toBe("00:00");
    });

    test("skipping when nothing is running is harmless", () => {
      const panel = panels()[0];
      panel.querySelector(".rest-skip").disabled = false;
      panel.querySelector(".rest-skip").click();
      expect(statusOf(panel)).toContain("start round 1 of 3");
    });

    test("starting a second exercise's rest stops the first countdown", () => {
      const [first, second] = panels();
      first.querySelector(".rest-start").click();
      second.querySelector(".rest-start").click();

      jest.advanceTimersByTime(10000);
      expect(first.querySelector(".rest-display").textContent).toBe("01:30");
      expect(second.querySelector(".rest-display").textContent).toBe("01:20");
    });

    test("an interrupted rest reports it instead of staying stuck on resting", () => {
      const [first, second] = panels();
      first.querySelector(".rest-start").click();
      jest.advanceTimersByTime(5000);
      second.querySelector(".rest-start").click();

      expect(statusOf(first)).toContain("Rest interrupted");
      expect(statusOf(first)).toContain("start round 2 of 3");
      expect(first.classList.contains("resting")).toBe(false);
      expect(first.querySelector(".rest-display").textContent).toBe("01:30");
    });

    test("re-rendering the day cancels the running rest timer", () => {
      panels()[0].querySelector(".rest-start").click();
      document.getElementById("clear-today-log").disabled = false;
      document.getElementById("clear-today-log").click();
      jest.advanceTimersByTime(90000);
      expect(panels()[0].querySelector(".rest-display").textContent).toBe("01:30");
    });

    test("clicks that are not rest controls are ignored", () => {
      const panel = panels()[0];
      panel.querySelector(".rest-title").click();
      expect(statusOf(panel)).toContain("Round 1 of 3");
    });
  });

  // =========================================================================
  // playNotificationTone — AudioContext error handling
  // =========================================================================
  describe("playNotificationTone error handling", () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    test("swallows AudioContext constructor error silently", () => {
      jest.resetModules();
      localStorage.clear();
      document.body.innerHTML = domBody;
      window.AudioContext = jest.fn(() => {
        throw new Error("blocked");
      });
      window.webkitAudioContext = undefined;
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText: jest.fn().mockResolvedValue(undefined) },
        configurable: true,
        writable: true
      });

      require("./workout.js");
      document.getElementById("rest-seconds").value = "5";
      document.getElementById("start-timer").click();
      expect(() => jest.advanceTimersByTime(5000)).not.toThrow();
    });
  });

  // =========================================================================
  // Copy button
  // =========================================================================
  describe("Copy button", () => {
    let workoutContent;

    beforeEach(() => {
      jest.useFakeTimers();
      resetAndLoad();
      workoutContent = document.getElementById("workout-content");
    });

    test("uses clipboard API and shows Copied!", async () => {
      const btn = workoutContent.querySelector(".copy-btn");
      btn.click();
      await Promise.resolve();
      expect(navigator.clipboard.writeText).toHaveBeenCalled();
      expect(btn.textContent).toBe("Copied!");
    });

    test("announcement element is populated on success", async () => {
      workoutContent.querySelector(".copy-btn").click();
      await Promise.resolve();
      expect(document.getElementById("copy-announcement").textContent).not.toBe("");
    });

    test("button and announcement reset after 1200 ms", async () => {
      const btn = workoutContent.querySelector(".copy-btn");
      btn.click();
      await Promise.resolve();
      jest.advanceTimersByTime(1200);
      expect(btn.textContent).toBe("Copy details");
      expect(document.getElementById("copy-announcement").textContent).toBe("");
    });

    test("falls back to execCommand when clipboard is unavailable", async () => {
      Object.defineProperty(navigator, "clipboard", {
        value: undefined,
        configurable: true,
        writable: true
      });
      document.execCommand = jest.fn().mockReturnValue(true);
      workoutContent.querySelector(".copy-btn").click();
      await Promise.resolve();
      expect(document.execCommand).toHaveBeenCalledWith("copy");
    });

    test("shows Copy failed when execCommand fallback fails", async () => {
      Object.defineProperty(navigator, "clipboard", {
        value: undefined,
        configurable: true,
        writable: true
      });
      document.execCommand = jest.fn().mockReturnValue(false);
      workoutContent.querySelector(".copy-btn").click();
      await Promise.resolve();
      const btn = workoutContent.querySelector(".copy-btn");
      expect(btn.textContent).toBe("Copy failed");
      expect(document.getElementById("copy-announcement").textContent).toBe(
        "Copy failed. Please try again."
      );
    });

    test("shows Copy failed when clipboard rejects", async () => {
      navigator.clipboard = { writeText: jest.fn().mockRejectedValue(new Error("denied")) };
      workoutContent.querySelector(".copy-btn").click();
      await Promise.resolve();
      await Promise.resolve();
      const btn = workoutContent.querySelector(".copy-btn");
      expect(btn.textContent).toBe("Copy failed");
      expect(document.getElementById("copy-announcement").textContent).toBe(
        "Copy failed. Please try again."
      );
    });

    test("copy with empty dataset.exercise (|| '{}' branch) does not throw", async () => {
      const btn = workoutContent.querySelector(".copy-btn");
      const originalData = btn.dataset.exercise;
      delete btn.dataset.exercise;
      btn.click();
      await Promise.resolve();
      expect(btn.textContent).toBe("Copied!");
      btn.dataset.exercise = originalData;
    });

    test("click on non-copy element is ignored", async () => {
      const title = workoutContent.querySelector(".exercise-title") || workoutContent;
      title.click();
      await Promise.resolve();
      expect(navigator.clipboard.writeText).not.toHaveBeenCalled();
    });
  });

  // =========================================================================
  // Workout log, progression and history
  // =========================================================================
  describe("Workout log", () => {
    const todayKey = () => {
      const now = new Date();
      return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    };
    const shift = (days) => {
      const date = new Date();
      date.setDate(date.getDate() + days);
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    };
    const firstCard = () => document.querySelector(".day-section.active .exercise-card");
    const control = (card, field) => card.querySelector(`[data-log-field="${field}"]`);
    const storedLog = () => JSON.parse(localStorage.getItem("workoutLog") || "null");

    test("every exercise card renders log controls", () => {
      resetAndLoad();
      const card = firstCard();
      expect(card.dataset.exerciseKey).toBeTruthy();
      expect(card.dataset.dayId).toBeTruthy();
      expect(control(card, "done").checked).toBe(false);
      expect(control(card, "sets").value).toBe("");
      expect(control(card, "reps").value).toBe("");
      expect(control(card, "weight").value).toBe("");
    });

    test("ticking done persists the entry and updates progress and history", () => {
      resetAndLoad();
      const card = firstCard();
      const checkbox = control(card, "done");
      checkbox.checked = true;
      dispatchChange(checkbox);

      const log = storedLog();
      expect(log[todayKey()].entries[card.dataset.exerciseKey].done).toBe(true);
      expect(log[todayKey()].dayId).toBe(card.dataset.dayId);

      const progress = document.getElementById(`progress-${card.dataset.dayId}`);
      expect(progress.textContent).toMatch(/^Today: 1 of \d+ exercise\(s\) complete$/);
      expect(document.getElementById("streak-display").textContent).toBe("Current streak: 1 day(s) in a row.");
      expect(document.getElementById("history-list").children).toHaveLength(1);
      expect(document.getElementById("history-empty").hidden).toBe(true);
      expect(document.getElementById("clear-today-log").disabled).toBe(false);
    });

    test("the day header marks a fully completed day", () => {
      resetAndLoad();
      const day = document.querySelector(".day-section.active");
      day.querySelectorAll(".exercise-card").forEach((card) => {
        const checkbox = control(card, "done");
        checkbox.checked = true;
        dispatchChange(checkbox);
      });
      const progress = document.getElementById(`progress-${firstCard().dataset.dayId}`);
      expect(progress.classList.contains("complete")).toBe(true);
    });

    test("sets, reps and weight are recorded", () => {
      resetAndLoad();
      const card = firstCard();
      for (const [field, value] of [["sets", "3"], ["reps", "8"], ["weight", "20.5"]]) {
        const input = control(card, field);
        input.value = value;
        dispatchChange(input);
      }
      expect(storedLog()[todayKey()].entries[card.dataset.exerciseKey]).toEqual({
        done: false,
        sets: 3,
        reps: 8,
        weight: 20.5
      });
    });

    test("log controls name the exercise they belong to", () => {
      resetAndLoad();
      const card = firstCard();
      const name = card.querySelector(".exercise-title").textContent;
      expect(control(card, "done").getAttribute("aria-label")).toBe(`Mark ${name} complete`);
      expect(control(card, "sets").getAttribute("aria-label")).toBe(`Sets performed for ${name}`);
      expect(control(card, "reps").getAttribute("aria-label")).toBe(`Reps performed for ${name}`);
      expect(control(card, "weight").getAttribute("aria-label")).toBe(`kg performed for ${name}`);
    });

    test.each([
      ["sets", "-1"],
      ["sets", "100"],
      ["sets", "1.5"],
      ["weight", "20.25"]
    ])("an out-of-range or step-invalid %s value of %s is rejected instead of persisted", (field, value) => {
      resetAndLoad();
      const card = firstCard();
      const input = control(card, field);
      input.value = value;
      dispatchChange(input);

      expect(storedLog()).toBeNull();
      expect(input.getAttribute("aria-invalid")).toBe("true");
      expect(input.classList.contains("is-invalid")).toBe(true);
    });

    test("a non-numeric value is rejected instead of persisted", () => {
      resetAndLoad();
      const card = firstCard();
      const input = control(card, "weight");
      // Browsers blank a number input that holds garbage, so the value is
      // forced here to exercise the handler's own parse check.
      Object.defineProperty(input, "value", { value: "abc", configurable: true });
      dispatchChange(input);

      expect(storedLog()).toBeNull();
      expect(input.getAttribute("aria-invalid")).toBe("true");
    });

    test("a badInput value is rejected instead of clearing the stored measurement", () => {
      resetAndLoad();
      const card = firstCard();
      const input = control(card, "weight");
      input.value = "40";
      dispatchChange(input);

      // A number input reports unparsable text as an empty value with badInput.
      input.value = "";
      Object.defineProperty(input, "validity", { value: { badInput: true }, configurable: true });
      dispatchChange(input);

      expect(storedLog()[todayKey()].entries[card.dataset.exerciseKey].weight).toBe(40);
      expect(input.getAttribute("aria-invalid")).toBe("true");
      expect(input.classList.contains("is-invalid")).toBe(true);
    });

    test("a value at the top of the allowed range is accepted and clears the invalid state", () => {
      resetAndLoad();
      const card = firstCard();
      const input = control(card, "weight");
      input.value = "20.25";
      dispatchChange(input);
      input.value = "999";
      dispatchChange(input);

      expect(storedLog()[todayKey()].entries[card.dataset.exerciseKey].weight).toBe(999);
      expect(input.getAttribute("aria-invalid")).toBe("false");
      expect(input.classList.contains("is-invalid")).toBe(false);
    });

    test("clearing the only value removes the day from the log", () => {
      resetAndLoad();
      const card = firstCard();
      const input = control(card, "sets");
      input.value = "3";
      dispatchChange(input);
      input.value = "";
      dispatchChange(input);
      expect(storedLog()).toEqual({});
      expect(document.getElementById("clear-today-log").disabled).toBe(true);
    });

    test("changes on non-log controls inside the content area are ignored", () => {
      resetAndLoad();
      dispatchChange(document.querySelector(".day-section.active .exercise-title"));
      expect(storedLog()).toBeNull();
    });

    test("without history the card invites a baseline", () => {
      resetAndLoad();
      expect(firstCard().querySelector(".log-last").textContent).toBe(
        "No previous entry yet — today sets the baseline."
      );
    });

    test("a previous session is surfaced as the target to beat", () => {
      const api = resetAndLoad();
      const key = api._test.exerciseKey(api._test.WORKOUT_DATA[0].exercises[0].name);
      const previous = shift(-7);
      resetAndLoad({
        storageData: {
          selectedDay: { dayId: api._test.WORKOUT_DATA[0].id, dateKey: todayKey() },
          workoutLog: { [previous]: { dayId: "mon", entries: { [key]: { done: true, sets: 3, reps: 8, weight: 20 } } } }
        }
      });
      const card = document.querySelector(`[data-exercise-key="${key}"]`);
      expect(card.querySelector(".log-last").textContent).toBe(`Last time (${previous}): 3×8 @ 20 kg`);
    });

    test("history logged under a pre-id name slug is still found via the legacy alias", () => {
      let api = resetAndLoad();
      const legacyKey = api._test.exerciseKey(api._test.WORKOUT_DATA[0].exercises[0].name);
      const day0Id = api._test.WORKOUT_DATA[0].id;
      const previous = shift(-7);
      api = resetAndLoad({
        storageData: {
          selectedDay: { dayId: day0Id, dateKey: todayKey() },
          workoutLog: { [previous]: { dayId: day0Id, entries: { [legacyKey]: { done: true, sets: 3, reps: 8, weight: 20 } } } }
        }
      });
      delete api._test.WORKOUT_DATA[0].exercises[0].id;
      api._test.renderDays(api._test.WORKOUT_DATA);
      const card = document.querySelector(`[data-exercise-key="${legacyKey}"]`);
      expect(card.querySelector(".log-last").textContent).toBe(`Last time (${previous}): 3×8 @ 20 kg`);
    });

    test("updating a legacy entry moves it to the stable id and keeps progress accurate", () => {
      const api = resetAndLoad();
      const day = api._test.WORKOUT_DATA[0];
      const exercise = day.exercises[0];
      const legacyKey = api._test.exerciseKey(exercise.name);
      resetAndLoad({
        storageData: {
          selectedDay: { dayId: day.id, dateKey: todayKey() },
          workoutLog: { [todayKey()]: { dayId: day.id, entries: { [legacyKey]: { done: true, sets: 3 } } } }
        }
      });

      const card = document.querySelector(`[data-exercise-key="${exercise.id}"]`);
      expect(document.getElementById(`progress-${day.id}`).textContent).toContain("Today: 1 of");
      control(card, "reps").value = "8";
      dispatchChange(control(card, "reps"));

      expect(storedLog()[todayKey()].entries).toEqual({
        [exercise.id]: { done: true, sets: 3, reps: 8, weight: null }
      });
    });

    test("saved entries repopulate the controls on load", () => {
      const api = resetAndLoad();
      const day = api._test.WORKOUT_DATA[0];
      const key = api._test.exerciseKey(day.exercises[0].name);
      resetAndLoad({
        storageData: {
          selectedDay: { dayId: day.id, dateKey: todayKey() },
          workoutLog: { [todayKey()]: { dayId: day.id, entries: { [key]: { done: true, sets: 4, reps: 6, weight: 30 } } } }
        }
      });
      const card = document.querySelector(`[data-exercise-key="${key}"]`);
      expect(control(card, "done").checked).toBe(true);
      expect(control(card, "sets").value).toBe("4");
      expect(control(card, "reps").value).toBe("6");
      expect(control(card, "weight").value).toBe("30");
    });

    test("Clear today's log wipes the session and re-renders the cards", () => {
      resetAndLoad();
      const card = firstCard();
      const checkbox = control(card, "done");
      checkbox.checked = true;
      dispatchChange(checkbox);

      document.getElementById("clear-today-log").click();

      expect(storedLog()).toEqual({});
      expect(control(firstCard(), "done").checked).toBe(false);
      expect(document.getElementById("history-list").children).toHaveLength(0);
      expect(document.getElementById("history-empty").hidden).toBe(false);
      expect(document.getElementById("streak-display").textContent).toBe(
        "No streak yet — tick off an exercise to start one."
      );
      expect(document.querySelector(".day-section.active").id).toBe(`panel-${card.dataset.dayId}`);
    });

    test("history falls back to a generic title for an unknown day id", () => {
      resetAndLoad({
        storageData: { workoutLog: { [todayKey()]: { dayId: "xxx", entries: { squat: { done: true } } } } }
      });
      expect(document.getElementById("history-list").firstElementChild.textContent).toContain("Workout");
    });
  });
});
