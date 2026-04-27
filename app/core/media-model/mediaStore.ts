import type { MediaAsset } from '../project-model/projectTypes';

export interface MediaStoreState {
  assets: MediaAsset[];
  addMedia(asset: MediaAsset): void;
  removeMedia(id: string): void;
  getMedia(id: string): MediaAsset | undefined;
  getByFingerprint(fp: string): MediaAsset | undefined;
  reload(assets: MediaAsset[]): void;
}

export function createMediaStore(initial: MediaAsset[] = []): MediaStoreState {
  const state = { assets: [...initial] };

  return {
    get assets() { return state.assets; },

    addMedia(asset: MediaAsset) {
      state.assets.push(asset);
    },

    removeMedia(id: string) {
      state.assets = state.assets.filter((a) => a.id !== id);
    },

    getMedia(id: string) {
      return state.assets.find((a) => a.id === id);
    },

    getByFingerprint(fp: string) {
      return state.assets.find((a) => a.fingerprint === fp);
    },

    reload(assets: MediaAsset[]) {
      state.assets = [...assets];
    },
  };
}
