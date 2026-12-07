import {jsPDF} from 'jspdf';
import 'svg2pdf.js';
import {printPlan,printSvg,type PdfResult,type PrintJob} from '../electron/ecg-print.mjs';
import {ibdPrintPlan,ibdPrintSvg} from '../electron/ibd-print.mjs';
import {lzPrintPlan,lzPrintSvg} from '../electron/long-term-print.mjs';
import {trendPrintHtml,trendPrintPlan} from '../electron/trend-print.mjs';
import {protocolHtml,protocolPlan} from '../electron/mission-protocol.mjs';
import {deliverFile} from './browser-platform.ts';
import regularUrl from './assets/DejaVuSans.ttf?url';
import boldUrl from './assets/DejaVuSans-Bold.ttf?url';

const mm=25.4/96;
let fontData:Promise<[string,string]>|undefined;
function fonts(){return fontData??=Promise.all([regularUrl,boldUrl].map(async url=>{const r=await fetch(url);if(!r.ok)throw Error('PDF font unavailable');const bytes=new Uint8Array(await r.arrayBuffer());let text='';for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(text);})) as Promise<[string,string]>;}
async function digest(data:Uint8Array){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new Uint8Array(data))),n=>n.toString(16).padStart(2,'0')).join('');}
function vector(source:string){const svg=new DOMParser().parseFromString(source,'image/svg+xml').documentElement;for(const el of [svg,...Array.from(svg.querySelectorAll('[font-family]'))])el.setAttribute('font-family','DejaVuSans');return svg;}

/** Render the same validated SVGs and page layouts locally, without a PDF server. */
export async function saveBrowserPdf(kind:'ecg'|'ibd'|'lz'|'trend'|'protocol',job:any):Promise<PdfResult>{
  const plan=kind==='ecg'?printPlan(job):kind==='ibd'?ibdPrintPlan(job):kind==='lz'?lzPrintPlan(job):kind==='trend'?trendPrintPlan(job):protocolPlan(job);
  const width=plan.widthMm,height=plan.heightMm;
  const pdf=new jsPDF({unit:'mm',format:[width,height],orientation:width>height?'landscape':'portrait',compress:true});
  const [regular,bold]=await fonts();pdf.addFileToVFS('DejaVuSans.ttf',regular);pdf.addFont('DejaVuSans.ttf','DejaVuSans','normal');pdf.addFileToVFS('DejaVuSans-Bold.ttf',bold);pdf.addFont('DejaVuSans-Bold.ttf','DejaVuSans','bold');pdf.setFont('DejaVuSans');
  pdf.setProperties({title:'Kocak EKG Simulation · '+kind,subject:'Synthetische Trainingsdaten · CLASSIC 2.3.2',creator:'Kocak EKG Simulation · lokale iPad-Version'});
  if(kind==='ecg'||kind==='ibd'||kind==='lz'){
    const pages=kind==='ecg'?printPlan(job as PrintJob).copies:kind==='ibd'?ibdPrintPlan(job).pages:1;
    for(let page=0;page<pages;page++){if(page)pdf.addPage([width,height],width>height?'landscape':'portrait');const svg=vector(kind==='ecg'?printSvg(job):kind==='ibd'?ibdPrintSvg(job,page):lzPrintSvg(job));await pdf.svg(svg,{x:0,y:0,width,height,loadExternalStyleSheets:false,loadImages:false});}
  }else{
    const frame=document.createElement('iframe');frame.className='pdf-layout-frame';frame.style.cssText=`position:fixed;left:-10000px;top:0;width:${width}mm;height:${height}mm;border:0`;frame.setAttribute('aria-hidden','true');document.body.append(frame);
    try{
      const loaded=new Promise<void>(resolve=>frame.onload=()=>resolve());frame.srcdoc=kind==='trend'?trendPrintHtml(job):protocolHtml(job);await loaded;
      const doc=frame.contentDocument!;await doc.fonts.ready;const sheets=Array.from(doc.body.querySelectorAll<HTMLElement>('section'));
      for(let page=0;page<sheets.length;page++){
        if(page)pdf.addPage([width,height],width>height?'landscape':'portrait');const sheet=sheets[page],bounds=sheet.getBoundingClientRect();
        for(const cell of Array.from(sheet.querySelectorAll<HTMLElement>('td,th'))){const r=cell.getBoundingClientRect();pdf.setDrawColor(185);pdf.setLineWidth(.12);pdf.line((r.left-bounds.left)*mm,(r.bottom-bounds.top)*mm,(r.right-bounds.left)*mm,(r.bottom-bounds.top)*mm);}
        const walker=doc.createTreeWalker(sheet,NodeFilter.SHOW_TEXT);let node:Node|null;
        while((node=walker.nextNode())){
          const parent=node.parentElement;if(!parent||parent.closest('svg,style,script')||!node.textContent?.trim())continue;
          const style=frame.contentWindow!.getComputedStyle(parent);if(style.display==='none'||style.visibility==='hidden')continue;
          const size=parseFloat(style.fontSize),range=doc.createRange();range.selectNodeContents(node);const rects=range.getClientRects();const lines:{text:string;rect:DOMRect}[]=[];
          if(rects.length<=1&&rects[0])lines.push({text:node.textContent.replace(/\s+/g,' '),rect:rects[0]});
          else for(let i=0;i<node.textContent.length;i++){range.setStart(node,i);range.setEnd(node,i+1);const r=range.getBoundingClientRect(),last=lines.at(-1);if(!r.width)continue;if(last&&Math.abs(last.rect.top-r.top)<1)last.text+=node.textContent[i];else lines.push({text:node.textContent[i],rect:r});}
          pdf.setFont('DejaVuSans',Number(style.fontWeight)>=600?'bold':'normal');pdf.setFontSize(size*.75);pdf.setTextColor(20);
          for(const line of lines)pdf.text(line.text,(line.rect.left-bounds.left)*mm,(line.rect.top-bounds.top+size*.82)*mm);
        }
        for(const original of Array.from(sheet.querySelectorAll<SVGElement>('svg'))){const r=original.getBoundingClientRect();await pdf.svg(vector(original.outerHTML),{x:(r.left-bounds.left)*mm,y:(r.top-bounds.top)*mm,width:r.width*mm,height:r.height*mm,loadExternalStyleSheets:false,loadImages:false});}
      }
    }finally{frame.remove();}
  }
  const bytes=new Uint8Array(pdf.output('arraybuffer'));const pdfSha256=await digest(bytes),recordSha256=await digest(new TextEncoder().encode(JSON.stringify(kind==='ecg'?job.record:job)));
  const delivered=await deliverFile(new Blob([bytes],{type:'application/pdf'}),`C3-${kind}.pdf`);
  return delivered?{status:'saved',pdfSha256,recordSha256,bytes:bytes.length}:{status:'cancelled'};
}
