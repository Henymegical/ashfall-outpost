// Fixed orthographic view: rotate the ground plane, then compress its screen Y.
export const cameraSettings = { pitch: 45, yaw: -30 };

export function project(x, y) {
  const angle = cameraSettings.yaw * Math.PI / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const tilt = Math.sin(cameraSettings.pitch * Math.PI / 180);
  return { x: x * cos - y * sin, y: (x * sin + y * cos) * tilt };
}

export function unproject(x, y) {
  const angle = cameraSettings.yaw * Math.PI / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const tilt = Math.sin(cameraSettings.pitch * Math.PI / 180);
  const groundY = y / tilt;
  return { x: x * cos + groundY * sin, y: -x * sin + groundY * cos };
}

export function footprint(x, y, w, h) {
  return [project(x, y), project(x + w, y), project(x + w, y + h), project(x, y + h)];
}
