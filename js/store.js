// Saves profiles and progress on this device (browser storage).
import { newCard, dayKey, DAY } from './srs.js';

const KEY = 'hola-spanish-v1';
let data = null;

function load() {
  if (data) return data;
  try { data = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { data = null; }
  if (!data || !Array.isArray(data.profiles)) data = { profiles: [], progress: {} };
  data.progress ||= {};
  return data;
}

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(load())); } catch { /* storage full or blocked */ }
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
  save();
}

// Remembers that a child has finished a unit's story, and their score on its questions.
export function markStoryRead(profileId, unit, right, total) {
  const p = getProfile(profileId);
  if (!p) return;
  p.stories ||= {};
  p.stories[unit] = { readAt: Date.now(), right, total };
  save();
}

// App-wide settings: which English voice speaks and which English the recogniser listens for.
export function settings() {
  const d = load();
  d.settings = { enVoice: 'en-GB', enListen: 'en-IN', ...(d.settings || {}) };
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

// Streak: days in a row with a finished lesson.
export function finishDay(profileId, now = Date.now()) {
  const p = getProfile(profileId);
  if (!p) return;
  const today = dayKey(now);
  if (p.lastDay === today) return;
  p.streak = p.lastDay === dayKey(now - DAY) ? (p.streak || 0) + 1 : 1;
  p.lastDay = today;
  save();
}

export function currentStreak(p, now = Date.now()) {
  if (!p.lastDay) return 0;
  return p.lastDay === dayKey(now) || p.lastDay === dayKey(now - DAY) ? p.streak || 0 : 0;
}

// Backup and restore, so progress isn't lost if the phone's browser data is cleared.
export function exportData() {
  return JSON.stringify({ app: KEY, savedAt: new Date().toISOString(), ...load() }, null, 1);
}

export function importData(text) {
  const d = JSON.parse(text);
  if (!d || d.app !== KEY || !Array.isArray(d.profiles)) throw new Error('This is not a backup from this app.');
  data = { profiles: d.profiles, progress: d.progress || {}, ...(d.settings ? { settings: d.settings } : {}) };
  save();
}
