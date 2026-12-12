import 'leaflet';

declare module 'leaflet' {
  interface HeatLayer extends Layer {
    setLatLngs(latlngs: Array<[number, number, number?]>): this;
    setOptions(options: HeatMapOptions): this;
  }

  interface HeatMapOptions extends LayerOptions {
    minOpacity?: number;
    maxZoom?: number;
    max?: number;
    radius?: number;
    blur?: number;
    gradient?: Record<string, string>;
  }

  function heatLayer(latlngs: Array<[number, number, number?]>, options?: HeatMapOptions): HeatLayer;
}