import type { Room } from '@riwaq/shared';

/** A normalised image position, each axis in 0–1. */
export type Point = [number, number];
/** Normalised [left, top, right, bottom] box in image space. */
export type Bounds = [number, number, number, number];

/** Downsampled greyscale and edge planes used for frame registration. */
export interface Sample {
  gray: Float32Array;
  edges: Float32Array;
}

/** One segmented object instance observed in a single frame. */
export interface Feature {
  label: string;
  x: number;
  y: number;
  size: number;
  color?: number;
  bounds?: Bounds;
  aspect?: number;
  depth?: number | null;
  widthHint?: number | null;
}

export interface SurfaceSample {
  area: number;
  /** Packed 0xRRGGBB. */
  color: number;
}
export type SurfaceName = 'wall' | 'floor';

/** Area fractions of outdoor/indoor surface classes in a frame. */
export interface SurfaceAreas {
  interior: number;
  sky: number;
  building: number;
  green: number;
  glass: number;
  paving: number;
  canopy: number;
}

/** The result of analysing one captured frame on the device. */
export interface ScanFrame {
  features: Feature[];
  surfacesRGB: Partial<Record<SurfaceName, SurfaceSample>>;
  surfaces: SurfaceAreas;
  sample: Sample;
  aspect: number;
  type: string;
  visible: string[];
  point: Point | null;
  windowRatio: number | null;
  acPoint: Point | null;
  referenceWidth: number | null;
  indoor: boolean;
  /** JPEG data URL of the analysed frame. */
  image: string;
  /** Seconds into the video, or 0 for a photo. */
  time?: number;
}

/** The subset of a frame that the geometry solver reads. */
export interface GeometryFrame {
  sample: Sample;
  aspect: number;
  features: Feature[];
  acPoint?: Point | null;
}

/** The subset of a frame that the stitching worker reads. */
export interface StitchFrame extends GeometryFrame {
  image: string;
  surfacesRGB?: Partial<Record<SurfaceName, SurfaceSample>>;
}

/** Room dimensions the geometry solver may use to place objects. */
export type RoomExtent = Partial<Pick<Room, 'width' | 'depth'>>;

/** Pixel-space origin of a frame within its aligned section. */
export interface Origin {
  x: number;
  y: number;
  section: number;
}

/** An object associated across frames and placed by bearing. */
export interface ReconstructedObject extends Feature {
  /** Index of the frame with the best observation. Absent for an AC candidate. */
  source?: number;
  /** Bearing in degrees, clockwise from the main window. */
  angle: number;
  sightings: number;
  /** Fraction of the room extent from its centre. */
  radius?: number;
  scale?: number;
  /** Cropped JPEG data URL of a wall fixture. */
  image?: string;
  /** Normalised floor position, set when the user moves furniture. */
  position?: Point;
}

export interface GeometryResult {
  objects: ReconstructedObject[];
  origins: Origin[];
  headings: number[];
  tangents: number[];
  offsets: number[];
  sections: number;
}

export interface Strip {
  image: string;
  count: number;
  aspect: number;
}

/** A photo captured at a known heading, used for the walk-through lens and projection. */
export interface CaptureView {
  angle: number;
  tan: number;
  pitch: number;
  section: number;
  aspect: number;
  image: string;
  aligned: boolean;
}

export interface Reconstruction {
  objects: ReconstructedObject[];
  strips: Strip[];
  views: CaptureView[];
  finishes: Partial<Record<SurfaceName, number>>;
  turn: number;
  count: number;
  alignedSections: number;
}
