import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MODELS, type ModelId } from '../scene/model-catalog';
import { frameModel, loadModel, planetGeometry } from '../scene/model-library';
import type { Lang } from '../i18n';

const MODEL_LOCALES: Record<Lang, string> = {
  en: 'en', zh: 'zh-CN', ja: 'ja-JP', ko: 'ko-KR',
  ru: 'ru-RU', es: 'es-ES', pt: 'pt-PT', fr: 'fr-FR',
};

const MODEL_UI: Record<Lang, string> = {
  en: 'WebGL context lost — waiting to restore…|Loading model…|Could not load this model. Choose another, or close and retry.|WebGL is unavailable on this device.|Named real-object reference · not a live configuration|Terrain and imagery reference · relief enhanced for visibility|Representative type · not an exact model of the tracked object|3D model gallery|Close|Model|Front|Top|Side|Reset view|Drag to rotate and scroll or pinch to zoom. Dimensions are mesh bounds (X × Y × Z); each model is individually fitted to the viewport.|Model bounds|Deep-space spacecraft · procedural metric model from public dimensions',
  zh: 'WebGL 上下文已丢失，等待恢复…|正在加载模型…|模型加载失败。可切换到其他模型，或关闭后重试。|此设备无法开启 WebGL。|具名实物参考 · 非实时构型|地形与影像参考 · 浮雕为便于看清而增强|类别示意 · 并非所选轨道对象的精确模型|3D 模型图鉴|关闭|选择模型|正面|顶面|侧面|重置视角|拖动旋转，滚轮或双指缩放。尺寸是网格外包尺寸（X × Y × Z）；每个模型单独缩放至视窗，不用屏幕大小比较实物尺寸。|模型外包尺寸|深空探测器 · 依据公开尺寸程序化生成的公制参考模型',
  ja: 'WebGL コンテキストが失われました。復旧を待っています…|モデルを読み込み中…|モデルを読み込めませんでした。別のモデルを選ぶか、閉じて再試行してください。|この端末では WebGL を利用できません。|実在機体の参考モデル · リアルタイム構成ではありません|地形と画像の参考モデル · 見やすさのため起伏を強調|代表形状 · 追跡対象そのものの正確なモデルではありません|3D モデル図鑑|閉じる|モデル|正面|上面|側面|視点リセット|ドラッグで回転、ホイールまたはピンチで拡大縮小します。寸法はメッシュ境界（X × Y × Z）で、各モデルは個別に枠へ合わせています。|モデル外形寸法|深宇宙探査機 · 公開寸法から手続的に生成した参考モデル',
  ko: 'WebGL 컨텍스트가 손실되었습니다. 복구 대기 중…|모델 불러오는 중…|이 모델을 불러올 수 없습니다. 다른 모델을 선택하거나 닫고 다시 시도하세요.|이 기기에서는 WebGL을 사용할 수 없습니다.|실제 기체 참고 모델 · 실시간 구성 아님|지형 및 영상 참고 모델 · 가시성을 위해 기복 강조|유형 대표 모델 · 추적 대상의 정확한 모델은 아님|3D 모델 도감|닫기|모델|정면|위쪽|측면|시점 초기화|드래그하여 회전하고 스크롤 또는 핀치로 확대/축소하세요. 치수는 메시 경계(X × Y × Z)이며 각 모델은 개별적으로 화면에 맞춰집니다.|모델 외곽 치수|심우주 탐사선 · 공개 치수 기반 절차적 생성 참고 모델',
  ru: 'Контекст WebGL потерян — ожидание восстановления…|Загрузка модели…|Не удалось загрузить модель. Выберите другую или закройте и повторите.|WebGL недоступен на этом устройстве.|Справочная модель реального объекта · не текущая конфигурация|Рельеф и снимки · масштаб высот усилен для наглядности|Типовая схема · не точная модель отслеживаемого объекта|Галерея 3D-моделей|Закрыть|Модель|Спереди|Сверху|Сбоку|Сброс вида|Перетаскивайте для вращения, прокручивайте или сводите пальцы для масштаба. Размеры — габариты сетки (X × Y × Z); каждая модель масштабирована отдельно.|Габариты модели|Дальний космос · процедурная метрическая модель по открытым размерам',
  es: 'Contexto WebGL perdido — esperando recuperación…|Cargando modelo…|No se pudo cargar este modelo. Elige otro o cierra y reintenta.|WebGL no está disponible en este dispositivo.|Referencia real con nombre · no es configuración en vivo|Referencia de terreno e imagen · relieve realzado para claridad|Tipo representativo · no es el modelo exacto del objeto|Galería de modelos 3D|Cerrar|Modelo|Frente|Superior|Lateral|Restablecer vista|Arrastra para girar y usa rueda o pellizco para acercar. Las dimensiones son límites de malla (X × Y × Z); cada modelo se ajusta por separado.|Límites del modelo|Sonda de espacio profundo · modelo métrico procedural según dimensiones públicas',
  pt: 'Contexto WebGL perdido — aguardando restauração…|Carregando modelo…|Não foi possível carregar este modelo. Escolha outro ou feche e tente de novo.|WebGL indisponível neste dispositivo.|Referência real nomeada · não é configuração ao vivo|Referência de terreno e imagem · relevo realçado para visibilidade|Tipo representativo · não é o modelo exato do objeto|Galeria de modelos 3D|Fechar|Modelo|Frente|Topo|Lado|Redefinir vista|Arraste para girar e role ou faça pinça para aproximar. As dimensões são limites da malha (X × Y × Z); cada modelo é ajustado separadamente.|Limites do modelo|Sonda de espaço profundo · modelo métrico procedural por dimensões públicas',
  fr: 'Contexte WebGL perdu — en attente de restauration…|Chargement du modèle…|Impossible de charger ce modèle. Choisissez-en un autre ou fermez et réessayez.|WebGL est indisponible sur cet appareil.|Référence réelle nommée · pas une configuration en direct|Référence terrain et imagerie · relief accentué pour la lisibilité|Type représentatif · pas un modèle exact de l’objet suivi|Galerie de modèles 3D|Fermer|Modèle|Face|Dessus|Côté|Réinitialiser la vue|Faites glisser pour tourner et zoomez à la molette ou au pincement. Les dimensions sont celles du maillage (X × Y × Z) ; chaque modèle est cadré séparément.|Dimensions du modèle|Sonde spatiale lointaine · modèle métrique procédural d’après dimensions publiques',
};

const MODEL_NAMES: Record<Lang, string> = {
  en: 'International Space Station|Tiangong|Hubble Space Telescope|Earth|Moon|Starlink · V2 Mini example|Navigation satellite|Communications satellite|Weather satellite|Earth observation satellite|Inactive civil upper stage|3U CubeSat example|Data relay satellite|James Webb Space Telescope|Voyager 1',
  zh: '国际空间站|中国空间站 · 天宫|哈勃空间望远镜|地球|月球|星链 · V2 Mini 示例|导航卫星|通信卫星|气象卫星|对地观测卫星|退役民用上面级|3U 立方星示例|数据中继卫星|詹姆斯·韦布空间望远镜|旅行者 1 号',
  ja: '国際宇宙ステーション|中国宇宙ステーション · 天宮|ハッブル宇宙望遠鏡|地球|月|Starlink · V2 Mini 例|測位衛星|通信衛星|気象衛星|地球観測衛星|退役民間上段ロケット|3U キューブサット例|データ中継衛星|ジェイムズ・ウェッブ宇宙望遠鏡|ボイジャー 1 号',
  ko: '국제우주정거장|중국 우주정거장 · 톈궁|허블 우주망원경|지구|달|Starlink · V2 Mini 예시|항법 위성|통신 위성|기상 위성|지구관측 위성|퇴역 민간 상단 로켓|3U 큐브위성 예시|데이터 중계 위성|제임스 웹 우주망원경|보이저 1호',
  ru: 'Международная космическая станция|Тяньгун|Космический телескоп Хаббл|Земля|Луна|Starlink · пример V2 Mini|Навигационный спутник|Спутник связи|Метеоспутник|Спутник ДЗЗ|Отработавшая гражданская ступень|Пример кубсата 3U|Спутник-ретранслятор|Космический телескоп Джеймс Уэбб|Вояджер-1',
  es: 'Estación Espacial Internacional|Tiangong|Telescopio espacial Hubble|Tierra|Luna|Starlink · ejemplo V2 Mini|Satélite de navegación|Satélite de comunicaciones|Satélite meteorológico|Satélite de observación|Etapa superior civil inactiva|Ejemplo CubeSat 3U|Satélite de retransmisión|Telescopio espacial James Webb|Voyager 1',
  pt: 'Estação Espacial Internacional|Tiangong|Telescópio Espacial Hubble|Terra|Lua|Starlink · exemplo V2 Mini|Satélite de navegação|Satélite de comunicações|Satélite meteorológico|Satélite de observação|Estágio superior civil inativo|Exemplo CubeSat 3U|Satélite de retransmissão|Telescópio Espacial James Webb|Voyager 1',
  fr: 'Station spatiale internationale|Tiangong|Télescope spatial Hubble|Terre|Lune|Starlink · exemple V2 Mini|Satellite de navigation|Satellite de télécommunications|Satellite météo|Satellite d’observation|Étage supérieur civil inactif|Exemple CubeSat 3U|Satellite relais|Télescope spatial James-Webb|Voyager 1',
};

export function modelViewerLabels(lang: string) {
  const key = (lang in MODEL_UI ? lang : 'en') as Lang;
  const p = MODEL_UI[key].split('|');
  const n = MODEL_NAMES[key].split('|');
  const names: Record<ModelId, string> = {
    iss: n[0], tiangong: n[1], hubble: n[2], earth: n[3], moon: n[4],
    starlink: n[5], navsat: n[6], comsat: n[7], weather: n[8], eo: n[9],
    rocket: n[10], cubesat: n[11], relay: n[12], jwst: n[13], voyager1: n[14],
  };
  return {
    locale: MODEL_LOCALES[key],
    lost: p[0], loading: p[1], loadFailed: p[2], noWebgl: p[3],
    ref: p[4], planet: p[5], rep: p[6], title: p[7],
    close: p[8], selectLabel: p[9], front: p[10], top: p[11],
    side: p[12], reset: p[13], help: p[14], bounds: p[15], deepSpace: p[16],
    names,
  };
}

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
  const labels = () => modelViewerLabels(language());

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
    const s = labels();
    status.textContent = statusKey === 'lost' ? s.lost
      : statusKey === 'loading' ? s.loading
      : statusKey === 'load-failed' ? s.loadFailed
      : statusKey === 'no-webgl' ? s.noWebgl
      : '';
  }

  function paintDetails(model: (typeof MODELS)[number]) {
    const s = labels();
    details.textContent = model.kind === 'reference' ? s.ref
      : model.kind === 'planet' ? s.planet
      : model.kind === 'deep-space' ? s.deepSpace : s.rep;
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
    const format = new Intl.NumberFormat(labels().locale, { maximumFractionDigits: inKm ? 0 : 2 });
    return [x, y, z].map((n) => format.format(inKm ? n / 1000 : n)).join(' × ') + ` ${unit}`;
  }

  function translate() {
    const s = labels();
    const current = chooser.value;
    trigger.textContent = s.title;
    title.textContent = trigger.textContent;
    get('close').setAttribute('aria-label', s.close);
    get('select-label').textContent = s.selectLabel;
    get('front').textContent = s.front;
    get('top').textContent = s.top;
    get('side').textContent = s.side;
    get('reset').textContent = s.reset;
    get('help').textContent = s.help;
    chooser.replaceChildren(...MODELS.map((record) => {
      const option = document.createElement('option');
      option.value = record.id;
      option.textContent = s.names[record.id];
      return option;
    }));
    if (current) chooser.value = current;
    if (dialog.open) {
      if (shownModel) paintDetails(shownModel);
      if (shown && shownModel && shownSize) {
        dims.textContent = `${s.bounds}: ${formatDimensions(shownSize, shownModel.metresPerUnit)}`;
        renderer?.domElement.setAttribute('aria-label', s.names[shownModel.id]);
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
      const s = labels();
      dims.textContent = `${s.bounds}: ${formatDimensions(size, model.metresPerUnit)}`;
      renderer?.domElement.setAttribute('aria-label', s.names[model.id]);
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
    if (document.activeElement === trigger) trigger.scrollIntoView({ block: 'nearest' });
  });
  for (const name of ['front', 'top', 'side', 'reset']) get(name).addEventListener('click', () => setView(name));
  translate();
  return { translate, isOpen: () => dialog.open };
}
