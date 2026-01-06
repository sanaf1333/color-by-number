export type ProcessImageRequest = {
  type: "PROCESS_IMAGE";
  payload: {
    imageData: ImageData;
    k: number;
  };
};

export type PathOut = {
  id: string;
  colorId: number;
  area: number;
  centroid: { x: number; y: number };
  d: string;
};

export type ProcessImageResponse = {
  type: "PROCESS_DONE";
  payload: {
    viewBox: string;
    width: number;
    height: number;
    paths: PathOut[];
    palette: { id: number; hex: string }[];
    svgString: string;
  };
};