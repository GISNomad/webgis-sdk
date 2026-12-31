declare module '@mapbox/vector-tile' {
  export interface VectorTilePointLike {
    x: number;
    y: number;
    clone(): VectorTilePointLike;
  }
  export interface VectorTileFeatureLike {
    extent: number;
    type: number; // 1 point, 2 line, 3 polygon
    id?: number | string;
    properties: Record<string, unknown>;
    loadGeometry(): VectorTilePointLike[][];
    toGeoJSON(x: number, y: number, z: number): unknown;
  }
  export interface VectorTileLayerLike {
    name: string;
    version: number;
    extent: number;
    length: number;
    feature(i: number): VectorTileFeatureLike;
  }
  export class VectorTile {
    constructor(pbf: unknown, end?: number);
    layers: Record<string, VectorTileLayerLike>;
  }
  export class VectorTileFeature {
    static types: { readonly Point: 1; readonly LineString: 2; readonly Polygon: 3 };
  }
}

declare module 'vt-pbf' {
  import type { VectorTileLayerLike } from '@mapbox/vector-tile';
  export interface VtPbfTile {
    layers: Record<string, VectorTileLayerLike>;
  }
  export default function vtPbf(tile: VtPbfTile): Uint8Array;
}
