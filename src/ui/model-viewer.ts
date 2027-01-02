import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { MODELS, type ModelId } from '../scene/model-catalog';
import { frameModel, loadModel, planetGeometry } from '../scene/model-library';
import type { Lang } from '../i18n';

const MODEL_LOCALES: Record<Lang, string> = {
  en: 'en', zh: 'zh-CN', ja: 'ja-JP', ko: 'ko-KR',
  ru: 'ru-RU', es: 'es-ES', pt: 'pt-PT', fr: 'fr-FR',
};

const MODEL_UI: Record<Lang, string> = {
  en: 'WebGL context lost — waiting to restore…|Loading model…|Could not load this model. Choose another, or close and retry.|WebGL is unavailable on this device.|Named real-object reference · not a live configuration|Terrain and imagery reference · relief enhanced for visibility|Representative type · not an exact model of the tracked object|3D model gallery|Close|Model|Front|Top|Side|Reset view|Drag to rotate and scroll or pinch to zoom. Dimensions are mesh bounds (X × Y × Z); each model is individually fitted to the viewport.|Model bounds|Deep-space & planetary spacecraft · NASA 3D Resources public-domain 1:1 metric model|Close-up',
  zh: 'WebGL 上下文已丢失，等待恢复…|正在加载模型…|模型加载失败。可切换到其他模型，或关闭后重试。|此设备无法开启 WebGL。|具名实物参考 · 非实时构型|地形与影像参考 · 浮雕为便于看清而增强|类别示意 · 并非所选轨道对象的精确模型|3D 模型图鉴|关闭|选择模型|正面|顶面|侧面|重置视角|拖动旋转，滚轮或双指缩放。尺寸是网格外包尺寸（X × Y × Z）；每个模型单独缩放至视窗，不用屏幕大小比较实物尺寸。|模型外包尺寸|深空与行星探测器 · NASA 3D Resources 公有领域 1:1 公制模型|特写',
  ja: 'WebGL コンテキストが失われました。復旧を待っています…|モデルを読み込み中…|モデルを読み込めませんでした。別のモデルを選ぶか、閉じて再試行してください。|この端末では WebGL を利用できません。|実在機体の参考モデル · リアルタイム構成ではありません|地形と画像の参考モデル · 見やすさのため起伏を強調|代表形状 · 追跡対象そのものの正確なモデルではありません|3D モデル図鑑|閉じる|モデル|正面|上面|側面|視点リセット|ドラッグで回転、ホイールまたはピンチで拡大縮小します。寸法はメッシュ境界（X × Y × Z）で、各モデルは個別に枠へ合わせています。|モデル外形寸法|深宇宙・惑星探査機 · NASA 3D Resources パブリックドメイン 1:1 モデル|クローズアップ',
  ko: 'WebGL 컨텍스트가 손실되었습니다. 복구 대기 중…|모델 불러오는 중…|이 모델을 불러올 수 없습니다. 다른 모델을 선택하거나 닫고 다시 시도하세요.|이 기기에서는 WebGL을 사용할 수 없습니다.|실제 기체 참고 모델 · 실시간 구성 아님|지형 및 영상 참고 모델 · 가시성을 위해 기복 강조|유형 대표 모델 · 추적 대상의 정확한 모델은 아님|3D 모델 도감|닫기|모델|정면|위쪽|측면|시점 초기화|드래그하여 회전하고 스크롤 또는 핀치로 확대/축소하세요. 치수는 메시 경계(X × Y × Z)이며 각 모델은 개별적으로 화면에 맞춰집니다.|모델 외곽 치수|심우주·행성 탐사선 · NASA 3D Resources 퍼블릭 도메인 1:1 모델|확대 보기',
  ru: 'Контекст WebGL потерян — ожидание восстановления…|Загрузка модели…|Не удалось загрузить модель. Выберите другую или закройте и повторите.|WebGL недоступен на этом устройстве.|Справочная модель реального объекта · не текущая конфигурация|Рельеф и снимки · масштаб высот усилен для наглядности|Типовая схема · не точная модель отслеживаемого объекта|Галерея 3D-моделей|Закрыть|Модель|Спереди|Сверху|Сбоку|Сброс вида|Перетаскивайте для вращения, прокручивайте или сводите пальцы для масштаба. Размеры — габариты сетки (X × Y × Z); каждая модель масштабирована отдельно.|Габариты модели|Дальний космос и планеты · общественная 3D-модель NASA 3D Resources (1:1)|Крупный план',
  es: 'Contexto WebGL perdido — esperando recuperación…|Cargando modelo…|No se pudo cargar este modelo. Elige otro o cierra y reintenta.|WebGL no está disponible en este dispositivo.|Referencia real con nombre · no es configuración en vivo|Referencia de terreno e imagen · relieve realzado para claridad|Tipo representativo · no es el modelo exacto del objeto|Galería de modelos 3D|Cerrar|Modelo|Frente|Superior|Lateral|Restablecer vista|Arrastra para girar y usa rueda o pellizco para acercar. Las dimensiones son límites de malla (X × Y × Z); cada modelo se ajusta por separado.|Límites del modelo|Sonda espacial y planetaria · modelo métrico 1:1 de NASA 3D Resources|Primer plano',
  pt: 'Contexto WebGL perdido — aguardando restauração…|Carregando modelo…|Não foi possível carregar este modelo. Escolha outro ou feche e tente de novo.|WebGL indisponível neste dispositivo.|Referência real nomeada · não é configuração ao vivo|Referência de terreno e imagem · relevo realçado para visibilidade|Tipo representativo · não é o modelo exacto do objeto|Galeria de modelos 3D|Fechar|Modelo|Frente|Topo|Lado|Redefinir vista|Arraste para girar e role ou faça pinça para aproximar. As dimensões são limites da malha (X × Y × Z); cada modelo é ajustado separadamente.|Limites da malha|Sonda espacial e planetaria · modelo métrico 1:1 de NASA 3D Resources|Detalhe',
  fr: 'Contexte WebGL perdu — en attente de restauration…|Chargement du modèle…|Impossible de charger ce modèle. Choisissez-en un autre ou fermez et réessayez.|WebGL est indisponible sur cet appareil.|Référence réelle nommée · pas une configuration en direct|Référence terrain et imagerie · relief accentué pour la lisibilité|Type représentatif · pas un modèle exact de l’objet suivi|Galerie de modèles 3D|Fermer|Modèle|Face|Dessus|Côté|Réinitialiser la vue|Faites glisser pour tourner et zoomez à la molette ou au pincement. Les dimensions sont celles du maillage (X × Y × Z) ; chaque modèle est cadré séparément.|Dimensions du modèle|Sonde spatiale et planétaire · modèle métrique 1:1 NASA 3D Resources|Gros plan',
};

const MODEL_NAMES: Record<Lang, string> = {
  en: 'International Space Station|Tiangong|Hubble Space Telescope|Earth|Moon|Starlink · V2 Mini example|Navigation satellite|Communications satellite|Weather satellite|Earth observation satellite|Inactive civil upper stage|3U CubeSat example|Data relay satellite|James Webb Space Telescope|Voyager 1|Cassini-Huygens|Parker Solar Probe|Juno|OSIRIS-REx|Perseverance Mars Rover|Ingenuity Mars Helicopter|Rosetta (Comet 67P)|InSight Mars Lander|Chandra X-ray Observatory|Dawn (Vesta & Ceres)|MESSENGER (Mercury)|Magellan (Venus)|Pioneer 10|Kepler Space Telescope',
  zh: '国际空间站|中国空间站 · 天宫|哈勃空间望远镜|地球|月球|星链 · V2 Mini 示例|导航卫星|通信卫星|气象卫星|对地观测卫星|退役民用上面级|3U 立方星示例|数据中继卫星|詹姆斯·韦布空间望远镜|旅行者 1 号|卡西尼-惠更斯号|帕克太阳探测器|朱诺号|奥西里斯-雷克斯号|毅力号火星车|机智号火星直升机|罗塞塔号（67P 彗星）|洞察号火星着陆器|钱德拉 X 射线天文台|黎明号（灶神星与谷神星）|信使号（水星探测器）|麦哲伦号（金星探测器）|先驱者 10 号|开普勒太空望远镜',
  ja: '国際宇宙ステーション|中国宇宙ステーション · 天宮|ハッブル宇宙望遠鏡|地球|月|Starlink · V2 Mini 例|測位衛星|通信衛星|気象衛星|地球観測衛星|退役民間上段ロケット|3U キューブサット例|データ中継衛星|ジェイムズ・ウェッブ宇宙望遠鏡|ボイジャー 1 号|カッシーニ・ホイヘンス|パーカー・ソーラー・プローブ|ジュノー|オシリス・レックス|パーサヴィアランス火星探査車|インジェニュイティ火星ヘリコプター|ロゼッタ（67P 彗星）|インサイト火星着陸機|チャンドラ X 線観測衛星|ドーン（ベスタ・ケレス）|メッセンジャー（水星探査機）|マゼラン（金星探査機）|パイオニア 10 号|ケプラー宇宙望遠鏡',
  ko: '국제우주정거장|중국 우주정거장 · 톈궁|허블 우주망원경|지구|달|Starlink · V2 Mini 예시|항법 위성|통신 위성|기상 위성|지구관측 위성|퇴역 민간 상단 로켓|3U 큐브위성 예시|데이터 중계 위성|제임스 웹 우주망원경|보이저 1호|카시니-하위헌스|파커 태양 탐사선|주노|오시리스-렉스|퍼서비어런스 화성 로버|인저뉴어티 화성 헬리콥터|로제타 (67P 혜성)|인사이트 화성 착륙선|찬드라 X선 망원경|돈 (베스타·세레스)|메신저 (수성 탐사선)|마젤란 (금성 탐사선)|파이오니어 10호|케플러 우주망원경',
  ru: 'Международная космическая станция|Тяньгун|Космический телескоп Хаббл|Земля|Луна|Starlink · пример V2 Mini|Навигационный спутник|Спутник связи|Метеоспутник|Спутник ДЗЗ|Отработавшая гражданская ступень|Пример кубсата 3U|Спутник-ретранслятор|Космический телескоп Джеймс Уэбб|Вояджер-1|Кассини–Гюйгенс|Паркер (солнечный зонд)|Юнона|Осирис-Рекс|Марсоход Персеверанс|Вертолёт Индженьюити|Розетта (комета 67P)|Посадочный модуль InSight|Обсерватория Чандра|Dawn (Веста и Церера)|MESSENGER (Меркурий)|Магеллан (Венера)|Пионер-10|Космический телескоп Кеплер',
  es: 'Estación Espacial Internacional|Tiangong|Telescopio espacial Hubble|Tierra|Luna|Starlink · ejemplo V2 Mini|Satélite de navegación|Satélite de comunicaciones|Satélite meteorológico|Satélite de observación|Etapa superior civil inactiva|Ejemplo CubeSat 3U|Satélite de retransmisión|Telescopio espacial James Webb|Voyager 1|Cassini-Huygens|Sonda solar Parker|Juno|OSIRIS-REx|Rover Perseverance (Marte)|Helicóptero Ingenuity (Marte)|Rosetta (cometa 67P)|Módulo de aterrizaje InSight|Observatorio Chandra|Dawn (Vesta y Ceres)|MESSENGER (Mercurio)|Magallanes (Venus)|Pioneer 10|Telescopio espacial Kepler',
  pt: 'Estação Espacial Internacional|Tiangong|Telescópio Espacial Hubble|Terra|Lua|Starlink · exemplo V2 Mini|Satélite de navegação|Satélite de comunicações|Satélite meteorológico|Satélite de observação|Estágio superior civil inativo|Exemplo CubeSat 3U|Satélite de retransmissão|Telescópio Espacial James Webb|Voyager 1|Cassini-Huygens|Sonda Solar Parker|Juno|OSIRIS-REx|Rover Perseverance (Marte)|Helicóptero Ingenuity (Marte)|Rosetta (cometa 67P)|Sonda InSight (Marte)|Observatório Chandra|Dawn (Vesta e Ceres)|MESSENGER (Mercúrio)|Magalhães (Vênus)|Pioneer 10|Telescópio Espacial Kepler',
  fr: 'Station spatiale internationale|Tiangong|Télescope spatial Hubble|Terre|Lune|Starlink · exemple V2 Mini|Satellite de navigation|Satellite de télécommunications|Satellite météo|Satellite d’observation|Étage supérieur civil inactif|Exemple CubeSat 3U|Satellite relais|Télescope spatial James-Webb|Voyager 1|Cassini-Huygens|Sonde solaire Parker|Juno|OSIRIS-REx|Rover Perseverance (Mars)|Hélicoptère Ingenuity (Mars)|Rosetta (comète 67P)|Atterrisseur InSight (Mars)|Observatoire Chandra|Dawn (Vesta et Cérès)|MESSENGER (Mercure)|Magellan (Vénus)|Pioneer 10|Télescope spatial Kepler',
};

const COMET_67P_LINK: Record<Lang, string> = {
  en: 'View Comet 67P ↗',
  zh: '查看 67P 彗星 ↗',
  ja: '67P 彗星を見る ↗',
  ko: '67P 혜성 보기 ↗',
  ru: 'Открыть комету 67P ↗',
  es: 'Ver cometa 67P ↗',
  pt: 'Ver cometa 67P ↗',
  fr: 'Voir comète 67P ↗',
};

type TargetBody = 'comet67p' | 'mercury' | 'venus' | 'mars' | 'ceres' | 'vesta' | 'sgra';
const MODEL_BODY_TARGETS: Partial<Record<ModelId, TargetBody>> = {
  rosetta: 'comet67p',
  messenger: 'mercury',
  magellan: 'venus',
  perseverance: 'mars',
  ingenuity: 'mars',
  insight: 'mars',
  dawn: 'ceres',
  chandra: 'sgra',
};
const MODEL_SECONDARY_TARGETS: Partial<Record<ModelId, TargetBody>> = {
  dawn: 'vesta',
};
const MODEL_BODY_LABELS: Record<Exclude<TargetBody, 'comet67p'>, Record<Lang, string>> = {
  mercury: {
    en: 'View Mercury ↗', zh: '查看水星 ↗', ja: '水星を見る ↗', ko: '수성 보기 ↗',
    ru: 'Открыть Меркурий ↗', es: 'Ver Mercurio ↗', pt: 'Ver Mercúrio ↗', fr: 'Voir Mercure ↗',
  },
  venus: {
    en: 'View Venus ↗', zh: '查看金星 ↗', ja: '金星を見る ↗', ko: '금성 보기 ↗',
    ru: 'Открыть Венеру ↗', es: 'Ver Venus ↗', pt: 'Ver Vênus ↗', fr: 'Voir Vénus ↗',
  },
  mars: {
    en: 'View Mars ↗', zh: '查看火星 ↗', ja: '火星を見る ↗', ko: '화성 보기 ↗',
    ru: 'Открыть Марс ↗', es: 'Ver Marte ↗', pt: 'Ver Marte ↗', fr: 'Voir Mars ↗',
  },
  ceres: {
    en: 'View Ceres ↗', zh: '查看谷神星 ↗', ja: 'ケレスを見る ↗', ko: '세레스 보기 ↗',
    ru: 'Открыть Цереру ↗', es: 'Ver Ceres ↗', pt: 'Ver Ceres ↗', fr: 'Voir Cérès ↗',
  },
  vesta: {
    en: 'View Vesta ↗', zh: '查看灶神星 ↗', ja: 'ベスタを見る ↗', ko: '베스타 보기 ↗',
    ru: 'Открыть Весту ↗', es: 'Ver Vesta ↗', pt: 'Ver Vesta ↗', fr: 'Voir Vesta ↗',
  },
  sgra: {
    en: 'View Sgr A* ↗', zh: '查看银心 Sgr A* ↗', ja: 'いて座 A* を見る ↗', ko: '궁수자리 A* 보기 ↗',
    ru: 'Открыть Sgr A* ↗', es: 'Ver Sgr A* ↗', pt: 'Ver Sgr A* ↗', fr: 'Voir Sgr A* ↗',
  },
};
function bodyLinkLabel(body: TargetBody, lang: Lang) {
  return body === 'comet67p' ? (COMET_67P_LINK[lang] ?? COMET_67P_LINK.en) : (MODEL_BODY_LABELS[body][lang] ?? MODEL_BODY_LABELS[body].en);
}

interface ModelCameraPreset {
  oblique: [number, number, number];
  /** Optional close-up target offset in framed display coordinates (span 1.85). */
  closeupTarget?: [number, number, number];
  closeupDir?: [number, number, number];
  closeupDist?: number;
  obliqueTarget?: [number, number, number];
  obliqueDistScale?: number;
}

const MODEL_CAMERA_PRESETS: Partial<Record<ModelId, ModelCameraPreset>> = {
  osirisrex: {
    oblique: [-0.52, -0.68, 0.52],
    closeupDir: [-0.46, -0.62, 0.63],
    closeupDist: 1.02,
  },
  voyager1: {
    // Foreshorten the 13 m magnetometer boom so the 3.7 m HGA dish, bus & Golden Record dominate
    oblique: [0.46, -0.22, -0.86],
    obliqueTarget: [0, -0.14, -0.26],
    obliqueDistScale: 0.78,
    closeupTarget: [0.06, -0.20, -0.40],
    closeupDir: [0.54, -0.14, -0.83],
    closeupDist: 1.04,
  },
  perseverance: {
    oblique: [0.64, 0.34, 0.69],
    closeupDir: [0.58, 0.28, 0.76],
    closeupDist: 1.05,
  },
  ingenuity: {
    oblique: [0.66, 0.32, 0.68],
    closeupDir: [0.62, 0.24, 0.75],
    closeupDist: 1.02,
  },
  rosetta: {
    oblique: [0.42, 0.24, 0.87],
    obliqueDistScale: 0.96,
    closeupDir: [0.46, 0.20, 0.86],
    closeupDist: 0.82,
  },
  insight: {
    oblique: [0.52, 0.38, 0.76],
    closeupDir: [0.44, 0.34, 0.83],
    closeupDist: 0.96,
  },
  chandra: {
    oblique: [0.58, 0.30, 0.76],
    obliqueDistScale: 0.94,
    closeupDir: [0.64, 0.24, 0.73],
    closeupDist: 0.98,
  },
  dawn: {
    oblique: [0.34, 0.24, -0.91],
    obliqueDistScale: 0.96,
    closeupDir: [0.42, 0.20, -0.88],
    closeupDist: 0.86,
  },
  messenger: {
    oblique: [-0.52, 0.38, 0.76],
    obliqueTarget: [0.16, 0, 0],
    obliqueDistScale: 0.94,
    closeupTarget: [0.26, 0.02, 0],
    closeupDir: [-0.72, 0.42, 0.55],
    closeupDist: 1.32,
  },
  magellan: {
    oblique: [0.48, 0.36, 0.80],
    obliqueDistScale: 0.95,
    closeupDir: [0.44, 0.28, 0.85],
    closeupDist: 0.88,
  },
  pioneer10: {
    oblique: [0.54, 0.44, 0.72],
    obliqueTarget: [0, 0.36, 0],
    obliqueDistScale: 0.82,
    closeupTarget: [0, 0.48, 0],
    closeupDir: [0.48, 0.38, 0.79],
    closeupDist: 1.30,
  },
  kepler: {
    oblique: [0.52, 0.34, 0.78],
    obliqueDistScale: 0.96,
    closeupTarget: [0, 0.16, 0],
    closeupDir: [0.46, 0.30, 0.84],
    closeupDist: 1.48,
  },
};

export function modelViewerLabels(lang: string) {
  const key = (lang in MODEL_UI ? lang : 'en') as Lang;
  const p = MODEL_UI[key].split('|');
  const n = MODEL_NAMES[key].split('|');
  const names: Record<ModelId, string> = {
    iss: n[0], tiangong: n[1], hubble: n[2], earth: n[3], moon: n[4],
    starlink: n[5], navsat: n[6], comsat: n[7], weather: n[8], eo: n[9],
    rocket: n[10], cubesat: n[11], relay: n[12], jwst: n[13], voyager1: n[14],
    cassini: n[15], parker: n[16], juno: n[17], osirisrex: n[18],
    perseverance: n[19], ingenuity: n[20], rosetta: n[21], insight: n[22],
    chandra: n[23], dawn: n[24], messenger: n[25], magellan: n[26],
    pioneer10: n[27], kepler: n[28],
  };
  return {
    locale: MODEL_LOCALES[key],
    lost: p[0], loading: p[1], loadFailed: p[2], noWebgl: p[3],
    ref: p[4], planet: p[5], rep: p[6], title: p[7],
    close: p[8], selectLabel: p[9], front: p[10], top: p[11],
    side: p[12], reset: p[13], help: p[14], bounds: p[15], deepSpace: p[16], closeup: p[17],
    cometLink: COMET_67P_LINK[key],
    names,
  };
}

function buildSpaceStudioEnvironment(): THREE.Scene {
  const env = new THREE.Scene();
  env.background = new THREE.Color(0x1f2d42);
  // Soft gradient sky dome so ultra-metallic gold mirrors (JWST) reflect warm ambient sheen instead of void
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(18, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0x354762, side: THREE.BackSide }),
  );
  env.add(dome);
  const panel = (w: number, h: number, color: number, intensity: number, pos: [number, number, number]) => {
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(...pos);
    mesh.lookAt(0, 0, 0);
    env.add(mesh);
  };
  // Broad warm solar key softboxes wrapping the oblique camera hemisphere (makes JWST gold blaze!)
  panel(12, 9, 0xfff0cc, 5.2, [5.0, 4.5, 7.5]);
  panel(11, 8, 0xffdf9e, 3.8, [-4.5, 5.0, 7.0]);
  // Crisp overhead specular strip for mirror facet separation & solar wings
  panel(12, 3.0, 0xfff9ec, 4.4, [0, 8.5, 2.5]);
  // Cool Earthshine bounce panel (cyan/cobalt contrast on shadowed sides)
  panel(11, 8, 0x7eb8ff, 2.8, [-8.5, 1.5, -2.5]);
  // Back-rim warm strip to separate dark carbon struts & silhouettes
  panel(12, 5.5, 0xffd29a, 3.4, [0, 2.5, -9.0]);
  // Subtle nadir cool-slate fill so undersides retain crisp foil relief
  panel(14, 14, 0x456384, 1.5, [0, -8.0, 0]);
  // Side highlight kicker for right-hand solar wings and bus edges
  panel(7, 8, 0xdceeff, 2.9, [9.0, 1.2, -2.5]);
  return env;
}

function disposeEnvScene(env: THREE.Scene) {
  env.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      (obj.material as THREE.Material).dispose();
    }
  });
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
  const cometLink = document.createElement('button');
  cometLink.id = 'models-comet-link';
  cometLink.type = 'button';
  cometLink.className = 'ghost';
  cometLink.hidden = true;
  const secondaryLink = document.createElement('button');
  secondaryLink.id = 'models-secondary-link';
  secondaryLink.type = 'button';
  secondaryLink.className = 'ghost';
  secondaryLink.hidden = true;
  controlsGroup.append(cometLink, secondaryLink);
  let handingOff = false;
  const jumpToTarget = (targetBody: TargetBody | undefined) => {
    if (!targetBody) return;
    const solarOpen = document.getElementById('solar-open') as HTMLButtonElement | null;
    if (!solarOpen) return;
    handingOff = true;
    dialog.close();
    handingOff = false;
    solarOpen.click();
    const deadline = performance.now() + 8_000;
    if (targetBody === 'sgra') {
      let cosmicClicked = false;
      let layerClicked = false;
      const tryCosmic = () => {
        if (!cosmicClicked) {
          const toggle = document.getElementById('solar-cosmic') as HTMLButtonElement | null;
          if (toggle) {
            if (toggle.getAttribute('aria-pressed') !== 'true') toggle.click();
            cosmicClicked = true;
          }
        }
        if (cosmicClicked && !layerClicked) {
          const layerBtn = document.querySelector('#solar-cosmic-panel button[data-layer="milky-way"]') as HTMLButtonElement | null;
          if (layerBtn) {
            layerBtn.click();
            layerClicked = true;
          }
        }
        if (layerClicked) {
          const pin = document.querySelector('#solar-cosmic-panel button[data-obj="sgra"]') as HTMLButtonElement | null;
          if (pin) {
            pin.click();
            pin.scrollIntoView({ block: 'nearest' });
            return;
          }
        }
        if (performance.now() < deadline) requestAnimationFrame(tryCosmic);
      };
      requestAnimationFrame(tryCosmic);
      return;
    }
    const trySelect = () => {
      const chip = document.querySelector(`#solar-dialog button[data-body="${targetBody}"]`) as HTMLButtonElement | null;
      if (chip) {
        chip.click();
        return;
      }
      if (performance.now() < deadline) requestAnimationFrame(trySelect);
    };
    requestAnimationFrame(trySelect);
  };
  cometLink.addEventListener('click', () => jumpToTarget(cometLink.dataset.body as TargetBody | undefined));
  secondaryLink.addEventListener('click', () => jumpToTarget(secondaryLink.dataset.body as TargetBody | undefined));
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
    const preset = shownModel ? MODEL_CAMERA_PRESETS[shownModel.id] : undefined;
    let dir: THREE.Vector3;
    if (view === 'front') dir = new THREE.Vector3(0, 0.04, 1);
    else if (view === 'top') dir = new THREE.Vector3(0, 1, 0.02);
    else if (view === 'side') dir = new THREE.Vector3(1, 0.08, 0.05);
    else if (view === 'closeup') dir = new THREE.Vector3(...(preset?.closeupDir ?? preset?.oblique ?? [0.46, 0.36, 0.81]));
    else dir = new THREE.Vector3(...(preset?.oblique ?? [0.46, 0.36, 0.81]));
    dir.normalize();
    if (shown) {
      const box = new THREE.Box3().setFromObject(shown);
      const center = box.getCenter(new THREE.Vector3());
      const half = box.getSize(new THREE.Vector3()).multiplyScalar(0.5);
      if (view === 'closeup') {
        const target = preset?.closeupTarget
          ? center.clone().add(new THREE.Vector3(...preset.closeupTarget))
          : center;
        const autoDist = Math.max(0.56, Math.min(1.65, Math.max(half.x, half.y, half.z) * 1.15));
        controls.target.copy(target);
        camera.position.copy(target).addScaledVector(dir, preset?.closeupDist ?? autoDist);
        controls.update();
        render();
        return;
      }
      const upHint = Math.abs(dir.y) > 0.95 ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(0, 1, 0);
      const right = new THREE.Vector3().crossVectors(upHint, dir).normalize();
      const up = new THREE.Vector3().crossVectors(dir, right).normalize();
      const projW = (Math.abs(right.x) * half.x + Math.abs(right.y) * half.y + Math.abs(right.z) * half.z) * 2;
      const projH = (Math.abs(up.x) * half.x + Math.abs(up.y) * half.y + Math.abs(up.z) * half.z) * 2;
      const projD = (Math.abs(dir.x) * half.x + Math.abs(dir.y) * half.y + Math.abs(dir.z) * half.z) * 2;
      const vFov = THREE.MathUtils.degToRad(camera.fov);
      const hFov = 2 * Math.atan(Math.tan(vFov / 2) * Math.max(0.4, camera.aspect));
      const fill = shownModel?.kind === 'planet' ? 0.78 : 0.88;
      const dV = (projH / fill) / (2 * Math.tan(vFov / 2));
      const dH = (projW / fill) / (2 * Math.tan(hFov / 2));
      const isHero = view === 'oblique' || view === 'reset';
      const dist = Math.max(0.85, Math.min(4.2, (Math.max(dV, dH) + projD * 0.2) * (isHero ? (preset?.obliqueDistScale ?? 1) : 1)));
      const target = isHero && preset?.obliqueTarget
        ? center.clone().add(new THREE.Vector3(...preset.obliqueTarget))
        : center;
      controls.target.copy(target);
      camera.position.copy(target).addScaledVector(dir, dist);
    } else {
      controls.target.set(0, 0, 0);
      camera.position.copy(dir.multiplyScalar(2.35));
    }
    controls.update();
    render();
  }

  function ensureRenderer() {
    if (renderer) return;
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.debug.checkShaderErrors = Boolean(import.meta.env?.DEV);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    viewport.append(renderer.domElement);
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const studio = buildSpaceStudioEnvironment();
    environment = pmrem.fromScene(studio, 0.015);
    scene.environment = environment.texture;
    scene.environmentIntensity = 1.18;
    disposeEnvScene(studio);
    pmrem.dispose();
    renderer.domElement.setAttribute('role', 'img');
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    controls.minDistance = 0.38;
    controls.maxDistance = 10;
    controls.addEventListener('change', render);
    resize();
  }

  const key = new THREE.DirectionalLight(0xfff3dc, 2.8);
  key.position.set(4.5, 5.2, 4.8);
  const fill = new THREE.DirectionalLight(0x88bfff, 1.05);
  fill.position.set(-5.5, 2.0, -2.5);
  const rim = new THREE.DirectionalLight(0xffd296, 1.25);
  rim.position.set(-1.8, 1.2, -5.5);
  const under = new THREE.DirectionalLight(0x5275a0, 0.45);
  under.position.set(1.5, -4.5, 2.0);
  scene.add(key, fill, rim, under, new THREE.HemisphereLight(0xd4e8ff, 0x141d2e, 0.55));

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
    get('closeup').textContent = s.closeup;
    get('reset').textContent = s.reset;
    const primaryTarget = cometLink.dataset.body as TargetBody | undefined;
    cometLink.textContent = primaryTarget ? bodyLinkLabel(primaryTarget, language()) : s.cometLink;
    const secTarget = secondaryLink.dataset.body as TargetBody | undefined;
    if (secTarget) secondaryLink.textContent = bodyLinkLabel(secTarget, language());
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
      const { wrapper, size } = frameModel(object, 1.85);
      const maxAniso = renderer?.capabilities.getMaxAnisotropy() ?? 1;
      wrapper.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          for (const m of mats) {
            if (m instanceof THREE.MeshStandardMaterial) {
              if (m.map) m.map.anisotropy = maxAniso;
              if (m.normalMap) m.normalMap.anisotropy = maxAniso;
              if (m.metalnessMap) m.metalnessMap.anisotropy = maxAniso;
              if (m.roughnessMap) m.roughnessMap.anisotropy = maxAniso;
              if (model.kind === 'deep-space') {
                if (m.metalness > 0.9 && m.roughness < 0.22) {
                  m.roughness = 0.24;
                  m.envMapIntensity = 1.65;
                } else if (m.name.includes('SolarFaces')) {
                  m.metalness = 0.35;
                  m.roughness = 0.36;
                  m.envMapIntensity = 0.82;
                  m.color.multiplyScalar(0.68);
                } else if (m.name.includes('Default_1')) {
                  m.roughness = 0.72;
                  m.envMapIntensity = 0.45;
                  m.color.set('#cbc4b6');
                } else if (model.id === 'perseverance') {
                  m.envMapIntensity = m.metalness > 0.65 ? 1.05 : 0.52;
                  if (m.metalness < 0.3 && m.color.r > 0.8 && m.color.g > 0.8 && m.color.b > 0.8) {
                    m.color.multiplyScalar(0.82);
                  }
                } else if (model.id === 'messenger' && m.name === 'AO_heatshield') {
                  m.roughness = 0.84;
                  m.envMapIntensity = 0.42;
                  m.color.set('#d4cec4');
                } else {
                  m.envMapIntensity = m.metalness > 0.65 ? 1.28 : 0.86;
                }
              }
              m.needsUpdate = true;
            }
          }
        }
      });
      shown = wrapper;
      shownSize = size.clone();
      scene.add(shown);
      statusKey = null;
      paintStatus();
      const s = labels();
      dims.textContent = `${s.bounds}: ${formatDimensions(size, model.metresPerUnit)}`;
      renderer?.domElement.setAttribute('aria-label', s.names[model.id]);
      const linkedBody = MODEL_BODY_TARGETS[model.id];
      cometLink.hidden = !linkedBody;
      if (linkedBody) {
        cometLink.dataset.body = linkedBody;
        cometLink.textContent = bodyLinkLabel(linkedBody, language());
      } else {
        delete cometLink.dataset.body;
      }
      const secBody = MODEL_SECONDARY_TARGETS[model.id];
      secondaryLink.hidden = !secBody;
      if (secBody) {
        secondaryLink.dataset.body = secBody;
        secondaryLink.textContent = bodyLinkLabel(secBody, language());
      } else {
        delete secondaryLink.dataset.body;
      }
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
    if (!handingOff) {
      const active = document.activeElement;
      if (active === document.body || dialog.contains(active)) trigger.focus();
      if (document.activeElement === trigger) trigger.scrollIntoView({ block: 'nearest' });
    }
  });
  for (const name of ['front', 'top', 'side', 'closeup', 'reset']) get(name).addEventListener('click', () => setView(name));
  translate();
  return { translate, isOpen: () => dialog.open };
}
