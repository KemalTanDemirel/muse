export const APP_EVENTS = {
  EDIT_TAGS: 'muse:edit-tags',
  CONVERT_TRACK: 'muse:convert-track',
  ADD_TO_PLAYLIST: 'muse:add-to-playlist',
  OPEN_AUDIO_PANEL: 'muse:open-audio-panel',
  RENAME_FILES: 'muse:rename-files',
};

export function emitAppEvent(name, detail) {
  try {
    window.dispatchEvent(new CustomEvent(name, { detail }));
  } catch {}
}
