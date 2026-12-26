import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const isMobile = window.matchMedia('(max-width: 767px)').matches;
const gltfPromises = new Map();
const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
const gltfLoader = new GLTFLoader();
gltfLoader.setDRACOLoader(dracoLoader);

function loadSharedModel(path, onProgress) {
  if (!gltfPromises.has(path)) {
    gltfPromises.set(path, gltfLoader.loadAsync(path, onProgress));
  }
  return gltfPromises.get(path);
}

function prepareCarModel(source, trimOutlierBounds = false) {
  const model = source.clone(true);
  model.traverse((object) => {
    if (!object.isMesh) return;
    object.castShadow = true;
    object.receiveShadow = true;
    if (Array.isArray(object.material)) {
      object.material = object.material.map((material) => material.clone());
    } else if (object.material) {
      object.material = object.material.clone();
    }
  });

  const bounds = new THREE.Box3().setFromObject(model);
  if (trimOutlierBounds) {
    const coordinates = [[], [], []];
    model.updateMatrixWorld(true);
    model.traverse((object) => {
      if (!object.isMesh || !object.geometry) return;
      if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
      const box = object.geometry.boundingBox;
      if (!box) return;
      for (const x of [box.min.x, box.max.x]) {
        for (const y of [box.min.y, box.max.y]) {
          for (const z of [box.min.z, box.max.z]) {
            const point = new THREE.Vector3(x, y, z).applyMatrix4(object.matrixWorld);
            coordinates.forEach((axis, index) => axis.push(point.getComponent(index)));
          }
        }
      }
    });

    if (coordinates[0].length) {
      const percentile = (values, fraction) => {
        values.sort((a, b) => a - b);
        return values[Math.floor((values.length - 1) * fraction)];
      };
      bounds.min.set(...coordinates.map((axis) => percentile(axis, 0.01)));
      bounds.max.set(...coordinates.map((axis) => percentile(axis, 0.99)));
    }
  }
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const vehicleLength = Math.max(size.x, size.z);
  if (!Number.isFinite(vehicleLength) || vehicleLength <= 0) {
    throw new Error('The vehicle model has invalid dimensions.');
  }

  const scale = 4.8 / vehicleLength;
  model.scale.setScalar(scale);
  model.position.set(
    -center.x * scale,
    -0.68 - bounds.min.y * scale,
    -center.z * scale
  );
  return model;
}

function disposeObject(root) {
  root.traverse((object) => {
    if (object.geometry) object.geometry.dispose();
    if (object.material) {
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material) => {
        for (const value of Object.values(material)) {
          if (value && value.isTexture) value.dispose();
        }
        material.dispose();
      });
    }
  });
}

function addStudioLights(scene, mobile = false) {
  const hemisphere = new THREE.HemisphereLight(0xdde7ff, 0x08090B, mobile ? 1.2 : 1.8);
  scene.add(hemisphere);

  const key = new THREE.DirectionalLight(0xffffff, mobile ? 3 : 4);
  key.position.set(-5, 8, 6);
  scene.add(key);

  const rim = new THREE.DirectionalLight(0xff5722, mobile ? 2 : 3);
  rim.position.set(5, 3, -6);
  scene.add(rim);
}

function createStudioFloor(scene) {
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(8, 64),
    new THREE.MeshPhysicalMaterial({
      color: 0x111318,
      metalness: 0.65,
      roughness: 0.28,
      clearcoat: 0.8,
      clearcoatRoughness: 0.18
    })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.72;
  scene.add(floor);

  const grid = new THREE.GridHelper(12, 24, 0x303033, 0x181A1E);
  grid.position.y = -0.705;
  scene.add(grid);
  return floor;
}

function createFallbackCar() {
  const car = new THREE.Group();
  car.name = 'APEX X1 procedural fallback';

  const paint = new THREE.MeshPhysicalMaterial({
    color: 0x08090B,
    metalness: 0.82,
    roughness: 0.18,
    clearcoat: 1,
    clearcoatRoughness: 0.08
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(5.1, 0.62, 2.05), paint);
  body.position.y = 0.05;
  body.castShadow = true;
  car.add(body);

  const nose = new THREE.Mesh(new THREE.CapsuleGeometry(0.9, 2.1, 5, 12), paint);
  nose.rotation.z = Math.PI / 2;
  nose.scale.set(0.72, 1.15, 1);
  nose.position.set(2.15, 0.12, 0);
  nose.castShadow = true;
  car.add(nose);

  const cabin = new THREE.Mesh(
    new THREE.SphereGeometry(1.18, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.62),
    new THREE.MeshPhysicalMaterial({
      color: 0x11151A,
      metalness: 0.15,
      roughness: 0.12,
      transmission: 0.55,
      transparent: true,
      opacity: 0.78
    })
  );
  cabin.scale.set(1.32, 0.86, 0.82);
  cabin.position.set(-0.25, 0.56, 0);
  cabin.castShadow = true;
  car.add(cabin);

  const tireMaterial = new THREE.MeshStandardMaterial({ color: 0x090909, roughness: 0.76, metalness: 0.05 });
  const wheelPositions = [
    [-1.7, -0.35, 1.02], [1.55, -0.35, 1.02],
    [-1.7, -0.35, -1.02], [1.55, -0.35, -1.02]
  ];
  for (const position of wheelPositions) {
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.28, 24), tireMaterial);
    tire.rotation.x = Math.PI / 2;
    tire.position.set(...position);
    tire.castShadow = true;
    car.add(tire);

    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.27, 0.27, 0.292, 12),
      new THREE.MeshStandardMaterial({ color: 0xb5bbc2, metalness: 0.95, roughness: 0.18 })
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.set(...position);
    car.add(rim);
  }

  const splitter = new THREE.Mesh(
    new THREE.BoxGeometry(1.05, 0.08, 2.12),
    new THREE.MeshStandardMaterial({ color: 0x17191D, metalness: 0.7, roughness: 0.24 })
  );
  splitter.position.set(2.45, -0.42, 0);
  car.add(splitter);

  car.userData.paintMeshes = [body, nose];
  car.userData.wheelMeshes = car.children.filter((child) => child.geometry?.type === 'CylinderGeometry');
  return car;
}

function createInteriorFallback() {
  const interior = new THREE.Group();
  const dark = new THREE.MeshStandardMaterial({ color: 0x15171A, roughness: 0.4, metalness: 0.25 });
  const leather = new THREE.MeshStandardMaterial({ color: 0x24201E, roughness: 0.72, metalness: 0.05 });

  const dashboard = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.55, 1.25), dark);
  dashboard.position.set(0, 0.55, -1.15);
  dashboard.name = 'digital-dashboard';
  interior.add(dashboard);

  const screen = new THREE.Mesh(
    new THREE.BoxGeometry(2.35, 0.58, 0.04),
    new THREE.MeshStandardMaterial({ color: 0x172536, emissive: 0x2A4A67, emissiveIntensity: 1.4, roughness: 0.2 })
  );
  screen.position.set(0.85, 0.58, -0.5);
  screen.name = 'infotainment';
  interior.add(screen);

  const steering = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.08, 12, 32), leather);
  steering.position.set(-1.25, 0.18, -0.2);
  steering.rotation.x = -0.25;
  steering.name = 'steering-system';
  interior.add(steering);

  for (const x of [-1.35, 1.35]) {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.45, 1.15), leather);
    seat.position.set(x, -0.25, 0.95);
    seat.name = x < 0 ? 'premium-seating' : 'passenger-seating';
    interior.add(seat);
  }

  const console = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.35, 2.4), dark);
  console.position.set(0, -0.2, 0.65);
  interior.add(console);

  const ambient = new THREE.PointLight(0xff7043, 2.2, 5);
  ambient.position.set(0, 0.9, 0.2);
  interior.add(ambient);
  return interior;
}

class ApexScene {
  constructor(container, options = {}) {
    this.container = container;
    this.options = options;
    this.visible = false;
    this.destroyed = false;
    this.modelPath = options.modelPath || null;
    this.group = new THREE.Group();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(options.background || 0x08090B);
    this.camera = new THREE.PerspectiveCamera(
      options.fov || 38,
      1,
      0.1,
      100
    );
    this.camera.position.set(...(options.cameraPosition || [6, 2.4, 7]));

    this.renderer = new THREE.WebGLRenderer({
      antialias: !isMobile,
      alpha: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1.25 : 1.75));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = !isMobile;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    addStudioLights(this.scene, isMobile);
    if (options.floor !== false) createStudioFloor(this.scene);
    this.scene.add(this.group);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.055;
    this.controls.enablePan = false;
    this.controls.minDistance = options.minDistance || 3.2;
    this.controls.maxDistance = options.maxDistance || 12;
    this.controls.maxPolarAngle = options.maxPolarAngle || Math.PI * 0.49;
    this.controls.minPolarAngle = options.minPolarAngle || Math.PI * 0.16;
    this.controls.target.set(...(options.target || [0, 0, 0]));

    this.loading = document.createElement('div');
    this.loading.className = 'scene-loading';
    this.loading.textContent = 'Preparing 3D scene';
    this.container.appendChild(this.loading);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.container);
    this.resize();

    this.renderer.domElement.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      this.loading.textContent = 'WebGL paused';
    });

    this.animate = this.animate.bind(this);
    this.renderer.setAnimationLoop(this.animate);
  }

  async loadModel(path, fallbackFactory) {
    if (!path) {
      this.group.add(fallbackFactory());
      this.finishLoading();
      return;
    }

    const modelName = path.includes('m440i') ? 'BMW M440i' : 'BMW M3';
    try {
      const gltf = await loadSharedModel(path, (event) => {
        if (event.total) {
          const percent = Math.round((event.loaded / event.total) * 100);
          this.loading.textContent = `Loading ${modelName} ${percent}%`;
        } else {
          const megabytes = Math.round(event.loaded / 1024 / 1024);
          this.loading.textContent = `Loading ${modelName} ${megabytes} MB`;
        }
      });
      this.group.clear();
      this.group.add(prepareCarModel(gltf.scene, path.includes('m440i')));
      this.loading.textContent = `${modelName} ready`;
    } catch (error) {
      console.error(`Unable to load 3D model at ${path}`, error);
      this.group.clear();
      this.group.add(fallbackFactory());
      this.loading.textContent = `${modelName} failed · 3D fallback active`;
    } finally {
      this.finishLoading();
    }
  }

  finishLoading() {
    window.requestAnimationFrame(() => this.container.classList.add('is-loaded'));
  }

  resize() {
    const rect = this.container.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    this.camera.aspect = rect.width / rect.height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(rect.width, rect.height, false);
  }

  setVisible(visible) {
    this.visible = visible;
  }

  animate() {
    if (!this.visible || this.destroyed) return;
    if (!reduceMotion && this.options.autoRotate) {
      this.group.rotation.y += 0.00035;
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  moveCamera(position, target = [0, 0, 0], duration = 1.1) {
    if (!window.gsap) {
      this.camera.position.set(...position);
      this.controls.target.set(...target);
      return;
    }
    window.gsap.to(this.camera.position, {
      x: position[0],
      y: position[1],
      z: position[2],
      duration: reduceMotion ? 0 : duration,
      ease: 'power3.inOut',
      onUpdate: () => this.controls.update()
    });
    window.gsap.to(this.controls.target, {
      x: target[0],
      y: target[1],
      z: target[2],
      duration: reduceMotion ? 0 : duration,
      ease: 'power3.inOut'
    });
  }

  setPaint(color) {
    this.group.traverse((object) => {
      if (object.isMesh && object.material) {
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => {
          const name = `${object.name} ${material.name}`.toLowerCase();
          if (name.includes('paint') || name.includes('body')) material.color.set(color);
        });
      }
    });
    const fallbackPaint = this.group.children.find((child) => child.userData?.paintMeshes);
    if (fallbackPaint) {
      fallbackPaint.userData.paintMeshes.forEach((mesh) => mesh.material.color.set(color));
    }
  }

  destroy() {
    this.destroyed = true;
    this.renderer.setAnimationLoop(null);
    this.resizeObserver.disconnect();
    disposeObject(this.scene);
    this.renderer.dispose();
  }
}

function addResetControl(container, scene, position, target) {
  if (!container || !scene) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'scene-reset';
  button.textContent = 'Reset view';
  button.setAttribute('aria-label', 'Reset 3D camera view');
  button.addEventListener('click', () => scene.moveCamera(position, target, 1));
  container.appendChild(button);
  return button;
}

function registerVisibility(scene, onFirstVisible) {
  let initialized = false;
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      scene.setVisible(entry.isIntersecting);
      if (entry.isIntersecting && !initialized && onFirstVisible) {
        initialized = true;
        onFirstVisible();
      }
    });
  }, { threshold: 0.08 });
  observer.observe(scene.container);
  return observer;
}

const scenes = {};
const visibilityObservers = [];

function initializeScene(containerId, options, onFirstVisible) {
  const container = document.getElementById(containerId);
  if (!container) return null;
  try {
    const scene = new ApexScene(container, options);
    visibilityObservers.push(registerVisibility(scene, onFirstVisible));
    return scene;
  } catch (error) {
    console.error(`Unable to initialize WebGL scene "${containerId}"`, error);
    container.classList.add('is-unavailable');
    const message = document.createElement('div');
    message.className = 'scene-loading';
    message.textContent = '3D unavailable · image fallback';
    container.appendChild(message);
    return null;
  }
}

function createTechPowertrain() {
  const group = new THREE.Group();
  const shell = new THREE.Mesh(
    new THREE.TorusGeometry(0.65, 0.16, 10, 32),
    new THREE.MeshStandardMaterial({ color: 0xff5722, metalness: 0.72, roughness: 0.24 })
  );
  shell.rotation.y = Math.PI / 2;
  group.add(shell);

  for (const x of [-1.05, 1.05]) {
    const motor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.48, 0.48, 0.7, 24),
      new THREE.MeshPhysicalMaterial({ color: 0xb6bbc2, metalness: 0.9, roughness: 0.16 })
    );
    motor.rotation.z = Math.PI / 2;
    motor.position.x = x;
    group.add(motor);
  }
  return group;
}

function createTechAero() {
  const group = new THREE.Group();
  const car = createFallbackCar();
  car.scale.setScalar(0.58);
  car.rotation.y = -0.25;
  group.add(car);
  for (let i = 0; i < 7; i++) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-3.5, -0.35 + i * 0.09, -1.1 + i * 0.28),
      new THREE.Vector3(-1.2, 0.15 + i * 0.05, -1.15 + i * 0.25),
      new THREE.Vector3(1.4, 0.05 + i * 0.04, -0.9 + i * 0.22),
      new THREE.Vector3(3.4, -0.15 + i * 0.08, -0.6 + i * 0.18)
    ]);
    const line = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 32, 0.012, 5, false),
      new THREE.MeshBasicMaterial({ color: i % 2 ? 0x92969D : 0xff5722, transparent: true, opacity: 0.7 })
    );
    group.add(line);
  }
  return group;
}

function createTechCockpit() {
  const group = new THREE.Group();
  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 1.15, 0.12),
    new THREE.MeshPhysicalMaterial({ color: 0x1A1C20, metalness: 0.65, roughness: 0.2 })
  );
  group.add(frame);

  const display = new THREE.Mesh(
    new THREE.PlaneGeometry(2.8, 0.76),
    new THREE.MeshStandardMaterial({ color: 0x1B354A, emissive: 0x2A536F, emissiveIntensity: 1.3 })
  );
  display.position.z = 0.07;
  group.add(display);
  return group;
}

function initialize() {
  scenes.hero = initializeScene('hero-3d', {
    modelPath: './assets/models/free_bmw_m3_e30.glb',
    cameraPosition: [5.2, 1.8, 6.5],
    target: [0, 0.05, 0],
    minDistance: 3.8,
    maxDistance: 12,
    floor: true,
    autoRotate: true
  });
  scenes.hero?.loadModel('./assets/models/free_bmw_m3_e30.glb', createFallbackCar);
  addResetControl(document.getElementById('hero-3d'), scenes.hero, [5.2, 1.8, 6.5], [0, 0.05, 0]);

  scenes.showcase = initializeScene('showcase-3d', {
    modelPath: './assets/models/free_bmw_m3_e30.glb',
    cameraPosition: [5.8, 1.6, 5.8],
    target: [0, 0.05, 0],
    minDistance: 3.4,
    maxDistance: 11
  });
  scenes.showcase?.loadModel('./assets/models/free_bmw_m3_e30.glb', createFallbackCar);
  addResetControl(document.getElementById('showcase-3d'), scenes.showcase, [5.8, 1.6, 5.8], [0, 0.05, 0]);

  scenes.config = initializeScene('config-3d', {
    modelPath: './assets/models/free_bmw_m3_e30.glb',
    cameraPosition: [5.8, 1.7, 5.8],
    target: [0, 0.05, 0],
    minDistance: 3.4,
    maxDistance: 11
  });
  scenes.config?.loadModel('./assets/models/free_bmw_m3_e30.glb', createFallbackCar).then(() => {
    scenes.config.setPaint(0x08090B);
  });
  addResetControl(document.getElementById('config-3d'), scenes.config, [5.8, 1.7, 5.8], [0, 0.05, 0]);

  scenes.cockpit = initializeScene('cockpit-model-3d', {
    cameraPosition: [3.8, 1.8, 4.2],
    target: [0, -0.18, 0],
    minDistance: 1.8,
    maxDistance: 9,
    minPolarAngle: 0.12,
    maxPolarAngle: Math.PI * 0.78,
    floor: false
  }, () => {
    scenes.cockpit.loadModel('./assets/models/2022_bmw_m440i_gran_coupe.glb', createInteriorFallback);
  });
  addResetControl(document.getElementById('cockpit-model-3d'), scenes.cockpit, [3.8, 1.8, 4.2], [0, -0.18, 0]);

  bindViewerControls();
  bindConfigurator();
  bindScrollTransitions();
}

function bindViewerControls() {
  const cameras = {
    front: [[0, 1.6, 7], [0, 0.05, 0]],
    side: [[7, 1.5, 0], [0, 0.05, 0]],
    rear: [[0, 1.6, -7], [0, 0.05, 0]],
    top: [[0.1, 8, 0.1], [0, 0.05, 0]]
  };
  document.querySelectorAll('.showcase-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      const key = tab.getAttribute('data-view');
      if (key === 'interior') {
        document.getElementById('interior')?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' });
        return;
      }
      if (cameras[key] && scenes.showcase) {
        scenes.showcase.moveCamera(cameras[key][0], cameras[key][1], 1.1);
      }
    });
  });
}

function bindConfigurator() {
  const paintColors = {
    obsidian: 0x08090B,
    silver: 0xC9CBD0,
    orange: 0xFF5722,
    titanium: 0x5E5E61
  };
  document.querySelectorAll('.color-swatch').forEach((swatch) => {
    swatch.addEventListener('click', () => {
      const color = paintColors[swatch.getAttribute('data-color')];
      if (color !== undefined && scenes.config) {
        scenes.config.setPaint(color);
      }
    });
  });

  document.querySelectorAll('.wheel-option').forEach((wheel) => {
    wheel.addEventListener('click', () => {
      const isAero = wheel.getAttribute('data-wheel') === 'Aero Sport';
      scenes.config?.group.traverse((object) => {
        if (!object.isMesh || !object.material) return;
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => {
          const name = `${object.name} ${material.name}`.toLowerCase();
          if (name.includes('rim') || object.geometry?.type === 'CylinderGeometry') {
            material.metalness = isAero ? 0.35 : 0.95;
            material.color.set(isAero ? 0x3A3D43 : 0xB5BBC2);
          }
        });
      });
    });
  });

  const cameraViews = {
    front: [[0, 1.6, 7], [0, 0.05, 0]],
    side: [[7, 1.5, 0], [0, 0.05, 0]],
    rear: [[0, 1.6, -7], [0, 0.05, 0]]
  };
  document.querySelectorAll('[data-config-view]').forEach((button) => {
    button.addEventListener('click', () => {
      const view = cameraViews[button.getAttribute('data-config-view')];
      if (view && scenes.config) scenes.config.moveCamera(view[0], view[1], 1);
    });
  });
  document.getElementById('reset-config-btn')?.addEventListener('click', () => {
    if (!scenes.config) return;
    scenes.config.moveCamera([5.8, 1.7, 5.8], [0, 0.05, 0], 1);
    document.querySelector('[data-color="obsidian"]')?.click();
    document.querySelector('[data-wheel="Performance Alloy"]')?.click();
  });
}

function bindScrollTransitions() {
  if (!window.gsap || !window.ScrollTrigger || reduceMotion) return;
  window.gsap.registerPlugin(window.ScrollTrigger);

  window.gsap.to('.reveal-section', {
    opacity: 1,
    y: 0,
    duration: 0.7,
    stagger: 0.08,
    ease: 'power2.out',
    scrollTrigger: {
      trigger: '.reveal-section',
      start: 'top 88%',
      once: true
    }
  });

  if (scenes.hero) {
    window.gsap.to(scenes.hero.camera.position, {
      z: 6.2,
      y: 1.8,
      scrollTrigger: {
        trigger: '#hero',
        start: 'top top',
        end: 'bottom top',
        scrub: 1.2
      }
    });
  }
}

initialize();

window.apex3D = scenes;
