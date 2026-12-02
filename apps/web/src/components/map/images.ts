import type { Map as MlMap } from 'maplibre-gl';

// Imaginile hărții se desenează pe canvas și se adaugă la cerere (supraviețuiesc schimbării stilului).

function canvas(size: number, draw: (c: CanvasRenderingContext2D, s: number) => void) {
  const ratio = 2;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size * ratio;
  const c = cv.getContext('2d')!;
  c.scale(ratio, ratio);
  draw(c, size);
  return { width: size * ratio, height: size * ratio, data: new Uint8Array(c.getImageData(0, 0, size * ratio, size * ratio).data.buffer) };
}

/** Stația: disc alb cu contur granit și o săgeată în sensul de mers (rotită de hartă) */
function stopArrow(color: string) {
  return canvas(28, (c, s) => {
    const m = s / 2;
    c.beginPath();
    c.moveTo(m, 1.5);
    c.lineTo(m + 6, 9);
    c.lineTo(m - 6, 9);
    c.closePath();
    c.fillStyle = color;
    c.fill();
    c.beginPath();
    c.arc(m, m + 1, 7.5, 0, Math.PI * 2);
    c.fillStyle = '#fff';
    c.fill();
    c.lineWidth = 3;
    c.strokeStyle = color;
    c.stroke();
  });
}

function stopDot(color: string) {
  return canvas(20, (c, s) => {
    const m = s / 2;
    c.beginPath();
    c.arc(m, m, 6.5, 0, Math.PI * 2);
    c.fillStyle = '#fff';
    c.fill();
    c.lineWidth = 3;
    c.strokeStyle = color;
    c.stroke();
  });
}

/** Autobuzul: săgeată-vârf în culoarea liniei (colorată cu icon-color, SDF) */
function busPointer() {
  return canvas(40, (c, s) => {
    const m = s / 2;
    c.beginPath();
    c.moveTo(m, 2);
    c.lineTo(m + 9, 16);
    c.lineTo(m - 9, 16);
    c.closePath();
    c.fillStyle = '#000';
    c.fill();
    c.beginPath();
    c.arc(m, m + 2, 12, 0, Math.PI * 2);
    c.fill();
  });
}

const factories: Record<string, () => ReturnType<typeof canvas>> = {
  'stf-stop-arrow': () => stopArrow('#14202B'),
  'stf-stop-arrow-sel': () => stopArrow('#C8401F'),
  'stf-stop-dot': () => stopDot('#14202B'),
  'stf-stop-dot-temp': () => stopDot('#B88A00'),
  'stf-bus': busPointer,
};

export function registerMapImages(map: MlMap) {
  const add = (id: string) => {
    const f = factories[id];
    if (f && !map.hasImage(id)) map.addImage(id, f(), { pixelRatio: 2, sdf: id === 'stf-bus' });
  };
  map.on('styleimagemissing', (e) => add(e.id));
  // le adăugăm și la fiecare încărcare de stil, ca primul cadru să nu le rateze
  map.on('style.load', () => Object.keys(factories).forEach(add));
}
