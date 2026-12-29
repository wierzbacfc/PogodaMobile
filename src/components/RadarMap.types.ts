import type { RadarBasemap, RadarMode } from '../lib/radar';

export type TileStatus = 'loading' | 'ready' | 'error';

export interface RadarMapProps {
  latitude: number;
  longitude: number;
  mode: RadarMode;
  basemap: RadarBasemap;
  tileUrl?: string;
  cloudUrl?: string;
  onTileStatus: (status: TileStatus) => void;
  onCloudStatus: (status: TileStatus) => void;
}

export interface RadarMapHandle {
  recenter: () => void;
}
