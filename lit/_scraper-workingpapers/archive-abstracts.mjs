import {cleanText,stripPageFurniture} from '../_scraper/_entities.mjs';
const delay=ms=>new Promise(r=>setTimeout(r,ms));
export async function recoverArchive(rows, identify, invert, mail) {
  const missing=[...rows].filter(r=>!String(r.Abstract||'').trim()).sort((a,b)=>Number(b.Year||0)-Number(a.Year||0));
  const stats={}, failures={};
  const hosts=new Set();
  async function get(url) {
    const host=new URL(url).hostname;
    if(hosts.has(host))return null;
    for(let i=0;i<3;i++)try {
      const res=await fetch(url,{signal:AbortSignal.timeout(20000),headers:{'User-Agent':'LitAbstractBackfill/1.0 (mailto:'+mail+')'}});
      if(res.status===401||res.status===403){hosts.add(host);throw Error(String(res.status));}
      if(res.status===429){if(host==='api.crossref.org'){await delay(Math.max(10000,Math.min(60000,1000*(Number(res.headers.get('retry-after'))||15))));continue;}hosts.add(host);return null;} if(res.status>=500){await delay(Math.max(1000*2**i,Math.min(60000,1000*(Number(res.headers.get('retry-after'))||0))));continue;}
      if(!res.ok)throw Error(String(res.status));
      return await res.json();
    }catch(e){if(i===2||hosts.has(host)){failures[host]=(failures[host]||0)+1;if(failures[host]>=5)hosts.add(host);return null;}await delay(500);}
    failures[host]=(failures[host]||0)+1;if(failures[host]>=5)hosts.add(host);return null;
  }
  for(let i=0;i<missing.length;i+=75){
    const batch=missing.slice(i,i+75), map=new Map();
    for(const r of batch){
      const doi=identify(r); if(!/^10[.]\d{4,9}\/[^\s,|]+$/i.test(doi))continue;
      if(!map.has(doi))map.set(doi,[]);map.get(doi).push(r);
    }
    const ids=()=>[...map.keys()].filter(k=>map.get(k).some(r=>!r.Abstract?.trim()));
    function set(id,a,provider,title){
      if(!a||!id)return;
      const t=stripPageFurniture(cleanText(a)).replace(/^Abstract\s*[:.]?\s*/i,'').trim();
      if(t.length<60)return;
      for(const r of map.get(id.toLowerCase().replace(/^https?:\/\/doi.org\//,''))||[]){
        if(r.Abstract?.trim())continue;
        if(r.JKey==='wp-osf'&&cleanText(title||'').toLowerCase()!==cleanText(r.Title).toLowerCase())continue;
        r.Abstract=t.slice(0,4000);stats[provider]=(stats[provider]||0)+1;
      }
    }
    const cr=ids().filter(k=>!k.startsWith('10.48550/'));
    if(cr.length){const q=new URLSearchParams({filter:cr.map(k=>'doi:'+k).join(','),rows:String(cr.length),select:'DOI,abstract,title',mailto:mail});
      for(const m of (await get('https://api.crossref.org/works?'+q))?.message?.items||[])set(m.DOI,m.abstract,'Crossref',m.title?.[0]);}
    const dc=ids().filter(k=>k.startsWith('10.48550/')||map.get(k)[0].JKey==='wp-osf');
    if(dc.length){const q=new URLSearchParams({query:'doi:('+dc.map(k=>'"'+k+'"').join(' OR ')+')','page[size]':String(dc.length)});
      for(const m of (await get('https://api.datacite.org/dois?'+q))?.data||[])set(m.id,m.attributes?.descriptions?.find(d=>d.descriptionType==='Abstract')?.description,'DataCite',m.attributes?.titles?.[0]?.title);}
    const oa=ids(); if(oa.length){const q=new URLSearchParams({filter:'doi:'+oa.join('|'),per_page:String(oa.length),select:'doi,title,abstract_inverted_index',mailto:mail});
      for(const m of (await get('https://api.openalex.org/works?'+q))?.results||[])set(m.doi,invert(m.abstract_inverted_index),'OpenAlex',m.title);}
    if(i%7500===0)console.log('Backfill progress',i,missing.length,batch[0].Year,stats,failures);
    await delay(1300);
  }
  console.log('Full archive abstract recovery',JSON.stringify({examined:missing.length,stats,failures,blockedHosts:[...hosts]}));
}
