const feeds = [
 ['Google Notícias','https://news.google.com/rss/search?q='+encodeURIComponent('("mercado imobiliário" OR "crédito imobiliário" OR "aluguel residencial" OR FipeZap) when:14d')+'&hl=pt-BR&gl=BR&ceid=BR:pt-419'],
 ['InfoMoney','https://www.infomoney.com.br/tudo-sobre/mercado-imobiliario/feed/'],
 ['CBIC','https://cbic.org.br/feed/'],
 ['Agência Brasil','https://agenciabrasil.ebc.com.br/rss/economia/feed.xml']
];
const clean = s => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/<[^>]*>/g,' ').replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt|nbsp|ndash|rsquo);/gi,(_,k)=>k[0]==='#'?String.fromCodePoint(Math.min(1114111,Number(k.slice(1).replace(/^x/i,'0x')))):({amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:' ',ndash:'–',rsquo:'’'})[k]).replace(/\s+/g,' ').trim();
function parse(xml,origin,now){
 const out=[];
 for(const m of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)){
  const field=k=>clean(m[1].match(new RegExp('<'+k+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+k+'>','i'))?.[1]||'');
  const date=Date.parse(field('pubDate')),link=field('link'),source=field('source')||origin;
  let title=field('title');
  if(title.endsWith(' - '+source)) title=title.slice(0,-3-source.length);
  if(!title||!/^https:\/\/[^\s]+$/i.test(link)||!Number.isFinite(date)||date>now||date<now-14*86400000)continue;
  if(!/imobili|imóve|alugue|alugué|locação residencial|moradia|habitaç|habitacional|minha casa|fipezap|construção civil|apartamento|preço do metro quadrado/i.test(title))continue;
  const topic=/financiamento|crédito|juros|selic|minha casa|fgts/i.test(title)?'Crédito':/alugu|locaç/i.test(title)?'Locação':/venda|compra|preços?|valoriz|metro quadrado|fipezap/i.test(title)?'Preços e vendas':'Mercado';
  out.push({title,link,source,date,topic});
 }
 return out;
}
async function read([name,url]){
 const r=await fetch(url,{signal:AbortSignal.timeout(6500),headers:{Accept:'application/rss+xml, application/xml, text/xml'}});
 if(!r.ok)throw Error(String(r.status));
 const xml=await r.text();
 if(xml.length>4000000)throw Error('size');
 return parse(xml,name,Date.now());
}
module.exports=async function(req,res){
 const results=await Promise.allSettled(feeds.map(read));
 const seen=new Set(),items=[];
 for(const item of results.flatMap(r=>r.value||[]).sort((a,b)=>b.date-a.date)){
  const id=item.title.toLowerCase().replace(/[^a-z0-9á-ú]/g,'');
  if(seen.has(id)||seen.has(item.link))continue;
  seen.add(id);seen.add(item.link);items.push(item);
  if(items.length===36)break;
 }
 res.setHeader('Cache-Control',items.length?'public, max-age=60, s-maxage=900, stale-while-revalidate=300':'no-store');
 res.status(items.length?200:503).json({checked:Date.now(),items});
};
