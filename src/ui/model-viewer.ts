import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { frameModel, loadModel, MODELS, planetGeometry, type ModelId } from '../scene/model-library';
import type { Lang } from '../i18n';

export function mountModelViewer({ language, selected }: { language: () => Lang; selected: () => ModelId }) {
  const get = <T extends HTMLElement>(id: string) => document.getElementById(`models-${id}`) as T;
  const trigger = get<HTMLButtonElement>('open');
  const dialog = get<HTMLDialogElement>('dialog');
  const chooser = get<HTMLSelectElement>('select');
  const viewport = get('viewport');
  const status = get('status');
  const title = get('title');
  const dims = get('dimensions');
  const details = get('details');
  const controlsGroup = get('controls');
  const textures = new THREE.TextureLoader();
  const planetTextures = new Map<string, Promise<THREE.Texture>>();
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1, 0.03, 30);
  let renderer: THREE.WebGLRenderer | null = null;
  let controls: OrbitControls | null = null;
  let environment: THREE.WebGLRenderTarget | null = null;
  let shown: THREE.Group | null = null;
  let shownModel: (typeof MODELS)[number] | null = null;
  let shownSize: THREE.Vector3 | null = null;
  let statusKey: 'lost' | 'loading' | 'load-failed' | 'no-webgl' | null = null;
  let planetMesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> | null = null;
  let serial = 0;
  const t = (zh: string, en: string) => language() === 'zh' ? zh : en;

  function render() {
    if (dialog.open && shown) renderer?.render(scene, camera);
  }

  function onContextLost(event: Event) {
    if (!dialog.open || event.target !== renderer?.domElement) return;
    controlsGroup.hidden = true;
    statusKey = 'lost';
    paintStatus();
  }

  function onContextRestored(event: Event) {
    if (!dialog.open || event.target !== renderer?.domElement) return;
    if (shown) {
      statusKey = null;
      paintStatus();
      controlsGroup.hidden = false;
      render();
    }
  }

  function paintStatus() {
    status.textContent = statusKey === 'lost' ? t('WebGL 上下文已丢失，等待恢复…', 'WebGL context lost — waiting to restore…')
      : statusKey === 'loading' ? t('正在加载模型…', 'Loading model…')
      : statusKey === 'load-failed' ? t('模型加载失败。可切换到其他模型，或关闭后重试。', 'Could not load this model. Choose another, or close and retry.')
      : statusKey === 'no-webgl' ? t('此设备无法开启 WebGL。', 'WebGL is unavailable on this device.')
      : '';
  }

  function paintDetails(model: (typeof MODELS)[number]) {
    details.textContent = model.kind === 'reference'
      ? t('具名实物参考 · 非实时构型', 'Named real-object reference · not a live configuration')
      : model.kind === 'planet'
        ? t('地形与影像参考 · 浮雕为便于看清而增强', 'Terrain and imagery reference · relief enhanced for visibility')
        : t('类别示意 · 并非所选轨道对象的精确模型', 'Representative type · not an exact model of the tracked object');
  }

  function resize() {
    if (!renderer || !dialog.open) return;
    const { clientWidth: w, clientHeight: h } = viewport;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    render();
  }

  function setView(view = 'oblique') {
    if (!controls) return;
    const portrait = Math.min(1, Math.max(.55, camera.aspect));
    controls.target.set(0, 0, 0);
    if (view === 'front') camera.position.set(0, 0, 3.75 / portrait);
    else if (view === 'top') camera.position.set(0, 3.75 / portrait, .002);
    else if (view === 'side') camera.position.set(3.75 / portrait, 0, 0);
    else camera.position.set(1.5 / portrait, 1.55 / portrait, 3.2 / portrait);
    controls.update();
    render();
  }

  function ensureRenderer() {
    if (renderer) return;
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.debug.checkShaderErrors = Boolean(import.meta.env?.DEV);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    viewport.append(renderer.domElement);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    environment = pmrem.fromScene(room, .04);
    scene.environment = environment.texture;
    scene.environmentIntensity = .85;
    room.dispose();
    pmrem.dispose();
    renderer.domElement.setAttribute('role', 'img');
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    controls.minDistance = 1.45;
    controls.maxDistance = 10;
    controls.addEventListener('change', render);
    resize();
  }

  const key = new THREE.DirectionalLight(0xfff4df, 2.7);
  key.position.set(4, 6, 4);
  const fill = new THREE.DirectionalLight(0xa8d6ff, 1.2);
  fill.position.set(-5, 3, -3);
  scene.add(key, fill, new THREE.HemisphereLight(0xd7ecff, 0x263246, 1.1));

  function discard() {
    if (shown) scene.remove(shown);
    shown = null;
    shownSize = null;
    if (planetMesh) {
      planetMesh.material.dispose();
      planetMesh.geometry.dispose();
      planetMesh = null;
    }
    renderer?.clear();
  }

  function formatDimensions(size: THREE.Vector3, metresPerUnit: number) {
    const [x, y, z] = size.toArray().map((n) => n * metresPerUnit);
    const inKm = Math.max(x, y, z) >= 1000;
    const unit = inKm ? 'km' : 'm';
    const format = new Intl.NumberFormat(t('zh-CN','en'), { maximumFractionDigits: inKm ? 0 : 2 });
    return [x, y, z].map((n) => format.format(inKm ? n / 1000 : n)).join(' × ') + ` ${unit}`;
  }

  function translate() {
    const current = chooser.value;
    trigger.textContent = t('3D 模型图鉴', '3D model gallery');
    title.textContent = trigger.textContent;
    get('close').setAttribute('aria-label', t('关闭', 'Close'));
    get('select-label').textContent = t('选择模型', 'Model');
    get('front').textContent = t('正面', 'Front');
    get('top').textContent = t('顶面', 'Top');
    get('side').textContent = t('侧面', 'Side');
    get('reset').textContent = t('重置视角', 'Reset view');
    get('help').textContent = t(
      '拖动旋转，滚轮或双指缩放。尺寸是网格外包尺寸（X × Y × Z）；每个模型单独缩放至视窗，不用屏幕大小比较实物尺寸。',
      'Drag to rotate and scroll or pinch to zoom. Dimensions are mesh bounds (X × Y × Z); each model is individually fitted to the viewport.',
    );
    chooser.replaceChildren(...MODELS.map((record) => {
      const option = document.createElement('option');
      option.value = record.id;
      option.textContent = t(record.zh, record.en);
      return option;
    }));
    if (current) chooser.value = current;
    if (dialog.open) {
      if (shownModel) paintDetails(shownModel);
      if (shown && shownModel && shownSize) {
        dims.textContent = `${t('模型外包尺寸', 'Model bounds')}: ${formatDimensions(shownSize, shownModel.metresPerUnit)}`;
        renderer?.domElement.setAttribute('aria-label', t(shownModel.zh, shownModel.en));
      }
      paintStatus();
    }
  }

  async function show() {
    const model = MODELS.find((entry) => entry.id === chooser.value);
    if (!model) return;
    const ticket = ++serial;
    discard();
    shownModel = model;
    dims.textContent = '';
    controlsGroup.hidden = true;
    statusKey = 'loading';
    paintStatus();
    paintDetails(model);
    try {
      ensureRenderer();
      const raw = await loadModel(model.id);
      if (ticket !== serial || !dialog.open) return;
      let object: THREE.Object3D = raw;
      if (model.kind === 'planet') {
        const path = model.id === 'earth' ? '/textures/earth-day.jpg' : '/textures/moon-nasa.jpg';
        let texture = planetTextures.get(path);
        if (!texture) {
          texture = textures.loadAsync(path).then((tex) => {
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.anisotropy = renderer?.capabilities.getMaxAnisotropy() ?? 1;
            return tex;
          }).catch((error) => { planetTextures.delete(path); throw error; });
          planetTextures.set(path, texture);
        }
        const map = await texture.catch(() => null);
        if (ticket !== serial || !dialog.open) return;
        const geometry = planetGeometry(raw);
        const material = new THREE.MeshStandardMaterial({ map, vertexColors: !map && geometry.hasAttribute('color'), roughness: .92 });
        planetMesh = new THREE.Mesh(geometry, material);
        object = planetMesh;
      }
      const { wrapper, size } = frameModel(object, 1.65);
      shown = wrapper;
      shownSize = size.clone();
      scene.add(shown);
      statusKey = null;
      paintStatus();
      dims.textContent = `${t('模型外包尺寸', 'Model bounds')}: ${formatDimensions(size, model.metresPerUnit)}`;
      renderer?.domElement.setAttribute('aria-label', t(model.zh, model.en));
      controlsGroup.hidden = false;
      resize();
      setView();
    } catch {
      if (ticket !== serial || !dialog.open) return;
      discard();
      statusKey = renderer ? 'load-failed' : 'no-webgl';
      paintStatus();
    }
  }

  const observer = new ResizeObserver(resize);
  trigger.addEventListener('click', () => {
    if (dialog.open) return;
    translate();
    chooser.value = selected();
    trigger.focus({ preventScroll: true });
    dialog.showModal();
    observer.observe(viewport);
    void show();
  });
  chooser.addEventListener('change', () => void show());
  get('close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    serial += 1;
    observer.disconnect();
    discard();
    controls?.dispose();
    controls = null;
    environment?.dispose();
    environment = null;
    scene.environment = null;
    const canvas = renderer?.domElement;
    canvas?.removeEventListener('webglcontextlost', onContextLost);
    canvas?.removeEventListener('webglcontextrestored', onContextRestored);
    renderer?.dispose();
    renderer?.forceContextLoss();
    canvas?.remove();
    renderer = null;
    const active = document.activeElement;
    if (active === document.body || dialog.contains(active)) trigger.focus();
  });
  for (const name of ['front', 'top', 'side', 'reset']) get(name).addEventListener('click', () => setView(name));
  translate();
  return { translate, isOpen: () => dialog.open };
}
