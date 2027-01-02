import type { City } from '../types';
import type { Lang } from '../i18n';
import type { PlanInputItem, RunPlanOptions } from '../orbit/plan-run';
import type { PassForecast } from '../orbit/passes';
import { passesToIcs, type CalendarSite } from '../orbit/ics';
import { compassIndex, matchTonightTargets, tonightRows, tonightWindow, type TonightPass } from '../orbit/tonight';
import type { SkyTrack } from '../orbit/sky';
import type { SkyTrackPoint } from '../orbit/sky';
import { mountFieldGuide } from './field-guide';
import { mountTonightWeather, type ForecastCity } from './tonight-weather';
import { mountObservingList } from './observing-list';
import { matchRefreshedPass, savedCheckWindow, type SavedPlace } from '../orbit/observing-list';
import { skyRouteFigure } from './tonight-sky';
import { readJsonStorage, triggerBlobDownload, writeStorage } from './format';

interface Site extends CalendarSite { tz: string | null }
interface Hooks {
  language(): Lang;
  place(): Site | null;
  weatherCity(): ForecastCity | null;
  search(query: string): City[] | null;
  choose(city: City): void;
  entries(): readonly PlanInputItem[];
  current(): number;
  forecast(item: PlanInputItem, options: RunPlanOptions): Promise<PassForecast>;
  track(row: TonightPass, place: Site, window: { startMs: number; endMs: number }): SkyTrack | null;
  point(row: TonightPass, place: Site, at: number): SkyTrackPoint | null;
  preview(id: number, at: number, place: Site): void;
}
type Target = Pick<PlanInputItem, 'noradId' | 'name'>;
const STARTERS = [
  25544, 48274, 20580,
] as const;
const CITY_KEYS = ['Singapore', 'Beijing', 'Tokyo', 'London'] as const;
const CITY_KEY = 'orbit-watch-tonight-city-v1';

const TONIGHT_LOCALES: Record<string, string> = {
  zh: 'zh-CN', en: 'en-GB', ja: 'ja-JP', ko: 'ko-KR', ru: 'ru-RU', es: 'es-ES', pt: 'pt-PT', fr: 'fr-FR',
};
const TONIGHT_COMPASS: Record<string, string> = {
  en: 'N NE E SE S SW W NW',
  zh: '北 东北 东 东南 南 西南 西 西北',
  ja: '北 北東 東 南東 南 南西 西 北西',
  ko: '북 북동 동 남동 남 남서 서 북서',
  ru: 'С СВ В ЮВ Ю ЮЗ З СЗ',
  es: 'N NE E SE S SO O NO',
  pt: 'N NE L SE S SO O NO',
  fr: 'N NE E SE S SO O NO',
};
const TONIGHT_STARTERS: Record<string, readonly [string, string, string]> = {
  en: ['ISS', 'Tiangong', 'Hubble'],
  zh: ['国际空间站', '天宫', '哈勃'],
  ja: ['ISS', '天宮', 'ハッブル'],
  ko: ['ISS', '톈궁', '허블'],
  ru: ['МКС', 'Тяньгун', 'Хаббл'],
  es: ['EEI', 'Tiangong', 'Hubble'],
  pt: ['EEI', 'Tiangong', 'Hubble'],
  fr: ['ISS', 'Tiangong', 'Hubble'],
};
const TONIGHT_CITIES: Record<string, readonly [string, string, string, string]> = {
  en: ['Singapore', 'Beijing', 'Tokyo', 'London'],
  zh: ['新加坡', '北京', '东京', '伦敦'],
  ja: ['シンガポール', '北京', '東京', 'ロンドン'],
  ko: ['싱가포르', '베이징', '도쿄', '런던'],
  ru: ['Сингапур', 'Пекин', 'Токио', 'Лондон'],
  es: ['Singapur', 'Pekín', 'Tokio', 'Londres'],
  pt: ['Singapura', 'Pequim', 'Tóquio', 'Londres'],
  fr: ['Singapour', 'Pékin', 'Tokyo', 'Londres'],
};
const TONIGHT_UI: Record<string, string> = {
  en: 'Saved {old} → rechecked {next}. The saved time is unchanged.|Popular targets|Forecast cloud {pct}% ({time})|Custom observing site|This site has no known time zone. Choose a nearby city.|Choose an observing city first.|Loading the satellite catalog…|No orbital elements are loaded for this selection. Try another target.|Calculating tonight’s passes…|Could not determine the observing window. Try another city.|{count} targets checked · {shown} passes| · {failed} unavailable|. No passes match the lighting filter.|Show other passes|. No qualifying passes in this window.|Could not predict passes from the available elements. Refresh the catalog and retry.|Sky path|The remaining pass is too short, or there is not enough data to draw the path.|Older orbital elements · approximate|Favorable lighting at peak|Unfavorable lighting at peak|el.|In progress|Pass window|Elements|No hourly cloud estimate near this pass.|Field guide|Saved|Save pass|Added to the observing list on this device.|The list is full. Remove an item and retry.|Device storage is unavailable; nothing was saved.|Preview on globe|Download calendar event|Tonight’s sky|Tonight for this satellite|Choose a city and satellite to see when and where to look.|Observing city|e.g. Singapore|Satellite|e.g. Tiangong, ISS, 25544|Find city|Find satellite|Close tonight’s sky|Good lighting only|Sort|Earliest first|Highest first|Least cloud first|Predicted passes|Local 18:00–06:00 window above 10°. The lighting filter checks sunlight and shadow. Cloud cover is a separate hourly city forecast, not conditions along the line of sight.|The city index is loading…|No city match. Try a nearby major city.|No loaded match. Try another name or the full NORAD number.',
  zh: '保存时 {old} → 本次复核 {next}。原清单时间仍保留。|常见目标|预报云量 {pct}%（{time}）|自定义观测地点|当前地点没有已知时区。选一座附近的城市来计算今晚。|先选一座观测城市。|正在加载卫星目录…|没有加载这个目标的轨道数据。请换一个目标。|正在计算今晚的过境…|无法确定当地的观测时段，请试试另一座城市。|已计算 {count} 个目标 · {shown} 次过境| · {failed} 个无法计算|。没有符合光照条件的过境。|显示其余过境|。此时段没有符合条件的过境。|当前轨道数据无法计算。刷新目录后再试。|天空路线|剩余过境时段过短，或当前数据不足以绘制路线。|轨道数据较旧，时间仅供参考|最高点光照合适|最高点光照不佳|仰角|正在过境|过境时段|轨道数据|这次过境附近没有逐小时云量数据。|现场引导|已保存|保存过境|已存入本机观测清单。|清单已满，移除一项后再试。|无法写入本机存储，没有保存。|地球仪预演|下载日历事件|今晚观测|今晚看当前目标|选城市和卫星，一眼看清几点抬头、朝哪边看。|观测城市|例如：新加坡|观测目标|例如：天宫、ISS、25544|找城市|找卫星|关闭今晚观测|只看光照合适|排序|最早过境|仰角最高|云量低优先|预测过境|按当地 18:00 至次日 06:00 计算，最低仰角 10°。光照过滤看卫星受光和地影。云量是单独的城市逐小时预报，不代表卫星方向实况。|城市目录正在加载…|目录里没找到这个城市，可以试试附近的大城市。|当前目录没找到；可换名字或输入完整 NORAD 编号。',
  ja: '保存時 {old} → 再確認 {next}。元の予定時刻は変わりません。|定番ターゲット|雲量予報 {pct}%（{time}）|カスタム観測地|この場所のタイムゾーンが不明です。近くの都市を選んでください。|先に観測都市を選んでください。|衛星カタログを読み込み中…|この対象の軌道要素が未読み込みです。別の対象を選んでください。|今夜の通過を計算中…|現地の観測時間帯を特定できませんでした。別の都市を試してください。|{count} 対象を計算 · {shown} 件の通過| · {failed} 件計算不可|。照明条件に合う通過はありません。|ほかの通過も表示|。この時間帯に条件を満たす通過はありません。|利用可能な軌道要素から予測できませんでした。カタログを更新して再試行してください。|空の経路|残りの通過が短すぎるか、経路描画に十分なデータがありません。|古い軌道要素・時刻は参考値|最高点の照明条件が良好|最高点の照明条件は不利|仰角|通過中|通過時間帯|軌道要素|この通過付近の1時間雲量予報はありません。|現場ガイド|保存済み|通過を保存|この端末の観測リストに追加しました。|リストが満杯です。項目を削除して再試行してください。|端末ストレージに書き込めず保存できませんでした。|地球儀でプレビュー|カレンダー予定を保存|今夜の空|この衛星の今夜の通過|都市と衛星を選ぶと、いつどちらを見上げればよいか分かります。|観測都市|例：Singapore|衛星|例：Tiangong、ISS、25544|都市を検索|衛星を検索|今夜の空を閉じる|好条件の照明のみ|並び替え|早い順|仰角が高い順|雲量が少ない順|予測された通過|現地 18:00〜翌 06:00、仰角 10° 以上で計算します。照明フィルタは衛星への太陽光と地球影を確認します。雲量は都市別の1時間予報であり、視線方向の実況ではありません。|都市リストを読み込み中…|一致する都市がありません。近くの主要都市を試してください。|該当する衛星がありません。別名か NORAD 番号を入力してください。',
  ko: '저장 시 {old} → 재확인 {next}. 원래 시간은 변경되지 않습니다.|인기 대상|구름 예보 {pct}% ({time})|사용자 지정 관측지|이 지점의 시간대를 알 수 없습니다. 가까운 도시를 선택하세요.|먼저 관측 도시를 선택하세요.|위성 목록을 불러오는 중…|이 대상의 궤도 요소가 로드되지 않았습니다. 다른 대상을 선택하세요.|오늘 밤 통과를 계산 중…|현지 관측 시간대를 확인하지 못했습니다. 다른 도시를 시도하세요.|대상 {count}개 확인 · 통과 {shown}회| · {failed}개 계산 불가|. 조명 조건에 맞는 통과가 없습니다.|다른 통과 보기|. 이 시간대에 해당하는 통과가 없습니다.|사용 가능한 궤도 요소로 예측할 수 없습니다. 목록을 새로고침 후 다시 시도하세요.|하늘 경로|남은 통과 시간이 너무 짧거나 경로를 그릴 데이터가 부족합니다.|오래된 궤도 요소 · 대략적|최고점 조명 양호|최고점 조명 불리|고도|통과 중|통과 시간대|궤도 요소|이 통과 근처의 시간별 구름 예보가 없습니다.|현장 안내|저장됨|통과 저장|이 기기의 관측 목록에 추가했습니다.|목록이 가득 찼습니다. 항목을 지우고 다시 시도하세요.|기기 저장소에 쓸 수 없어 저장하지 못했습니다.|지구본 미리보기|캘린더 일정 내려받기|오늘 밤 하늘|이 위성의 오늘 밤 통과|도시와 위성을 고르면 언제 어느 방향을 보면 되는지 바로 보입니다.|관측 도시|예: Singapore|위성|예: Tiangong, ISS, 25544|도시 찾기|위성 찾기|오늘 밤 하늘 닫기|좋은 조명만|정렬|빠른 순|고도 높은 순|구름 적은 순|예측 통과|현지 18:00–06:00, 고도 10° 이상 기준입니다. 조명 필터는 위성 일조와 지구 그림자를 확인합니다. 구름은 도시별 시간별 예보이며 시선 방향 실황이 아닙니다.|도시 목록을 불러오는 중…|일치하는 도시가 없습니다. 가까운 대도시를 시도하세요.|일치하는 위성이 없습니다. 다른 이름이나 전체 NORAD 번호를 입력하세요.',
  ru: 'Сохранено {old} → проверка {next}. Сохранённое время не изменено.|Популярные цели|Прогноз облаков {pct}% ({time})|Своё место наблюдения|Для этого пункта не известен часовой пояс. Выберите ближайший город.|Сначала выберите город наблюдения.|Загрузка каталога спутников…|Элементы орбиты для этой цели не загружены. Выберите другую цель.|Расчёт пролётов на сегодня…|Не удалось определить окно наблюдения. Попробуйте другой город.|Проверено целей: {count} · пролётов: {shown}| · недоступно: {failed}|. Нет пролётов под фильтр освещения.|Показать остальные пролёты|. В этом окне нет подходящих пролётов.|Не удалось рассчитать по текущим элементам. Обновите каталог и повторите.|Трасса на небе|Оставшийся пролёт слишком короток или данных недостаточно для трассы.|Устаревшие элементы · ориентир|Хорошее освещение в максимуме|Слабое освещение в максимуме|выс.|Идёт пролёт|Окно пролёта|Элементы|Рядом с этим пролётом нет почасового прогноза облачности.|Гид на месте|Сохранено|Сохранить пролёт|Добавлено в список наблюдений на этом устройстве.|Список полон. Удалите запись и повторите.|Хранилище недоступно; ничего не сохранено.|Предпросмотр на глобусе|Скачать событие календаря|Небо сегодня|Пролёты спутника сегодня|Выберите город и спутник, чтобы увидеть, когда и куда смотреть.|Город наблюдения|напр. Singapore|Спутник|напр. Tiangong, ISS, 25544|Найти город|Найти спутник|Закрыть «Небо сегодня»|Только хороший свет|Сортировка|Сначала ранние|Сначала выше|Меньше облаков|Прогнозы пролётов|Окно 18:00–06:00 местн. выше 10°. Фильтр света проверяет солнце и тень Земли. Облачность — отдельный почасовой прогноз для города, не по линии визирования.|Загрузка списка городов…|Город не найден. Попробуйте крупный город рядом.|Совпадений нет. Попробуйте другое имя или полный номер NORAD.',
  es: 'Guardado {old} → revisado {next}. La hora guardada no cambia.|Objetivos populares|Nubosidad prevista {pct}% ({time})|Sitio de observación propio|Este lugar no tiene zona horaria conocida. Elige una ciudad cercana.|Primero elige una ciudad de observación.|Cargando el catálogo de satélites…|No hay elementos orbitales cargados para esta selección. Prueba otro objetivo.|Calculando los pasos de hoy…|No se pudo determinar la ventana de observación. Prueba otra ciudad.|{count} objetivos revisados · {shown} pasos| · {failed} no disponibles|. Ningún paso coincide con el filtro de luz.|Mostrar otros pasos|. No hay pasos válidos en esta ventana.|No se pudo predecir con los elementos disponibles. Actualiza el catálogo y reintenta.|Trayectoria celeste|El resto del paso es muy corto o faltan datos para trazar la ruta.|Elementos antiguos · aproximado|Buena iluminación en el máximo|Iluminación desfavorable en el máximo|elev.|En curso|Ventana del paso|Elementos|Sin estimación horaria de nubes cerca de este paso.|Guía de campo|Guardado|Guardar paso|Añadido a la lista de observación en este dispositivo.|La lista está llena. Elimina un elemento y reintenta.|Almacenamiento local no disponible; no se guardó nada.|Previsualizar en globo|Descargar evento de calendario|Cielo de hoy|Pasos hoy de este satélite|Elige ciudad y satélite para saber cuándo y dónde mirar.|Ciudad de observación|p. ej. Singapore|Satélite|p. ej. Tiangong, ISS, 25544|Buscar ciudad|Buscar satélite|Cerrar Cielo de hoy|Solo buena luz|Ordenar|Más tempranos|Más altos|Menos nubes|Pasos previstos|Ventana local 18:00–06:00 sobre 10°. El filtro de luz comprueba sol y sombra. La nubosidad es un pronóstico horario aparte para la ciudad, no la línea de visión.|Cargando índice de ciudades…|Sin coincidencias de ciudad. Prueba una ciudad grande cercana.|Sin coincidencias. Prueba otro nombre o el número NORAD completo.',
  pt: 'Salvo {old} → rechecado {next}. O horário salvo não muda.|Alvos populares|Previsão de nuvens {pct}% ({time})|Local de observação próprio|Este local não tem fuso horário conhecido. Escolha uma cidade próxima.|Escolha primeiro uma cidade de observação.|Carregando catálogo de satélites…|Sem elementos orbitais carregados para esta seleção. Tente outro alvo.|Calculando as passagens de hoje…|Não foi possível definir a janela de observação. Tente outra cidade.|{count} alvos verificados · {shown} passagens| · {failed} indisponíveis|. Nenhuma passagem atende ao filtro de luz.|Mostrar outras passagens|. Sem passagens qualificadas nesta janela.|Não foi possível prever com os elementos disponíveis. Atualize o catálogo.|Trajetória no céu|A passagem restante é curta demais ou faltam dados para traçar a rota.|Elementos antigos · aproximado|Boa iluminação no máximo|Iluminação desfavorável no máximo|elev.|Em andamento|Janela da passagem|Elementos|Sem estimativa horária de nuvens perto desta passagem.|Guia de campo|Salvo|Salvar passagem|Adicionado à lista de observação neste dispositivo.|A lista está cheia. Remova um item e tente de novo.|Armazenamento local indisponível; nada foi salvo.|Prévia no globo|Baixar evento de calendário|Céu de hoje|Passagens hoje deste satélite|Escolha cidade e satélite para saber quando e para onde olhar.|Cidade de observação|ex.: Singapore|Satélite|ex.: Tiangong, ISS, 25544|Buscar cidade|Buscar satélite|Fechar Céu de hoje|Apenas boa luz|Ordenar|Mais cedo|Mais alto|Menos nuvens|Passagens previstas|Janela local 18:00–06:00 acima de 10°. O filtro de luz verifica sol e sombra. Nuvens são previsão horária separada da cidade, não da linha de visada.|Carregando índice de cidades…|Nenhuma cidade encontrada. Tente uma cidade grande próxima.|Nenhuma correspondência. Tente outro nome ou o número NORAD completo.',
  fr: 'Enregistré {old} → revérifié {next}. L’heure enregistrée reste inchangée.|Cibles populaires|Nuages prévus {pct} % ({time})|Site d’observation personnalisé|Ce lieu n’a pas de fuseau horaire connu. Choisissez une ville proche.|Choisissez d’abord une ville d’observation.|Chargement du catalogue de satellites…|Aucun élément orbital chargé pour cette sélection. Essayez une autre cible.|Calcul des passages de ce soir…|Impossible de déterminer la fenêtre d’observation. Essayez une autre ville.|{count} cibles vérifiées · {shown} passages| · {failed} indisponibles|. Aucun passage ne correspond au filtre de lumière.|Afficher les autres passages|. Aucun passage qualifié sur cette fenêtre.|Impossible de prévoir avec les éléments disponibles. Actualisez le catalogue.|Trajectoire céleste|Le passage restant est trop court ou les données manquent pour tracer la route.|Éléments anciens · approx.|Bon éclairage au sommet|Éclairage défavorable au sommet|haut.|En cours|Fenêtre du passage|Éléments|Aucune prévision horaire de nuages près de ce passage.|Guide de terrain|Enregistré|Enregistrer|Ajouté à la liste d’observation sur cet appareil.|La liste est pleine. Supprimez un élément et réessayez.|Stockage local indisponible ; rien n’a été enregistré.|Aperçu sur le globe|Télécharger l’événement|Ciel ce soir|Passages ce soir de ce satellite|Choisissez ville et satellite pour voir quand et où regarder.|Ville d’observation|ex. Singapore|Satellite|ex. Tiangong, ISS, 25544|Trouver la ville|Trouver le satellite|Fermer Ciel ce soir|Bonne lumière seule|Trier|Plus tôt|Plus haut|Moins de nuages|Passages prévus|Fenêtre locale 18:00–06:00 au-dessus de 10°. Le filtre de lumière vérifie soleil et ombre. Les nuages sont une prévision horaire par ville, pas sur l’axe visé.|Chargement de l’index des villes…|Aucune ville trouvée. Essayez une grande ville proche.|Aucun résultat. Essayez un autre nom ou le numéro NORAD complet.',
};

export function formatDirection(lang: string, degrees: number): string {
  const names = (TONIGHT_COMPASS[lang] ?? TONIGHT_COMPASS.en).split(' ');
  return `${names[compassIndex(degrees)]} ${((Math.round(degrees) % 360) + 360) % 360}°`;
}

export function tonightLabels(lang: string) {
  const p = (TONIGHT_UI[lang] ?? TONIGHT_UI.en).split('|');
  return {
    locale: TONIGHT_LOCALES[lang] ?? 'en-GB',
    compass: (TONIGHT_COMPASS[lang] ?? TONIGHT_COMPASS.en).split(' '),
    starters: TONIGHT_STARTERS[lang] ?? TONIGHT_STARTERS.en,
    cities: TONIGHT_CITIES[lang] ?? TONIGHT_CITIES.en,
    savedNotice: p[0], popular: p[1], cloudFmt: p[2], customSite: p[3],
    noTz: p[4], noCity: p[5], loadingCatalog: p[6], noElements: p[7], calculating: p[8], windowError: p[9],
    checkedFmt: p[10], failedFmt: p[11], noMatchLight: p[12], showOther: p[13], noQualifying: p[14], predictFail: p[15],
    skyPath: p[16], shortPath: p[17], stale: p[18], goodLight: p[19], badLight: p[20], el: p[21],
    inProgress: p[22], passWindow: p[23], elements: p[24], noCloudNear: p[25], fieldGuide: p[26],
    saved: p[27], savePass: p[28], savedNote: p[29], listFull: p[30], storageFail: p[31],
    previewGlobe: p[32], downloadIcs: p[33], title: p[34], current: p[35], intro: p[36],
    cityLabel: p[37], cityPh: p[38], targetLabel: p[39], targetPh: p[40], findCity: p[41], findSat: p[42],
    closeAria: p[43], goodLightOnly: p[44], sort: p[45], earliest: p[46], highest: p[47], leastCloud: p[48],
    resultsAria: p[49], note: p[50], cityLoading: p[51], cityNoMatch: p[52], satNoMatch: p[53],
  };
}

export function mountTonight(hooks: Hooks) {
  const el = <T extends HTMLElement>(id: string) => document.getElementById(`tonight-${id}`) as T;
  const open = el<HTMLButtonElement>('open');
  const shortcut = el<HTMLButtonElement>('current');
  const dialog = el<HTMLDialogElement>('dialog');
  const guide = mountFieldGuide(hooks.language);
  const weather = mountTonightWeather({ language:hooks.language, city:hooks.weatherCity, changed:render });
  const plans = mountObservingList({
    language:hooks.language, locationLabel:label=>placeLabel(label), direction:angle=>direction(angle),
    targetLabel: (item) => {
      const name = targetName(item);
      return name === item.name ? name : `${name} · ${item.name}`;
    },
    catalogAvailable: () => hooks.entries().length > 0,
    async recheck(item) {
      const satellite = hooks.entries().find(entry => entry.noradId === item.noradId);
      if (!satellite) return null;
      const window = savedCheckWindow(item);
      const prediction = await hooks.forecast(satellite,{
        observer:{latDeg:item.place.lat,lonDeg:item.place.lon,heightKm:item.place.heightKm},observerLabel:item.place.label,
        startMs:window.startMs,windowHours:(window.endMs-window.startMs)/3_600_000,mode:'sky',minElevationDeg:10,radiusKm:0,
      });
      const pass = prediction.ok ? matchRefreshedPass(item,prediction.passes,Date.now()) : null;
      return pass ? {row:{noradId:item.noradId,name:satellite.name,epochMs:satellite.epochMs,origin:satellite.origin,pass},window} : null;
    },
    guide(item, refreshed, button, resolveOpener) {
      const zone=item.place.tz, old=clock(item.peakMs,zone,true), next=clock(refreshed.row.pass.culminationMs,zone,true);
      const notice=labels().savedNotice.replace('{old}', old).replace('{next}', next);
      openField(refreshed.row,item.place,zone,refreshed.window,button,null,notice,resolveOpener);
    },
    changed() { if (dialog.open) render(); },
    browse(from) {
      if (dialog.open) query.focus({preventScroll:true});
      else show(from,false);
    },
  });
  const city = el<HTMLInputElement>('city');
  const query = el<HTMLInputElement>('target-query');
  const cityResults = el('choices');
  const targetResults = el('target-choices');
  const placeLine = el('place');
  const status = el('status');
  const results = el('results');
  const visible = el<HTMLInputElement>('visible');
  const order = el<HTMLSelectElement>('order');
  let serial = 0;
  let picked: number | null = null;
  let opener: HTMLElement = open;
  let handingOff = false;
  let waitingForCatalog = false;
  let waitingForCities = false;
  let idleStatusKey: 'no-city' | 'no-tz' | 'loading-catalog' | 'no-elements' | 'calculating' | 'window-error' | null = null;
  let completed: { place: Site; zone: string; window: ReturnType<typeof tonightWindow>; rows: TonightPass[];
    count: number; failed: number } | null = null;
  let expandedRouteId: string | null = null;

  const labels = () => tonightLabels(hooks.language());
  const clock = (ms: number, zone: string, withDate = false) =>
    new Intl.DateTimeFormat(labels().locale, {
      timeZone: zone, hourCycle: 'h23', hour: '2-digit', minute: '2-digit',
      ...(withDate ? { month: 'short', day: 'numeric' } as const : {}),
    }).format(ms);

  const action = (label: string, handler: () => void, pressed?: boolean) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ghost';
    button.textContent = label;
    if (pressed !== undefined) button.setAttribute('aria-pressed', String(pressed));
    button.addEventListener('click', handler);
    return button;
  };

  function targetName(target: Target) {
    const idx = STARTERS.indexOf(target.noradId as (typeof STARTERS)[number]);
    return idx >= 0 ? labels().starters[idx] : target.name;
  }
  const cityName = (name: string) => {
    const idx = CITY_KEYS.indexOf(name as (typeof CITY_KEYS)[number]);
    return idx >= 0 ? labels().cities[idx] : name;
  };
  const placeLabel = (label: string) => {
    const [head, ...rest] = label.split(' · ');
    return [cityName(head), ...rest].join(' · ');
  };

  function paintTargetButtons() {
    const available = hooks.entries();
    const buttons = el('targets');
    const targets = new Map(available.map((entry) => [entry.noradId, entry]));
    const choices = STARTERS.flatMap((id) => targets.has(id) ? [targets.get(id)!] : []);
    const selected = picked == null ? null : targets.get(picked);
    if (selected && !choices.some(({ noradId }) => noradId === picked)) choices.push(selected);
    buttons.replaceChildren(
      action(labels().popular, () => selectTarget(null), picked == null),
      ...choices.map((item) => action(targetName(item), () => selectTarget(item), picked === item.noradId)),
    );
  }

  const direction = (degrees: number) => formatDirection(hooks.language(), degrees);

  function cloudLabel(at: number, zone: string, city = hooks.weatherCity()) {
    const sample = weather.near(at, city);
    if (!sample) return '';
    const pct = Math.round(sample.percent);
    return labels().cloudFmt.replace('{pct}', String(pct)).replace('{time}', clock(sample.atMs, zone));
  }

  function openField(row: TonightPass, place: Site, zone: string, period: { startMs: number; endMs: number },
    button: HTMLElement, forecastCity: ForecastCity | null, notice?: string, resolveOpener?: () => HTMLElement | null) {
    const s = labels();
    const guideClock = new Intl.DateTimeFormat(s.locale, {
      timeZone: zone, hourCycle:'h23', month:'short', day:'numeric', hour:'2-digit', minute:'2-digit', second:'2-digit',
    });
    const publicName = place.label.split(' · ')[0];
    const city = hooks.search(publicName)?.find(candidate => candidate.tz === zone
      && Math.abs(candidate.lat-place.lat) < .00001 && Math.abs(candidate.lon-place.lon) < .00001);
    // Share only a verified public city label, never coordinates or a custom address.
    const publicSite = city ? placeLabel(`${city.name} · ${city.country}`)
      : s.customSite;
    guide.open({
      title:targetName(row), site:placeLabel(place.label), publicSite, timeZone:zone, epochMs:row.epochMs, opener:button, resolveOpener, notice,
      track:hooks.track(row,place,period), clock:(ms)=>guideClock.format(ms), direction,
      look:(at)=>hooks.point(row,place,at), clouds:(at)=>cloudLabel(at,zone,forecastCity),
    });
  }

  const download = (row: TonightPass, site: Site) => {
    const ics = passesToIcs({ satelliteName: row.name, noradId: row.noradId, site, lang: hooks.language(), passes: [row.pass], nowMs: Date.now() });
    triggerBlobDownload(
      new Blob([ics], { type: 'text/calendar;charset=utf-8' }),
      `orbit-watch-${row.noradId}-${new Date(row.pass.culminationMs).toISOString().slice(0, 10)}.ics`,
    );
  };

  function render() {
    const s = labels();
    weather.sync();
    order.options[2].disabled = !weather.hasForecast();
    if (order.value === 'cloud' && order.options[2].disabled) order.value = 'earliest';
    const prevDialogScroll = dialog.scrollTop;
    const prevResultsScroll = results.scrollTop;
    results.replaceChildren();
    if (!completed) {
      const place = hooks.place();
      if (idleStatusKey === 'no-tz') {
        placeLine.textContent = place ? placeLabel(place.label) : '';
        status.textContent = s.noTz;
      } else if (idleStatusKey === 'no-city') {
        placeLine.textContent = '';
        status.textContent = s.noCity;
      } else if (idleStatusKey === 'loading-catalog') {
        status.textContent = s.loadingCatalog;
      } else if (idleStatusKey === 'no-elements') {
        status.textContent = s.noElements;
      } else if (idleStatusKey === 'calculating') {
        status.textContent = s.calculating;
      } else if (idleStatusKey === 'window-error') {
        status.textContent = s.windowError;
      }
      return;
    }
    idleStatusKey = null;
    const { place, zone, window: period, rows, count, failed } = completed;
    const now = Date.now();
    const remaining = { ...period, startMs: Math.max(now, period.startMs) };
    const allRemaining = tonightRows(rows, remaining, false);
    const shown = visible.checked ? allRemaining.filter((row) => row.pass.visibleLikely) : allRemaining;
    if (order.value === 'highest') shown.sort((a, b) => b.pass.maxElevationDeg - a.pass.maxElevationDeg);
    if (order.value === 'cloud') {
      const scores = new Map(shown.map(row => [row, weather.near(row.pass.culminationMs)?.percent ?? 101]));
      shown.sort((a, b) => scores.get(a)! - scores.get(b)!);
    }
    placeLine.textContent = `${placeLabel(place.label)} · ${clock(period.startMs, zone, true)} → ${clock(period.endMs, zone, true)} · ${zone}`;
    if (count) {
      status.textContent = s.checkedFmt.replace('{count}', String(count)).replace('{shown}', String(shown.length));
      if (failed) status.textContent += s.failedFmt.replace('{failed}', String(failed));
      if (!shown.length && allRemaining.length && visible.checked) {
        status.textContent += s.noMatchLight;
        results.append(action(s.showOther, () => { visible.checked = false; render(); }));
      } else if (!shown.length) status.textContent += s.noQualifying;
    } else status.textContent = s.predictFail;

    let expanded: { node: HTMLElement; button: HTMLButtonElement } | null = null;
    const openRoute = (
      route: HTMLElement,
      routeButton: HTMLButtonElement,
      row: TonightPass,
      scroll: boolean,
    ) => {
      route.replaceChildren();
      const heading = document.createElement('h4');
      heading.textContent = labels().skyPath;
      route.append(heading);
      const track = hooks.track(row, place, { ...period, startMs: Math.max(Date.now(), period.startMs) });
      if (track) {
        route.append(skyRouteFigure(track, hooks.language(), (ms) => clock(ms, zone), direction));
      } else {
        const note = document.createElement('p');
        note.textContent = labels().shortPath;
        route.append(note);
      }
      route.hidden = false;
      routeButton.setAttribute('aria-expanded', 'true');
      expanded = { node: route, button: routeButton };
      expandedRouteId = route.id;
      if (scroll) route.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    };
    for (const row of shown) {
      const { pass, name, noradId, origin, epochMs } = row;
      const active = pass.riseMs != null && pass.riseMs <= now && pass.setMs != null && pass.setMs >= now;
      const stale = now - epochMs > 72 * 3_600_000;
      const card = document.createElement('article');
      card.className = 'tonight-pass';
      const main = document.createElement('div');
      const title = document.createElement('h3');
      const friendly = targetName(row);
      title.textContent = friendly === name ? name : `${friendly} · ${name}`;
      const badge = document.createElement('span');
      badge.className = pass.visibleLikely && !stale ? 'tonight-badge possible' : 'tonight-badge';
      badge.textContent = stale ? s.stale : pass.visibleLikely ? s.goodLight : s.badLight;
      const peak = document.createElement('strong');
      peak.className = 'tonight-peak';
      peak.textContent = `${clock(pass.culminationMs, zone)} · ${direction(pass.azimuthDeg)} · ${s.el} ${pass.maxElevationDeg.toFixed(0)}°`;
      const detail = document.createElement('p');
      const from = pass.riseMs == null ? '—' : clock(pass.riseMs, zone);
      const until = pass.setMs == null ? '—' : clock(pass.setMs, zone);
      detail.textContent = (active ? s.inProgress : s.passWindow) + ` ${from}–${until}`;
      const source = document.createElement('small');
      source.textContent = `NORAD ${noradId} · ${origin.toUpperCase()} · ${s.elements} ${clock(epochMs, 'UTC', true)} UTC`;
      main.append(title, badge, peak, detail);
      if (weather.hasForecast()) {
        const clouds = document.createElement('p');
        clouds.className = 'tonight-cloud';
        clouds.textContent = cloudLabel(pass.culminationMs, zone) || s.noCloudNear;
        main.append(clouds);
      }
      main.append(source);
      const links = document.createElement('div');
      links.className = 'tonight-pass-actions';
      const route = document.createElement('section');
      route.className = 'tonight-route';
      route.id = `tonight-track-${noradId}-${Math.round(pass.culminationMs)}`;
      route.hidden = true;
      const guideButton = action(s.fieldGuide, () => openField(row,place,zone,period,guideButton,hooks.weatherCity()));
      guideButton.classList.add('tonight-field-link');
      guideButton.setAttribute('aria-haspopup', 'dialog');
      guideButton.setAttribute('aria-controls', 'field-dialog');
      links.append(guideButton);
      const selectedPlace: SavedPlace = { ...place, tz: zone };
      const saveNote = document.createElement('p');
      saveNote.className = 'observe-save-note';
      saveNote.setAttribute('role','status');
      saveNote.hidden = true;
      const isSaved = () => plans.find(row,selectedPlace);
      const saveButton = action(isSaved() ? s.saved : s.savePass, () => {
        if (isSaved()) { plans.show(saveButton); return; }
        const cur = labels();
        const result = plans.add(row,selectedPlace);
        saveNote.hidden = false;
        if (result === 'saved' || result === 'exists') {
          saveButton.textContent = cur.saved;
          saveButton.dataset.saved = 'true';
          saveNote.textContent = cur.savedNote;
        } else saveNote.textContent = result === 'full' ? cur.listFull : cur.storageFail;
      });
      saveButton.dataset.saved = String(!!isSaved());
      links.append(saveButton);
      const routeButton = action(s.skyPath, () => {
        const wasOpen = !route.hidden;
        if (expanded) {
          expanded.node.hidden = true;
          expanded.button.setAttribute('aria-expanded', 'false');
          expanded = null;
          expandedRouteId = null;
        }
        if (wasOpen) return;
        openRoute(route, routeButton, row, true);
      });
      routeButton.setAttribute('aria-controls', route.id);
      routeButton.setAttribute('aria-expanded', 'false');
      if (expandedRouteId === route.id && !expanded) openRoute(route, routeButton, row, false);
      links.append(routeButton);
      links.append(action(s.previewGlobe, () => {
        handingOff = true;
        dialog.close();
        hooks.preview(noradId, pass.culminationMs, place);
      }));
      if (pass.riseMs != null && pass.riseMs >= now && pass.setMs != null) {
        links.append(action(s.downloadIcs, () => download(row, place)));
      }
      card.append(main, links, saveNote, route);
      results.append(card);
    }
    if (expandedRouteId && !expanded) expandedRouteId = null;
    dialog.scrollTop = prevDialogScroll;
    results.scrollTop = prevResultsScroll;
  }

  function localize() {
    const s = labels();
    open.textContent = el('title').textContent = s.title;
    plans.localize();
    shortcut.textContent = s.current;
    el('intro').textContent = s.intro;
    el('city-label').textContent = s.cityLabel;
    city.placeholder = s.cityPh;
    el('target-label').textContent = s.targetLabel;
    query.placeholder = s.targetPh;
    el('search').textContent = s.findCity;
    el('target-search').textContent = s.findSat;
    el('close').setAttribute('aria-label', s.closeAria);
    el('visible-label').textContent = s.goodLightOnly;
    el('sort-label').textContent = s.sort;
    order.options[0].text = s.earliest;
    order.options[1].text = s.highest;
    order.options[2].text = s.leastCloud;
    results.setAttribute('aria-label', s.resultsAria);
    el('note').textContent = s.note;
    el('cities').replaceChildren(...CITY_KEYS.map((en, i) => action(s.cities[i], () => { city.value = en; findCity(); })));
    paintTargetButtons();
    render();
  }

  async function refresh() {
    const token = ++serial;
    completed = null;
    expandedRouteId = null;
    waitingForCatalog = false;
    weather.sync();
    if (!weather.hasForecast() && order.value === 'cloud') order.value = 'earliest';
    order.options[2].disabled = !weather.hasForecast();
    results.replaceChildren();
    const place = hooks.place();
    placeLine.textContent = place ? placeLabel(place.label) : '';
    if (!place?.tz) {
      idleStatusKey = place ? 'no-tz' : 'no-city';
      render();
      return;
    }
    const entries = hooks.entries();
    const items = picked == null ? STARTERS.flatMap((id) => entries.find((entry) => entry.noradId === id) ?? [])
      : entries.filter((entry) => entry.noradId === picked);
    if (!items.length) {
      waitingForCatalog = !entries.length;
      idleStatusKey = waitingForCatalog ? 'loading-catalog' : 'no-elements';
      render();
      return;
    }
    idleStatusKey = 'calculating';
    render();
    const zone = place.tz;
    try {
      const window = tonightWindow(Date.now(), zone);
      const options: RunPlanOptions = {
        observer: { latDeg: place.lat, lonDeg: place.lon, heightKm: place.heightKm },
        observerLabel: place.label, startMs: window.startMs, windowHours: (window.endMs - window.startMs) / 3_600_000,
        mode: 'sky', minElevationDeg: 10, radiusKm: 0,
      };
      const forecasts = await Promise.allSettled(items.map((item) => hooks.forecast(item, options)));
      if (token !== serial || !dialog.open) return;
      let count = 0;
      const rows = forecasts.flatMap((result, index) => {
        if (result.status !== 'fulfilled' || !result.value.ok) return [];
        count += 1;
        const { noradId, name, epochMs, origin } = items[index];
        return result.value.passes.map((pass) => ({ noradId, name, epochMs, origin, pass }));
      });
      completed = { place, zone, window, rows, count, failed: items.length - count };
      render();
    } catch {
      if (token === serial) { idleStatusKey = 'window-error'; render(); }
    }
  }

  function chooseCity(selected: City) {
    hooks.choose(selected);
    city.value = cityName(selected.name);
    city.blur();
    cityResults.replaceChildren();
    writeStorage(CITY_KEY, JSON.stringify({ id: selected.id, name: selected.name }));
    void refresh();
  }

  function findCity() {
    cityResults.replaceChildren();
    waitingForCities = false;
    if (!city.value.trim()) return;
    const hits = hooks.search(city.value.trim());
    if (!hits) {
      waitingForCities = true;
      cityResults.textContent = labels().cityLoading;
    } else if (!hits.length) {
      cityResults.textContent = labels().cityNoMatch;
    } else if (hits.length === 1) chooseCity(hits[0]);
    else cityResults.replaceChildren(...hits.map((item) => action(`${item.name} · ${item.country} · ${item.tz}`, () => chooseCity(item))));
  }

  function selectTarget(target: Target | null) {
    picked = target?.noradId ?? null;
    query.value = target?.name ?? '';
    query.blur();
    targetResults.replaceChildren();
    paintTargetButtons();
    void refresh();
  }

  el<HTMLFormElement>('form').addEventListener('submit', (event) => { event.preventDefault(); findCity(); });
  el<HTMLFormElement>('target-form').addEventListener('submit', (event) => {
    event.preventDefault();
    targetResults.replaceChildren();
    const hits = matchTonightTargets(hooks.entries(), query.value);
    if (hits.length === 1) selectTarget(hits[0]);
    else if (hits.length) targetResults.replaceChildren(...hits.map((item) => action(`${item.name} · #${item.noradId}`, () => selectTarget(item))));
    else targetResults.textContent = labels().satNoMatch;
  });
  city.addEventListener('input', () => { waitingForCities = false; cityResults.replaceChildren(); });
  query.addEventListener('input', () => targetResults.replaceChildren());
  visible.addEventListener('change', render);
  order.addEventListener('change', render);

  function restorePlace() {
    if (hooks.place()?.tz) return;
    const saved = readJsonStorage<{ name?: string; id?: number }>(CITY_KEY);
    const hit = saved?.name ? hooks.search(saved.name)?.find(({ id }) => id === saved.id) : null;
    if (hit) { hooks.choose(hit); city.value = cityName(hit.name); }
  }

  function show(button: HTMLElement, forCurrent: boolean) {
    if (dialog.open) return;
    opener = button;
    handingOff = false;
    if (forCurrent) picked = hooks.current();
    query.value = hooks.entries().find((entry) => entry.noradId === picked)?.name ?? '';
    completed = null;
    cityResults.replaceChildren();
    targetResults.replaceChildren();
    localize();
    // Give the native dialog the right return target even when a tap didn't focus it.
    opener.focus({preventScroll: true});
    dialog.showModal();
    restorePlace();
    void refresh();
  }
  open.addEventListener('click', () => show(open, false));
  shortcut.addEventListener('click', () => show(shortcut, true));
  el('close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    serial += 1;
    expandedRouteId = null;
    weather.cancel();
    // A queued close event must not close the list just opened from the globe.
    if (plans.isStandaloneOpen()) return;
    guide.close();
    plans.close();
    // Native focus restoration and the user's next Tab can both precede this event.
    const lostFocus = () => document.activeElement === document.body || dialog.contains(document.activeElement);
    if (handingOff || dialog.open || !lostFocus()) return;
    opener.focus({preventScroll: true});
    if (lostFocus()) (opener === open ? document.getElementById('observe-shortcut') : open)?.focus();
  });
  localize();

  return {
    localize, isOpen: () => dialog.open,
    isStandaloneListOpen: plans.isStandaloneOpen,
    catalogReady() {
      if (!dialog.open) return;
      paintTargetButtons();
      if (waitingForCatalog) void refresh();
    },
    citiesReady() {
      if (!dialog.open) return;
      if (waitingForCities) findCity();
      else if (!hooks.place()?.tz) { restorePlace(); if (hooks.place()?.tz) void refresh(); }
    },
  };
}
