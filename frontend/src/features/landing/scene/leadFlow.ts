/**
 * The hero scene. Inquiries from different sources travel along paths into one leads board.
 * This file is the only one that imports Three.js, and it is loaded with a dynamic import.
 */
import {
  AmbientLight,
  CanvasTexture,
  Color,
  CubicBezierCurve3,
  DirectionalLight,
  Euler,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Scene,
  ShadowMaterial,
  SphereGeometry,
  Shape,
  SRGBColorSpace,
  TubeGeometry,
  Vector3,
  WebGLRenderer,
  type BufferGeometry,
  type Material,
  type Object3D,
} from "three";
import {
  BOARD_ROWS,
  drawBoardTitle,
  drawInquiry,
  drawRow,
  drawStatus,
  INQUIRIES,
  type TextureColors,
} from "@/features/landing/scene/textures";
import {
  INQUIRY,
  inquiryAt,
  INTRO_SECONDS,
  LAYOUTS,
  pathAt,
  ROW,
  rowAt,
  slotAt,
  type LayoutName,
  type Place,
} from "@/features/landing/scene/timeline";

const PATH_SEGMENTS = 48;
const PATH_SIDES = 6;
const FACE_INSET = 0.07;
const TITLE = { width: 1.6, height: 0.5 };
const STATUS = { width: 1.16, height: 0.38 };

export interface LeadFlowOptions {
  canvas: HTMLCanvasElement;
  context: WebGL2RenderingContext;
  layout: LayoutName;
  fontFamily: string;
}

export interface LeadFlow {
  /** Do the slow graphics work in small steps, so the first visible frames are not held up. */
  prepare(): Promise<void>;
  /** `time` is in seconds. `tilt` follows the pointer, from -1 to 1 on each axis. */
  render(time: number, tilt: { x: number; y: number }): void;
  resize(width: number, height: number): void;
  dispose(): void;
}

/** Let the browser draw and answer input before the next step. */
function nextTask() {
  return new Promise<void>((resolve) => window.setTimeout(resolve, 0));
}

/** A rounded slab whose front face sits at z = 0. */
function slab(width: number, height: number, depth: number, radius: number) {
  const x = width / 2;
  const y = height / 2;
  const shape = new Shape()
    .moveTo(-x + radius, -y)
    .lineTo(x - radius, -y)
    .absarc(x - radius, -y + radius, radius, -Math.PI / 2, 0, false)
    .lineTo(x, y - radius)
    .absarc(x - radius, y - radius, radius, 0, Math.PI / 2, false)
    .lineTo(-x + radius, y)
    .absarc(-x + radius, y - radius, radius, Math.PI / 2, Math.PI, false)
    .lineTo(-x, -y + radius)
    .absarc(-x + radius, -y + radius, radius, Math.PI, Math.PI * 1.5, false);
  const bevel = 0.018;
  const geometry = new ExtrudeGeometry(shape, {
    depth,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geometry.translate(0, 0, -depth - bevel);
  return geometry;
}

function moveTo(object: Object3D, place: Place) {
  object.position.set(place.x, place.y, place.z);
  object.rotation.set(place.rotX, place.rotY, place.rotZ);
}

export function createLeadFlow({
  canvas,
  context,
  layout: layoutName,
  fontFamily,
}: LeadFlowOptions): LeadFlow {
  const layout = LAYOUTS[layoutName];
  const isWide = layoutName === "wide";
  // Canvas and Three.js need resolved colors rather than CSS utility classes.
  const theme = getComputedStyle(canvas.ownerDocument.documentElement);
  const colors: TextureColors = {
    ink: theme.getPropertyValue("--bridge-ink").trim(),
    primary: theme.getPropertyValue("--bridge-primary").trim(),
    cream: theme.getPropertyValue("--bridge-cream").trim(),
    sage: theme.getPropertyValue("--bridge-sage").trim(),
  };
  const accent = theme.getPropertyValue("--bridge-accent").trim();
  const renderer = new WebGLRenderer({
    canvas,
    context,
    alpha: true,
  });
  // At least 2 on desktop at rest, even on a normal monitor. Small text on tilted cards needs it.
  // While the cards move nobody can read them that closely, so fewer pixels keep it smooth.
  const density = window.devicePixelRatio || 1;
  const restingRatio = isWide
    ? Math.min(Math.max(density, 2), 2.5)
    : Math.min(Math.max(density, 1.5), 2);
  const movingRatio = Math.min(Math.max(density, 1.5), restingRatio);
  renderer.setPixelRatio(restingRatio);
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  // Shadows are costly, so render() asks for new ones only while the cards move.
  renderer.shadowMap.autoUpdate = false;

  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  const textures = new Set<CanvasTexture>();

  /** Make a mesh and remember its parts, so that dispose() can free them. */
  function mesh(geometry: BufferGeometry, material: Material) {
    geometries.add(geometry);
    materials.add(material);
    return new Mesh(geometry, material);
  }
  function textureFrom(source: HTMLCanvasElement) {
    const texture = new CanvasTexture(source);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 4);
    textures.add(texture);
    return texture;
  }

  const scene = new Scene();
  const { fov } = layout.camera;
  const camera = new PerspectiveCamera(fov, 1, 1, 60);
  const { turn } = layout;
  const world = new Group();
  world.rotation.set(turn.x, turn.y, turn.z);
  // The pointer moves the camera around the scene, not the scene itself. It looks the same,
  // and the cards keep their place under the light, so their shadows can be reused.
  const rig = new Group();
  rig.add(camera);
  scene.add(world, rig);
  const tilted = new Quaternion();
  const tiltedTurn = new Euler();
  let drawnTime = -1;

  scene.add(new AmbientLight(0xffffff, 1.75));
  const sun = new DirectionalLight(0xffffff, 1.75);
  sun.position.set(-2, 4, 13);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(512);
  sun.shadow.camera.left = -9;
  sun.shadow.camera.right = 9;
  sun.shadow.camera.top = 8;
  sun.shadow.camera.bottom = -8;
  sun.shadow.camera.far = 40;
  sun.shadow.radius = 3;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);

  // The wall shows only the shadows, so it melts into the page colour behind the canvas.
  const wall = mesh(
    new PlaneGeometry(60, 40),
    new ShadowMaterial({ opacity: 0.3 }),
  );
  wall.position.z = -0.3;
  wall.receiveShadow = true;
  world.add(wall);

  const { board } = layout;
  const panel = mesh(
    slab(board.width, board.height, 0.5, 0.36),
    new MeshLambertMaterial({ color: colors.primary }),
  );
  panel.position.set(board.x, board.y, 0);
  panel.castShadow = true;
  panel.receiveShadow = true;
  world.add(panel);

  const title = mesh(
    new PlaneGeometry(TITLE.width, TITLE.height),
    new MeshBasicMaterial({
      map: textureFrom(drawBoardTitle(TITLE, fontFamily, colors)),
      transparent: true,
    }),
  );
  title.position.set(
    layout.firstSlot.x - ROW.width / 2 + 0.8,
    layout.titleY,
    0.02,
  );
  world.add(title);

  const slotGeometry = slab(ROW.width + 0.06, ROW.height + 0.06, 0.01, 0.2);
  const slotColor = new Color(colors.primary).lerp(new Color(colors.ink), 0.45);
  const slotMaterial = new MeshLambertMaterial({ color: slotColor });
  BOARD_ROWS.forEach((_, index) => {
    const slot = mesh(slotGeometry, slotMaterial);
    const place = slotAt(layout, index);
    slot.position.set(place.x, place.y, 0.012);
    slot.receiveShadow = true;
    world.add(slot);
  });

  const white = new MeshLambertMaterial({ color: 0xffffff });

  function card(
    size: { width: number; height: number },
    body: BufferGeometry,
    art: HTMLCanvasElement,
  ) {
    const group = new Group();
    const base = mesh(body, white);
    base.castShadow = true;
    base.receiveShadow = true;
    const face = mesh(
      new PlaneGeometry(
        size.width - FACE_INSET * 2,
        size.height - FACE_INSET * 2,
      ),
      new MeshLambertMaterial({ map: textureFrom(art) }),
    );
    face.position.z = 0.006;
    group.add(base, face);
    world.add(group);
    return group;
  }
  const faceOf = (size: { width: number; height: number }) => ({
    width: size.width - FACE_INSET * 2,
    height: size.height - FACE_INSET * 2,
  });

  const inquiryBody = slab(INQUIRY.width, INQUIRY.height, 0.13, 0.19);
  const inquiries = layout.inquiries.map((_, index) =>
    card(
      INQUIRY,
      inquiryBody,
      drawInquiry(INQUIRIES[index], faceOf(INQUIRY), fontFamily, colors),
    ),
  );

  const rowBody = slab(ROW.width, ROW.height, 0.09, 0.19);
  const rows = BOARD_ROWS.map((row) => {
    const group = card(ROW, rowBody, drawRow(row, faceOf(ROW), fontFamily, colors));
    const label = mesh(
      new PlaneGeometry(STATUS.width, STATUS.height),
      new MeshLambertMaterial({
        map: textureFrom(drawStatus(row.status, STATUS, fontFamily, colors)),
      }),
    );
    label.position.set(ROW.width / 2 - STATUS.width / 2 - 0.2, 0, 0.012);
    group.add(label);
    return { group, label };
  });

  const pathMaterial = new MeshBasicMaterial({ color: accent });
  const portGeometry = new SphereGeometry(0.075, 14, 10);
  const paths = layout.paths.map((curve, index) => {
    const cardBack = layout.inquiries[index].z - 0.08;
    const [start, ...rest] = curve.map(
      ({ x, y }, step) => new Vector3(x, y, step < 2 ? cardBack : -0.12),
    );
    const [bend, approach, end] = rest;
    const line = mesh(
      new TubeGeometry(
        new CubicBezierCurve3(start, bend, approach, end),
        PATH_SEGMENTS,
        0.03,
        PATH_SIDES,
      ),
      pathMaterial,
    );
    // Round ends show that a line belongs to its card and to the board.
    const ports = [start, end].map((position) => {
      const port = mesh(portGeometry, pathMaterial);
      port.position.copy(position);
      return port;
    });
    world.add(line, ...ports);
    return { line, ports };
  });

  function pose(time: number) {
    paths.forEach(({ line, ports: [first, last] }, index) => {
      const drawn = pathAt(index, time);
      // Each segment of the tube is two triangles per side.
      line.geometry.setDrawRange(
        0,
        Math.round(drawn * PATH_SEGMENTS) * PATH_SIDES * 6,
      );
      first.visible = drawn > 0;
      last.visible = drawn > 0.98;
    });
    inquiries.forEach((group, index) => {
      const place = inquiryAt(layout, index, time);
      moveTo(group, place);
      group.visible = place.scale > 0.01;
      group.scale.setScalar(Math.max(place.scale, 0.01));
    });
    rows.forEach(({ group, label }, index) => {
      const place = rowAt(layout, index, time);
      moveTo(group, place);
      group.visible = place.scale > 0.01;
      group.scale.setScalar(Math.max(place.scale, 0.01));
      label.visible = place.label > 0.01;
      label.scale.setScalar(Math.max(place.label, 0.01));
    });
  }

  function render(time: number, tilt: { x: number; y: number }) {
    const shownTime = Math.min(time, INTRO_SECONDS);
    if (shownTime !== drawnTime) {
      drawnTime = shownTime;
      pose(shownTime);
      const ratio = shownTime < INTRO_SECONDS ? movingRatio : restingRatio;
      if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
      renderer.shadowMap.needsUpdate = true;
    }
    tiltedTurn.set(turn.x + tilt.y * 0.035, turn.y + tilt.x * 0.06, turn.z);
    tilted.setFromEuler(tiltedTurn).invert();
    rig.quaternion.copy(world.quaternion).multiply(tilted);
    renderer.render(scene, camera);
  }

  return {
    async prepare() {
      await renderer.compileAsync(scene, camera);
      for (const texture of textures) {
        renderer.initTexture(texture);
        await nextTask();
      }
      // The last frame uses every part once, shadows included.
      render(INTRO_SECONDS, { x: 0, y: 0 });
      await nextTask();
    },
    render,
    resize(width, height) {
      const { frame } = layout;
      const aspect = width / height;
      // Step back until the whole frame fits, whatever the shape of the canvas.
      const visibleHeight = Math.max(frame.height, frame.width / aspect);
      const distance = visibleHeight / 2 / Math.tan((fov * Math.PI) / 360);
      camera.aspect = aspect;
      camera.position.set(layout.camera.x, layout.camera.y, distance);
      camera.updateProjectionMatrix();
      // CSS controls the displayed size, so only the drawing buffer changes here.
      renderer.setSize(width, height, false);
    },
    dispose() {
      geometries.forEach((item) => item.dispose());
      materials.forEach((item) => item.dispose());
      textures.forEach((item) => item.dispose());
      sun.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
