import { describe, expect, it } from 'vitest';
import type { Pass } from '../src/types';
import { isUpcoming, matchRefreshedPass, nearSaved, newObservation, parseObservingList, savedCheckWindow } from '../src/orbit/observing-list';

const epoch=Date.parse('2026-12-12T05:26:00Z'), peak=Date.parse('2026-12-13T21:54:00Z');
const site={lat:39.9075,lon:116.3972,heightKm:.03,tz:'Asia/Shanghai',label:'北京'};
const passAt=(date:number):Pass=>({kind:'pass',riseMs:date-180000,riseExact:true,culminationMs:date,setMs:date+180000,setExact:true,
  durationSec:360,maxElevationDeg:60,azimuthDeg:136,minGroundKm:400,inProgress:false,sunlit:true,observerSunElDeg:-15,visibleLikely:true});
const row={noradId:25544,name:'ISS',epochMs:epoch,origin:'bundled',pass:passAt(peak)};
const item=newObservation(row,site,peak-3600000);
const payload=(items:unknown[])=>JSON.stringify({version:1,items});

describe('local observing list',()=>{
  it('round-trips planning data and records a sighting without changing predicted times',()=>{
    const [saved]=parseObservingList(payload([{...item,outcome:'seen'}]));
    expect(saved).toEqual({...item,outcome:'seen'});
    expect(parseObservingList('broken')).toEqual([]);
  });
  it('drops corrupt stations and does not trust stored keys or invalid time zones',()=>{
    const list=parseObservingList(payload([{...item,id:'incorrect'}, {...item,place:{...site,tz:'?'}}, {...item,azimuthDeg:700}]));
    expect(list).toEqual([item]);
  });
  it('de-duplicates a nearby pass at the same site, not another city or orbit',()=>{
    expect(nearSaved([item],{...item,peakMs:peak+120000})).toEqual(item);
    expect(nearSaved([item],{...item,peakMs:peak+5400000})).toBeUndefined();
    expect(nearSaved([item],{...item,place:{...site,lon:110}})).toBeUndefined();
    expect(isUpcoming(item,peak+1000)).toBe(true);
    expect(isUpcoming(item,peak+200000)).toBe(false);
  });
  it('matches only a still-relevant pass near the original time with trustworthy boundaries',()=>{
    const same=passAt(peak+60000), unrelated=passAt(peak+5400000);
    expect(savedCheckWindow(item).endMs-peak).toBe(16*60000);
    expect(matchRefreshedPass(item,[unrelated,same],peak-1000)).toEqual(same);
    expect(matchRefreshedPass(item,[unrelated],peak-1000)).toBeNull();
    expect(matchRefreshedPass(item,[{...same,setMs:null,setExact:false}],peak-1000)).toBeNull();
    expect(matchRefreshedPass(item,[same],peak+600000)).toBeNull();
  });
});
