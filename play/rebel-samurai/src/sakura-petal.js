// A cherry petal has a small notch at its broad end and a single curled fold.
export function sakuraPetalPaths() {
  return {
    shape: new Path2D('M0 .97C-.75 .63-1.16-.11-.88-.66Q-.56-1.09-.10-.69Q.24-1.12.67-.93C1.17-.59.97.28 0 .97Z'),
    fold: new Path2D('M0 .97Q.37 .1.10-.49Q.65 .12 0 .97Z')
  };
}
