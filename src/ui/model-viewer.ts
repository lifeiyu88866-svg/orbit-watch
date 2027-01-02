import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { MODELS, type ModelId } from '../scene/model-catalog';
import { frameModel, loadModelWithClips, planetGeometry } from '../scene/model-library';
import type { Lang } from '../i18n';

const MODEL_LOCALES: Record<Lang, string> = {
  en: 'en', zh: 'zh-CN', ja: 'ja-JP', ko: 'ko-KR',
  ru: 'ru-RU', es: 'es-ES', pt: 'pt-PT', fr: 'fr-FR',
};

const MODEL_UI: Record<Lang, string> = {
  en: 'WebGL context lost — waiting to restore…|Loading model…|Could not load this model. Choose another, or close and retry.|WebGL is unavailable on this device.|Named real-object reference · not a live configuration|Terrain and imagery reference · relief enhanced for visibility|Representative type · not an exact model of the tracked object|3D model gallery|Close|Model|Front|Top|Side|Reset view|Drag to rotate and scroll or pinch to zoom. Dimensions are mesh bounds (X × Y × Z); each model is individually fitted to the viewport.|Model bounds|Deep-space & planetary spacecraft · NASA 3D Resources public-domain 1:1 metric model|Close-up|Play|Pause',
  zh: 'WebGL 上下文已丢失，等待恢复…|正在加载模型…|模型加载失败。可切换到其他模型，或关闭后重试。|此设备无法开启 WebGL。|具名实物参考 · 非实时构型|地形与影像参考 · 浮雕为便于看清而增强|类别示意 · 并非所选轨道对象的精确模型|3D 模型图鉴|关闭|选择模型|正面|顶面|侧面|重置视角|拖动旋转，滚轮或双指缩放。尺寸是网格外包尺寸（X × Y × Z）；每个模型单独缩放至视窗，不用屏幕大小比较实物尺寸。|模型外包尺寸|深空与行星探测器 · NASA 3D Resources 公有领域 1:1 公制模型|特写|播放|暂停',
  ja: 'WebGL コンテキストが失われました。復旧を待っています…|モデルを読み込み中…|モデルを読み込めませんでした。別のモデルを選ぶか、閉じて再試行してください。|この端末では WebGL を利用できません。|実在機体の参考モデル · リアルタイム構成ではありません|地形と画像の参考モデル · 見やすさのため起伏を強調|代表形状 · 追跡対象そのものの正確なモデルではありません|3D モデル図鑑|閉じる|モデル|正面|上面|側面|視点リセット|ドラッグで回転、ホイールまたはピンチで拡大縮小します。寸法はメッシュ境界（X × Y × Z）で、各モデルは個別に枠へ合わせています。|モデル外形寸法|深宇宙・惑星探査機 · NASA 3D Resources パブリックドメイン 1:1 モデル|クローズアップ|再生|一時停止',
  ko: 'WebGL 컨텍스트가 손실되었습니다. 복구 대기 중…|모델 불러오는 중…|이 모델을 불러올 수 없습니다. 다른 모델을 선택하거나 닫고 다시 시도하세요.|이 기기에서는 WebGL을 사용할 수 없습니다.|실제 기체 참고 모델 · 실시간 구성 아님|지형 및 영상 참고 모델 · 가시성을 위해 기복 강조|유형 대표 모델 · 추적 대상의 정확한 모델은 아님|3D 모델 도감|닫기|모델|정면|위쪽|측면|시점 초기화|드래그하여 회전하고 스크롤 또는 핀치로 확대/축소하세요. 치수는 메시 경계(X × Y × Z)이며 각 모델은 개별적으로 화면에 맞춰집니다.|모델 외곽 치수|심우주·행성 탐사선 · NASA 3D Resources 퍼블릭 도메인 1:1 모델|확대 보기|재생|일시정지',
  ru: 'Контекст WebGL потерян — ожидание восстановления…|Загрузка модели…|Не удалось загрузить модель. Выберите другую или закройте и повторите.|WebGL недоступен на этом устройстве.|Справочная модель реального объекта · не текущая конфигурация|Рельеф и снимки · масштаб высот усилен для наглядности|Типовая схема · не точная модель отслеживаемого объекта|Галерея 3D-моделей|Закрыть|Модель|Спереди|Сверху|Сбоку|Сброс вида|Перетаскивайте для вращения, прокручивайте или сводите пальцы для масштаба. Размеры — габариты сетки (X × Y × Z); каждая модель масштабирована отдельно.|Габариты модели|Дальний космос и планеты · общественная 3D-модель NASA 3D Resources (1:1)|Крупный план|Воспроизвести|Пауза',
  es: 'Contexto WebGL perdido — esperando recuperación…|Cargando modelo…|No se pudo cargar este modelo. Elige otro o cierra y reintenta.|WebGL no está disponible en este dispositivo.|Referencia real con nombre · no es configuración en vivo|Referencia de terreno e imagen · relieve realzado para claridad|Tipo representativo · no es el modelo exacto del objeto|Galería de modelos 3D|Cerrar|Modelo|Frente|Superior|Lateral|Restablecer vista|Arrastra para girar y usa rueda o pellizco para acercar. Las dimensiones son límites de malla (X × Y × Z); cada modelo se ajusta por separado.|Límites del modelo|Sonda espacial y planetaria · modelo métrico 1:1 de NASA 3D Resources|Primer plano|Reproducir|Pausa',
  pt: 'Contexto WebGL perdido — aguardando restauração…|Carregando modelo…|Não foi possível carregar este modelo. Escolha outro ou feche e tente de novo.|WebGL indisponível neste dispositivo.|Referência real nomeada · não é configuração ao vivo|Referência de terreno e imagem · relevo realçado para visibilidade|Tipo representativo · não é o modelo exacto do objeto|Galeria de modelos 3D|Fechar|Modelo|Frente|Topo|Lado|Redefinir vista|Arraste para girar e role ou faça pinça para aproximar. As dimensões são limites da malha (X × Y × Z); cada modelo é ajustado separadamente.|Limites da malha|Sonda espacial e planetaria · modelo métrico 1:1 de NASA 3D Resources|Detalhe|Reproduzir|Pausar',
  fr: 'Contexte WebGL perdu — en attente de restauration…|Chargement du modèle…|Impossible de charger ce modèle. Choisissez-en un autre ou fermez et réessayez.|WebGL est indisponible sur cet appareil.|Référence réelle nommée · pas une configuration en direct|Référence terrain et imagerie · relief accentué pour la lisibilité|Type représentatif · pas un modèle exact de l’objet suivi|Galerie de modèles 3D|Fermer|Modèle|Face|Dessus|Côté|Réinitialiser la vue|Faites glisser pour tourner et zoomez à la molette ou au pincement. Les dimensions sont celles du maillage (X × Y × Z) ; chaque modèle est cadré séparément.|Dimensions du modèle|Sonde spatiale et planétaire · modèle métrique 1:1 NASA 3D Resources|Gros plan|Lecture|Pause',
};

const MODEL_NAMES: Record<Lang, string> = {
  en: 'International Space Station|Tiangong|Hubble Space Telescope|Earth|Moon|Starlink · V2 Mini example|Navigation satellite|Communications satellite|Weather satellite|Earth observation satellite|Inactive civil upper stage|3U CubeSat example|Data relay satellite|James Webb Space Telescope|Voyager 1|Cassini-Huygens|Parker Solar Probe|Juno|OSIRIS-REx|Perseverance Mars Rover|Ingenuity Mars Helicopter|Rosetta (Comet 67P)|InSight Mars Lander|Chandra X-ray Observatory|Dawn (Vesta & Ceres)|MESSENGER (Mercury)|Magellan (Venus)|Pioneer 10|Kepler Space Telescope|Lunar Reconnaissance Orbiter|Stardust (Comet Wild 2)|Deep Space 1|Mars Odyssey|Ulysses|Mars Global Surveyor|Clementine (Moon)|NEAR Shoemaker (433 Eros)|THEMIS (Magnetosphere)|IBEX (Heliosphere)|Cluster II (Magnetosphere)|MAVEN (Mars)|Sentinel-6 (Ocean Altimetry)|CloudSat (Cloud Radar)|Aquarius (Ocean Salinity)|Lunar Gateway|ICESat-2 (Laser Altimeter)|Apollo-Soyuz (ASTP)|DSN 70 m Antenna|Mars Reconnaissance Orbiter (MRO)|Project Gemini Spacecraft|QuikSCAT (Ocean Winds)|TESS (Exoplanet Hunter)|Aqua (EOS PM-1)|Aura (EOS CH-1)|TDRS (Data Relay Satellite)|Landsat 4/5 (Earth Observation)|DSN 34 m Antenna|Landsat 1–3 (Earth Observation)|Space Exploration Vehicle (SEV)|GRACE (Gravity Recovery)|CYGNSS (Cyclone Winds)|ACRIMSAT (Solar Irradiance)',
  zh: '国际空间站|中国空间站 · 天宫|哈勃空间望远镜|地球|月球|星链 · V2 Mini 示例|导航卫星|通信卫星|气象卫星|对地观测卫星|退役民用上面级|3U 立方星示例|数据中继卫星|詹姆斯·韦布空间望远镜|旅行者 1 号|卡西尼-惠更斯号|帕克太阳探测器|朱诺号|奥西里斯-雷克斯号|毅力号火星车|机智号火星直升机|罗塞塔号（67P 彗星）|洞察号火星着陆器|钱德拉 X 射线天文台|黎明号（灶神星与谷神星）|信使号（水星探测器）|麦哲伦号（金星探测器）|先驱者 10 号|开普勒太空望远镜|月球勘测轨道器|星尘号（维尔特 2 号彗星）|深空一号|火星奥德赛号|尤利西斯号|火星全球勘测者|克莱门汀号（月球探测器）|舒梅克探测器（爱神星 Eros）|西弥斯号（磁层探测器）|星际边界探测器（IBEX）|星簇二号（Cluster II）|马文号（火星大气探测）|哨兵 6 号（海洋测高）|云卫星（CloudSat）|宝瓶座号（海洋盐度）|月球门户空间站（Gateway）|冰云陆地高程卫星 2 号（ICESat-2）|阿波罗-联盟对接构型（ASTP）|深空网 70 米射电天线|火星勘测轨道器（MRO）|双子座飞船（Gemini）|快散卫星（QuikSCAT）|凌日系外行星巡天卫星（TESS）|阿卡号（Aqua 水循环卫星）|奥拉号（Aura 大气化学卫星）|跟踪与数据中继卫星（TDRS）|陆地卫星 4/5 号（Landsat）|深空网 34 米射电天线|陆地卫星 1–3 号（Landsat）|太空探索车（SEV）|重力场恢复与气候实验卫星（GRACE）|飓风全球导航卫星（CYGNSS）|太阳辐照度监测卫星（ACRIMSAT）',
  ja: '国際宇宙ステーション|中国宇宙ステーション · 天宮|ハッブル宇宙望遠鏡|地球|月|Starlink · V2 Mini 例|測位衛星|通信衛星|気象衛星|地球観測衛星|退役民間上段ロケット|3U キューブサット例|データ中継衛星|ジェイムズ・ウェッブ宇宙望遠鏡|ボイジャー 1 号|カッシーニ・ホイヘンス|パーカー・ソーラー・プローブ|ジュノー|オシリス・レックス|パーサヴィアランス火星探査車|インジェニュイティ火星ヘリコプター|ロゼッタ（67P 彗星）|インサイト火星着陸機|チャンドラ X 線観測衛星|ドーン（ベスタ・ケレス）|メッセンジャー（水星探査機）|マゼラン（金星探査機）|パイオニア 10 号|ケプラー宇宙望遠鏡|月周回衛星 LRO|スターダスト（ヴィルト第 2 彗星）|ディープ・スペース 1 号|マーズ・オデッセイ|ユリシーズ|マーズ・グローバル・サーベイヤー|クレメンタイン（月探査機）|NEAR シューメーカー（エロス）|THEMIS（磁気圏）|IBEX（太陽圏境界）|クラスター 2（磁気圏）|メイブン（火星大気）|センチネル 6（海洋高度）|クラウドサット（雲レーダー）|アクエリアス（海洋塩分）|ルナー・ゲートウェイ|ICESat-2（レーザー高度計）|アポロ・ソユーズ（ASTP）|DSN 70 m アンテナ|マーズ・リコネッサンス・オービター (MRO)|ジェミニ宇宙船|QuikSCAT（海上風観測）|TESS（系外惑星探査）|Aqua（水循環観測衛星）|Aura（大気化学観測衛星）|TDRS（データ中継衛星）|ランドサット 4/5 号（地球観測）|DSN 34 m アンテナ|ランドサット 1–3 号（地球観測）|宇宙探査車両（SEV）|重力回復・気候実験衛星（GRACE）|サイクロン全球航法衛星（CYGNSS）|太陽放射照度観測衛星（ACRIMSAT）',
  ko: '국제우주정거장|중국 우주정거장 · 톈궁|허블 우주망원경|지구|달|Starlink · V2 Mini 예시|항법 위성|통신 위성|기상 위성|지구관측 위성|퇴역 민간 상단 로켓|3U 큐브위성 예시|데이터 중계 위성|제임스 웹 우주망원경|보이저 1호|카시니-하위헌스|파커 태양 탐사선|주노|오시리스-렉스|퍼서비어런스 화성 로버|인저뉴어티 화성 헬리콥터|로제타 (67P 혜성)|인사이트 화성 착륙선|찬드라 X선 망원경|돈 (베스타·세레스)|메신저 (수성 탐사선)|마젤란 (금성 탐사선)|파이오니어 10호|케플러 우주망원경|달 정찰 궤도선 (LRO)|스타더스트 (빌트 2 혜성)|딥 스페이스 1호|마스 오디세이|율리시스|마스 글로벌 서베이어|클레멘타인 (달 탐사선)|NEAR 슈메이커 (에로스)|THEMIS (자기권)|IBEX (태양권 경계)|클러스터 2 (자기권)|메이븐 (화성 대기)|센티넬-6 (해양 고도계)|클라우드샛 (구름 레이더)|아쿠아리우스 (해양 염분)|루나 게이트웨이|ICESat-2 (레이저 고도계)|아폴로-소유즈 (ASTP)|DSN 70 m 안테나|화성 정찰 궤도선 (MRO)|제미니 우주선|QuikSCAT (해상풍 관측)|TESS (외계행성 탐사)|Aqua (물 순환 위성)|Aura (대기화학 위성)|TDRS (데이터 중계 위성)|랜드샛 4/5호 (지구관측)|DSN 34 m 안테나|랜드샛 1–3호 (지구관측)|우주 탐사 차량 (SEV)|중력장 회복 위성 (GRACE)|CYGNSS (열대저기압 해상풍)|ACRIMSAT (태양 복사조도)',
  ru: 'Международная космическая станция|Тяньгун|Космический телескоп Хаббл|Земля|Луна|Starlink · пример V2 Mini|Навигационный спутник|Спутник связи|Метеоспутник|Спутник ДЗЗ|Отработавшая гражданская ступень|Пример кубсата 3U|Спутник-ретранслятор|Космический телескоп Джеймс Уэбб|Вояджер-1|Кассини–Гюйгенс|Паркер (солнечный зонд)|Юнона|Осирис-Рекс|Марсоход Персеверанс|Вертолёт Индженьюити|Розетта (комета 67P)|Посадочный модуль InSight|Обсерватория Чандра|Dawn (Веста и Церера)|MESSENGER (Меркурий)|Магеллан (Венера)|Пионер-10|Космический телескоп Кеплер|Лунный разведывательный орбитер (LRO)|Стардаст (комета Вильда 2)|Дип Спейс 1|Марс Одиссей|Улисс|Марс Глобал Сервейор|Клементина (Луна)|NEAR Шумейкер (433 Эрос)|THEMIS (магнитосфера)|IBEX (гелиосфера)|Cluster II (магнитосфера)|MAVEN (Марс)|Sentinel-6 (альтиметрия океана)|CloudSat (радар облачности)|Aquarius (солёность океана)|Лунный шлюз (Gateway)|ICESat-2 (лазерный альтиметр)|Аполлон-Союз (ЭПАС)|Антенна DSN 70 м|Марсианский разведывательный орбитер (MRO)|Космический корабль Джемини|QuikSCAT (ветры океана)|TESS (поиск экзопланет)|Aqua (водный цикл)|Aura (химия атмосферы)|TDRS (спутник-ретранслятор)|Landsat 4/5 (ДЗЗ)|Антенна DSN 34 м|Landsat 1–3 (ДЗЗ)|Планетоход SEV (NASA)|GRACE (гравиметрия Земли)|CYGNSS (ветры циклонов)|ACRIMSAT (солнечная радиация)',
  es: 'Estación Espacial Internacional|Tiangong|Telescopio espacial Hubble|Tierra|Luna|Starlink · ejemplo V2 Mini|Satélite de navegación|Satélite de comunicaciones|Satélite meteorológico|Satélite de observación|Etapa superior civil inactiva|Ejemplo CubeSat 3U|Satélite de retransmisión|Telescopio espacial James Webb|Voyager 1|Cassini-Huygens|Sonda solar Parker|Juno|OSIRIS-REx|Rover Perseverance (Marte)|Helicóptero Ingenuity (Marte)|Rosetta (cometa 67P)|Módulo de aterrizaje InSight|Observatorio Chandra|Dawn (Vesta y Ceres)|MESSENGER (Mercurio)|Magallanes (Venus)|Pioneer 10|Telescopio espacial Kepler|Orbitador de Reconocimiento Lunar (LRO)|Stardust (cometa Wild 2)|Sonda Deep Space 1|Mars Odyssey|Ulysses|Mars Global Surveyor|Clementine (Luna)|NEAR Shoemaker (433 Eros)|THEMIS (Magnetosfera)|IBEX (Heliosfera)|Cluster II (Magnetosfera)|MAVEN (Marte)|Sentinel-6 (Altimetría oceánica)|CloudSat (Radar de nubes)|Aquarius (Salinidad oceánica)|Estación Lunar Gateway|ICESat-2 (Altímetro láser)|Apolo-Soyuz (ASTP)|Antena DSN 70 m|Orbitador de Reconocimiento de Marte (MRO)|Nave espacial Gemini|QuikSCAT (Vientos oceánicos)|TESS (Cazador de exoplanetas)|Aqua (Ciclo del agua)|Aura (Química atmosférica)|TDRS (Satélite de retransmisión)|Landsat 4/5 (Observación terrestre)|Antena DSN 34 m|Landsat 1–3 (Observación terrestre)|Vehículo de Exploración Espacial (SEV)|GRACE (Gravedad y clima)|CYGNSS (Vientos ciclónicos)|ACRIMSAT (Irradiancia solar)',
  pt: 'Estação Espacial Internacional|Tiangong|Telescópio Espacial Hubble|Terra|Lua|Starlink · exemplo V2 Mini|Satélite de navegação|Satélite de comunicações|Satélite meteorológico|Satélite de observação|Estágio superior civil inativo|Exemplo CubeSat 3U|Satélite de retransmissão|Telescópio Espacial James Webb|Voyager 1|Cassini-Huygens|Sonda Solar Parker|Juno|OSIRIS-REx|Rover Perseverance (Marte)|Helicóptero Ingenuity (Marte)|Rosetta (cometa 67P)|Sonda InSight (Marte)|Observatório Chandra|Dawn (Vesta e Ceres)|MESSENGER (Mercúrio)|Magalhães (Vênus)|Pioneer 10|Telescópio Espacial Kepler|Orbitador de Reconhecimento Lunar (LRO)|Stardust (cometa Wild 2)|Sonda Deep Space 1|Mars Odyssey|Ulysses|Mars Global Surveyor|Clementine (Lua)|NEAR Shoemaker (433 Eros)|THEMIS (Magnetosfera)|IBEX (Heliosfera)|Cluster II (Magnetosfera)|MAVEN (Marte)|Sentinel-6 (Altimetria oceânica)|CloudSat (Radar de nuvens)|Aquarius (Salinidade oceânica)|Estação Lunar Gateway|ICESat-2 (Altímetro a laser)|Apollo-Soyuz (ASTP)|Antena DSN 70 m|Orbitador de Reconhecimento de Marte (MRO)|Espaçonave Gemini|QuikSCAT (Ventos oceânicos)|TESS (Caçador de exoplanetas)|Aqua (Ciclo da água)|Aura (Química atmosférica)|TDRS (Satélite de retransmissão)|Landsat 4/5 (Observação da Terra)|Antena DSN 34 m|Landsat 1–3 (Observação da Terra)|Veículo de Exploração Espacial (SEV)|GRACE (Gravidade e clima)|CYGNSS (Ventos de ciclones)|ACRIMSAT (Irradiância solar)',
  fr: 'Station spatiale internationale|Tiangong|Télescope spatial Hubble|Terre|Lune|Starlink · exemple V2 Mini|Satellite de navigation|Satellite de télécommunications|Satellite météo|Satellite d’observation|Étage supérieur civil inactif|Exemple CubeSat 3U|Satellite relais|Télescope spatial James-Webb|Voyager 1|Cassini-Huygens|Sonde solaire Parker|Juno|OSIRIS-REx|Rover Perseverance (Mars)|Hélicoptère Ingenuity (Mars)|Rosetta (comète 67P)|Atterrisseur InSight (Mars)|Observatoire Chandra|Dawn (Vesta et Cérès)|MESSENGER (Mercure)|Magellan (Vénus)|Pioneer 10|Télescope spatial Kepler|Orbiteur de reconnaissance lunaire (LRO)|Stardust (comète Wild 2)|Sonde Deep Space 1|Mars Odyssey|Ulysses|Mars Global Surveyor|Clementine (Lune)|NEAR Shoemaker (433 Eros)|THEMIS (Magnétosphère)|IBEX (Héliosphère)|Cluster II (Magnétosphère)|MAVEN (Mars)|Sentinel-6 (Altimétrie océanique)|CloudSat (Radar de nuages)|Aquarius (Salinité océanique)|Station lunaire Gateway|ICESat-2 (Altimètre laser)|Apollo-Soyouz (ASTP)|Antenne DSN 70 m|Orbiteur de reconnaissance de Mars (MRO)|Vaisseau spatial Gemini|QuikSCAT (Vents océaniques)|TESS (Chasseur d’exoplanètes)|Aqua (Cycle de l’eau)|Aura (Chimie atmosphérique)|TDRS (Satellite relais)|Landsat 4/5 (Observation de la Terre)|Antenne DSN 34 m|Landsat 1–3 (Observation de la Terre)|Véhicule d’exploration spatiale (SEV)|GRACE (Gravité et climat)|CYGNSS (Vents cycloniques)|ACRIMSAT (Irradiance solaire)',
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

type TargetBody = 'comet67p' | 'sun' | 'moon' | 'mercury' | 'venus' | 'mars' | 'ceres' | 'vesta' | 'sgra' | 'observable' | 'heliopause';
const MODEL_BODY_TARGETS: Partial<Record<ModelId, TargetBody>> = {
  hubble: 'observable',
  tess: 'observable',
  rosetta: 'comet67p',
  ulysses: 'sun',
  acrimsat: 'sun',
  clementine: 'moon',
  gateway: 'moon',
  sev: 'moon',
  ibex: 'heliopause',
  dsn70: 'heliopause',
  dsn34: 'heliopause',
  messenger: 'mercury',
  magellan: 'venus',
  perseverance: 'mars',
  ingenuity: 'mars',
  insight: 'mars',
  odyssey: 'mars',
  mgs: 'mars',
  maven: 'mars',
  mro: 'mars',
  dawn: 'ceres',
  chandra: 'sgra',
};
const MODEL_SECONDARY_TARGETS: Partial<Record<ModelId, TargetBody>> = {
  dawn: 'vesta',
};
const MODEL_BODY_LABELS: Record<Exclude<TargetBody, 'comet67p'>, Record<Lang, string>> = {
  sun: {
    en: 'View Sun ↗', zh: '查看太阳 ↗', ja: '太陽を見る ↗', ko: '태양 보기 ↗',
    ru: 'Открыть Солнце ↗', es: 'Ver el Sol ↗', pt: 'Ver o Sol ↗', fr: 'Voir le Soleil ↗',
  },
  moon: {
    en: 'View Moon ↗', zh: '查看月球 ↗', ja: '月を見る ↗', ko: '달 보기 ↗',
    ru: 'Открыть Луну ↗', es: 'Ver la Luna ↗', pt: 'Ver a Lua ↗', fr: 'Voir la Lune ↗',
  },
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
  observable: {
    en: 'Observable Universe ↗', zh: '查看可观测宇宙 ↗', ja: '観測可能な宇宙 ↗', ko: '관측 가능한 우주 ↗',
    ru: 'Наблюдаемая Вселенная ↗', es: 'Universo observable ↗', pt: 'Universo observável ↗', fr: 'Univers observable ↗',
  },
  heliopause: {
    en: 'View Heliopause ↗', zh: '查看日球层顶 ↗', ja: 'ヘリオポーズを見る ↗', ko: '태양권계면 보기 ↗',
    ru: 'Открыть гелиопаузу ↗', es: 'Ver heliopausa ↗', pt: 'Ver heliopausa ↗', fr: 'Voir l’héliopause ↗',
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
  obliqueDist?: number;
  minDistance?: number;
}

const MODEL_CAMERA_PRESETS: Partial<Record<ModelId, ModelCameraPreset>> = {
  jwst: {
    // Tighten default framing so the 18 hexagonal gold mirror segments read larger during gentle drift
    oblique: [0.56, 0.36, 0.74],
    obliqueTarget: [0, 0.04, 0],
    obliqueDistScale: 0.86,
    closeupTarget: [0, 0.24, -0.06],
    closeupDir: [0.54, 0.28, 0.79],
    closeupDist: 0.86,
  },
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
  lro: {
    // Frame blue 3-panel solar array, gold propulsion collar, articulated HGA dish & white radiator
    oblique: [0.64, -0.30, -0.71],
    obliqueDistScale: 0.96,
    closeupDir: [0.58, -0.22, -0.78],
    closeupDist: 1.15,
  },
  stardust: {
    oblique: [0.58, 0.34, 0.74],
    obliqueDistScale: 0.96,
    closeupDir: [0.52, 0.28, 0.81],
    closeupDist: 1.08,
  },
  ds1: {
    oblique: [0.36, 0.22, 0.91],
    obliqueTarget: [0, -0.09, 0],
    obliqueDistScale: 0.98,
    closeupTarget: [0, -0.10, 0],
    closeupDir: [0.42, 0.18, 0.89],
    closeupDist: 0.94,
  },
  odyssey: {
    oblique: [0.56, 0.36, 0.75],
    obliqueDistScale: 0.94,
    closeupDir: [0.50, 0.28, 0.82],
    closeupDist: 1.02,
  },
  ulysses: {
    // Frame the golden bus, 1.65 m HGA dish, and RTG instead of the 7.5 m hair-thin dipole envelope
    oblique: [0.64, 0.42, 0.64],
    obliqueTarget: [0, 0.085, 0.035],
    obliqueDist: 0.48,
    closeupTarget: [0, 0.095, 0.04],
    closeupDir: [0.58, 0.36, 0.73],
    closeupDist: 0.38,
  },
  mgs: {
    oblique: [0.64, 0.28, 0.71],
    obliqueDistScale: 0.94,
    closeupDir: [0.58, 0.24, 0.78],
    closeupDist: 1.02,
  },
  clementine: {
    oblique: [0.56, 0.34, 0.75],
    obliqueDistScale: 0.94,
    closeupDir: [0.48, 0.26, 0.84],
    closeupDist: 1.02,
  },
  near: {
    oblique: [0.54, 0.44, 0.72],
    obliqueDistScale: 0.95,
    closeupDir: [0.48, 0.38, 0.79],
    closeupDist: 1.02,
  },
  themis: {
    // Frame the octagonal gold/solar bus prominently while Top/Side still reveal all 4 wire booms
    oblique: [0.58, 0.42, 0.70],
    obliqueTarget: [0, 0.02, 0],
    obliqueDist: 0.80,
    closeupTarget: [0, 0.02, 0],
    closeupDir: [0.52, 0.34, 0.78],
    closeupDist: 0.46,
  },
  ibex: {
    oblique: [0.55, 0.42, 0.72],
    obliqueDistScale: 0.94,
    closeupDir: [0.48, 0.35, 0.80],
    closeupDist: 1.00,
  },
  cluster2: {
    // Frame the 2.9 m gold/silver drum & 10.3 m instrument booms instead of the 88 m hair-thin wire booms
    oblique: [0.56, 0.44, 0.70],
    obliqueTarget: [0, 0.002, -0.01],
    obliqueDist: 0.28,
    closeupTarget: [0, 0, 0],
    closeupDir: [0.52, 0.36, 0.77],
    closeupDist: 0.13,
    minDistance: 0.10,
  },
  maven: {
    // Frame gull-wing solar panels, gold MLI bus, silver HGA cone, APP deck & LPW dipole booms
    oblique: [0.52, 0.44, -0.73],
    obliqueTarget: [0, 0.08, 0.05],
    obliqueDistScale: 0.72,
    closeupTarget: [0, 0.06, 0.04],
    closeupDir: [0.46, 0.36, -0.81],
    closeupDist: 0.78,
  },
  sentinel6: {
    // Show copper-gold A-frame bus, glossy solar roof array & circular radar/LRA ring without clipping
    oblique: [-0.64, 0.46, 0.62],
    obliqueTarget: [0, -0.02, 0],
    obliqueDistScale: 1.04,
    closeupTarget: [-0.20, 0, 0],
    closeupDir: [-0.52, 0.42, 0.74],
    closeupDist: 1.02,
  },
  cloudsat: {
    // Frame the 6 bronze-gold textured solar wings, dark crinkled MLI bus & twin thruster nozzles
    oblique: [-0.56, 0.34, -0.75],
    obliqueDistScale: 0.96,
    closeupDir: [-0.50, 0.28, -0.82],
    closeupDist: 0.98,
  },
  aquarius: {
    // Frame the giant offset L-band reflector dish, triple feed horns, gold cylinder & twin solar wings
    oblique: [0.64, 0.28, 0.72],
    obliqueDistScale: 1.02,
    closeupTarget: [-0.08, 0.16, 0],
    closeupDir: [0.58, 0.24, 0.78],
    closeupDist: 1.32,
  },
  gateway: {
    // Frame the full 39.1 m ROSA solar wingspan alongside PPE, HALO, iHab, ERMXL & robotic arm
    oblique: [0.58, 0.34, 0.74],
    obliqueDistScale: 0.76,
    closeupTarget: [0, -0.22, 0],
    closeupDir: [0.54, 0.28, 0.79],
    closeupDist: 1.34,
  },
  icesat2: {
    // Showcase crinkled silver MLI bus & deep-blue solar wing; close-up pivots to the ATLAS laser baffle
    oblique: [0.60, 0.38, 0.70],
    obliqueDistScale: 1.02,
    closeupTarget: [0.18, 0.02, -0.24],
    closeupDir: [-0.54, 0.32, -0.78],
    closeupDist: 1.12,
  },
  'apollo-soyuz': {
    // Frame both the Apollo CSM (with US flag) & Soyuz 19 (with USSR flag & blue solar wings) + docking module
    oblique: [0.46, 0.28, 0.84],
    obliqueDistScale: 0.94,
    closeupTarget: [0.06, 0.02, 0],
    closeupDir: [0.36, 0.24, 0.90],
    closeupDist: 1.18,
  },
  dsn70: {
    // Hero 3/4 view showing the 70 m parabolic dish, quadripod feed tower, lattice truss, red stairs & pedestal
    oblique: [0.66, 0.34, 0.67],
    obliqueDistScale: 0.92,
    closeupTarget: [0, -0.14, 0],
    closeupDir: [0.64, 0.16, 0.75],
    closeupDist: 1.16,
  },
  mro: {
    // Showcase gold Kapton bus, twin solar wings, SHARAD dipole boom, HiRISE barrel & 3 m HGA dish
    oblique: [0.58, 0.28, 0.76],
    obliqueDistScale: 0.94,
    closeupTarget: [0, -0.06, 0.04],
    closeupDir: [0.52, 0.22, 0.82],
    closeupDist: 1.36,
  },
  gemini: {
    // Full vertical profile showing titanium reentry cabin, US flag, gold rings & fluted white adapter module
    oblique: [0.58, 0.20, 0.79],
    obliqueDistScale: 0.98,
    closeupTarget: [0, 0.22, 0],
    closeupDir: [0.46, 0.18, 0.87],
    closeupDist: 1.06,
  },
  quikscat: {
    // Frame twin deep-blue solar wings, crinkled foil bus, twin thruster nozzles & SeaWinds dish
    oblique: [0.58, 0.24, 0.78],
    obliqueDistScale: 0.94,
    closeupTarget: [0, -0.20, 0],
    closeupDir: [0.54, 0.16, 0.83],
    closeupDist: 1.06,
  },
  tess: {
    // Showcase the 4 wide-field exoplanet camera hoods inside the MLI sunshade & side Ka-band dish
    oblique: [0.58, 0.42, 0.70],
    obliqueDistScale: 0.92,
    closeupTarget: [0, 0.22, 0],
    closeupDir: [0.52, 0.46, 0.72],
    closeupDist: 1.02,
  },
  aqua: {
    // Frame Aqua EOS PM-1 solar-cell front (-X) & crinkled MLI instrument bus (+Y)
    oblique: [-0.66, 0.24, 0.71],
    obliqueDistScale: 0.92,
    closeupTarget: [0, 0.68, 0],
    closeupDir: [-0.56, 0.22, 0.80],
    closeupDist: 1.18,
  },
  aura: {
    // Frame Aura EOS CH-1 solar-cell front (+Z), MLS dish & atmospheric chemistry bus (+Y)
    oblique: [0.60, 0.28, 0.75],
    obliqueDistScale: 0.92,
    closeupTarget: [0, 0.66, 0],
    closeupDir: [0.54, 0.22, 0.81],
    closeupDist: 1.24,
  },
  tdrs: {
    // Frame TDRS-B dual open-lattice parabolic dishes, silver bus & solar wings (+X, +Z)
    oblique: [0.68, 0.36, 0.64],
    obliqueDistScale: 0.86,
    closeupTarget: [0, 0.08, 0],
    closeupDir: [0.62, 0.32, 0.72],
    closeupDist: 1.24,
  },
  landsat45: {
    // Frame Landsat 4/5 sunlit deep-blue 4-panel PV solar grid, gold Kapton MLI & HGA dish (-X, -Z)
    oblique: [-0.66, 0.34, -0.67],
    obliqueDistScale: 0.94,
    closeupTarget: [0.02, 0.06, 0],
    closeupDir: [-0.58, 0.24, -0.78],
    closeupDist: 2.28,
  },
  dsn34: {
    // Frame DSN 34 m beam-waveguide dish, quadripod feed tower & red service walkways
    oblique: [0.64, 0.34, 0.69],
    obliqueDistScale: 0.94,
    closeupTarget: [0, 0.08, 0],
    closeupDir: [0.58, 0.22, 0.78],
    closeupDist: 1.18,
  },
  landsat123: {
    // Frame Landsat 1–3 corrugated drum bus, open trusswork & dual solar-cell wings
    oblique: [-0.62, 0.28, -0.73],
    obliqueDistScale: 0.92,
    closeupTarget: [0, 0.02, 0],
    closeupDir: [-0.54, 0.24, -0.81],
    closeupDist: 1.24,
  },
  sev: {
    // Frame NASA Space Exploration Vehicle cockpit, 12-wheel chassis & rear docking/suitport bay
    oblique: [0.66, 0.28, 0.69],
    obliqueDistScale: 0.94,
    closeupTarget: [0, 0.08, 0.14],
    closeupDir: [0.58, 0.22, 0.78],
    closeupDist: 1.26,
  },
  grace: {
    // Frame GRACE trapezoidal blue solar-cell body & front microwave horn aperture
    oblique: [0.62, 0.36, 0.69],
    obliqueDistScale: 0.96,
    closeupTarget: [0.02, 0.03, 0.08],
    closeupDir: [0.64, 0.34, 0.69],
    closeupDist: 1.56,
  },
  cygnss: {
    // Frame CYGNSS gold DDMI delay-Doppler radar patch arrays & twin solar panels
    oblique: [0.58, 0.28, 0.76],
    obliqueDistScale: 0.94,
    closeupTarget: [0, 0, 0],
    closeupDir: [0.52, 0.24, 0.82],
    closeupDist: 1.02,
  },
  acrimsat: {
    // Frame ACRIMSAT 4 blue solar-cell arrays, brushed silver collar & gold octagonal bus
    oblique: [0.58, 0.44, 0.69],
    obliqueDistScale: 0.94,
    closeupTarget: [0, 0.14, 0],
    closeupDir: [0.54, 0.40, 0.74],
    closeupDist: 1.18,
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
    pioneer10: n[27], kepler: n[28], lro: n[29],
    stardust: n[30], ds1: n[31],
    odyssey: n[32], ulysses: n[33], mgs: n[34],
    clementine: n[35], near: n[36],
    themis: n[37], ibex: n[38], cluster2: n[39],
    maven: n[40], sentinel6: n[41],
    cloudsat: n[42], aquarius: n[43],
    gateway: n[44], icesat2: n[45],
    'apollo-soyuz': n[46], dsn70: n[47],
    mro: n[48], gemini: n[49],
    quikscat: n[50], tess: n[51],
    aqua: n[52], aura: n[53],
    tdrs: n[54], landsat45: n[55],
    dsn34: n[56], landsat123: n[57],
    sev: n[58], grace: n[59],
    cygnss: n[60], acrimsat: n[61],
  };
  return {
    locale: MODEL_LOCALES[key],
    lost: p[0], loading: p[1], loadFailed: p[2], noWebgl: p[3],
    ref: p[4], planet: p[5], rep: p[6], title: p[7],
    close: p[8], selectLabel: p[9], front: p[10], top: p[11],
    side: p[12], reset: p[13], help: p[14], bounds: p[15], deepSpace: p[16], closeup: p[17], play: p[18], pause: p[19],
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

function makeViewerStarfield(): THREE.Points {
  let a = 20270109 >>> 0;
  const rng = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const count = 420;
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const phases = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const theta = rng() * Math.PI * 2;
    const phi = Math.acos(2 * rng() - 1);
    const r = 11.5 + rng() * 9.0;
    pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    pos[i * 3 + 1] = r * Math.cos(phi);
    pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    const temp = rng();
    const lum = 0.55 + rng() * 0.45;
    col[i * 3] = lum * (temp < 0.25 ? 1.0 : temp > 0.72 ? 0.80 : 0.94);
    col[i * 3 + 1] = lum * (temp < 0.25 ? 0.88 : temp > 0.72 ? 0.90 : 0.96);
    col[i * 3 + 2] = lum * (temp < 0.25 ? 0.72 : 1.0);
    sizes[i] = 1.4 + Math.pow(rng(), 2.6) * 3.0;
    phases[i] = rng() * Math.PI * 2;
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geom.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geom.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geom.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uDpr: { value: Math.min(window.devicePixelRatio || 1, 2) },
    },
    vertexShader: `
      attribute vec3 color;
      attribute float aSize;
      attribute float aPhase;
      uniform float uTime;
      uniform float uDpr;
      varying vec3 vColor;
      varying float vTwinkle;
      void main() {
        vColor = color;
        vTwinkle = 0.62 + 0.38 * sin(uTime * 1.45 + aPhase);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * uDpr;
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vTwinkle;
      void main() {
        float d = length(gl_PointCoord - vec2(0.5)) * 2.0;
        if (d > 1.0) discard;
        float a = exp(-d * d * 3.2) * (1.0 - smoothstep(0.7, 1.0, d));
        gl_FragColor = vec4(vColor, a * 0.72 * vTwinkle);
      }
    `,
    transparent: true,
    depthWrite: false,
  });
  return new THREE.Points(geom, mat);
}

let sharedPlumeOuterGeom: THREE.CylinderGeometry | null = null;
let sharedPlumeInnerGeom: THREE.CylinderGeometry | null = null;

function getPlumeGeometries() {
  if (!sharedPlumeOuterGeom) {
    // Shift geometry down by height/2 so the top rim stays anchored at y = 0 under Y scaling
    sharedPlumeOuterGeom = new THREE.CylinderGeometry(0.065, 0.25, 0.95, 32, 1, true);
    sharedPlumeOuterGeom.translate(0, -0.475, 0);
  }
  if (!sharedPlumeInnerGeom) {
    sharedPlumeInnerGeom = new THREE.CylinderGeometry(0.038, 0.115, 0.56, 24, 1, true);
    sharedPlumeInnerGeom.translate(0, -0.28, 0);
  }
  return { outerGeom: sharedPlumeOuterGeom, innerGeom: sharedPlumeInnerGeom };
}

const PLUME_VS = `
  varying vec2 vUv;
  varying vec3 vNormalV;
  varying vec3 vViewPos;
  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mv.xyz;
    vNormalV = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mv;
  }
`;

const PLUME_FS = `
  uniform float uTime;
  uniform float uPulse;
  uniform float uOpacity;
  uniform float uEdgePow;
  uniform vec3 uColor;
  varying vec2 vUv;
  varying vec3 vNormalV;
  varying vec3 vViewPos;
  void main() {
    float facing = abs(dot(normalize(vNormalV), normalize(vViewPos)));
    // Fresnel side-edge fade eliminates hard straight outer silhouette lines close up
    float edge = smoothstep(0.06, 0.88, pow(clamp(facing, 0.0, 1.0), uEdgePow));
    float axial = pow(clamp(vUv.y, 0.0, 1.0), 1.55);
    float throat = smoothstep(0.0, 0.05, 1.0 - vUv.y);
    float ripple = 0.90 + 0.10 * sin(vUv.y * 20.0 + uTime * 9.5);
    float a = edge * axial * (0.68 + 0.32 * throat) * ripple * uOpacity * uPulse;
    gl_FragColor = vec4(uColor * (0.95 + 0.42 * axial * axial), a);
  }
`;

function makeIonPlume(): { group: THREE.Group; update: (t: number) => void } {
  const group = new THREE.Group();
  const { outerGeom, innerGeom } = getPlumeGeometries();
  const makeMat = (color: string, opacity: number, edgePow: number) => new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPulse: { value: 1 },
      uOpacity: { value: opacity },
      uEdgePow: { value: edgePow },
      uColor: { value: new THREE.Color(color) },
    },
    vertexShader: PLUME_VS,
    fragmentShader: PLUME_FS,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const coneMat = makeMat('#4fc3ff', 0.72, 1.75);
  const cone = new THREE.Mesh(outerGeom, coneMat);
  group.add(cone);
  const innerMat = makeMat('#daf7ff', 0.92, 1.3);
  const inner = new THREE.Mesh(innerGeom, innerMat);
  group.add(inner);
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
    g.addColorStop(0, '#e8fbff');
    g.addColorStop(0.32, '#49c5ff');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const glowMat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const glow = new THREE.Sprite(glowMat);
  glow.scale.set(0.56, 0.56, 1);
  glow.position.y = -0.04;
  group.add(glow);
  return {
    group,
    update: (t: number) => {
      const pulse = 0.82 + 0.18 * Math.sin(t * 7.5) + 0.08 * Math.sin(t * 17.3);
      const innerPulse = 0.9 + 0.15 * Math.cos(t * 11.2);
      cone.scale.set(1, pulse, 1);
      coneMat.uniforms.uTime.value = t;
      coneMat.uniforms.uPulse.value = pulse;
      inner.scale.set(1, innerPulse, 1);
      innerMat.uniforms.uTime.value = t;
      innerMat.uniforms.uPulse.value = innerPulse;
      glow.scale.set(0.54 * pulse, 0.54 * pulse, 1);
      glowMat.opacity = 0.78 * pulse;
    },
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
  const playBtn = document.createElement('button');
  playBtn.id = 'models-play';
  playBtn.type = 'button';
  playBtn.className = 'ghost';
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
  controlsGroup.append(playBtn, cometLink, secondaryLink);
  const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  let playing = !reducedMotion();
  let userDragging = false;
  let dragResumeAt = 0;
  let animRaf = 0;
  let lastFrameMs = 0;
  let elapsedAnim = 0;
  let mixer: THREE.AnimationMixer | null = null;
  let starfield: THREE.Points | null = null;
  let rotorPivots: Array<{ obj: THREE.Object3D; speed: number }> = [];
  let ionPlume: { group: THREE.Group; update: (t: number) => void } | null = null;
  let contextLost = false;
  let handingOff = false;
  let cancelJump: (() => void) | null = null;
  const waitForSolarStep = (step: () => boolean) => {
    cancelJump?.();
    if (step()) return;
    let settled = false;
    let raf = 0;
    const observer = new MutationObserver(() => {
      if (settled || raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        if (!settled && step()) cleanup();
      });
    });
    const timer = window.setTimeout(() => cleanup(), 25_000);
    const cleanup = () => {
      if (settled) return;
      settled = true;
      if (raf) cancelAnimationFrame(raf);
      clearTimeout(timer);
      observer.disconnect();
      if (cancelJump === cleanup) cancelJump = null;
    };
    cancelJump = cleanup;
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['open', 'hidden', 'aria-pressed'],
    });
  };
  const jumpToTarget = (targetBody: TargetBody | undefined) => {
    if (!targetBody) return;
    if (targetBody === 'moon') {
      const lunarOpen = document.getElementById('lunar-open') as HTMLButtonElement | null;
      if (!lunarOpen) return;
      handingOff = true;
      dialog.close();
      handingOff = false;
      if (lunarOpen.getAttribute('aria-pressed') !== 'true') lunarOpen.click();
      const deadline = performance.now() + 8_000;
      const tryMoon = () => {
        const moonBtn = document.getElementById('lunar-moon') as HTMLButtonElement | null;
        if (moonBtn) {
          if (moonBtn.getAttribute('aria-pressed') !== 'true') moonBtn.click();
          return;
        }
        if (performance.now() < deadline) requestAnimationFrame(tryMoon);
      };
      requestAnimationFrame(tryMoon);
      return;
    }
    const solarOpen = document.getElementById('solar-open') as HTMLButtonElement | null;
    if (!solarOpen) return;
    handingOff = true;
    dialog.close();
    handingOff = false;
    solarOpen.click();
    if (targetBody === 'sgra' || targetBody === 'observable' || targetBody === 'heliopause') {
      let layerClicked = targetBody !== 'sgra';
      waitForSolarStep(() => {
        const solarDlg = document.getElementById('solar-dialog') as HTMLDialogElement | null;
        if (!solarDlg?.open) return false;
        const toggle = document.getElementById('solar-cosmic') as HTMLButtonElement | null;
        if (!toggle) return false;
        if (toggle.getAttribute('aria-pressed') !== 'true') {
          toggle.click();
          if (toggle.getAttribute('aria-pressed') !== 'true') return false;
        }
        const panel = document.getElementById('solar-cosmic-panel');
        if (!panel || panel.hidden) return false;
        if (targetBody === 'sgra') {
          if (!layerClicked) {
            const layerBtn = panel.querySelector('button[data-layer="milky-way"]') as HTMLButtonElement | null;
            if (!layerBtn) return false;
            layerBtn.click();
            layerClicked = true;
          }
          const pin = panel.querySelector('button[data-obj="sgra"]') as HTMLButtonElement | null;
          if (!pin) return false;
          pin.click();
          (panel.querySelector('.cosmic-deep-section') ?? pin).scrollIntoView({ block: 'nearest' });
          return true;
        }
        const selector = targetBody === 'observable'
          ? 'button[data-layer="observable"]'
          : 'button[data-outer="heliopause"]';
        const targetBtn = panel.querySelector(selector) as HTMLButtonElement | null;
        if (!targetBtn) return false;
        targetBtn.click();
        const focusEl = targetBody === 'observable'
          ? (panel.querySelector('.cosmic-deep-section') ?? targetBtn)
          : targetBtn;
        focusEl.scrollIntoView({ block: 'nearest' });
        return true;
      });
      return;
    }
    waitForSolarStep(() => {
      const solarDlg = document.getElementById('solar-dialog') as HTMLDialogElement | null;
      if (!solarDlg?.open) return false;
      const chip = document.querySelector(`#solar-dialog button[data-body="${targetBody}"]`) as HTMLButtonElement | null;
      if (!chip) return false;
      chip.click();
      return true;
    });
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

  function syncPlayButton() {
    const s = labels();
    playBtn.textContent = playing ? s.pause : s.play;
    playBtn.setAttribute('aria-pressed', String(playing));
    playBtn.setAttribute('aria-label', playing ? s.pause : s.play);
  }

  function stopLoop() {
    if (animRaf) {
      cancelAnimationFrame(animRaf);
      animRaf = 0;
    }
    lastFrameMs = 0;
  }

  function stepAnimation(dt: number, now: number) {
    if (!shown || !shownModel || userDragging || now < dragResumeAt) return;
    elapsedAnim += dt;
    const t = elapsedAnim;
    if (mixer) mixer.update(dt);
    // Moving specular lights so gold foils & solar arrays visibly glint
    const glintSpan = shownModel.id === 'jwst' ? 0.78 : shownModel.id === 'chandra' ? 0.72 : 0.48;
    const glintRate = shownModel.id === 'jwst' ? 0.56 : 0.42;
    const keyAngle = Math.atan2(4.8, 4.5) + Math.sin(t * glintRate) * glintSpan;
    const keyRad = Math.hypot(4.5, 4.8);
    key.position.set(Math.cos(keyAngle) * keyRad, 5.2 + Math.sin(t * 0.31) * 0.55, Math.sin(keyAngle) * keyRad);
    const rimAngle = Math.atan2(-5.5, -1.8) - Math.sin(t * 0.36) * 0.4;
    const rimRad = Math.hypot(-1.8, -5.5);
    rim.position.set(Math.cos(rimAngle) * rimRad, 1.2 + Math.cos(t * 0.28) * 0.4, Math.sin(rimAngle) * rimRad);
    if (starfield) {
      starfield.rotation.y = t * 0.015;
      starfield.rotation.x = Math.sin(t * 0.008) * 0.03;
      const sMat = starfield.material as THREE.ShaderMaterial;
      if ('uTime' in sMat.uniforms) sMat.uniforms.uTime.value = t;
    }
    for (const r of rotorPivots) {
      r.obj.rotation.y += dt * r.speed;
    }
    if (ionPlume) ionPlume.update(t);
    if (shownModel.id === 'earth') {
      shown.rotation.y = t * 0.16;
      shown.rotation.z = THREE.MathUtils.degToRad(23.4);
    } else if (shownModel.id === 'moon') {
      shown.rotation.y = t * 0.09;
      shown.rotation.z = THREE.MathUtils.degToRad(6.7);
    } else if (shownModel.id === 'pioneer10') {
      shown.rotation.y = t * 0.38;
      shown.rotation.x = Math.sin(t * 0.8) * 0.04;
    } else if (shownModel.id === 'juno') {
      // Authentic Juno ~2 RPM spin stabilization (scaled visually for smooth inspection)
      shown.rotation.y = t * 0.46;
      shown.rotation.x = Math.sin(t * 0.9) * 0.035;
      shown.rotation.z = Math.cos(t * 0.72) * 0.025;
    } else if (shownModel.id === 'jwst') {
      // Sun-shielded L2 station-keeping attitude so the gold primary mirror catches sweeping light
      shown.rotation.y = Math.sin(t * 0.32) * 0.26;
      shown.rotation.x = Math.sin(t * 0.24) * 0.042;
      shown.rotation.z = Math.cos(t * 0.2) * 0.022;
    } else if (shownModel.id === 'voyager1') {
      // Gentle HGA/magnetometer attitude breathing keeping dish & Golden Record framed
      shown.rotation.y = Math.sin(t * 0.26) * 0.24;
      shown.rotation.x = Math.cos(t * 0.31) * 0.042;
      shown.rotation.z = Math.sin(t * 0.19) * 0.03;
    } else if (shownModel.id === 'chandra') {
      // Slow grazing-incidence X-ray barrel roll with subtle specular sweep
      shown.rotation.y = t * 0.15;
      shown.rotation.z = Math.sin(t * 0.36) * 0.085;
      shown.rotation.x = Math.cos(t * 0.28) * 0.03;
    } else if (shownModel.id === 'rosetta') {
      shown.rotation.y = Math.sin(t * 0.22) * 0.36 + t * 0.08;
      shown.rotation.x = Math.sin(t * 0.38) * 0.05;
      shown.rotation.z = Math.cos(t * 0.3) * 0.03;
    } else if (shownModel.id === 'cassini') {
      shown.rotation.y = t * 0.17;
      shown.rotation.x = Math.sin(t * 0.4) * 0.055;
      shown.rotation.z = Math.cos(t * 0.33) * 0.04;
    } else if (shownModel.id === 'odyssey' || shownModel.id === 'mgs') {
      // Martian polar mapping drift keeping solar arrays & gold MLI catching specular sweeps
      shown.rotation.y = t * 0.18;
      shown.rotation.x = Math.sin(t * 0.44) * 0.05;
      shown.rotation.z = Math.cos(t * 0.34) * 0.035;
    } else if (shownModel.id === 'ulysses') {
      // Authentic Ulysses spin-stabilized solar polar orbiter motion
      shown.rotation.y = t * 0.24;
      shown.rotation.x = Math.sin(t * 0.52) * 0.045;
      shown.rotation.z = Math.cos(t * 0.38) * 0.03;
    } else if (shownModel.id === 'clementine') {
      // Lunar polar-mapping drift keeping solar panels & optical deck catching specular sweeps
      shown.rotation.y = t * 0.21;
      shown.rotation.x = Math.sin(t * 0.48) * 0.048;
      shown.rotation.z = Math.cos(t * 0.36) * 0.032;
    } else if (shownModel.id === 'near') {
      // Gentle Eros asteroid-rendezvous station-keeping attitude
      shown.rotation.y = Math.sin(t * 0.28) * 0.34 + t * 0.12;
      shown.rotation.x = Math.sin(t * 0.42) * 0.045;
      shown.rotation.z = Math.cos(t * 0.31) * 0.03;
    } else if (shownModel.id === 'themis') {
      // Magnetospheric probe spin-stabilized sweep highlighting solar array & foil facets
      shown.rotation.y = t * 0.30;
      shown.rotation.x = Math.sin(t * 0.44) * 0.042;
      shown.rotation.z = Math.cos(t * 0.33) * 0.028;
    } else if (shownModel.id === 'ibex') {
      // Authentic sun-pointing spin-stabilized heliosphere mapper (~4 RPM feel)
      shown.rotation.y = t * 0.38;
      shown.rotation.x = Math.sin(t * 0.46) * 0.038;
      shown.rotation.z = Math.cos(t * 0.35) * 0.026;
    } else if (shownModel.id === 'cluster2') {
      // Authentic ESA Cluster II spin-stabilized magnetosphere drum (~15 RPM feel, smoothed for inspection)
      shown.rotation.y = t * 0.42;
      shown.rotation.x = Math.sin(t * 0.44) * 0.032;
      shown.rotation.z = Math.cos(t * 0.32) * 0.024;
    } else if (shownModel.id === 'maven') {
      // Martian upper-atmosphere aerobraking/mapping drift catching gold bus & gull-wing solar glint
      shown.rotation.y = Math.sin(t * 0.24) * 0.30 + t * 0.14;
      shown.rotation.x = Math.sin(t * 0.40) * 0.045;
      shown.rotation.z = Math.cos(t * 0.31) * 0.028;
    } else if (shownModel.id === 'sentinel6') {
      // Ocean-altimetry nadir-pointing glide highlighting copper-gold MLI & solar roof reflections
      shown.rotation.y = Math.sin(t * 0.24) * 0.18;
      shown.rotation.x = Math.sin(t * 0.36) * 0.036;
      shown.rotation.z = Math.cos(t * 0.29) * 0.026;
    } else if (shownModel.id === 'cloudsat') {
      // A-Train cloud-profiling radar glide showcasing bronze-gold 6-panel wings & twin nozzles
      shown.rotation.y = Math.sin(t * 0.22) * 0.30 + t * 0.12;
      shown.rotation.x = Math.sin(t * 0.38) * 0.038;
      shown.rotation.z = Math.cos(t * 0.30) * 0.026;
    } else if (shownModel.id === 'aquarius') {
      // Sun-synchronous ocean-salinity sweep showcasing offset L-band dish & triple feed horns
      shown.rotation.y = Math.sin(t * 0.20) * 0.28 + t * 0.10;
      shown.rotation.x = Math.sin(t * 0.35) * 0.035;
      shown.rotation.z = Math.cos(t * 0.28) * 0.024;
    } else if (shownModel.id === 'gateway') {
      // Near-Rectilinear Halo Orbit (NRHO) station-keeping drift across modules & dual ROSA arrays
      shown.rotation.y = Math.sin(t * 0.16) * 0.26 + t * 0.08;
      shown.rotation.x = Math.sin(t * 0.30) * 0.032;
      shown.rotation.z = Math.cos(t * 0.24) * 0.022;
    } else if (shownModel.id === 'icesat2') {
      // Polar-orbit laser-altimetry glide catching silver MLI crinkle & solar-array reflections
      shown.rotation.y = Math.sin(t * 0.22) * 0.28 + t * 0.11;
      shown.rotation.x = Math.sin(t * 0.36) * 0.036;
      shown.rotation.z = Math.cos(t * 0.28) * 0.024;
    } else if (shownModel.id === 'apollo-soyuz') {
      // Historic docked orbital passive-thermal-control slow sweep showing US & Soviet halves
      shown.rotation.y = Math.sin(t * 0.20) * 0.28 + t * 0.09;
      shown.rotation.x = Math.sin(t * 0.34) * 0.04;
      shown.rotation.z = Math.cos(t * 0.26) * 0.024;
    } else if (shownModel.id === 'dsn70') {
      // Slow deep-space azimuth tracking sweep keeping the pedestal upright and dish skyward
      shown.rotation.y = Math.sin(t * 0.18) * 0.42 + t * 0.08;
      shown.rotation.x = Math.sin(t * 0.32) * 0.022;
      shown.rotation.z = 0;
    } else if (shownModel.id === 'mro') {
      // Martian sun-synchronous mapping drift highlighting solar wings, HiRISE & 3 m HGA dish
      shown.rotation.y = Math.sin(t * 0.20) * 0.30 + t * 0.10;
      shown.rotation.x = Math.sin(t * 0.34) * 0.038;
      shown.rotation.z = Math.cos(t * 0.26) * 0.024;
    } else if (shownModel.id === 'gemini') {
      // Low-Earth-orbit crew-capsule slow roll revealing windows, US markings & adapter flutes
      shown.rotation.y = Math.sin(t * 0.20) * 0.30 + t * 0.12;
      shown.rotation.x = Math.sin(t * 0.32) * 0.034;
      shown.rotation.z = Math.cos(t * 0.24) * 0.022;
    } else if (shownModel.id === 'quikscat') {
      // Sun-synchronous ocean-wind scatterometer sweep showcasing twin solar wings & SeaWinds dish
      shown.rotation.y = Math.sin(t * 0.22) * 0.28 + t * 0.12;
      shown.rotation.x = Math.sin(t * 0.34) * 0.036;
      shown.rotation.z = Math.cos(t * 0.26) * 0.024;
    } else if (shownModel.id === 'tess') {
      // Ecliptic-sector exoplanet stare drift revealing the 4 camera hoods & Ka-band dish
      shown.rotation.y = Math.sin(t * 0.18) * 0.28 + t * 0.08;
      shown.rotation.x = Math.sin(t * 0.30) * 0.032;
      shown.rotation.z = Math.cos(t * 0.24) * 0.022;
    } else if (shownModel.id === 'aqua' || shownModel.id === 'aura') {
      // Sun-synchronous A-Train Earth-observing glide catching solar-grid & crinkled foil reflections
      shown.rotation.y = Math.sin(t * 0.20) * 0.28 + t * 0.10;
      shown.rotation.x = Math.sin(t * 0.32) * 0.034;
      shown.rotation.z = Math.cos(t * 0.25) * 0.022;
    } else if (shownModel.id === 'tdrs') {
      // Geosynchronous relay slow azimuth & dual-dish tracking sweep
      shown.rotation.y = Math.sin(t * 0.22) * 0.32 + t * 0.07;
      shown.rotation.x = Math.sin(t * 0.31) * 0.032;
      shown.rotation.z = Math.cos(t * 0.23) * 0.02;
    } else if (shownModel.id === 'landsat45') {
      // Sun-synchronous Earth-observation drift keeping solar-cell grid & gold Kapton bus in view
      shown.rotation.y = Math.sin(t * 0.24) * 0.30;
      shown.rotation.x = Math.sin(t * 0.33) * 0.036;
      shown.rotation.z = Math.cos(t * 0.25) * 0.024;
    } else if (shownModel.id === 'dsn34') {
      // Deep-space tracking azimuth sweep keeping pedestal upright & 34 m dish skyward
      shown.rotation.y = Math.sin(t * 0.18) * 0.42 + t * 0.08;
      shown.rotation.x = Math.sin(t * 0.30) * 0.02;
      shown.rotation.z = 0;
    } else if (shownModel.id === 'landsat123') {
      // Early sun-synchronous Earth-observation drift showcasing corrugated drum & solar wings
      shown.rotation.y = Math.sin(t * 0.23) * 0.34 + t * 0.08;
      shown.rotation.x = Math.sin(t * 0.31) * 0.032;
      shown.rotation.z = Math.cos(t * 0.24) * 0.022;
    } else if (shownModel.id === 'sev') {
      // Pressurized lunar rover suspension sway keeping 12 wheels grounded upright
      shown.rotation.y = Math.sin(t * 0.22) * 0.36 + t * 0.05;
      shown.rotation.x = Math.sin(t * 0.55) * 0.018;
      shown.rotation.z = Math.cos(t * 0.44) * 0.016;
    } else if (shownModel.id === 'grace') {
      // Polar LEO tandem gravity-mapping drift catching blue solar-array specular glints
      shown.rotation.y = Math.sin(t * 0.26) * 0.38 + t * 0.09;
      shown.rotation.x = Math.sin(t * 0.38) * 0.034;
      shown.rotation.z = Math.cos(t * 0.29) * 0.025;
    } else if (shownModel.id === 'cygnss') {
      // Slow hurricane-swath yaw revealing both gold DDMI antennas and dark rear solar arrays
      shown.rotation.y = Math.sin(t * 0.24) * 0.48 + t * 0.18;
      shown.rotation.x = Math.sin(t * 0.36) * 0.032;
      shown.rotation.z = Math.cos(t * 0.28) * 0.022;
    } else if (shownModel.id === 'acrimsat') {
      // Sun-staring spin-stabilized irradiance monitor sweep across blue solar cells & gold drum
      shown.rotation.y = t * 0.26;
      shown.rotation.x = Math.sin(t * 0.40) * 0.034;
      shown.rotation.z = Math.cos(t * 0.31) * 0.024;
    } else {
      shown.rotation.y = t * 0.19;
      shown.rotation.x = Math.sin(t * 0.55) * 0.045;
      shown.rotation.z = Math.cos(t * 0.42) * 0.028;
    }
  }

  function animLoop(now: number) {
    animRaf = 0;
    if (!dialog.open || !shown || !playing || contextLost) {
      lastFrameMs = 0;
      return;
    }
    const dt = lastFrameMs ? Math.min(0.05, (now - lastFrameMs) / 1000) : 0.016;
    lastFrameMs = now;
    stepAnimation(dt, now);
    render();
    animRaf = requestAnimationFrame(animLoop);
  }

  function startLoop() {
    if (dialog.open && shown && playing && !contextLost && !animRaf) {
      lastFrameMs = 0;
      animRaf = requestAnimationFrame(animLoop);
    }
  }

  playBtn.addEventListener('click', () => {
    playing = !playing;
    syncPlayButton();
    if (playing) startLoop();
    else stopLoop();
  });

  function onContextLost(event: Event) {
    if (!dialog.open || event.target !== renderer?.domElement) return;
    contextLost = true;
    stopLoop();
    controlsGroup.hidden = true;
    statusKey = 'lost';
    paintStatus();
  }

  function onContextRestored(event: Event) {
    if (!dialog.open || event.target !== renderer?.domElement) return;
    contextLost = false;
    if (shown) {
      statusKey = null;
      paintStatus();
      controlsGroup.hidden = false;
      render();
      startLoop();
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
    controls.minDistance = preset?.minDistance ?? 0.38;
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
      const dist = isHero && preset?.obliqueDist
        ? Math.max(controls.minDistance, preset.obliqueDist)
        : Math.max(0.85, Math.min(4.2, (Math.max(dV, dH) + projD * 0.2) * (isHero ? (preset?.obliqueDistScale ?? 1) : 1)));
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
    controls.addEventListener('start', () => { userDragging = true; });
    controls.addEventListener('end', () => { userDragging = false; dragResumeAt = performance.now() + 900; });
    starfield = makeViewerStarfield();
    scene.add(starfield);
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
    stopLoop();
    if (mixer) {
      mixer.stopAllAction();
      if (shown) mixer.uncacheRoot(shown);
      mixer = null;
    }
    rotorPivots = [];
    if (ionPlume) {
      ionPlume.group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          const mat = obj.material as THREE.Material;
          if (obj.geometry !== sharedPlumeOuterGeom && obj.geometry !== sharedPlumeInnerGeom) {
            obj.geometry.dispose();
          }
          mat.dispose();
        } else if (obj instanceof THREE.Sprite) {
          obj.material.map?.dispose();
          obj.material.dispose();
        }
      });
      ionPlume = null;
    }
    if (shown) scene.remove(shown);
    shown = null;
    shownSize = null;
    elapsedAnim = 0;
    key.position.set(4.5, 5.2, 4.8);
    fill.position.set(-5.5, 2.0, -2.5);
    fill.intensity = 1.05;
    rim.position.set(-1.8, 1.2, -5.5);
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
    syncPlayButton();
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
      const { scene: raw, animations } = await loadModelWithClips(model.id);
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
      // Bind verified real part-level animations inside the framed wrapper
      wrapper.updateMatrixWorld(true);
      if (model.id === 'ingenuity') {
        for (const [nodeName, speed] of [['rotors_01', 15], ['rotors_02', -15]] as const) {
          const rotor = wrapper.getObjectByName(nodeName);
          if (!rotor) continue;
          const box = new THREE.Box3().setFromObject(rotor);
          const worldCenter = box.getCenter(new THREE.Vector3());
          const pivot = new THREE.Group();
          pivot.position.copy(wrapper.worldToLocal(worldCenter));
          wrapper.add(pivot);
          pivot.attach(rotor);
          rotorPivots.push({ obj: pivot, speed });
        }
      } else if (model.id === 'dawn') {
        const baseObj = raw.getObjectByName('base');
        if (baseObj) {
          const box = new THREE.Box3().setFromObject(baseObj);
          const worldAnchor = new THREE.Vector3((box.min.x + box.max.x) * 0.5, box.min.y + 0.015, (box.min.z + box.max.z) * 0.5);
          const plume = makeIonPlume();
          plume.group.position.copy(wrapper.worldToLocal(worldAnchor));
          plume.group.scale.setScalar((1 / wrapper.scale.x) * 0.44);
          wrapper.add(plume.group);
          ionPlume = plume;
        }
      } else if (model.id === 'ds1') {
        // Align NSTAR xenon ion plume to the circular bottom nozzle ring (raw local x=0, y=-0.99, z=-0.06)
        const plume = makeIonPlume();
        plume.group.position.copy(new THREE.Vector3(0, -0.99, -0.06).add(raw.position));
        plume.group.scale.setScalar((1 / wrapper.scale.x) * 0.62);
        wrapper.add(plume.group);
        ionPlume = plume;
      }
      if (animations.length > 0) {
        mixer = new THREE.AnimationMixer(raw);
        for (const clip of animations) mixer.clipAction(clip).play();
      }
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
                } else if (model.id === 'sentinel6' && (m.name === 'solarArray' || m.name === 'solar cell')) {
                  m.metalness = 0.68;
                  m.roughness = 0.34;
                  m.envMapIntensity = 2.2;
                  m.color.set(m.name === 'solar cell' ? '#244e88' : '#9cc0f2');
                } else if (model.id === 'aquarius' && m.name === 'AO_dish_dep') {
                  m.metalness = 0.14;
                  m.roughness = 0.36;
                  m.envMapIntensity = 0.62;
                  m.color.set('#e4e8ef');
                } else if (model.id === 'dsn70') {
                  m.metalness = m.name === 'truss_box_AO' ? 0.28 : 0.16;
                  m.roughness = m.name === 'truss_box_AO' ? 0.48 : 0.44;
                  m.envMapIntensity = 0.58;
                  m.color.set('#dce2ea');
                } else if (model.id === 'dsn34') {
                  m.metalness = m.name.includes('truss') ? 0.26 : 0.14;
                  m.roughness = Math.max(m.roughness, 0.44);
                  m.envMapIntensity = 0.58;
                  m.color.set('#dfe4ec');
                } else if (model.id === 'landsat123') {
                  m.roughness = Math.max(m.roughness, 0.48);
                  m.envMapIntensity = 0.56;
                  m.color.multiplyScalar(0.84);
                } else if (model.id === 'sev') {
                  m.roughness = Math.max(m.roughness, 0.58);
                  m.envMapIntensity = 0.56;
                  m.color.multiplyScalar(0.86);
                } else if (model.id === 'grace') {
                  if (m.name === 'ends' || m.name === 'underside') {
                    m.metalness = 0.62;
                    m.roughness = 0.42;
                    m.envMapIntensity = 0.72;
                    m.color.set('#b89448');
                  } else if (m.name === 'detail' || m.name === 'side_hole') {
                    m.roughness = 0.58;
                    m.envMapIntensity = 0.52;
                    m.color.set('#cfd5de');
                  } else {
                    m.envMapIntensity = 0.82;
                  }
                } else if ((model.id === 'apollo-soyuz' || model.id === 'gemini') && m.metalness < 0.2 && m.color.r > 0.85 && m.color.g > 0.85 && m.color.b > 0.85) {
                  m.roughness = Math.max(m.roughness, 0.46);
                  m.envMapIntensity = 0.62;
                  m.color.multiplyScalar(0.88);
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
      if (model.id === 'sentinel6') {
        fill.position.set(-5.0, 3.8, 5.2);
        fill.intensity = 1.9;
      }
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
        cometLink.textContent = '';
      }
      const secBody = MODEL_SECONDARY_TARGETS[model.id];
      secondaryLink.hidden = !secBody;
      if (secBody) {
        secondaryLink.dataset.body = secBody;
        secondaryLink.textContent = bodyLinkLabel(secBody, language());
      } else {
        delete secondaryLink.dataset.body;
        secondaryLink.textContent = '';
      }
      controlsGroup.hidden = false;
      syncPlayButton();
      resize();
      setView();
      startLoop();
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
    if (starfield) {
      scene.remove(starfield);
      starfield.geometry.dispose();
      (starfield.material as THREE.Material).dispose();
      starfield = null;
    }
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
