import { MAPS } from './data.js';

const KEY = 'towerdefgkedition-save-v1';
const defaults = {
  unlockedMaps: ['sunmeadow'], completedMaps: [], bestScores: {campaign:0,endless:0,challenge:0},
  highestWave: 0, achievements: [], settings: {music:24,effects:60,muted:false}, difficulty:'standard'
};

export class SaveManager {
  constructor() {
    this.data = {...defaults};
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (saved && typeof saved === 'object') {
        this.data = {
          ...defaults, ...saved,
          settings: {...defaults.settings,...saved.settings},
          bestScores: {...defaults.bestScores,...saved.bestScores}
        };
      }
    } catch (error) {
      console.warn('Progress could not be loaded from local storage.', error);
    }
  }

  persist() {
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); }
    catch (error) { console.warn('Progress could not be saved to local storage.', error); }
  }

  updateScore(mode, score) {
    this.data.bestScores[mode] = Math.max(this.data.bestScores[mode] || 0, score);
    this.persist();
  }

  completeMap(mapId) {
    if (!this.data.completedMaps.includes(mapId)) this.data.completedMaps.push(mapId);
    const index = MAPS.findIndex(map => map.id === mapId);
    const next = index >= 0 ? MAPS[index+1]?.id : undefined;
    if (next && !this.data.unlockedMaps.includes(next)) this.data.unlockedMaps.push(next);
    this.persist();
  }

  unlockAchievement(id) {
    if (this.data.achievements.includes(id)) return false;
    this.data.achievements.push(id);
    this.persist();
    return true;
  }

  setSetting(name, value) {
    this.data.settings[name] = value;
    this.persist();
  }
}
