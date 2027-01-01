/** 官方案例第三方插件的轻量类型声明（运行期按需动态加载） */

declare module '@here/quantized-mesh-decoder' {
  export const DECODING_STEPS: Record<string, number>;
  export default function decode(data: ArrayBuffer, userOptions?: Record<string, unknown>): {
    header: { minHeight: number; maxHeight: number; [key: string]: number };
    vertexData: number[];
    triangleIndices: number[];
    westIndices: number[];
    northIndices: number[];
    eastIndices: number[];
    southIndices: number[];
    extensions: Record<string, unknown>;
  };
}

declare module 'maplibre-gl-3dtiles-terrain' {
  export interface QuantizedMeshDataset {
    available: Array<Array<{ startX: number; startY: number; endX: number; endY: number }> | undefined>;
    bounds: { west: number; south: number; east: number; north: number };
    minZoom: number;
    maxZoom: number;
    attribution?: string;
    tileUrl: (z: number, x: number, y: number) => string;
  }
  export function loadQuantizedMeshDataset(
    layerJsonUrl: string,
    options?: {
      boundsOverride?: { west: number; south: number; east: number; north: number };
      maxZoom?: number;
      attribution?: string;
    },
  ): Promise<QuantizedMeshDataset>;
  export function registerQuantizedMeshTerrain(
    maplibregl: unknown,
    options: {
      dataset: QuantizedMeshDataset;
      decode: (buffer: ArrayBuffer) => unknown;
      protocol?: string;
      tileSize?: number;
      fallbackHeight?: number;
    },
  ): { protocol: string; sourceSpec: Record<string, unknown>; unregister: () => void };
}

declare module 'maplibre-gl-photosphere' {
  export interface PhotosphereOptions {
    lngLat: [number, number];
    imageUrl: string;
    zoom?: number;
    eyeHeight?: number;
    exitView?: Record<string, unknown>;
    onEnter?: () => void;
    onExit?: () => void;
  }
  export class Photosphere {
    constructor(map: unknown, options: PhotosphereOptions);
    readonly mode: string;
    enter(): void;
    exit(): void;
    remove(): void;
  }
}

declare module '@mapbox/mapbox-gl-draw' {
  interface MapboxDrawInstance {
    onAdd(map: unknown): HTMLElement;
    onRemove(map: unknown): void;
    getAll(): { type: 'FeatureCollection'; features: Array<Record<string, unknown>> };
    get(featureId: string): Record<string, unknown> | undefined;
    add(geojson: unknown): string[];
    delete(featureIds: string | string[]): MapboxDrawInstance;
    deleteAll(): MapboxDrawInstance;
    changeMode(mode: string, options?: unknown): MapboxDrawInstance;
    getMode(): string;
    set(options: Record<string, unknown>): MapboxDrawInstance;
  }
  interface MapboxDrawConstructor {
    new (options?: Record<string, unknown>): MapboxDrawInstance;
    constants: { classes: Record<string, string> };
    modes: Record<string, unknown>;
  }
  const MapboxDraw: MapboxDrawConstructor;
  export default MapboxDraw;
}
