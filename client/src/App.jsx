import { useEffect, useRef, useState } from "react";
import { SketchyDefs, ProfileIcon } from "./components/icons.jsx";
import Onboarding from "./components/Onboarding.jsx";
import GroupSetup from "./components/GroupSetup.jsx";
import WriteScreen from "./components/WriteScreen.jsx";
import FriendsScreen from "./components/FriendsScreen.jsx";
import FeedScreen from "./components/FeedScreen.jsx";
import ArchiveScreen from "./components/ArchiveScreen.jsx";
import BottomTabBar from "./components/BottomTabBar.jsx";
import ProfileOverlay from "./components/ProfileOverlay.jsx";
import RecoveryCodeScreen from "./components/RecoveryCodeScreen.jsx";
import RecoverScreen from "./components/RecoverScreen.jsx";
import GuidePage from "./components/GuidePage.jsx";
import PhotoModal from "./components/PhotoModal.jsx";
import UpdateBanner from "./components/UpdateBanner.jsx";
import * as api from "./api.js";
import { registerServiceWorker, applyUpdate } from "./lib/swUpdate.js";
import { getOrCreateDeviceKey, loadPersonSession, savePersonSession, setDeviceKey } from "./state/session.js";
import {
  getTodayISO,
  getCurrentYearMonth,
  toMonthKey,
  toDateKey,
  formatKoreanDateLabel,
  addDaysISO,
  fromIsoDate,
  formatFeedDateLabel,
} from "./lib/date.js";

const ITEM_LABELS = { doneWell: "하나", endured: "둘", wordToMe: "셋" };

function emptyDiary() {
  return {
    doneWell: { text: "", fromPhoto: false },
    endured: { text: "", fromPhoto: false },
    wordToMe: { text: "", fromPhoto: false },
  };
}

function isDiaryComplete(diary) {
  return !!(diary.doneWell.text && diary.endured.text && diary.wordToMe.text);
}

function hasDiaryContent(diary) {
  return !!(diary.doneWell.text || diary.endured.text || diary.wordToMe.text);
}

const FIELD_KEYS = ["doneWell", "endured", "wordToMe"];

/** The items in `current` that differ from `saved` — the only ones a save
 * sends, so an item this screen never touched is never written over. */
function changedFields(current, saved) {
  const changes = {};
  for (const key of FIELD_KEYS) {
    if (current[key].text !== saved[key].text || current[key].fromPhoto !== saved[key].fromPhoto) {
      changes[key] = current[key];
    }
  }
  return changes;
}

function hasUnsavedChanges(current, saved) {
  return Object.keys(changedFields(current, saved)).length > 0;
}

/** After the server refused a save because the day changed elsewhere: start
 * from the server's copy and lay what was being written here back on top. */
function mergeOverServer(serverDiary, current, saved) {
  return { ...serverDiary, ...changedFields(current, saved) };
}

function entryToDiary(entry) {
  return entry
    ? { doneWell: { ...entry.doneWell }, endured: { ...entry.endured }, wordToMe: { ...entry.wordToMe } }
    : emptyDiary();
}

function entryToItems(entry) {
  if (!entry) return null;
  return [
    { label: ITEM_LABELS.doneWell, fromPhoto: entry.doneWell.fromPhoto, text: entry.doneWell.text },
    { label: ITEM_LABELS.endured, fromPhoto: entry.endured.fromPhoto, text: entry.endured.text },
    { label: ITEM_LABELS.wordToMe, fromPhoto: entry.wordToMe.fromPhoto, text: entry.wordToMe.text },
  ];
}

function closedPhotoModal() {
  return { open: false, stage: "source", error: null, target: null };
}

function initialState() {
  const { year, month } = getCurrentYearMonth();
  return {
    view: "boot", // boot | onboarding | groupSetup | app | recover | recoveryCode | guide
    guideReturnView: null,
    guideReturnShowProfile: false,
    deviceKey: null,
    personId: null,
    displayName: null,
    activeGroupCode: null,
    activeGroupId: null,
    activeGroupName: null,
    myGroups: [],

    groupMode: null, // create | join | solo
    groupSetupNameKnown: false, // true = invoked from inside the app (name already known)
    groupCreated: false,
    createdGroupCode: null,
    groupNameValue: "",
    memberNameValue: "",
    joinCodeValue: "",
    groupSetupSubmitting: false,
    groupSetupError: null,

    activeTab: "write",
    // `diary` is what's in the text boxes; `persistedDiary` is the server's
    // copy of the same day (`diaryDate`) as of `diaryBase` (its updatedAt).
    diary: emptyDiary(),
    persistedDiary: emptyDiary(),
    diaryBase: null,
    diaryDate: getTodayISO(),
    todayLoad: "loading", // loading | ready | error
    dayRolledOver: false,
    todayCompleted: false,
    showCelebration: false,
    partialSaveNotice: false,
    totalDays: 0,
    saveSubmitting: false,

    members: [],
    feedPosts: [],
    feedDate: getTodayISO(),
    expandedFeed: {},

    archiveYear: year,
    archiveMonth: month,
    monthStatus: {},
    selectedDate: getTodayISO(),
    selectedDiary: emptyDiary(),
    selectedBase: null,
    selectedEntryItems: null,
    archiveLoading: false,
    archiveLoadError: false,
    archiveEditMode: false,
    archiveEditDiary: emptyDiary(),
    archiveEditSaving: false,

    photoModal: closedPhotoModal(),
    showProfile: false,

    recoveryCodeValue: null,
    recoveryCodeLoading: false,
    recoveryCodeError: null,
    recoveryCodeCopied: false,
    recoverInputValue: "",
    recoverSubmitting: false,
    recoverError: null,

    updateReady: false,
  };
}

export default function App() {
  const [state, setState] = useState(initialState);
  // For timers and window events, which outlive the render they were set up in.
  const stateRef = useRef(state);
  stateRef.current = state;

  function patch(update) {
    setState((s) => ({ ...s, ...(typeof update === "function" ? update(s) : update) }));
  }

  /** Loads today's entry into the write screen.
   *
   * The text boxes stay locked until this succeeds: the server can take up to
   * a minute to wake, and anything typed into a not-yet-loaded screen would
   * either vanish when the answer arrives or be saved over what's stored.
   *
   * `silent` is a background refresh (coming back to the app): it never locks
   * the screen and is dropped if something was typed in the meantime. */
  async function loadToday(personId, { silent = false } = {}) {
    const date = getTodayISO();
    if (!silent) {
      patch({
        todayLoad: "loading",
        diaryDate: date,
        diary: emptyDiary(),
        persistedDiary: emptyDiary(),
        diaryBase: null,
        dayRolledOver: false,
        partialSaveNotice: false,
      });
    }
    try {
      const entry = await api.fetchEntry(personId, date);
      const diary = entryToDiary(entry);
      patch((s) => {
        if (silent && (s.todayLoad !== "ready" || s.diaryDate !== date || hasUnsavedChanges(s.diary, s.persistedDiary))) {
          return {};
        }
        return {
          diary,
          persistedDiary: diary,
          diaryBase: entry?.updatedAt ?? null,
          diaryDate: date,
          todayLoad: "ready",
          todayCompleted: isDiaryComplete(diary),
        };
      });
    } catch (err) {
      console.error(err);
      if (!silent) patch({ todayLoad: "error" });
    }
  }

  function loadStats(personId) {
    return api
      .fetchStats(personId)
      .then((statsRes) => patch({ totalDays: statsRes.totalDays }))
      .catch((err) => console.error(err));
  }

  async function bootstrapPersonalData(personId) {
    await Promise.all([loadToday(personId), loadStats(personId)]);
  }

  const retryLoadToday = () => bootstrapPersonalData(state.personId);

  /** Keeps the write screen on the right day and up to date.
   * `refresh` also re-reads today's entry (returning to the app); without it
   * only a change of date is acted on (the once-a-minute check). */
  function syncToday({ refresh }) {
    const s = stateRef.current;
    if (!s.personId || s.todayLoad === "loading" || s.saveSubmitting) return;
    if (s.todayLoad === "error") {
      if (refresh) loadToday(s.personId);
      return;
    }
    const rolledOver = s.diaryDate !== getTodayISO();
    if (hasUnsavedChanges(s.diary, s.persistedDiary)) {
      // Don't take away what's being written. It still saves under the day
      // it was started on; the screen says so and moves on after the save.
      if (rolledOver && !s.dayRolledOver) patch({ dayRolledOver: true });
      return;
    }
    if (rolledOver) loadToday(s.personId);
    else if (refresh) loadToday(s.personId, { silent: true });
  }

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") syncToday({ refresh: true });
    };
    document.addEventListener("visibilitychange", onVisible);
    const timer = setInterval(() => syncToday({ refresh: false }), 60 * 1000);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function refreshMyGroups(personId) {
    api
      .fetchMyGroups(personId)
      .then((myGroups) => patch({ myGroups }))
      .catch((err) => console.error(err));
  }

  // --- boot: resume person (device-level identity) or show onboarding ---
  useEffect(() => {
    const deviceKey = getOrCreateDeviceKey();
    const saved = loadPersonSession();
    // /guide is reachable with no session and no group at all — the server's
    // SPA catch-all already serves index.html for it, so a direct visit or a
    // bookmark works the same as navigating there from inside the app.
    const isGuidePath = window.location.pathname.replace(/\/+$/, "") === "/guide";
    if (!saved) {
      patch({ deviceKey, view: isGuidePath ? "guide" : "onboarding" });
      return;
    }
    patch({
      deviceKey,
      personId: saved.personId,
      displayName: saved.displayName,
      activeGroupCode: saved.activeGroupCode ?? null,
      activeGroupId: saved.activeGroupId ?? null,
      activeGroupName: saved.activeGroupName ?? null,
      view: isGuidePath ? "guide" : "app",
    });
    bootstrapPersonalData(saved.personId);
    refreshMyGroups(saved.personId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --- keep the URL bar in sync with /guide, and support the browser's
  // own back/forward buttons in addition to the in-page back arrow ---
  useEffect(() => {
    const onPopState = () => {
      const isGuidePath = window.location.pathname.replace(/\/+$/, "") === "/guide";
      patch((s) => {
        if (isGuidePath) {
          return s.view === "guide" ? s : { view: "guide", guideReturnView: s.view, guideReturnShowProfile: s.showProfile };
        }
        if (s.view !== "guide") return s;
        return { view: s.guideReturnView || (s.personId ? "app" : "onboarding"), showProfile: s.guideReturnShowProfile };
      });
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  // --- offer a refresh when a newer build has been downloaded ---
  useEffect(() => {
    registerServiceWorker(() => patch({ updateReady: true }));
  }, []);

  // --- refetch whatever the active tab needs ---
  useEffect(() => {
    if (state.view !== "app" || !state.personId) return;
    const { personId, activeGroupCode } = state;

    if (state.activeTab === "write" || state.activeTab === "friends") {
      if (activeGroupCode) {
        api
          .fetchMembers(activeGroupCode)
          .then((members) => patch({ members }))
          .catch((err) => console.error(err));
      } else {
        patch({ members: [] });
      }
    } else if (state.activeTab === "feed") {
      if (activeGroupCode) {
        api
          .fetchFeed(activeGroupCode, personId, state.feedDate)
          .then((feedPosts) => patch({ feedPosts }))
          .catch((err) => console.error(err));
      } else {
        patch({ feedPosts: [] });
      }
    } else if (state.activeTab === "archive") {
      const monthKey = toMonthKey(state.archiveYear, state.archiveMonth);
      api
        .fetchMonthStatus(personId, monthKey)
        .then((monthStatus) => patch({ monthStatus }))
        .catch((err) => console.error(err));
      // Re-read the selected day on the way in, so the panel never offers
      // "기록 추가" for a day whose entry simply hasn't been loaded.
      if (!state.archiveEditMode) selectDay(state.selectedDate);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    state.activeTab,
    state.view,
    state.personId,
    state.activeGroupCode,
    state.feedDate,
    state.archiveYear,
    state.archiveMonth,
  ]);

  // --- navigation ---
  const goGroupCreate = (nameKnown = false) =>
    patch({
      view: "groupSetup",
      groupMode: "create",
      groupCreated: false,
      groupSetupError: null,
      groupSetupNameKnown: nameKnown,
      groupNameValue: "",
      memberNameValue: "",
      showProfile: false,
    });
  const goGroupJoin = (nameKnown = false) =>
    patch({
      view: "groupSetup",
      groupMode: "join",
      groupSetupError: null,
      groupSetupNameKnown: nameKnown,
      joinCodeValue: "",
      memberNameValue: "",
      showProfile: false,
    });
  const goSolo = () =>
    patch({ view: "groupSetup", groupMode: "solo", groupSetupError: null, groupSetupNameKnown: false, memberNameValue: "" });
  const backFromGroupSetup = () =>
    patch((s) => (s.groupSetupNameKnown ? { view: "app", groupSetupError: null } : { view: "onboarding", groupSetupError: null }));

  // --- group setup ---
  const onGroupNameInput = (e) => patch({ groupNameValue: e.target.value });
  const onMemberNameInput = (e) => patch({ memberNameValue: e.target.value });
  const onJoinCodeInput = (e) => patch({ joinCodeValue: e.target.value.toUpperCase() });

  async function afterAuth(result) {
    const isFirstLogin = !state.personId;
    const session = {
      personId: result.personId,
      displayName: result.displayName,
      activeGroupCode: result.groupCode ?? null,
      activeGroupId: result.groupId ?? null,
      activeGroupName: result.groupName ?? null,
    };
    savePersonSession(session);
    patch({
      personId: session.personId,
      displayName: session.displayName,
      activeGroupCode: session.activeGroupCode,
      activeGroupId: session.activeGroupId,
      activeGroupName: session.activeGroupName,
    });
    refreshMyGroups(session.personId);
    if (isFirstLogin) {
      await bootstrapPersonalData(session.personId);
    }
  }

  function resolveDisplayName() {
    return state.groupSetupNameKnown ? state.displayName : state.memberNameValue.trim();
  }

  const submitGroupCreate = async () => {
    const groupName = state.groupNameValue.trim();
    const displayName = resolveDisplayName();
    if (!displayName) return patch({ groupSetupError: "이름을 입력해주세요." });
    patch({ groupSetupSubmitting: true, groupSetupError: null });
    try {
      const result = await api.createGroup(state.deviceKey, displayName, groupName);
      patch({ groupCreated: true, createdGroupCode: result.groupCode, groupSetupSubmitting: false });
      await afterAuth(result);
    } catch (err) {
      patch({ groupSetupSubmitting: false, groupSetupError: err.message });
    }
  };

  const submitJoinCode = async () => {
    const displayName = resolveDisplayName();
    if (!displayName) return patch({ groupSetupError: "이름을 입력해주세요." });
    if (!state.joinCodeValue.trim()) return patch({ groupSetupError: "초대 코드를 입력해주세요." });
    patch({ groupSetupSubmitting: true, groupSetupError: null });
    try {
      const result = await api.joinGroup(state.joinCodeValue.trim(), state.deviceKey, displayName);
      await afterAuth(result);
      patch({ view: "app", groupSetupSubmitting: false });
    } catch (err) {
      patch({ groupSetupSubmitting: false, groupSetupError: err.message });
    }
  };

  const submitSolo = async () => {
    const displayName = state.memberNameValue.trim();
    if (!displayName) return patch({ groupSetupError: "이름을 입력해주세요." });
    patch({ groupSetupSubmitting: true, groupSetupError: null });
    try {
      const result = await api.createPerson(state.deviceKey, displayName);
      await afterAuth(result);
      patch({ view: "app", groupSetupSubmitting: false });
    } catch (err) {
      patch({ groupSetupSubmitting: false, groupSetupError: err.message });
    }
  };

  const enterApp = () => patch({ view: "app" });

  // --- guide (reachable with no session, from onboarding or profile) ---
  const goGuide = () => {
    window.history.pushState({}, "", "/guide");
    patch((s) => ({ view: "guide", guideReturnView: s.view, guideReturnShowProfile: s.showProfile }));
  };
  const closeGuide = () => {
    window.history.pushState({}, "", "/");
    patch((s) => ({
      view: s.guideReturnView || (s.personId ? "app" : "onboarding"),
      showProfile: s.guideReturnShowProfile,
    }));
  };

  // --- account recovery ---
  const goRecoveryCode = () => {
    patch({ view: "recoveryCode", showProfile: false, recoveryCodeValue: null, recoveryCodeError: null, recoveryCodeCopied: false, recoveryCodeLoading: true });
    api
      .fetchRecoveryCode(state.personId)
      .then((res) => patch({ recoveryCodeValue: res.recoveryCode, recoveryCodeLoading: false }))
      .catch((err) => patch({ recoveryCodeError: err.message, recoveryCodeLoading: false }));
  };
  const backFromRecoveryCode = () => patch({ view: "app", showProfile: true });
  const copyRecoveryCode = () => {
    if (!state.recoveryCodeValue) return;
    navigator.clipboard
      ?.writeText(state.recoveryCodeValue)
      .then(() => {
        patch({ recoveryCodeCopied: true });
        setTimeout(() => patch({ recoveryCodeCopied: false }), 2000);
      })
      .catch(() => {});
  };

  const goRecover = () => patch({ view: "recover", recoverInputValue: "", recoverError: null });
  const backFromRecover = () => patch({ view: "onboarding", recoverError: null });
  const onRecoverInput = (e) => patch({ recoverInputValue: e.target.value, recoverError: null });
  const submitRecover = async () => {
    const code = state.recoverInputValue.trim();
    if (!code) return patch({ recoverError: "복구 코드를 입력해주세요." });
    patch({ recoverSubmitting: true, recoverError: null });
    try {
      const result = await api.recoverByCode(code);
      setDeviceKey(result.deviceKey);
      const myGroups = await api.fetchMyGroups(result.personId).catch(() => []);
      const first = myGroups[0] || null;
      const session = {
        personId: result.personId,
        displayName: result.displayName,
        activeGroupCode: first?.groupCode ?? null,
        activeGroupId: first?.groupId ?? null,
        activeGroupName: first?.groupName ?? null,
      };
      savePersonSession(session);
      patch({
        deviceKey: result.deviceKey,
        personId: session.personId,
        displayName: session.displayName,
        activeGroupCode: session.activeGroupCode,
        activeGroupId: session.activeGroupId,
        activeGroupName: session.activeGroupName,
        myGroups,
        view: "app",
        recoverSubmitting: false,
      });
      await bootstrapPersonalData(session.personId);
    } catch (err) {
      patch({ recoverSubmitting: false, recoverError: err.message });
    }
  };

  // --- profile / groups ---
  const openProfile = () => patch({ showProfile: true });
  const closeProfile = () => patch({ showProfile: false });

  const switchActiveGroup = (group) => {
    const session = {
      personId: state.personId,
      displayName: state.displayName,
      activeGroupCode: group.groupCode,
      activeGroupId: group.groupId,
      activeGroupName: group.groupName,
    };
    savePersonSession(session);
    patch({
      activeGroupCode: session.activeGroupCode,
      activeGroupId: session.activeGroupId,
      activeGroupName: session.activeGroupName,
      showProfile: false,
      activeTab: "write",
      feedDate: getTodayISO(),
    });
  };

  const leaveActiveGroup = async () => {
    if (!state.activeGroupCode) return;
    try {
      await api.leaveGroup(state.activeGroupCode, state.personId);
      const remaining = state.myGroups.filter((g) => g.groupCode !== state.activeGroupCode);
      const next = remaining[0] || null;
      const session = {
        personId: state.personId,
        displayName: state.displayName,
        activeGroupCode: next?.groupCode ?? null,
        activeGroupId: next?.groupId ?? null,
        activeGroupName: next?.groupName ?? null,
      };
      savePersonSession(session);
      patch({
        myGroups: remaining,
        activeGroupCode: session.activeGroupCode,
        activeGroupId: session.activeGroupId,
        activeGroupName: session.activeGroupName,
        showProfile: false,
      });
    } catch (err) {
      window.alert(err.message || "그룹을 나가지 못했어요.");
    }
  };

  // --- tabs ---
  const setTab = (tab) => patch({ activeTab: tab, showCelebration: false });

  // --- diary write ---
  const onFieldInput = (field, e) => {
    const val = e.target.value;
    patch((s) => ({
      diary: { ...s.diary, [field]: { ...s.diary[field], text: val } },
      partialSaveNotice: false,
    }));
  };

  const onFieldDelete = (field) =>
    patch((s) => ({
      diary: { ...s.diary, [field]: { text: "", fromPhoto: false } },
      partialSaveNotice: false,
    }));

  // Enabled whenever there's something new to write OR something already
  // saved that a delete could clear — disabled only when there is truly
  // nothing to do (a fresh day, never written, still empty).
  const todayReady = state.todayLoad === "ready";
  const saveDisabled =
    !todayReady || (!hasDiaryContent(state.diary) && !hasDiaryContent(state.persistedDiary)) || state.saveSubmitting;

  const saveDiary = async () => {
    if (saveDisabled) return;
    const d = state.diary;
    const saved = state.persistedDiary;
    // The day this screen was loaded for — not "today", which may have moved
    // on if the app stayed open past midnight.
    const date = state.diaryDate;
    const changes = changedFields(d, saved);

    if (Object.keys(changes).length === 0) {
      // Nothing differs from what's stored; just acknowledge.
      const completed = isDiaryComplete(d);
      patch({ showCelebration: completed, partialSaveNotice: hasDiaryContent(d) && !completed });
      return;
    }

    patch({ saveSubmitting: true });
    try {
      const result = await api.saveEntry(state.personId, date, { ...changes, base: state.diaryBase });
      patch({
        persistedDiary: entryToDiary(result.entry),
        diaryBase: result.entry?.updatedAt ?? null,
        todayCompleted: result.completed,
        showCelebration: result.completed,
        partialSaveNotice: hasDiaryContent(d) && !result.completed,
        totalDays: result.totalDays,
        saveSubmitting: false,
      });
      if (state.activeGroupCode) {
        api
          .fetchMembers(state.activeGroupCode)
          .then((members) => patch({ members }))
          .catch((err) => console.error(err));
      }
      // Saved under the day it was started on; now show the new day.
      if (date !== getTodayISO()) loadToday(state.personId);
    } catch (err) {
      if (err.status === 409) {
        // Changed elsewhere since this screen loaded. Take the server's copy
        // and keep what was typed here on top, for the person to check.
        const serverDiary = entryToDiary(err.body?.entry);
        patch((s) => ({
          diary: mergeOverServer(serverDiary, s.diary, saved),
          persistedDiary: serverDiary,
          diaryBase: err.body?.entry?.updatedAt ?? null,
          todayCompleted: isDiaryComplete(serverDiary),
          saveSubmitting: false,
        }));
        window.alert("다른 기기에서 바뀐 기록이 있어서 최신 기록을 불러왔어요. 내용을 확인하고 다시 저장해주세요.");
        return;
      }
      patch({ saveSubmitting: false });
      window.alert(err.message || "저장에 실패했어요. 다시 시도해주세요.");
    }
  };
  const closeCelebration = () => patch({ showCelebration: false });

  // --- photo modal ---
  const openCameraForField = (field) =>
    patch({ photoModal: { open: true, stage: "source", error: null, target: { type: "diary", field } } });
  const openCameraForArchiveEditField = (field) =>
    patch({ photoModal: { open: true, stage: "source", error: null, target: { type: "archiveEdit", field } } });
  const closePhotoModal = () => patch({ photoModal: closedPhotoModal() });
  const onStartRecognizing = () => patch((s) => ({ photoModal: { ...s.photoModal, stage: "capturing", error: null } }));
  const onPhotoError = (message) => patch((s) => ({ photoModal: { ...s.photoModal, stage: "source", error: message } }));

  const onPhotoResolved = (text) => {
    const target = state.photoModal.target;
    if (!target) return;

    if (target.type === "diary") {
      patch((s) => ({
        diary: { ...s.diary, [target.field]: { text, fromPhoto: true } },
        photoModal: closedPhotoModal(),
      }));
      return;
    }

    if (target.type === "archiveEdit") {
      patch((s) => ({
        archiveEditDiary: { ...s.archiveEditDiary, [target.field]: { text, fromPhoto: true } },
        photoModal: closedPhotoModal(),
      }));
      return;
    }
  };

  // --- feed ---
  const goFeedPrevDay = () => patch((s) => ({ feedDate: addDaysISO(s.feedDate, -1), expandedFeed: {} }));
  const goFeedNextDay = () =>
    patch((s) => (s.feedDate >= getTodayISO() ? s : { feedDate: addDaysISO(s.feedDate, 1), expandedFeed: {} }));
  const toggleExpand = (key) => patch((s) => ({ expandedFeed: { ...s.expandedFeed, [key]: !s.expandedFeed[key] } }));
  const toggleReact = async (entryId) => {
    if (!state.activeGroupCode) return;
    try {
      const { reactionCount, reacted } = await api.toggleReaction(state.activeGroupCode, entryId, state.personId);
      patch((s) => ({
        feedPosts: s.feedPosts.map((p) => (p.entryId === entryId ? { ...p, reactionCount, viewerReacted: reacted } : p)),
      }));
    } catch (err) {
      console.error(err);
    }
  };

  // --- archive (always personal, group-independent) ---
  const selectDay = (dateKey) => {
    const s = stateRef.current;
    // The write screen already holds the server's copy of its own day.
    if (dateKey === s.diaryDate && s.todayLoad === "ready") {
      patch({
        archiveEditMode: false,
        selectedDate: dateKey,
        selectedDiary: s.persistedDiary,
        selectedBase: s.diaryBase,
        selectedEntryItems: hasDiaryContent(s.persistedDiary) ? entryToItems(s.persistedDiary) : null,
        archiveLoading: false,
        archiveLoadError: false,
      });
      return;
    }
    patch({
      archiveEditMode: false,
      selectedDate: dateKey,
      selectedDiary: emptyDiary(),
      selectedBase: null,
      selectedEntryItems: null,
      archiveLoading: true,
      archiveLoadError: false,
    });
    // Answers can arrive out of order when days are tapped quickly; only the
    // one for the day still selected may fill the panel.
    api
      .fetchEntry(s.personId, dateKey)
      .then((entry) =>
        patch((cur) =>
          cur.selectedDate !== dateKey
            ? {}
            : {
                selectedDiary: entryToDiary(entry),
                selectedBase: entry?.updatedAt ?? null,
                selectedEntryItems: entryToItems(entry),
                archiveLoading: false,
              }
        )
      )
      .catch((err) => {
        console.error(err);
        // Not "no entry" — the panel must not offer to add one over a day it couldn't read.
        patch((cur) => (cur.selectedDate !== dateKey ? {} : { archiveLoading: false, archiveLoadError: true }));
      });
  };
  const retrySelectedDay = () => selectDay(state.selectedDate);

  // Landing on a month shouldn't leave the day panel showing some other
  // month's date, so pick a sensible day in the month being opened: today
  // when it's the current month, otherwise that month's 1st.
  const changeArchiveMonth = (delta) => {
    const cursor = new Date(state.archiveYear, state.archiveMonth - 1 + delta, 1);
    const year = cursor.getFullYear();
    const month = cursor.getMonth() + 1;
    const current = getCurrentYearMonth();
    if (year > current.year || (year === current.year && month > current.month)) return;

    const isCurrentMonth = year === current.year && month === current.month;
    patch({ archiveYear: year, archiveMonth: month, archiveEditMode: false });
    selectDay(isCurrentMonth ? getTodayISO() : toDateKey(year, month, 1));
  };
  const canGoNextArchiveMonth = (() => {
    const current = getCurrentYearMonth();
    return state.archiveYear < current.year || (state.archiveYear === current.year && state.archiveMonth < current.month);
  })();

  const enterArchiveEdit = () =>
    patch((s) => ({
      archiveEditMode: true,
      archiveEditDiary: { ...s.selectedDiary },
    }));
  const exitArchiveEdit = () => patch({ archiveEditMode: false });

  const onArchiveEditFieldInput = (field, e) => {
    const val = e.target.value;
    patch((s) => ({ archiveEditDiary: { ...s.archiveEditDiary, [field]: { ...s.archiveEditDiary[field], text: val } } }));
  };
  const onArchiveEditFieldDelete = (field) =>
    patch((s) => ({ archiveEditDiary: { ...s.archiveEditDiary, [field]: { text: "", fromPhoto: false } } }));

  const archiveEditSaveDisabled =
    (!hasDiaryContent(state.archiveEditDiary) && !hasDiaryContent(state.selectedDiary)) || state.archiveEditSaving;

  const saveArchiveEdit = async () => {
    if (archiveEditSaveDisabled) return;
    const d = state.archiveEditDiary;
    const saved = state.selectedDiary;
    const { personId, selectedDate } = state;
    const changes = changedFields(d, saved);
    if (Object.keys(changes).length === 0) return patch({ archiveEditMode: false });

    const isWriteScreenDay = selectedDate === state.diaryDate && state.todayLoad === "ready";
    patch({ archiveEditSaving: true });
    try {
      const result = await api.saveEntry(personId, selectedDate, { ...changes, base: state.selectedBase });
      const savedDiary = entryToDiary(result.entry);
      patch({
        selectedDiary: savedDiary,
        selectedBase: result.entry?.updatedAt ?? null,
        selectedEntryItems: entryToItems(result.entry),
        totalDays: result.totalDays,
        archiveEditMode: false,
        archiveEditSaving: false,
        ...(isWriteScreenDay
          ? {
              diary: savedDiary,
              persistedDiary: savedDiary,
              diaryBase: result.entry?.updatedAt ?? null,
              todayCompleted: result.completed,
            }
          : {}),
      });
      // The save itself is done; a failed calendar refresh is not a failed save.
      api
        .fetchMonthStatus(personId, toMonthKey(state.archiveYear, state.archiveMonth))
        .then((monthStatus) => patch({ monthStatus }))
        .catch((err) => console.error(err));
      if (state.activeGroupCode) {
        api
          .fetchMembers(state.activeGroupCode)
          .then((members) => patch({ members }))
          .catch((err) => console.error(err));
      }
    } catch (err) {
      if (err.status === 409) {
        const serverDiary = entryToDiary(err.body?.entry);
        patch((s) => ({
          archiveEditDiary: mergeOverServer(serverDiary, s.archiveEditDiary, saved),
          selectedDiary: serverDiary,
          selectedBase: err.body?.entry?.updatedAt ?? null,
          selectedEntryItems: entryToItems(err.body?.entry),
          archiveEditSaving: false,
        }));
        window.alert("다른 기기에서 바뀐 기록이 있어서 최신 기록을 불러왔어요. 내용을 확인하고 다시 저장해주세요.");
        return;
      }
      patch({ archiveEditSaving: false });
      window.alert(err.message || "저장에 실패했어요. 다시 시도해주세요.");
    }
  };

  return (
    <div className="app-shell">
      <SketchyDefs />

      {state.view === "onboarding" && (
        <Onboarding
          onGroupCreate={() => goGroupCreate(false)}
          onGroupJoin={() => goGroupJoin(false)}
          onSolo={goSolo}
          onRecover={goRecover}
          onGuide={goGuide}
        />
      )}

      {state.view === "guide" && <GuidePage onBack={closeGuide} />}

      {state.view === "recover" && (
        <RecoverScreen
          value={state.recoverInputValue}
          submitting={state.recoverSubmitting}
          error={state.recoverError}
          onInput={onRecoverInput}
          onSubmit={submitRecover}
          onBack={backFromRecover}
        />
      )}

      {state.view === "recoveryCode" && (
        <RecoveryCodeScreen
          code={state.recoveryCodeValue}
          loading={state.recoveryCodeLoading}
          error={state.recoveryCodeError}
          copied={state.recoveryCodeCopied}
          onBack={backFromRecoveryCode}
          onCopy={copyRecoveryCode}
        />
      )}

      {state.view === "groupSetup" && (
        <GroupSetup
          groupMode={state.groupMode}
          nameKnown={state.groupSetupNameKnown}
          knownDisplayName={state.displayName}
          groupCreated={state.groupCreated}
          createdGroupCode={state.createdGroupCode}
          groupNameValue={state.groupNameValue}
          memberNameValue={state.memberNameValue}
          joinCodeValue={state.joinCodeValue}
          submitting={state.groupSetupSubmitting}
          error={state.groupSetupError}
          onBack={backFromGroupSetup}
          onGroupNameInput={onGroupNameInput}
          onMemberNameInput={onMemberNameInput}
          onJoinCodeInput={onJoinCodeInput}
          onSubmitGroupCreate={submitGroupCreate}
          onSubmitJoinCode={submitJoinCode}
          onSubmitSolo={submitSolo}
          onEnterApp={enterApp}
        />
      )}

      {state.view === "app" && (
        <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "16px 22px 6px", flexShrink: 0 }}>
            <div className="font-gaegu" style={{ fontWeight: 700, fontSize: 20, color: "var(--color-ink-soft)" }}>
              칭찬 일기
            </div>
            <button
              onClick={openProfile}
              style={{ border: "none", background: "oklch(95% 0.02 75)", width: 34, height: 34, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}
            >
              <ProfileIcon />
            </button>
          </div>

          <div className="app-scroll" style={{ flex: 1, overflowY: "auto" }}>
            {state.activeTab === "write" && (
              <WriteScreen
                diary={state.diary}
                totalDays={state.totalDays}
                todayLabel={formatKoreanDateLabel(fromIsoDate(state.diaryDate))}
                loadState={state.todayLoad}
                onRetryLoad={retryLoadToday}
                dayRolledOver={state.dayRolledOver}
                showCelebration={state.showCelebration}
                partialSaveNotice={state.partialSaveNotice}
                members={state.members}
                saving={state.saveSubmitting}
                saveDisabled={saveDisabled}
                onFieldInput={onFieldInput}
                onFieldDelete={onFieldDelete}
                onOpenCamera={openCameraForField}
                onSaveDiary={saveDiary}
                onCloseCelebration={closeCelebration}
              />
            )}
            {state.activeTab === "friends" && (
              <FriendsScreen
                members={state.members}
                hasGroup={!!state.activeGroupCode}
                onCreateGroup={() => goGroupCreate(true)}
                onJoinGroup={() => goGroupJoin(true)}
              />
            )}
            {state.activeTab === "feed" && (
              <FeedScreen
                posts={state.feedPosts}
                hasGroup={!!state.activeGroupCode}
                dateLabel={formatFeedDateLabel(state.feedDate)}
                isViewingToday={state.feedDate >= getTodayISO()}
                onPrevDay={goFeedPrevDay}
                onNextDay={goFeedNextDay}
                expandedFeed={state.expandedFeed}
                onToggleExpand={toggleExpand}
                onToggleReact={toggleReact}
                onCreateGroup={() => goGroupCreate(true)}
                onJoinGroup={() => goGroupJoin(true)}
              />
            )}
            {state.activeTab === "archive" && (
              <ArchiveScreen
                year={state.archiveYear}
                month={state.archiveMonth}
                monthStatus={state.monthStatus}
                selectedDate={state.selectedDate}
                selectedEntryItems={state.selectedEntryItems}
                loading={state.archiveLoading}
                loadError={state.archiveLoadError}
                onRetryLoad={retrySelectedDay}
                onSelectDay={selectDay}
                canGoNextMonth={canGoNextArchiveMonth}
                onPrevMonth={() => changeArchiveMonth(-1)}
                onNextMonth={() => changeArchiveMonth(1)}
                editMode={state.archiveEditMode}
                editDiary={state.archiveEditDiary}
                editSaving={state.archiveEditSaving}
                editSaveDisabled={archiveEditSaveDisabled}
                onEnterEdit={enterArchiveEdit}
                onExitEdit={exitArchiveEdit}
                onEditFieldInput={onArchiveEditFieldInput}
                onEditFieldDelete={onArchiveEditFieldDelete}
                onEditOpenCamera={openCameraForArchiveEditField}
                onSaveEdit={saveArchiveEdit}
              />
            )}
          </div>

          <BottomTabBar activeTab={state.activeTab} onSelect={setTab} />
        </div>
      )}

      {state.view === "app" && state.showProfile && (
        <ProfileOverlay
          totalDays={state.totalDays}
          displayName={state.displayName}
          myGroups={state.myGroups}
          activeGroupCode={state.activeGroupCode}
          activeGroupName={state.activeGroupName}
          onClose={closeProfile}
          onSwitchGroup={switchActiveGroup}
          onLeaveGroup={leaveActiveGroup}
          onCreateGroup={() => goGroupCreate(true)}
          onJoinGroup={() => goGroupJoin(true)}
          onViewRecoveryCode={goRecoveryCode}
          onGuide={goGuide}
        />
      )}

      <PhotoModal
        modal={state.photoModal}
        onClose={closePhotoModal}
        onStartRecognizing={onStartRecognizing}
        onResolved={onPhotoResolved}
        onError={onPhotoError}
      />

      {state.updateReady && <UpdateBanner onRefresh={applyUpdate} aboveTabBar={state.view === "app" && !state.showProfile} />}
    </div>
  );
}
