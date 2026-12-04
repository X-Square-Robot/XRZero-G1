import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const element = (id) => document.getElementById(id);
const captureOriginHeight = 1.1; // Display offset. The capture origin is the starting headset pose.
const toThree = ([x, y, z]) => new THREE.Vector3(x, z, -y);
const capturedPoint = ([x, y, z]) => toThree([x, y, z + captureOriginHeight]);
const colors = [0xf7b686, 0x89d9ef, 0x9eccb8];
const captureBasis = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
const captureBasisInverse = captureBasis.clone().invert();

function box(width, height, depth, color) {
  return new THREE.Mesh(
    new THREE.BoxGeometry(width, height, depth),
    new THREE.MeshStandardMaterial({ color, roughness: .72 }),
  );
}

function rig(scene) {
  const base = new THREE.Group();
  const deck = box(.38, .105, .32, 0x80988c);
  deck.position.y = .075;
  base.add(deck);
  const direction = box(.09, .014, .09, 0xcfebd9);
  direction.position.set(.115, .134, 0);
  base.add(direction);
  const lift = box(.065, 1, .065, 0x647d78);
  base.add(lift);
  const stage = box(.225, .045, .173, 0xa5c5ba);
  base.add(stage);
  scene.add(base);
  return {base, lift, stage};
}

function makeGripper(scene, color) {
  const group = new THREE.Group();
  const body = box(.1, .044, .066, color);
  body.position.x = -.035;
  const jaws = [box(.073, .021, .017, color), box(.073, .021, .017, color)];
  group.add(body, ...jaws);
  scene.add(group);
  return {group, jaws};
}

function setGripperPose(gripper, position, angles, grip) {
  gripper.group.position.copy(capturedPoint(position));
  const orientation = new THREE.Quaternion().setFromEuler(new THREE.Euler(...angles, "ZYX"));
  gripper.group.quaternion.copy(captureBasis).multiply(orientation).multiply(captureBasisInverse);
  const gap = .037 - Math.max(0, Math.min(1, grip)) * .024;
  gripper.jaws.forEach((jaw, side) => jaw.position.set(.038, 0, side ? gap : -gap));
}

function makeScene() {
  const canvas = element("scene-canvas");
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x101719);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const camera = new THREE.PerspectiveCamera(40, 1, .05, 35);
  camera.position.set(2.3, 1.7, 2.05);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.target.set(.2, .75, 0);
  scene.add(new THREE.GridHelper(8, 40, 0x586a66, 0x253136));
  scene.add(new THREE.HemisphereLight(0xfff6e6, 0x536479, 2.2));
  const light = new THREE.DirectionalLight(0xffffff, 2);
  light.position.set(1.8, 3, 2);
  scene.add(light);

  const grippers = colors.slice(0, 2).map(color => makeGripper(scene, color));
  const platform = rig(scene);
  const paths = colors.map(color => {
    const line = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color }));
    scene.add(line);
    return line;
  });

  const observer = new ResizeObserver(() => {
    const { clientWidth, clientHeight } = canvas;
    if (!clientWidth || !clientHeight) return;
    renderer.setSize(clientWidth, clientHeight, false);
    camera.aspect = clientWidth / clientHeight;
    camera.updateProjectionMatrix();
  });
  observer.observe(canvas);
  return {
    grippers,
    platform,
    paths,
    fit(points) {
      const bounds = new THREE.Box3().setFromPoints(points.flat());
      const middle = bounds.getCenter(new THREE.Vector3());
      const size = bounds.getSize(new THREE.Vector3());
      const reach = Math.max(size.x, size.y, size.z, 1);
      controls.target.copy(middle);
      camera.position.copy(middle).add(new THREE.Vector3(reach * 1.15, reach * .95, reach * 1.12));
      controls.update();
    },
    draw() {
      controls.update();
      renderer.render(scene, camera);
    },
  };
}

function closestFrame(times, time) {
  let lo = 0, hi = times.length - 1;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (times[mid] < time) lo = mid + 1;
    else hi = mid;
  }
  return lo > 0 && time - times[lo - 1] < times[lo] - time ? lo - 1 : lo;
}

const traceColors = ["#f0a579", "#8bddac", "#89d9ef"];
const traceSpecs = [
  { title: "Wrist position", unit: "m", offset: 0, channels: ["X", "Y", "Z"] },
  { title: "Wrist orientation", unit: "rad", offset: 3, channels: ["Roll", "Pitch", "Yaw"] },
  { title: "Gripper", unit: "signal", offset: 6, channels: ["Grip"] },
];
const traceInset = { left: 48, right: 12, top: 9, bottom: 23 };

const mobilitySpecs = [
  { title: "Base position", unit: "m", offset: 0, channels: ["X", "Y"] },
  { title: "Base heading", unit: "rad", offset: 2, channels: ["Yaw"] },
  { title: "Lift displacement", unit: "m", offset: 3, channels: ["Z"] },
];

function makeActionTraces(times, signals, mobility, duration, onSeek) {
  function sharedRange(rows, spec, offsets) {
    let min = Infinity, max = -Infinity;
    for (const row of rows) {
      for (const offset of offsets) {
        for (let i = 0; i < spec.channels.length; i++) {
          const value = row[offset + spec.offset + i];
          min = Math.min(min, value);
          max = Math.max(max, value);
        }
      }
    }
    const pad = Math.max((max - min) * .08, .002);
    return [min - pad, max + pad];
  }

  const ranges = traceSpecs.map(spec => sharedRange(signals, spec, [0, 7]));

  function addPlot(host, label, rows, offset, spec, range) {
    const card = document.createElement("article");
    card.className = "trace-card";
    const title = document.createElement("h4");
    title.textContent = `${spec.title} · ${spec.unit}`;
    const legend = document.createElement("div");
    legend.className = "trace-legend";
    offset += spec.offset;
    const outputs = spec.channels.map((channel, i) => {
      const item = document.createElement("span");
      item.style.setProperty("--trace-color", traceColors[i]);
      const value = document.createElement("span");
      value.className = "trace-value";
      item.append(channel, " ", value);
      legend.append(item);
      return value;
    });
    const graph = document.createElement("div");
    graph.className = "trace-graph";
    const canvas = document.createElement("canvas");
    canvas.className = "trace-canvas";
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", `${label}${spec.title.toLowerCase()} over time`);
    canvas.title = "Select a time to pause and seek";
    const cursor = document.createElement("span");
    cursor.className = "trace-cursor";
    cursor.setAttribute("aria-hidden", "true");
    graph.append(canvas, cursor);
    card.append(title, legend, graph);
    host.append(card);

    const [low, high] = range;
    function redraw() {
      const { clientWidth: width, clientHeight: height } = canvas;
      const innerWidth = width - traceInset.left - traceInset.right;
      const innerHeight = height - traceInset.top - traceInset.bottom;
      if (innerWidth <= 0 || innerHeight <= 0) return;
      const ratio = Math.min(devicePixelRatio, 2);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      const ctx = canvas.getContext("2d");
      ctx.scale(ratio, ratio);
      const x = fraction => traceInset.left + fraction * innerWidth;
      const y = fraction => traceInset.top + (1 - fraction) * innerHeight;
      ctx.font = "10px system-ui, sans-serif";
      ctx.fillStyle = "#b4c1be";
      ctx.strokeStyle = "#35484a";
      ctx.textBaseline = "middle";
      for (const fraction of [0, .5, 1]) {
        const py = y(fraction);
        ctx.beginPath();
        ctx.moveTo(x(0), py);
        ctx.lineTo(x(1), py);
        ctx.stroke();
        ctx.textAlign = "right";
        ctx.fillText((low + fraction * (high - low)).toFixed(high - low < .1 ? 3 : 2), x(0) - 5, py);
      }
      ctx.textBaseline = "top";
      const ticks = innerWidth > 225 ? [0, .25, .5, .75, 1] : [0, .5, 1];
      for (const fraction of ticks) {
        const px = x(fraction);
        ctx.beginPath();
        ctx.moveTo(px, y(0));
        ctx.lineTo(px, y(1));
        ctx.stroke();
        ctx.textAlign = fraction === 0 ? "left" : fraction === 1 ? "right" : "center";
        const label = (fraction * duration).toFixed(fraction === 0 ? 0 : 1);
        ctx.fillText(fraction === 1 ? `${label} s` : label, px, y(0) + 5);
      }

      spec.channels.forEach((_, channel) => {
        ctx.strokeStyle = traceColors[channel];
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        rows.forEach((row, frame) => {
          const px = x(times[frame] / duration);
          const py = y((row[offset + channel] - low) / (high - low));
          if (frame === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
      });
    }

    new ResizeObserver(redraw).observe(canvas);
    canvas.addEventListener("click", event => {
      const bounds = canvas.getBoundingClientRect();
      const width = bounds.width - traceInset.left - traceInset.right;
      if (width <= 0) return;
      const fraction = (event.clientX - bounds.left - traceInset.left) / width;
      onSeek(Math.max(0, Math.min(fraction, 1)) * duration);
    });
    return frame => outputs.forEach((output, channel) => {
      output.textContent = rows[frame][offset + channel].toFixed(3);
    });
  }

  const handPlots = ["left", "right"].flatMap((hand, side) => traceSpecs.map((spec, i) => {
    return addPlot(element(hand + "-traces"), hand + " hand ", signals, side * 7, spec, ranges[i]);
  }));
  const mobilePlots = mobilitySpecs.map(spec =>
    addPlot(element("mobility-traces"), "", mobility, 0, spec, sharedRange(mobility, spec, [0])),
  );
  const paintValues = [...handPlots, ...mobilePlots];
  const root = element("action-traces-title").parentElement;
  return {
    setTime(time) { root.style.setProperty("--trace-progress", time / duration); },
    setFrame(frame) { paintValues.forEach(paint => paint(frame)); },
  };
}

async function main() {
  const response = await fetch("/api/episode");
  if (!response.ok) throw new Error("The LeRobot episode could not be loaded.");
  const episode = await response.json();
  const { times, cameras, hands, base, lift, fps } = episode;
  const duration = times.at(-1) + 1 / fps;
  element("task").textContent = episode.title;
  element("summary").textContent = `LeRobot v3 · Episode ${episode.index} · ${times.length} frames at ${fps} Hz · ${duration.toFixed(2)} s`;
  const timeline = element("timeline");
  timeline.max = String(duration);
  const play = element("play");
  const streams = Object.entries(cameras).map(([camera, bounds]) => {
    const video = element(camera);
    video.src = `/video/${camera}`;
    return { video, ...bounds };
  });
  const head = streams.find(stream => stream.video.id === "head") ?? streams[0];
  let view;
  try {
    view = makeScene();
  } catch {
    element("scene-note").textContent = "3D rendering requires WebGL.";
  }

  let frame = 0, position = 0, speed = 1, activeFrame = -1;
  let lastSync = 0;
  let starting = false;
  const mobility = base.map((row, index) => [...row, lift[index]]);
  const traces = makeActionTraces(times, hands.relative, mobility, duration, time => {
    pause();
    seek(time);
  });

  function showPaths() {
    if (!view) return;
    const points = [
      hands.world.map(row => capturedPoint(row.slice(0, 3))),
      hands.world.map(row => capturedPoint(row.slice(7, 10))),
      base.map(([x, y]) => toThree([x, y, .018])),
    ];
    view.paths.forEach((line, index) => {
      line.geometry.dispose();
      line.geometry = new THREE.BufferGeometry().setFromPoints(points[index]);
    });
    view.fit(points);
  }

  function paint() {
    frame = closestFrame(times, position);
    if (activeFrame === frame) return;
    activeFrame = frame;
    traces.setFrame(frame);
    const pose = hands.world[frame];
    const [x, y, yaw, z] = mobility[frame];
    if (view) {
      view.grippers.forEach((gripper, hand) => {
        const offset = hand * 7;
        setGripperPose(gripper, pose.slice(offset, offset + 3), pose.slice(offset + 3, offset + 6), pose[offset + 6]);
      });
      const platform = view.platform;
      const mast = Math.max(.1, .55 + z);
      platform.base.position.copy(toThree([x, y, 0]));
      platform.base.rotation.y = yaw;
      platform.lift.scale.y = mast;
      platform.lift.position.y = .13 + mast * .5;
      platform.stage.position.y = .13 + mast;
    }
    element("base-position").textContent = x.toFixed(2) + " m, " + y.toFixed(2) + " m";
    element("base-heading").textContent = yaw.toFixed(2) + " rad";
    element("lift-position").textContent = z.toFixed(3) + " m";
  }

  function seek(seconds) {
    position = Math.max(0, Math.min(seconds, duration));
    for (const { video, start, end } of streams) {
      video.currentTime = Math.min(start + position, end);
    }
    timeline.value = String(position);
    traces.setTime(position);
    element("time").textContent = `${position.toFixed(2)} s`;
    paint();
  }

  function pause() {
    starting = false;
    streams.forEach(({video}) => video.pause());
    play.textContent = "Play";
  }

  async function start() {
    if (starting || !head.video.paused) return;
    if (position >= duration - .01) seek(0);
    starting = true;
    try {
      await head.video.play();
      if (!starting) return;
      for (const {video} of streams) {
        video.playbackRate = speed;
        if (video !== head.video) video.play().catch(() => {});
      }
      play.textContent = "Pause";
    } catch {
      pause();
    } finally {
      starting = false;
    }
  }

  play.onclick = () => head.video.paused && !starting ? start() : pause();
  element("restart").onclick = () => { seek(0); start(); };
  element("speed").onchange = event => {
    speed = Number(event.target.value);
    streams.forEach(({video}) => { video.playbackRate = speed; });
  };
  timeline.oninput = event => { pause(); seek(event.target.valueAsNumber); };
  head.video.addEventListener("ended", () => { pause(); seek(duration); });
  head.video.addEventListener("error", () => {
    pause();
    element("summary").textContent = "The head-camera video could not be loaded.";
  });

  play.disabled = element("restart").disabled = false;
  showPaths();
  seek(0);
  function update(now) {
    if (!head.video.paused) {
      position = Math.min(duration, head.video.currentTime - head.start);
      timeline.value = String(position);
      traces.setTime(position);
      element("time").textContent = `${position.toFixed(2)} s`;
      if (now - lastSync > 200) {
        for (const { video, start } of streams) {
          if (video !== head.video && Math.abs(video.currentTime - start - position) > .10) {
            video.currentTime = start + position;
          }
        }
        lastSync = now;
      }
      if (position >= duration - .005) pause();
    }
    paint();
    view?.draw();
    requestAnimationFrame(update);
  }
  requestAnimationFrame(update);
}

main().catch(error => { element("summary").textContent = error.message; });
