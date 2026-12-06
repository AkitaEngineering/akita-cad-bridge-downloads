(() => {
  const canvas = document.querySelector("#viewer");
  const context = canvas.getContext("2d");
  if (!context || !("ResizeObserver" in window)) return;

  const initial = { yaw: -0.57, pitch: 0.32, x: 0, y: 0, zoom: 1 };
  let view = { ...initial };
  let mode = "orbit";
  let pointer;
  const faces = [];

  function box([left, bottom, back], [right, top, front]) {
    const points = [
      [left, bottom, back], [right, bottom, back], [right, top, back], [left, top, back],
      [left, bottom, front], [right, bottom, front], [right, top, front], [left, top, front],
    ];
    const sides = [
      [[0, 1, 2, 3], 0.58], [[4, 5, 6, 7], 0.84], [[0, 1, 5, 4], 0.54],
      [[3, 2, 6, 7], 1.02], [[0, 3, 7, 4], 0.69], [[1, 2, 6, 5], 0.76],
    ];
    for (const [indices, light] of sides) {
      faces.push({ points: indices.map(index => points[index]), light });
    }
  }

  box([-1.19, -0.73, -0.49], [1.19, -0.56, 0.49]);
  box([-0.73, -0.57, -0.37], [0.73, -0.33, 0.37]);

  const segments = 32;
  const ring = (index, radius, z) => {
    const angle = index * 2 * Math.PI / segments;
    return [radius * Math.cos(angle), 0.04 + radius * Math.sin(angle), z];
  };
  for (let index = 0; index < segments; index += 1) {
    const next = index + 1;
    const angle = (index + 0.5) * Math.PI * 2 / segments;
    const light = 0.63 + 0.28 * Math.sin(angle + 0.43);
    faces.push(
      { points: [ring(index, .72, -.4), ring(next, .72, -.4), ring(next, .72, .4), ring(index, .72, .4)], light },
      { points: [ring(index, .42, .4), ring(next, .42, .4), ring(next, .42, -.4), ring(index, .42, -.4)], light: 0.69 - light * 0.36 },
      { points: [ring(index, .72, .4), ring(next, .72, .4), ring(next, .42, .4), ring(index, .42, .4)], light: 1.08 },
      { points: [ring(index, .72, -.4), ring(next, .72, -.4), ring(next, .42, -.4), ring(index, .42, -.4)], light: 0.68 },
    );
  }

  function draw() {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);

    const scale = Math.min(width * .26, height * .42) * view.zoom;
    const cosYaw = Math.cos(view.yaw);
    const sinYaw = Math.sin(view.yaw);
    const cosPitch = Math.cos(view.pitch);
    const sinPitch = Math.sin(view.pitch);
    const project = ([x, y, z]) => {
      const rotatedX = x * cosYaw + z * sinYaw;
      const rotatedZ = z * cosYaw - x * sinYaw;
      return [
        width / 2 + view.x + rotatedX * scale,
        height * .5 + view.y - (y * cosPitch - rotatedZ * sinPitch) * scale,
        y * sinPitch + rotatedZ * cosPitch,
      ];
    };

    const gradient = context.createRadialGradient(width * .5, height * .48, 0, width * .5, height * .48, width * .65);
    gradient.addColorStop(0, "#143332");
    gradient.addColorStop(1, "#061516");
    context.fillStyle = gradient;
    context.fillRect(0, 0, width, height);

    function path(points, close = false) {
      context.beginPath();
      context.moveTo(points[0][0], points[0][1]);
      for (const [x, y] of points.slice(1)) context.lineTo(x, y);
      if (close) context.closePath();
    }

    context.strokeStyle = "rgba(116, 216, 155, 0.17)";
    context.lineWidth = .75;
    for (let line = -8; line <= 8; line += 1) {
      const at = line / 2;
      path([project([-4, -.75, at]), project([4, -.75, at])]);
      context.stroke();
      path([project([at, -.75, -4]), project([at, -.75, 4])]);
      context.stroke();
    }

    const projected = faces.map(face => {
      const points = face.points.map(project);
      const depth = points.reduce((sum, point) => sum + point[2], 0) / points.length;
      return { points, depth, light: face.light };
    }).sort((a, b) => a.depth - b.depth);

    context.lineWidth = .7;
    for (const { points, light } of projected) {
      path(points, true);
      context.fillStyle = `rgb(${Math.round(138 * light)} ${Math.round(179 * light)} ${Math.round(168 * light)})`;
      context.fill();
      context.strokeStyle = "rgba(17, 48, 45, 0.46)";
      context.stroke();
    }
  }

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  function adjust(dx, dy) {
    if (mode === "orbit") {
      view.yaw += dx * .012;
      view.pitch = clamp(view.pitch + dy * .012, -1.35, 1.35);
    } else if (mode === "pan") {
      view.x = clamp(view.x + dx, -canvas.clientWidth / 3, canvas.clientWidth / 3);
      view.y = clamp(view.y + dy, -canvas.clientHeight / 3, canvas.clientHeight / 3);
    } else {
      view.zoom = clamp(view.zoom * Math.exp((dx - dy) * .008), .46, 2.15);
    }
    draw();
  }

  canvas.addEventListener("pointerdown", event => {
    if (pointer || event.button !== 0) return;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", event => {
    if (pointer?.id !== event.pointerId) return;
    adjust(event.clientX - pointer.x, event.clientY - pointer.y);
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
  });
  canvas.addEventListener("lostpointercapture", () => { pointer = undefined; });
  canvas.addEventListener("keydown", event => {
    const deltas = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, -12], ArrowDown: [0, 12] };
    if (!Object.hasOwn(deltas, event.key)) return;
    event.preventDefault();
    adjust(...deltas[event.key]);
  });

  const controls = document.querySelector(".demo-controls");
  const modes = [...controls.querySelectorAll("[data-mode]")];
  for (const button of modes) {
    button.addEventListener("click", () => {
      mode = button.dataset.mode;
      for (const item of modes) item.setAttribute("aria-pressed", String(item === button));
    });
  }
  controls.querySelector(".reset").addEventListener("click", () => {
    view = { ...initial };
    draw();
  });

  canvas.previousElementSibling.hidden = true;
  canvas.hidden = false;
  controls.hidden = false;
  controls.nextElementSibling.textContent = "Drag the illustrated model or use the arrow keys.";
  new ResizeObserver(draw).observe(canvas);
  draw();
})();
