import type { Lang } from '../i18n';

export const SUN_OPTIONS = [
  { id: 'model', zh: '三维模型', en: '3D model' },
  { id: 'hmi', zh: '光球与黑子', en: 'Photosphere & spots',
    file: 'sdo-hmi-1600.webp', instrument: 'SDO / HMI + AIA 1600 Å', timestamp: '',
    zhNote: 'HMI 连续谱显示太阳黑子；1600 Å 紫外叠图标出活跃区的亮化。此图不是纯可见光。',
    enNote: 'HMI continuum shows sunspots. A 1600 Å overlay shows ultraviolet brightenings. This is not pure visible light.',
    source: 'https://svs.gsfc.nasa.gov/14588/' },
  { id: '304', zh: '外层 304 Å', en: 'Atmosphere 304 Å',
    file: 'sdo-aia-304.webp', instrument: 'SDO / AIA 304 Å', timestamp: '06:59:29 TAI',
    movie: 'sdo-flare-304.mp4', replayStartTAI: 6 * 3600 + 23 * 60 + 29,
    zhNote: '极紫外假彩色。可看见太阳边缘的等离子体结构，以及右下方活跃区的耀斑。',
    enNote: 'False-color extreme ultraviolet. Shows plasma structures at the limb and the flare in the lower-right active region.',
    source: 'https://svs.gsfc.nasa.gov/5286/' },
  { id: '171', zh: '日冕 171 Å', en: 'Corona 171 Å',
    file: 'sdo-aia-171.webp', instrument: 'SDO / AIA 171 Å', timestamp: '06:59:33 TAI',
    movie: 'sdo-flare-171.mp4', replayStartTAI: 6 * 3600 + 23 * 60 + 33,
    zhNote: '极紫外假彩色。发亮的弧线是日冕中的等离子体环，不是光球表面的纹理。',
    enNote: 'False-color extreme ultraviolet. Bright arcs are plasma loops in the corona, not photosphere texture.',
    source: 'https://svs.gsfc.nasa.gov/5286/' },
] as const;

// Separate archival crops, never textures on the globes.
const OCCATOR = {
  id: 'occator', file: 'occator.webp', instrument: 'Dawn · Framing Camera · PIA21924',
  zhNote: 'Occator 坑内的 Cerealia Facula 亮斑。拼图各处清晰度不一。',
  enNote: 'Cerealia Facula, the bright deposit in Occator crater. Image resolution varies.',
  source: 'https://science.nasa.gov/photojournal/mosaic-of-cerealia-facula-in-occator-crater/',
} as const;

const FACULA = {
  ...OCCATOR, id: 'facula', file: 'facula.webp',
  zhNote: 'Cerealia Facula 亮斑，位于概览中心偏左下方。留意亮纹之间的细暗线。',
  enNote: 'Cerealia Facula, just below and left of center in the overview. Look for fine dark lines between the bright streaks.',
} as const;

const OCTAVIA = {
  id: 'octavia', file: 'octavia.webp', instrument: 'Dawn · Framing Camera · PIA15866',
  zhNote: 'Octavia 坑内的滑坡。左侧是弧形前缘，右侧是滑坡头部。',
  enNote: 'Landslide in Octavia crater. Look for the rounded toe on the left and the head on the right.',
  source: 'https://science.nasa.gov/photojournal/hamo-and-lamo-images-of-octavia-crater/',
} as const;

const USHAS = {
  id: 'ushas', file: 'ushas.webp', instrument: 'Magellan · SAR · PIA00213',
  zhNote: '乌沙斯山（Ushas Mons）东北方，一片亮色沉积物从直径约 1 公里的坑向外展宽，可能与爆炸式火山活动有关。',
  enNote: 'Northeast of Ushas Mons, a bright deposit fans out from a crater about 1 km across. It may be evidence of explosive volcanism.',
  source: 'https://science.nasa.gov/photojournal/venus-ushas-mons/',
} as const;

const HOLLOWS = {
  id: 'hollows', file: 'hollows.webp', instrument: 'MESSENGER · MDIS NAC · PIA18117',
  zhNote: '图中形状不规则的浅洼地位于 Sholem Aleichem 撞击坑的坑壁上。',
  enNote: 'Hollows are shallow, irregular depressions. Here they cluster on the wall of Sholem Aleichem crater.',
  source: 'https://science.nasa.gov/photojournal/high-resolution-hollows/',
} as const;

const HIRISE = {
  id: 'hirise', file: 'hirise.webp', instrument: 'MRO · HiRISE · PIA21758',
  zhNote: '大撞击坑壁上的小坑。彩色特写展示东侧坑缘，北朝上。',
  enNote: 'A crater on a crater wall. This north-up color detail shows the eastern rim.',
  source: 'https://science.nasa.gov/photojournal/a-crater-on-a-crater-wall/',
} as const;

const EJECTA = {
  ...HIRISE, id: 'ejecta', file: 'hirise-wide.webp',
  zhNote: '北朝上。小坑的暗色块状喷出物沿坡向西（左）流动。',
  enNote: 'North is up. Dark, blocky ejecta flowed downhill to the west (left) from the small crater.',
} as const;

export const SUN_REPLAY_FOCUS = 6;
const REPLAY_FPS = 15;
const OBSERVATION_STEP_SECONDS = 24;

const SOLAR_OBS_UI: Record<string, string> = {
  en: 'Back to details|Back to 3D|Occator · 2D detail|Back to overview|Bright deposit detail|Octavia · 2D detail|Magellan · 2D radar|Hollows · 2D detail|HiRISE · 2D detail|Show crater & ejecta|Show rim detail|Solar viewing modes|Octavia landslide archive image|Cerealia Facula bright deposit detail|Occator bright spot archive image|Venus radar archive northeast of Ushas Mons|Mercury crater wall hollows archive image|HiRISE Mars crater rim detail|HiRISE Mars crater and ejecta|Solar flare replay|Solar archive image|Arrows move image · + / − zoom · Home resets|The replay could not load. The still image is still available.|Detail unavailable. Return to the overview to try again.|Image unavailable. Return to details and open the image again to retry.|This archive image could not load. Switch back to the 3D model.|Loading the observation…|Return to still|Flare replay|Focus on flare|Flare replay timeline|Pause|Play|3D model|Photosphere & spots|Atmosphere 304 Å|Corona 171 Å',
  zh: '返回详情|返回三维模型|Occator · 二维特写|返回拼图概览|亮斑原图局部|Octavia · 二维特写|麦哲伦号 · 二维雷达图|浅洼地 · 二维特写|HiRISE · 二维特写|查看全坑与喷出物|查看坑缘特写|太阳观察方式|Octavia 滑坡档案图|Cerealia Facula 亮斑原图局部|Occator 亮斑档案图|金星乌沙斯山东北方雷达档案图|水星坑壁浅洼地档案图|HiRISE 火星坑缘特写|HiRISE 火星撞击坑与喷出物|太阳耀斑回放|太阳档案静图|方向键平移影像 · + / − 缩放 · Home 重置|回放未加载，仍可返回静图。|局部影像未加载。请返回拼图概览后重试。|档案图未加载。请返回详情，再打开影像重试。|这张档案图未加载。可以切回三维模型。|正在加载观测影像…|返回静图|耀斑回放|聚焦耀斑|耀斑回放时间轴|暂停|播放|三维模型|光球与黑子|外层 304 Å|日冕 171 Å',
  ja: '詳細に戻る|3Dモデルに戻る|Occator · 2D詳細|全体図に戻る|明斑の拡大画像|Octavia · 2D詳細|マゼラン · 2Dレーダー|窪み地形 · 2D詳細|HiRISE · 2D詳細|クレーター全体と噴出物|縁の詳細を表示|太陽の表示モード|Octavia 地すべりアーカイブ画像|Cerealia Facula 明斑詳細画像|Occator 明斑アーカイブ画像|金星ウシャス山北東レーダー画像|水星クレーター壁の窪み画像|HiRISE 火星クレーター縁詳細|HiRISE 火星クレーターと噴出物|太陽フレア再生|太陽アーカイブ静止画|矢印キーで移動 · + / − で拡大縮小 · Home でリセット|動画を読み込めませんでした。静止画は表示できます。|詳細画像を読み込めません。全体図に戻り再試行してください。|画像を読み込めません。詳細に戻って開き直してください。|この画像を読み込めませんでした。3Dモデルに戻れます。|観測画像を読み込み中…|静止画に戻る|フレア再生|フレアに注目|フレア再生タイムライン|一時停止|再生|3Dモデル|光球と黒点|大気 304 Å|コロナ 171 Å',
  ko: '세부 정보로 돌아가기|3D로 돌아가기|Occator · 2D 상세|전체 보기로 돌아가기|밝은 퇴적물 상세|Octavia · 2D 상세|마젤란 · 2D 레이더|함몰지 · 2D 상세|HiRISE · 2D 상세|분화구와 분출물 보기|가장자리 상세 보기|태양 보기 모드|Octavia 산사태 아카이브 이미지|Cerealia Facula 밝은 퇴적물 상세|Occator 밝은 지점 아카이브 이미지|금성 우샤스산 북동쪽 레이더 이미지|수성 분화구 벽 함몰지 이미지|HiRISE 화성 분화구 가장자리 상세|HiRISE 화성 분화구와 분출물|태양 플레어 재생|태양 아카이브 이미지|화살표 이동 · + / − 확대·축소 · Home 초기화|재생을 불러오지 못했습니다. 정지 이미지는 볼 수 있습니다.|세부 이미지를 불러올 수 없습니다. 전체 보기에서 다시 시도하세요.|이미지를 불러올 수 없습니다. 세부 정보에서 다시 여세요.|이 아카이브 이미지를 불러오지 못했습니다. 3D 모델로 전환할 수 있습니다.|관측 이미지를 불러오는 중…|정지 이미지로 돌아가기|플레어 재생|플레어에 초점|플레어 재생 타임라인|일시정지|재생|3D 모델|광구 및 흑점|대기 304 Å|코로나 171 Å',
  ru: 'К описанию|К 3D-модели|Occator · 2D-детали|К обзору|Фрагмент светлого пятна|Octavia · 2D-детали|Магеллан · 2D-радар|Впадины · 2D-детали|HiRISE · 2D-детали|Весь кратер и выброс|Край кратера|Режимы обзора Солнца|Архивное фото оползня Octavia|Детали яркого пятна Cerealia Facula|Архивное фото светлого пятна Occator|Радарное фото Венеры к СВ от горы Ушас|Архивное фото впадин на стене кратера Меркурия|HiRISE: край марсианского кратера|HiRISE: кратер и выброс на Марсе|Повтор солнечной вспышки|Архивное фото Солнца|Стрелки — сдвиг · + / − масштаб · Home — сброс|Не удалось загрузить повтор. Снимок по-прежнему доступен.|Деталь недоступна. Вернитесь к обзору и повторите.|Изображение недоступно. Вернитесь к описанию и откройте снова.|Не удалось загрузить снимок. Вернитесь к 3D-модели.|Загрузка наблюдения…|К снимку|Повтор вспышки|Фокус на вспышке|Шкала повтора вспышки|Пауза|Пуск|3D-модель|Фотосфера и пятна|Атмосфера 304 Å|Корона 171 Å',
  es: 'Volver a detalles|Volver a 3D|Occator · detalle 2D|Volver al resumen|Detalle del depósito brillante|Octavia · detalle 2D|Magallanes · radar 2D|Depresiones · detalle 2D|HiRISE · detalle 2D|Ver cráter y eyecta|Ver detalle del borde|Modos de vista solar|Imagen de archivo del deslizamiento de Octavia|Detalle del depósito brillante de Cerealia Facula|Imagen de archivo del punto brillante de Occator|Radar de Venus al noreste del monte Ushas|Imagen de depresiones en pared de cráter de Mercurio|HiRISE: detalle del borde del cráter de Marte|HiRISE: cráter y eyecta en Marte|Repetición de llamarada solar|Imagen de archivo solar|Flechas mueven · + / − zoom · Home restablece|No se pudo cargar la repetición. La imagen fija sigue disponible.|Detalle no disponible. Vuelve al resumen para reintentar.|Imagen no disponible. Vuelve a detalles y ábrela de nuevo.|No se pudo cargar esta imagen de archivo. Vuelve al modelo 3D.|Cargando la observación…|Volver a imagen fija|Repetición de llamarada|Enfocar llamarada|Línea de tiempo de la llamarada|Pausa|Reproducir|Modelo 3D|Fotosfera y manchas|Atmósfera 304 Å|Corona 171 Å',
  pt: 'Voltar aos detalhes|Voltar ao 3D|Occator · detalhe 2D|Voltar à visão geral|Detalhe do depósito brilhante|Octavia · detalhe 2D|Magalhães · radar 2D|Depressões · detalhe 2D|HiRISE · detalhe 2D|Ver cratera e ejeção|Ver detalhe da borda|Modos de observação solar|Imagem de arquivo do deslizamento de Octavia|Detalhe do depósito brilhante Cerealia Facula|Imagem de arquivo do ponto brilhante de Occator|Radar de Vênus a nordeste do Monte Ushas|Imagem de depressões em cratera de Mercúrio|HiRISE: detalhe da borda da cratera em Marte|HiRISE: cratera e ejeção em Marte|Reprodução da erupção solar|Imagem de arquivo solar|Setas movem · + / − zoom · Home redefine|Não foi possível carregar a reprodução. A imagem fixa segue disponível.|Detalhe indisponível. Volte à visão geral para tentar novamente.|Imagem indisponível. Volte aos detalhes e abra novamente.|Não foi possível carregar esta imagem. Volte ao modelo 3D.|Carregando observação…|Voltar à imagem fixa|Reprodução da erupção|Focar na erupção|Linha do tempo da erupção|Pausar|Reproduzir|Modelo 3D|Fotosfera e manchas|Atmosfera 304 Å|Coroa 171 Å',
  fr: 'Retour aux détails|Retour 3D|Occator · détail 2D|Retour à l’aperçu|Détail du dépôt brillant|Octavia · détail 2D|Magellan · radar 2D|Dépressions · détail 2D|HiRISE · détail 2D|Voir cratère et éjectas|Voir détail du bord|Modes d’observation solaire|Archive du glissement de terrain d’Octavia|Détail du dépôt brillant Cerealia Facula|Archive du point brillant d’Occator|Radar vénusien au nord-est d’Ushas Mons|Archive des dépressions d’un cratère de Mercure|HiRISE : bord de cratère martien|HiRISE : cratère et éjectas sur Mars|Rediffusion d’éruption solaire|Image d’archive solaire|Flèches déplacer · + / − zoom · Home réinitialise|Impossible de charger la vidéo. L’image fixe reste disponible.|Détail indisponible. Retournez à l’aperçu pour réessayer.|Image indisponible. Retournez aux détails puis rouvrez-la.|Impossible de charger cette archive. Revenez au modèle 3D.|Chargement de l’observation…|Retour à l’image fixe|Rediffusion d’éruption|Centrer sur l’éruption|Chronologie de la rediffusion|Pause|Lecture|Modèle 3D|Photosphère et taches|Atmosphère 304 Å|Couronne 171 Å',
};

const SOLAR_OBS_NOTES: Record<string, string> = {
  en: 'HMI continuum shows sunspots. A 1600 Å overlay shows ultraviolet brightenings. This is not pure visible light.|False-color extreme ultraviolet. Shows plasma structures at the limb and the flare in the lower-right active region.|False-color extreme ultraviolet. Bright arcs are plasma loops in the corona, not photosphere texture.|Cerealia Facula, the bright deposit in Occator crater. Image resolution varies.|Cerealia Facula, just below and left of center in the overview. Look for fine dark lines between the bright streaks.|Landslide in Octavia crater. Look for the rounded toe on the left and the head on the right.|Northeast of Ushas Mons, a bright deposit fans out from a crater about 1 km across. It may be evidence of explosive volcanism.|Hollows are shallow, irregular depressions. Here they cluster on the wall of Sholem Aleichem crater.|A crater on a crater wall. This north-up color detail shows the eastern rim.|North is up. Dark, blocky ejecta flowed downhill to the west (left) from the small crater.',
  zh: 'HMI 连续谱显示太阳黑子；1600 Å 紫外叠图标出活跃区的亮化。此图不是纯可见光。|极紫外假彩色。可看见太阳边缘的等离子体结构，以及右下方活跃区的耀斑。|极紫外假彩色。发亮的弧线是日冕中的等离子体环，不是光球表面的纹理。|Occator 坑内的 Cerealia Facula 亮斑。拼图各处清晰度不一。|Cerealia Facula 亮斑，位于概览中心偏左下方。留意亮纹之间的细暗线。|Octavia 坑内的滑坡。左侧是弧形前缘，右侧是滑坡头部。|乌沙斯山（Ushas Mons）东北方，一片亮色沉积物从直径约 1 公里的坑向外展宽，可能与爆炸式火山活动有关。|图中形状不规则的浅洼地位于 Sholem Aleichem 撞击坑的坑壁上。|大撞击坑壁上的小坑。彩色特写展示东侧坑缘，北朝上。|北朝上。小坑的暗色块状喷出物沿坡向西（左）流动。',
  ja: 'HMI 連続光が黒点を示し、1600 Å 紫外線の重ね合わせが活動領域の増光を示します（純粋な可視光ではありません）。|極紫外線の擬似カラー。縁のプラズマ構造と右下の活動領域のフレアを示します。|極紫外線の擬似カラー。明るい弧はコロナのプラズマループであり、光球の模様ではありません。|Occator クレーター内の Cerealia Facula 明斑。モザイクの解像度は箇所により異なります。|全体図の中央やや左下にある Cerealia Facula。明るい筋の間の細い暗線に注目してください。|Octavia クレーター内の地すべり。左に丸い先端、右に滑落頭部があります。|ウシャス山北東で直径約 1 km のクレーターから明るい堆積物が扇状に広がっており、爆発的火山の痕跡かもしれません。|不規則で浅い窪みが Sholem Aleichem クレーターの壁に集まっています。|大きなクレーター壁の上にある小クレーター。北を上に東側の縁を示します。|北が上。小クレーターの暗い塊状の噴出物が斜面を下って西（左）へ流れています。',
  ko: 'HMI 연속광은 흑점을, 1600 Å 자외선 중첩은 활동 영역의 밝은 부분을 보여줍니다(순수 가시광 아님).|극자외선 의사 색상. 가장자리 플라즈마 구조와 오른쪽 아래 활동 영역의 플레어를 보여줍니다.|극자외선 의사 색상. 밝은 호는 코로나의 플라즈마 고리이며 광구 질감이 아닙니다.|Occator 분화구 안의 Cerealia Facula 밝은 퇴적물. 이미지 해상도는 영역마다 다릅니다.|전체 보기 중앙 약간 왼쪽 아래의 Cerealia Facula. 밝은 줄무늬 사이의 가는 어두운 선을 살펴보세요.|Octavia 분화구의 산사태. 왼쪽 둥근 끝부분과 오른쪽 상단부를 확인하세요.|우샤스산 북동쪽에서 지름 약 1 km 분화구로부터 밝은 퇴적물이 퍼져 있어 폭발성 화산 활동의 흔적일 수 있습니다.|불규칙하고 얕은 함몰지가 Sholem Aleichem 분화구 벽에 모여 있습니다.|큰 분화구 벽 위의 작은 분화구. 북쪽을 위로 동쪽 가장자리를 보여줍니다.|북쪽이 위입니다. 작은 분화구의 어두운 덩어리형 분출물이 서쪽(왼쪽) 경사로 흘렀습니다.',
  ru: 'Континуум HMI показывает пятна; наложение УФ 1600 Å выделяет яркие активные области (не чистый видимый свет).|Крайний ультрафиолет в условных цветах. Видны структуры плазмы на лимбе и вспышка справа внизу.|Крайний ультрафиолет в условных цветах. Яркие дуги — петли плазмы в короне, не текстура фотосферы.|Cerealia Facula — яркое отложение в кратере Occator. Разрешение мозаики неоднородно.|Cerealia Facula чуть ниже и левее центра обзора. Обратите внимание на тонкие тёмные линии.|Оползень в кратере Octavia: округлый фронт слева и головная часть справа.|К северо-востоку от горы Ушас яркие отложения расходятся веером от кратера диаметром около 1 км.|Неровные неглубокие впадины сгруппированы на стене кратера Sholem Aleichem.|Кратер на стене большего кратера. Цветной снимок восточного края (север сверху).|Север сверху. Тёмные глыбы выброса спустились на запад (влево) из малого кратера.',
  es: 'El continuo HMI muestra manchas solares y la capa UV de 1600 Å resalta zonas activas; no es luz visible pura.|Ultravioleta extremo en falso color. Muestra estructuras de plasma en el limbo y la llamarada abajo a la derecha.|Ultravioleta extremo en falso color. Los arcos brillantes son bucles de plasma en la corona, no textura fotosférica.|Cerealia Facula, el depósito brillante en el cráter Occator. La resolución varía.|Cerealia Facula, justo debajo y a la izquierda del centro. Busca finas líneas oscuras entre las vetas brillantes.|Deslizamiento en el cráter Octavia. Observa el frente redondeado a la izquierda y la cabecera a la derecha.|Al noreste del monte Ushas, un depósito brillante se abre en abanico desde un cráter de ~1 km.|Depresiones poco profundas e irregulares agrupadas en la pared del cráter Sholem Aleichem.|Un cráter en la pared de otro cráter. Detalle en color del borde oriental con norte arriba.|Norte arriba. Eyecta oscura y en bloques fluyó cuesta abajo hacia el oeste (izquierda).',
  pt: 'O contínuo HMI mostra manchas solares e a camada UV de 1600 Å destaca áreas ativas; não é luz visível pura.|Ultravioleta extremo em cor falsa. Mostra estruturas de plasma no limbo e a erupção abaixo à direita.|Ultravioleta extremo em cor falsa. Os arcos brilhantes são laços de plasma na coroa, não textura da fotosfera.|Cerealia Facula, o depósito brilhante na cratera Occator. A resolução varia.|Cerealia Facula, logo abaixo e à esquerda do centro. Repare nas linhas escuras finas entre as faixas brilhantes.|Deslizamento na cratera Octavia. Veja a base arredondada à esquerda e o topo à direita.|A nordeste do Monte Ushas, um depósito brilhante se abre em leque a partir de uma cratera de ~1 km.|Depressões rasas e irregulares agrupadas na parede da cratera Sholem Aleichem.|Uma cratera na parede de outra cratera. Detalhe colorido da borda leste com norte acima.|Norte acima. Ejeção escura e em blocos fluiu encosta abaixo para oeste (esquerda).',
  fr: 'Le continuum HMI montre les taches solaires et la couche UV 1600 Å révèle les régions actives (pas de la lumière visible pure).|Ultraviolet extrême en fausses couleurs. Montre le plasma au limbe et l’éruption en bas à droite.|Ultraviolet extrême en fausses couleurs. Les arcs brillants sont des boucles de plasma coronales.|Cerealia Facula, le dépôt brillant du cratère Occator. La résolution varie.|Cerealia Facula, juste en bas à gauche du centre. Observez les fines lignes sombres entre les stries claires.|Glissement de terrain dans le cratère Octavia : front arrondi à gauche et sommet à droite.|Au nord-est d’Ushas Mons, un dépôt brillant rayonne depuis un cratère d’environ 1 km.|Dépressions peu profondes et irrégulières regroupées sur la paroi du cratère Sholem Aleichem.|Un cratère sur la paroi d’un autre. Détail couleur du bord est, nord en haut.|Nord en haut. Des éjectas sombres en blocs ont coulé vers l’ouest (gauche) depuis le petit cratère.',
};

const NOTE_IDS = ['hmi', '304', '171', 'occator', 'facula', 'octavia', 'ushas', 'hollows', 'hirise', 'ejecta'] as const;

export function solarObsText(lang: string) {
  return (SOLAR_OBS_UI[lang] ?? SOLAR_OBS_UI.en).split('|');
}

export function solarObsNote(id: string, lang: string): string {
  const idx = (NOTE_IDS as readonly string[]).indexOf(id);
  if (idx < 0) return '';
  return (SOLAR_OBS_NOTES[lang] ?? SOLAR_OBS_NOTES.en).split('|')[idx] ?? '';
}

export function replayTimeTAI(start: number, seconds: number): string {
  const frame = Math.max(0, Math.floor(seconds * REPLAY_FPS + .0001));
  const value = start + frame * OBSERVATION_STEP_SECONDS;
  return [Math.floor(value / 3600), Math.floor((value % 3600) / 60), value % 60]
    .map((part) => String(part).padStart(2, '0')).join(':') + ' TAI';
}

export function mountSolarObservation(viewport: HTMLElement, tabs: HTMLElement, onChange: () => void) {
  const stage = viewport.querySelector<HTMLElement>('#solar-observation')!;
  const keys = viewport.querySelector<HTMLElement>('#solar-camera-keys')!;
  stage.setAttribute('role', 'group');
  const status = stage.querySelector<HTMLElement>('#solar-observation-status')!;
  const photo = stage.querySelector<HTMLElement>('#solar-observation-image')!;
  const panel = document.querySelector<HTMLElement>('#solar-replay-panel')!;
  const replayButton = panel.querySelector<HTMLButtonElement>('#solar-replay-toggle')!;
  const focusButton = panel.querySelector<HTMLButtonElement>('#solar-replay-focus')!;
  const playControls = panel.querySelector<HTMLElement>('#solar-play-controls')!;
  const playButton = panel.querySelector<HTMLButtonElement>('#solar-play')!;
  const seek = panel.querySelector<HTMLInputElement>('#solar-seek')!;
  const timestamp = panel.querySelector<HTMLOutputElement>('#solar-replay-time')!;
  let lang: Lang = 'en';
  const occator = document.querySelector<HTMLButtonElement>('#solar-occator')!;
  const facula = document.querySelector<HTMLButtonElement>('#solar-facula')!;
  const octavia = document.querySelector<HTMLButtonElement>('#solar-octavia')!;
  const ushas = document.querySelector<HTMLButtonElement>('#solar-ushas')!;
  const hollows = document.querySelector<HTMLButtonElement>('#solar-hollows')!;
  const hirise = document.querySelector<HTMLButtonElement>('#solar-hirise')!;
  const wide = document.querySelector<HTMLButtonElement>('#solar-hirise-wide')!;
  const crops = [[occator, OCCATOR], [facula, FACULA], [octavia, OCTAVIA], [hollows, HOLLOWS],
    [ushas, USHAS], [hirise, HIRISE], [wide, EJECTA]] as const;
  let detail: typeof crops[number][1] | null = null;
  let visible = false;
  let noModel = false;
  let index = 0;
  let token = 0;
  let loadState: 'idle' | 'loading' | 'ready' | 'error' = 'idle';
  let replay = false;
  let video: HTMLVideoElement | null = null;
  let position = 0;
  let scale = 1;
  let x = 0, y = 0;
  // Keep the user's offset as a fraction of the image height, before any temporary resize clamp.
  let offsetX = 0, offsetY = 0;
  const pointers = new Map<number, { x: number; y: number }>();
  const frame = () => {
    if (detail) return detail;
    const item = SUN_OPTIONS[index];
    return item.id === 'model' ? null : item;
  };
  function replaySource() {
    const item = frame();
    return item && 'movie' in item ? item : null;
  }
  const buttons = SUN_OPTIONS.map((item, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ghost';
    button.dataset.sunMode = item.id;
    button.addEventListener('click', () => {
      if (visible && index !== i) {
        index = i;
        loadFrame(true);
        paint();
        onChange();
      }
    });
    tabs.append(button);
    return button;
  });

  for (const [button, image] of crops) {
    button.addEventListener('click', () => {
      if (button === wide) detail = detail === HIRISE ? EJECTA : HIRISE;
      else if (button === facula) detail = detail === OCCATOR ? FACULA : OCCATOR;
      else detail = detail ? null : image;
      loadFrame();
      if (detail === OCCATOR) scale = 1.8; // Frame the deposit. Reset shows the entire crop.
      onChange();
      viewport.scrollIntoView({ block: 'nearest' });
    });
  }

  function paint() {
    const item = frame();
    const s = solarObsText(lang);
    const moving = replay && !!replaySource();
    tabs.hidden = !visible || !occator.hidden || !octavia.hidden || !hollows.hidden || !ushas.hidden || !hirise.hidden;
    const back = noModel ? s[0] : s[1];
    if (!occator.hidden) occator.textContent = detail ? back : s[2];
    facula.hidden = detail !== FACULA && detail !== OCCATOR;
    if (!facula.hidden) facula.textContent = detail === FACULA ? s[3] : s[4];
    if (!octavia.hidden) octavia.textContent = detail ? back : s[5];
    if (!ushas.hidden) ushas.textContent = detail ? back : s[6];
    stage.classList.toggle('ushas', detail === USHAS);
    if (!hollows.hidden) hollows.textContent = detail ? back : s[7];
    if (!hirise.hidden) hirise.textContent = detail ? back : s[8];
    wide.hidden = detail !== HIRISE && detail !== EJECTA;
    if (!wide.hidden) wide.textContent = detail === HIRISE ? s[9] : s[10];
    tabs.setAttribute('aria-label', s[11]);
    stage.hidden = !item || !visible;
    viewport.dataset.sunView = stage.hidden ? 'model' : 'archive';
    stage.dataset.state = loadState;
    if (visible && item && loadState === 'ready') {
      stage.tabIndex = 0;
      stage.setAttribute('aria-label', detail === OCTAVIA ? s[12]
        : detail === FACULA ? s[13]
        : detail === OCCATOR ? s[14]
        : detail === USHAS ? s[15]
        : detail === HOLLOWS ? s[16]
        : detail === HIRISE ? s[17]
        : detail === EJECTA ? s[18]
        : moving ? s[19] : s[20]);
      stage.setAttribute('aria-describedby', keys.id);
      keys.textContent = s[21];
    } else {
      if (document.activeElement === stage) {
        const target = !visible ? document.getElementById('solar-close') : moving ? replayButton : buttons[index];
        target?.focus();
      }
      stage.removeAttribute('tabindex');
      stage.removeAttribute('aria-label');
      stage.removeAttribute('aria-describedby');
    }
    status.hidden = !item || loadState === 'ready';
    status.textContent = loadState === 'error' ? moving
      ? s[22]
      : detail === FACULA
      ? s[23]
      : noModel && detail
      ? s[24]
      : s[25]
      : s[26];
    panel.hidden = !visible || !replaySource();
    replayButton.textContent = moving ? s[27] : s[28];
    replayButton.setAttribute('aria-pressed', String(moving));
    focusButton.textContent = s[29];
    focusButton.disabled = loadState !== 'ready';
    playControls.hidden = !moving;
    seek.setAttribute('aria-label', s[30]);
    paintPlayback();
    if (photo.firstElementChild instanceof HTMLImageElement) {
      photo.firstElementChild.alt = item ? solarObsNote(item.id, lang) : '';
    }
    for (const [i, button] of buttons.entries()) {
      button.textContent = s[33 + i];
      button.setAttribute('aria-pressed', String(i === index));
    }
  }

  function paintPlayback() {
    const item = replaySource(), media = video;
    const s = solarObsText(lang);
    const ready = !!media && Number.isFinite(media.duration) && media.duration > 0;
    const playing = ready && !media.paused && !media.ended;
    playButton.textContent = playing ? s[31] : s[32];
    playButton.disabled = !ready || loadState === 'error';
    seek.disabled = !ready || loadState === 'error';
    if (ready) seek.max = String(Math.max(0, Math.ceil(media.duration * REPLAY_FPS - .00001) - 1));
    const current = ready ? media.currentTime : position;
    const clamped = Math.min(Number(seek.max), Math.floor(current * REPLAY_FPS + .0001));
    seek.value = String(clamped);
    const clock = item ? replayTimeTAI(item.replayStartTAI, clamped / REPLAY_FPS) : '';
    if (timestamp.textContent !== clock) timestamp.textContent = clock;
    seek.setAttribute('aria-valuetext', clock);
  }

  function updateTransform(reframe = false) {
    const width = stage.clientWidth, height = stage.clientHeight;
    // Fit and pan PIA00213 by columns [321, 927), excluding only solid black margins.
    const ratio = detail === USHAS ? 606 / 1500 : detail === HOLLOWS ? 1020 / 1024 : 1;
    const fit = Math.min(width / ratio, height);
    if (!fit) return;
    if (detail === USHAS && reframe && photo.firstElementChild instanceof HTMLImageElement) {
      photo.firstElementChild.style.height = fit + 'px';
    }
    const imageHeight = fit * scale;
    const boundX = Math.max(0, (imageHeight * ratio - width) / 2);
    const boundY = Math.max(0, (imageHeight - height) / 2);
    x = Math.max(-boundX, Math.min(boundX, reframe ? offsetX * imageHeight : x));
    y = Math.max(-boundY, Math.min(boundY, reframe ? offsetY * imageHeight : y));
    if (!reframe) {
      offsetX = x / imageHeight;
      offsetY = y / imageHeight;
    }
    photo.style.transform = `translate(${x}px,${y}px) scale(${scale})`;
  }

  function endGesture() {
    for (const id of pointers.keys()) {
      if (stage.hasPointerCapture(id)) stage.releasePointerCapture(id);
    }
    pointers.clear();
  }

  function reset() {
    scale = 1;
    x = y = offsetX = offsetY = 0;
    endGesture();
    updateTransform();
  }

  function loadFrame(preserveView = false) {
    const oldVideo = video;
    const item = frame(), current = ++token;
    if (oldVideo && Number.isFinite(oldVideo.duration)) position = oldVideo.currentTime;
    video = null;
    if (oldVideo) {
      oldVideo.pause();
      oldVideo.removeAttribute('src');
      oldVideo.load();
    }
    photo.replaceChildren();
    if (preserveView) endGesture();
    else reset();
    if (!replaySource()) { replay = false; position = 0; }
    if (!item) { loadState = 'idle'; return; }
    loadState = 'loading';
    const moving = replay ? replaySource() : null;
    if (moving) {
      const media = document.createElement('video');
      video = media;
      media.playsInline = true;
      media.muted = true;
      media.preload = 'auto';
      media.poster = `/textures/solar/${moving.file}`;
      media.setAttribute('aria-label', moving.instrument);
      media.addEventListener('loadedmetadata', () => {
        if (current !== token) return;
        media.currentTime = Math.min(position, Math.max(0, media.duration - 1 / REPLAY_FPS));
        paintPlayback();
      });
      media.addEventListener('loadeddata', () => {
        if (current !== token) return;
        loadState = 'ready';
        updateTransform(true);
        paint();
      });
      for (const name of ['play', 'pause', 'timeupdate', 'seeked', 'ended'] as const) {
        media.addEventListener(name, () => { if (current === token) paintPlayback(); });
      }
      media.addEventListener('error', () => {
        if (current !== token) return;
        loadState = 'error';
        paint();
      });
      photo.replaceChildren(media);
      media.src = `/textures/solar/${moving.movie}`;
      return;
    }
    const img = new Image();
    img.decoding = 'async';
    img.draggable = false;
    const opener = document.activeElement;
    img.onload = () => {
      if (current !== token) return;
      loadState = 'ready';
      photo.replaceChildren(img);
      updateTransform(true);
      paint();
      if (detail && opener === document.activeElement && opener?.matches(':focus-visible')) stage.focus({ preventScroll: true });
    };
    img.onerror = () => {
      if (current !== token) return;
      loadState = 'error';
      paint();
    };
    img.src = `/textures/solar/${item.file}`;
  }

  replayButton.addEventListener('click', () => {
    if (!replaySource()) return;
    replay = !replay;
    loadFrame(true);
    paint();
    onChange();
  });
  focusButton.addEventListener('click', () => {
    if (!replaySource() || loadState !== 'ready') return;
    if (video && Number.isFinite(video.duration)) {
      video.pause();
      video.currentTime = Math.min(SUN_REPLAY_FOCUS, video.duration);
      paintPlayback();
    }
    scale = 2.25;
    const size = Math.min(stage.clientWidth, stage.clientHeight) * scale;
    x = -0.23 * size;
    y = -0.096 * size;
    updateTransform();
  });
  playButton.addEventListener('click', () => {
    const media = video;
    if (!media || !Number.isFinite(media.duration)) return;
    if (media.paused) {
      if (media.ended) media.currentTime = 0;
      void media.play().catch(() => { if (media === video) paintPlayback(); });
    } else media.pause();
  });
  seek.addEventListener('input', () => {
    if (!video || !Number.isFinite(video.duration)) return;
    video.currentTime = Number(seek.value) / REPLAY_FPS + .0001;
    paintPlayback();
  });

  function zoom(factor: number) {
    scale = Math.max(1, Math.min(4, scale * factor));
    updateTransform();
  }

  stage.addEventListener('keydown', (event) => {
    if (stage.hidden || loadState !== 'ready' || event.target !== stage || document.activeElement !== stage
      || event.defaultPrevented || event.isComposing || event.ctrlKey || event.altKey || event.metaKey
      || (event.shiftKey && event.key !== '+')) return;
    const step = Math.min(stage.clientWidth, stage.clientHeight) / 8;
    switch (event.key) {
      case 'ArrowLeft': x -= step; break;
      case 'ArrowRight': x += step; break;
      case 'ArrowUp': y -= step; break;
      case 'ArrowDown': y += step; break;
      case '+': event.preventDefault(); return zoom(1.25);
      case '-': event.preventDefault(); return zoom(.8);
      case 'Home': event.preventDefault(); return reset();
      default: return;
    }
    event.preventDefault();
    updateTransform();
  });

  stage.addEventListener('wheel', (event) => {
    if (loadState !== 'ready') return;
    event.preventDefault();
    zoom(Math.exp(-event.deltaY * .0025));
  }, { passive: false });
  // As on the 3D canvas, keep a quick pan from suppressing the next tap on Back.
  stage.addEventListener('touchmove', event => {
    if (detail && loadState === 'ready' && event.cancelable) event.preventDefault();
  }, { passive: false });
  stage.addEventListener('pointerdown', (event) => {
    if (loadState !== 'ready' || event.button !== 0) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    stage.setPointerCapture(event.pointerId);
  });
  stage.addEventListener('pointermove', (event) => {
    const before = pointers.get(event.pointerId);
    if (!before) return;
    const next = { x: event.clientX, y: event.clientY };
    const other = [...pointers.entries()].find(([id]) => id !== event.pointerId)?.[1];
    pointers.set(event.pointerId, next);
    if (other) {
      const oldGap = Math.hypot(before.x - other.x, before.y - other.y);
      if (oldGap > 1) zoom(Math.hypot(next.x - other.x, next.y - other.y) / oldGap);
    } else {
      x += next.x - before.x;
      y += next.y - before.y;
      updateTransform();
    }
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    stage.addEventListener(name, (event) => pointers.delete(event.pointerId));
  }
  const resizeObserver = new ResizeObserver(() => {
    endGesture();
    updateTransform(true);
  });
  resizeObserver.observe(stage);

  return {
    frame,
    isArchive: () => visible && frame() !== null,
    isReplay: () => visible && replay && replaySource() !== null,
    pause: () => video?.pause(),
    connect: () => resizeObserver.observe(stage),
    dispose: () => {
      video?.pause();
      resizeObserver.disconnect();
    },
    reset,
    zoom,
    sync(active: 'sun' | 'ceres' | 'vesta' | 'mercury' | 'venus' | 'mars' | false, language: Lang, withoutModel = false) {
      lang = language;
      noModel = withoutModel;
      visible = !!active;
      occator.hidden = active !== 'ceres';
      octavia.hidden = active !== 'vesta';
      ushas.hidden = active !== 'venus';
      hollows.hidden = active !== 'mercury';
      hirise.hidden = active !== 'mars';
      if ((active !== 'sun' && index > 0) || ((detail === OCCATOR || detail === FACULA) && occator.hidden)
        || (detail === OCTAVIA && octavia.hidden) || (detail === HOLLOWS && hollows.hidden)
        || (detail === USHAS && ushas.hidden) || ((detail === HIRISE || detail === EJECTA) && hirise.hidden)) {
        index = 0;
        detail = null;
        loadFrame();
      }
      paint();
    },
  };
}

export interface SolarFocusCandidate {
  isConnected?: boolean;
  hidden?: boolean;
  disabled?: boolean;
  tabIndex?: number;
  getAttribute?(name: string): string | null;
  focus(): void;
}

export function resolveSolarRetryFocusTarget(
  canvas: SolarFocusCandidate | null | undefined,
  fallbacks: ReadonlyArray<SolarFocusCandidate | null | undefined>,
): SolarFocusCandidate | null {
  if (
    canvas
    && canvas.isConnected !== false
    && !canvas.hidden
    && (canvas.tabIndex ?? -1) >= 0
    && canvas.getAttribute?.('aria-hidden') !== 'true'
  ) {
    return canvas;
  }
  for (const el of fallbacks) {
    if (el && el.isConnected !== false && !el.hidden && !el.disabled) return el;
  }
  return null;
}
