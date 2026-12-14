import { input } from "./inputs.js";
export function fields(root, d, change) {
  input(root, "Catalogue · JSON", "file", "", (t) => {
    Object.assign(d, JSON.parse(t));
    change();
  });
  for (let [key, label] of [
    ["quantity", "Units"],
    ["tax_bps", "Tax · basis points"],
    ["discount_bps", "Discount · basis points"],
  ])
    input(root, label, "number", d[key] || 0, (v) => {
      d[key] = v;
      change();
    });
}

export const theme = "industrial",
  title = "Assembly configurator",
  table = "Quote options",
  columns = ["Components", "Changes / total", "Pricing"],
  start = "New configuration",
  intro =
    "Import a catalogue with stock, unit prices in cents and compatibility rules. Enter tax and discount rates in basis points.";
export const meta = {
  icon: "M16 3 3 10l13 7 13-7ZM3 16l13 7 13-7M3 22l13 7 13-7",
  create: "New catalogue",
  edit: "Pricing & stock",
  search: "Find SKU",
};
export function metrics(root, j, { el }) {
  el(root, "small", "Best available quote");
  el(root, "strong", j.result.metrics["Best quote"]);
  el(
    root,
    "span",
    j.result.metrics["Order size"] +
      " units · " +
      j.result.metrics["Alternatives shown"] +
      " options",
  );
}
export function cells(tr, r, { el, status }) {
  el(tr, "td", r.subject);
  status(tr, r);
  el(tr, "td", r.evidence);
}
export function detail(root, r, j, { el, showMoney }) {
  el(root, "small", r.issue ? "Compatibility check" : "Quote details");
  el(root, "h2", r.issue ? r.evidence : showMoney(r.total, "C$"));
  if (r.issue) {
    let best = j.result.rows.find((x) => !x.issue);
    if (best) {
      el(root, "h3", "Closest fit");
      for (let p of best.parts)
        if (j.source.selected[p.group] !== p.sku)
          el(
            root,
            "p",
            p.group + " · " + j.source.selected[p.group] + " → " + p.sku,
          );
    }
  } else el(root, "p", r.evidence);
}

let dispose;
export async function stage(root, j, { el, button, save, write }) {
  if (dispose) dispose();
  let d = structuredClone(j.source),
    holder = el(root, "div"),
    controls = el(root, "div");
  el(controls, "h2", "Components");
  el(controls, "p", "Lock any part you need to keep.");
  holder.className = "viewport";
  controls.className = "controls";
  let badge = el(holder, "div", "Assembly view", "badge");
  let deck = el(holder, "div", "", "orbit");
  let draw = () => {};
  for (let key of Object.keys(d.selected)) {
    let label = el(controls, "label", key),
      select = el(label, "select");
    for (let part of d.parts.filter((p) => p.group === key))
      el(select, "option", part.sku).value = part.sku;
    select.value = d.selected[key];
    select.onchange = () => {
      d.selected[key] = select.value;
      draw();
    };
    let lock = el(label, "input");
    lock.type = "checkbox";
    lock.checked = d.locked?.includes(key);
    lock.title = "Lock " + key;
    lock.onchange = () => {
      let locks = new Set(d.locked);
      if (lock.checked) locks.add(key);
      else locks.delete(key);
      d.locked = [...locks];
    };
  }
  let qty = input(
    controls,
    "Quantity",
    "number",
    d.quantity || 1,
    (v) => (d.quantity = v),
  );
  qty.min = 1;
  qty.style.width = "106px";
  let explode = input(holder, "Explode", "range", 65, () => {});
  explode.oninput = () => draw();
  if (write()) button(controls, "Recalculate quote", () => save(d), "primary");
  el(controls, "p", "Illustrative geometry, prices and inventory.");
  let T = await import("./three.module.js");
  let renderer;
  try {
    renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
  } catch {
    el(holder, "p", "3D unavailable · component list").style.color = "white";
    for (let v of Object.values(d.selected))
      el(holder, "p", v).style.color = "white";
    return;
  }
  let scene = new T.Scene(),
    camera = new T.OrthographicCamera(-4, 4, 3, -3, 0.01, 100);
  camera.position.set(5, 4, 6);
  camera.lookAt(0, 0, 0);
  renderer.setClearColor(0, 0);
  let model = new T.Group();
  let zoom = 1;
  button(deck, "−", () => {
    zoom = Math.max(0.55, zoom - 0.15);
    draw();
  }).title = "Zoom out";
  button(deck, "+", () => {
    zoom = Math.min(2, zoom + 0.15);
    draw();
  }).title = "Zoom in";
  button(deck, "Reset view", () => {
    zoom = 1;
    model.rotation.set(0, 0, 0);
    explode.value = 65;
    draw();
  });
  scene.add(model);
  scene.add(new T.HemisphereLight(0xffffff, 0xa9bfc7, 2.1));
  const light = new T.DirectionalLight(0xfff3d9, 3);
  light.position.set(3, 10, 6);
  scene.add(light);
  holder.appendChild(renderer.domElement);
  let canvas = renderer.domElement;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  function reset() {
    for (let m of [...model.children]) {
      m.geometry.dispose();
      m.material.dispose();
      model.remove(m);
    }
  }
  function part(x, y, z, w, h, depth, color, circle = false) {
    let geom = circle
      ? new T.CylinderGeometry(w, w, h, 32)
      : new T.BoxGeometry(w, h, depth);
    let obj = new T.Mesh(
      geom,
      new T.MeshStandardMaterial({ color, metalness: 0.32, roughness: 0.58 }),
    );
    obj.position.set(x, y, z);
    model.add(obj);
  }
  function paint() {
    renderer.render(scene, camera);
  }
  draw = () => {
    reset();
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
    badge.textContent =
      d.selected.Adapter && d.selected.Drive
        ? d.selected.Adapter + " / " + d.selected.Drive
        : "Assembly view";
    let offset = (Number(explode.value) / 100) * 1.27;
    if (d.selected.Adapter && d.selected.Drive) {
      let board = d.selected.Adapter === "Compact" ? 2.65 : 3.7,
        drive = d.selected.Drive.includes("2242") ? 3.25 : 2.22;
      let tone = d.selected.Finish === "Graphite" ? 0x53677c : 0xe4ebef;
      part(0, -0.36 - offset, 0, 4.2, 0.19, 2.9, tone);
      part(0, 0, 0, board, 0.12, 2.32, 0x1e765f);
      for (let x of [-1, 1])
        for (let z of [-1, 1]) {
          part(
            x * (board / 2 - 0.18),
            0.08,
            z * 0.95,
            0.104,
            0.2,
            0,
            0xe7b753,
            true,
          );
          part(
            x * 1.88,
            -0.2 - offset,
            z * 1.2,
            0.095,
            0.25,
            0,
            0xe2bb70,
            true,
          );
        }
      for (let x of [-1, 1])
        for (let z of [-1, 1]) {
          part(
            x * 1.88,
            -0.064 - offset,
            z * 1.2,
            0.055,
            0.022,
            0,
            0x263748,
            true,
          );
          part(
            x * (board / 2 - 0.18),
            0.187,
            z * 0.95,
            0.054,
            0.014,
            0,
            0x112725,
            true,
          );
        }
      for (let k = 0; k < 7; k++) {
        part(0.29, 0.076, -0.78 + k * 0.047, 1.21, 0.012, 0.011, 0xe2c288);
        part(0.89, 0.08, -0.78 + k * 0.047, 0.023, 0.01, 0, 0xffce81, true);
      }
      for (let k = 0; k < 5; k++)
        part(0.94, 0.09, -0.21 + k * 0.12, 0.14, 0.06, 0.065, 0xbbb9a7);
      for (let i = 0; i < 22; i++)
        part(-1.05 + i * 0.097, 0.095, 0.88, 0.052, 0.055, 0.2, 0xe7bf72);
      part(-board / 2 + 0.31, 0.17, 0, 0.25, 0.22, 1.5, 0x161c1e);
      let center = -board / 2 + 0.28 + drive / 2,
        top = 0.33 + offset;
      part(
        center,
        top,
        0,
        drive,
        0.085,
        1.15,
        board < drive ? 0xb0582c : 0x283d46,
      );
      for (let i = 0; i < 3; i++)
        part(
          center + drive * (i - 1) * 0.28,
          top + 0.09,
          0,
          drive * 0.21,
          0.1,
          0.83,
          0x141a21,
        );
      for (let i = 0; i < 9; i++)
        part(
          center - 0.16 + i * 0.048,
          top + 0.143,
          0,
          0.022,
          0.008,
          0.49,
          0x627379,
        );
      for (let i = 0; i < 12; i++)
        part(
          -board / 2 + 0.33,
          top + 0.06,
          -0.5 + i * 0.088,
          0.16,
          0.03,
          0.046,
          0xeab65d,
        );
      part(
        center + drive / 2 - 0.112,
        top + 0.06,
        0,
        0.08,
        0.09,
        0,
        0xf3cc83,
        true,
      );
    } else {
      Object.values(d.selected).forEach((v, i) => {
        let partInfo = d.parts.find((p) => p.sku === v);
        let size = partInfo.size || [3, 0.25, 2];
        part(
          0,
          (i - (Object.keys(d.selected).length - 1) / 2) * (0.4 + offset),
          0,
          ...size,
          partInfo.color || 0x4ba98a,
        );
      });
    }
    paint();
  };
  function resize() {
    let w = holder.clientWidth,
      h = holder.clientHeight;
    renderer.setSize(w, h, false);
    let range = Math.max(2.72, (3.6 * h) / w);
    camera.left = (-range * w) / h;
    camera.right = (range * w) / h;
    camera.top = range;
    camera.bottom = -range;
    camera.updateProjectionMatrix();
    paint();
  }
  let observer = new ResizeObserver(resize);
  observer.observe(holder);
  resize();
  draw();
  canvas.style.touchAction = "none";
  canvas.onpointerdown = (e) => canvas.setPointerCapture(e.pointerId);
  canvas.onpointermove = (e) => {
    if (canvas.hasPointerCapture(e.pointerId)) {
      model.rotation.y += e.movementX * 0.01;
      model.rotation.x += e.movementY * 0.01;
      paint();
    }
  };
  dispose = () => {
    observer.disconnect();
    reset();
    renderer.dispose();
  };
}
export function inspect(root, row, j, { el, button, save, write }) {
  if (!row.parts) return;
  for (let p of row.parts)
    el(
      root,
      "p",
      p.sku + " · " + p.stock + " in stock · C$" + (p.cents / 100).toFixed(2),
    );
  if (write())
    button(root, "Quote this build", () =>
      save({
        ...j.source,
        selected: Object.fromEntries(row.parts.map((p) => [p.group, p.sku])),
      }),
    );
}
