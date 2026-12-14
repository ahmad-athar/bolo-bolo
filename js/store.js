// Saves profiles and progress on this device (browser storage).
import { newCard, dayKey, DAY } from './srs.js';

// The app's old name. Keep it: changing it would hide every child's saved progress.
const KEY = 'hola-spanish-v1';
let data = null;

function load() {
  if (data) return data;
  try { data = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { data = null; }
  if (!data || !Array.isArray(data.profiles)) data = { profiles: [], progress: {} };
  data.progress ||= {};
  return data;
}

// Everything saved on this phone, for syncing with the family account.
export const raw = () => load();

// Lets the family account know when something changed, so it can sync.
const listeners = [];
export const onSave = fn => listeners.push(fn);

// quiet: saving progress that just arrived from the family account (no need to send it back).
export function save({ quiet = false } = {}) {
  try { localStorage.setItem(KEY, JSON.stringify(load())); } catch { /* storage full or blocked */ }
  if (!quiet) listeners.forEach(fn => { try { fn(); } catch { /* keep saving */ } });
}

// Ask the browser not to clear this app's data when the phone runs low on space.
export function askToKeepData() {
  try { navigator.storage?.persist?.(); } catch { /* not supported */ }
}

export const profiles = () => load().profiles;
export const getProfile = id => load().profiles.find(p => p.id === id) || null;

export function addProfile({ name, mode, avatar }) {
  const p = {
    id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    name: String(name).trim().slice(0, 30) || 'Learner',
    mode: mode === 'young' ? 'young' : 'older',
    avatar: avatar || '🦁',
    streak: 0,
    lastDay: null,
    createdAt: Date.now(),
    badges: {}, // milestones earned (see milestones.js)
  };
  load().profiles.push(p);
  load().progress[p.id] = {};
  save();
  return p;
}

export function updateProfile(id, changes) {
  const p = getProfile(id);
  if (!p) return;
  Object.assign(p, changes);
  // A new name, animal or lesson type wins over older ones from other phones.
  if (['name', 'mode', 'avatar'].some(k => k in changes)) p.edited = Date.now();
  save();
}

// A child's streak and stories for one course. Spanish keeps its first home on the profile itself
// (streak, lastDay, stories), so progress saved before Arabic was added still counts.
export function courseLog(p, course = 'es') {
  if (course === 'es') {
    p.stories ||= {};
    return p;
  }
  p.courses ||= {};
  p.courses[course] ||= { streak: 0, lastDay: null, stories: {} };
  return p.courses[course];
}

// Remembers that a child has finished a unit's story, and their score on its questions.
export function markStoryRead(profileId, unit, right, total, course = 'es') {
  const p = getProfile(profileId);
  if (!p) return;
  courseLog(p, course).stories[unit] = { readAt: Date.now(), right, total };
  save();
}

export const storyRead = (p, unit, course = 'es') => courseLog(p, course).stories?.[unit] || null;

// App-wide settings: which English voice speaks, which English the recogniser listens for,
// and whether Arabic words show English letters underneath.
export function settings() {
  const d = load();
  d.settings = { enVoice: 'en-GB', enListen: 'en-IN', arLetters: true, ...(d.settings || {}) };
  return d.settings;
}

export function updateSettings(changes) {
  load().settings = { ...settings(), ...changes };
  save();
}

export function deleteProfile(id) {
  const d = load();
  d.profiles = d.profiles.filter(p => p.id !== id);
  delete d.progress[id];
  // Remembered so the family account removes this child on the other phones too.
  d.removed ||= {};
  d.removed[id] = Date.now();
  save();
}

export function getProgress(id) {
  const d = load();
  d.progress[id] ||= {};
  return d.progress[id];
}

export function cardFor(profileId, wordId) {
  const prog = getProgress(profileId);
  prog[wordId] ||= newCard();
  return prog[wordId];
}

// Streak: days in a row with a finished lesson, for each course.
export function finishDay(profileId, now = Date.now(), course = 'es') {
  const p = getProfile(profileId);
  if (!p) return;
  const log = courseLog(p, course);
  const today = dayKey(now);
  if (log.lastDay === today) return;
  log.streak = log.lastDay === dayKey(now - DAY) ? (log.streak || 0) + 1 : 1;
  log.lastDay = today;
  save();
}

export function currentStreak(p, now = Date.now(), course = 'es') {
  const log = course === 'es' ? p : p.courses?.[course];
  if (!log?.lastDay) return 0;
  return log.lastDay === dayKey(now) || log.lastDay === dayKey(now - DAY) ? log.streak || 0 : 0;
}

// Backup and restore, so progress isn't lost if the phone's browser data is cleared.
export function exportData() {
  return JSON.stringify({ app: KEY, savedAt: new Date().toISOString(), ...load() }, null, 1);
}

export function importData(text) {
  const d = JSON.parse(text);
  if (!d || d.app !== KEY || !Array.isArray(d.profiles)) throw new Error('This is not a backup from this app.');
  data = {
    profiles: d.profiles, progress: d.progress || {}, removed: d.removed || {},
    ...(d.settings ? { settings: d.settings } : {}),
  };
  save();
}
