import type { Lang } from '../i18n';
import { createLazyLoader, createRetryGate } from './lazy-modules';

export const TONIGHT_LANGS: readonly Lang[] = ['en', 'zh', 'ja', 'ko', 'ru', 'es', 'pt', 'fr'];

export interface TonightLocalePack {
  locale: string;
  compass: string;
  starters: readonly [string, string, string];
  cities: readonly [string, string, string, string];
  tonightUi: string;
  skyUi: string;
  weatherUi: string;
  observingUi: string;
  fieldUi: string;
  cardUi: string;
  cardImageUi: string;
}

export const TONIGHT_TABLE_SIZES = {
  compass: 8,
  starters: 3,
  cities: 4,
  tonightUi: 56,
  skyUi: 12,
  weatherUi: 7,
  observingUi: 28,
  fieldUi: 39,
  cardUi: 13,
  cardImageUi: 13,
} as const;

type ExtraLang = Exclude<Lang, 'en' | 'zh'>;

const enPack: TonightLocalePack = {
  locale: 'en-GB',
  compass: 'N NE E SE S SW W NW',
  starters: ['ISS', 'Tiangong', 'Hubble'],
  cities: ['Singapore', 'Beijing', 'Tokyo', 'London'],
  tonightUi: 'Saved {old} → rechecked {next}. The saved time is unchanged.|Popular targets|Forecast cloud {pct}% ({time})|Custom observing site|This site has no known time zone. Choose a nearby city.|Choose an observing city first.|Loading the satellite catalog…|No orbital elements are loaded for this selection. Try another target.|Calculating tonight’s passes…|Could not determine the observing window. Try another city.|{count} targets checked · {shown} passes| · {failed} unavailable|. No passes match the lighting filter.|Show other passes|. No qualifying passes in this window.|Could not predict passes from the available elements. Refresh the catalog and retry.|Sky path|The remaining pass is too short, or there is not enough data to draw the path.|Older orbital elements · approximate|Favorable lighting at peak|Unfavorable lighting at peak|el.|In progress|Pass window|Elements|No hourly cloud estimate near this pass.|Field guide|Saved|Save pass|Added to the observing list on this device.|The list is full. Remove an item and retry.|Device storage is unavailable; nothing was saved.|Preview on globe|Download calendar event|Tonight’s sky|Tonight for this satellite|Choose a city and satellite to see when and where to look.|Observing city|e.g. Singapore|Satellite|e.g. Tiangong, ISS, 25544|Find city|Find satellite|Close tonight’s sky|Good lighting only|Sort|Earliest first|Highest first|Least cloud first|Predicted passes|Local 18:00–06:00 window above 10°. The lighting filter checks sunlight and shadow. Cloud cover is a separate hourly city forecast, not conditions along the line of sight.|The city index is loading…|No city match. Try a nearby major city.|No loaded match. Try another name or the full NORAD number.|Field guide unavailable offline.|Retry',
  skyUi: 'Satellite path: north up, east right, zenith at the center|N E S W|Follow the arrow.|Follow the route from the circle to the square.|North is up, east is right, the rim is the horizon, and the center is overhead.|el.|Rises above 10°|Chart start|Highest point|Drops below 10°|Chart end|Solid: sunlit satellite while the site is dark. Dashed: unfavorable lighting, not a cloud report.',
  weatherUi: 'Checking…|Check cloud forecast|Choose a city to check clouds. Device location is not used.|Fetching hourly cloud estimates for the selected city.|Cloud estimates are unavailable. Pass predictions still work.|Checked at {time} local · hourly estimate, not live conditions.|Sends only the selected city’s approximate coordinates, not device location.',
  observingUi: 'Observing list|Device storage is unavailable; the record was not changed.|Upcoming|Past observations|No upcoming passes saved. Choose Save on a pass card.|Find passes in Tonight’s sky|Device storage is unavailable in this browser.|el.|Saved estimate|Saved peak estimate|Seen|Not seen|Pass ended|Recheck & open guide|The orbit catalog is not ready. Try again shortly; your record is unchanged.|Checking the available orbital elements…|No updated prediction matched this pass. The saved record is unchanged; recalculate in Tonight’s sky.|Rechecked peak: |Could not recheck. The saved record is unchanged.|Clear outcome|Saw it|Did not see it|Confirm removal|Device storage is unavailable; nothing was removed.|Cancel|Remove|Stored in this browser, not synced. Times are the saved estimates; recheck before going out.|Close observing list',
  fieldUi: 'Field guide|Return to the passes|Direction|Elevation|If you know which way you face|Set your heading manually and update it after turning. The phone compass is not used.|Clear|Estimated from the selected city and orbital elements, not a visibility guarantee. North is up, east is right; the ring marker is the guide position.|Orbital elements are over 72 hours old. Timing and direction are approximate.|Tilt up about {deg}°|Keep this heading|Turn around|Turn left about {deg}°|Turn right about {deg}°|Before the pass: find the starting direction|Predicted pass in progress|This pass has ended|Rehearsal, not the current position|Follow now|Rehearse|Dim night view|Offline card|Pause|Play 60×|Rehearsal timeline|I face {dir}|There is no valid path for this pass. Return to the list and recalculate.|Starts in {time}|Approx. left {time}|Simulated time|Pass ended|The orbital data may have changed. Return and recalculate this pass.|Choose Rehearse to review this path.|Sunlit satellite, dark site|Lighting is unfavorable at this moment|N|E|S|W',
  cardUi: 'Rendering the card…|The card could not be rendered. Close and try again.|Use the system share sheet to save or share the image.|Download the PNG and open the image offline.|Sharing did not complete. You can still download the PNG.|Offline observing card|Save a single image for offline viewing. No exact coordinates are included, and the image does not update.|Return to the field guide|Satellite observing card with local times, directions, elevations, and the sky path|Share or save image|Download PNG|Dim palette|Blue palette',
  cardImageUi: 'Satellite field card|N E S W|Look up|Path start|Highest|Ends|Path end|el.|North up, east right, center overhead. Solid = favorable lighting.|Elements: |Older data · approximate|Times local to the observing site|Prediction snapshot; this image does not update. Clouds and obstacles matter.',
};

const zhPack: TonightLocalePack = {
  locale: 'zh-CN',
  compass: '北 东北 东 东南 南 西南 西 西北',
  starters: ['国际空间站', '天宫', '哈勃'],
  cities: ['新加坡', '北京', '东京', '伦敦'],
  tonightUi: '保存时 {old} → 本次复核 {next}。原清单时间仍保留。|常见目标|预报云量 {pct}%（{time}）|自定义观测地点|当前地点没有已知时区。选一座附近的城市来计算今晚。|先选一座观测城市。|正在加载卫星目录…|没有加载这个目标的轨道数据。请换一个目标。|正在计算今晚的过境…|无法确定当地的观测时段，请试试另一座城市。|已计算 {count} 个目标 · {shown} 次过境| · {failed} 个无法计算|。没有符合光照条件的过境。|显示其余过境|。此时段没有符合条件的过境。|当前轨道数据无法计算。刷新目录后再试。|天空路线|剩余过境时段过短，或当前数据不足以绘制路线。|轨道数据较旧，时间仅供参考|最高点光照合适|最高点光照不佳|仰角|正在过境|过境时段|轨道数据|这次过境附近没有逐小时云量数据。|现场引导|已保存|保存过境|已存入本机观测清单。|清单已满，移除一项后再试。|无法写入本机存储，没有保存。|地球仪预演|下载日历事件|今晚观测|今晚看当前目标|选城市和卫星，一眼看清几点抬头、朝哪边看。|观测城市|例如：新加坡|观测目标|例如：天宫、ISS、25544|找城市|找卫星|关闭今晚观测|只看光照合适|排序|最早过境|仰角最高|云量低优先|预测过境|按当地 18:00 至次日 06:00 计算，最低仰角 10°。光照过滤看卫星受光和地影。云量是单独的城市逐小时预报，不代表卫星方向实况。|城市目录正在加载…|目录里没找到这个城市，可以试试附近的大城市。|当前目录没找到；可换名字或输入完整 NORAD 编号。|离线状态下无法加载现场引导。|重试',
  skyUi: '卫星天空路线图，北上东右，中心是头顶|北 东 南 西|沿箭头追踪。|沿圆点到方块的方向追踪。|北上东右，外圈是地平线，圆心是头顶。|仰角|升到 10°|图示起点|最高点|降到 10°|图示结束|实线：卫星受日照且当地较暗。虚线：光照不合适；不代表有无云层。',
  weatherUi: '正在查询…|查云量预报|选一座城市后可查。不会使用设备定位。|正在获取所选城市的逐小时预报。|云量预报暂不可用，仍可看过境。|当地时间 {time} 查询 · 逐小时预报，非实况。|只发送所选城市的约略坐标，不发送设备定位。',
  observingUi: '观测清单|无法写入本机存储，记录未更改。|待观测|过往记录|还没有待观测的过境。在过境卡里点「保存」。|去今晚观测找过境|此浏览器的本机存储不可用。|仰角|保存时的估算|保存时的最高点估算|看到了|没看到|过境已结束|复核并打开引导|轨道目录尚未就绪。稍后再试，原记录仍保留。|用当前轨道数据复核…|没有找到同一次过境的最新预报。原记录保留，请回「今晚观测」重新查询。|复核最高点：|暂时无法复核；保存记录没有改变。|清除标记|看到了|没看到|确认移除|无法写入本机存储，没有移除。|取消|移除|保存在此浏览器，不跨设备同步。时间是保存时的估算，出门前可以复核。|关闭观测清单',
  fieldUi: '现场引导|返回过境列表|朝向|仰角|如果知道自己面对哪边|手动选择朝向，转身后可重新选择。不会读取手机指南针。|清除|按所选城市和轨道数据估算，不保证肉眼能看到。图上北上东右，带光圈的点是引导位置。|轨道数据超过 72 小时，时间和方向仅供参考。|抬头约 {deg}°|保持朝向|转身向后|向左约 {deg}°|向右约 {deg}°|尚未过境，先看开始方向|按当前时刻估算，正在过境|本次过境已结束|预演，不是现在的位置|跟随现在|预演|夜间低亮|观测卡|暂停|播放 60×|预演时间轴|我面对{dir}方|这次过境缺少可用的路线数据。请返回列表重新计算。|距开始 {time}|剩余约 {time}|模拟时间|过境已结束|轨道数据可能已刷新。返回列表重新计算后再试。|可以切到「预演」回看这次路线。|卫星受日照，地点较暗|此时光照条件不佳|北|东|南|西',
  cardUi: '正在生成观测卡…|这张观测卡未能生成，可以关闭后重试。|通过系统分享菜单保存或分享图片。|下载 PNG 后，可直接打开图片离线查看。|系统分享没有完成，仍可下载 PNG。|离线观测卡|保存为一张图片，没网也能看。不含精确坐标，数据不会自动更新。|返回现场引导|标明当地时间、方向、仰角与天空路线的卫星观测卡|分享或存图|下载 PNG|暗红配色|深蓝配色',
  cardImageUi: '卫星观测卡|北 东 南 西|开始找|图示开始|最高点|结束|图示结束|仰角|北上东右 · 圆心是头顶 · 实线表示卫星受光且当地较暗。|轨道根数：|数据较旧，仅供参考|按观测地点的当地时间|这张图是预测快照，不会自动更新；云层和遮挡会影响观测。',
};

const TABLES: Partial<Record<Lang, TonightLocalePack>> = { en: enPack, zh: zhPack };
const IN_FLIGHT = new Map<Lang, Promise<boolean>>();
const RETRY_GATES = new Map<Lang, ReturnType<typeof createRetryGate>>();

const DEFAULT_LOADERS: Record<ExtraLang, () => Promise<{ default: TonightLocalePack }>> = {
  ja: createLazyLoader(() => import('./tonight-locales/ja')),
  ko: createLazyLoader(() => import('./tonight-locales/ko')),
  ru: createLazyLoader(() => import('./tonight-locales/ru')),
  es: createLazyLoader(() => import('./tonight-locales/es')),
  pt: createLazyLoader(() => import('./tonight-locales/pt')),
  fr: createLazyLoader(() => import('./tonight-locales/fr')),
};

function getGate(lang: Lang) {
  let gate = RETRY_GATES.get(lang);
  if (!gate) {
    gate = createRetryGate();
    RETRY_GATES.set(lang, gate);
  }
  return gate;
}

export function isTonightLanguageLoaded(lang: Lang): boolean {
  return Boolean(TABLES[lang]);
}

export function tonightLanguageFailed(lang: Lang): boolean {
  return RETRY_GATES.get(lang)?.failed ?? false;
}

/**
 * Lazily load a non-core tonight-suite locale pack (ja/ko/ru/es/pt/fr).
 * Built-in en/zh resolve immediately with zero network requests.
 * Concurrent calls deduplicate; failures trip a retry gate so background refreshes
 * never loop, while explicit user retries pass `retry: true` to recover cleanly.
 */
export function ensureTonightLanguage(
  lang: Lang,
  options?: { retry?: boolean; loader?: () => Promise<{ default: TonightLocalePack }> },
): Promise<boolean> {
  if (TABLES[lang]) return Promise.resolve(true);
  const pending = IN_FLIGHT.get(lang);
  if (pending) return pending;
  const loader = options?.loader ?? DEFAULT_LOADERS[lang as ExtraLang];
  if (!loader) return Promise.resolve(false);
  const gate = getGate(lang);
  if (gate.skip(options?.retry)) return Promise.resolve(false);
  const promise = loader()
    .then((mod) => {
      TABLES[lang] = mod.default;
      gate.ok();
      return true;
    })
    .catch(() => {
      gate.fail();
      return false;
    })
    .finally(() => {
      IN_FLIGHT.delete(lang);
    });
  IN_FLIGHT.set(lang, promise);
  return promise;
}

export function tonightLocalePack(lang: string): { lang: Lang; pack: TonightLocalePack } {
  const loaded = Object.prototype.hasOwnProperty.call(TABLES, lang) && TABLES[lang as Lang];
  const key = (loaded ? lang : 'en') as Lang;
  return { lang: key, pack: TABLES[key] ?? enPack };
}

export function tonightLocaleFallbackNotice(lang: string): { text: string; retry: string } {
  const code = (lang || 'en').toUpperCase();
  return {
    text: `Language pack unavailable offline (${code}) — showing English.`,
    retry: 'Retry',
  };
}
